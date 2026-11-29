import {
  DynamicEventHistoryRecord,
  DynamicEventsSaveData,
  GameState,
  HudNotification,
} from '../types';
import { clamp, distSq2D } from '../core/math';
import {
  canIssueEventReward,
  createEventRuntimeInstance,
  transitionEventInstance,
} from './eventLifecycle';
import {
  MAX_PERSISTED_EVENT_RECORDS,
  applyPersistedRecordToInstance,
  createDefaultDynamicEventsSaveData,
  extractPersistedRecordFromInstance,
  sanitizeDynamicEventsSaveData,
} from './eventPersistence';
import {
  DynamicEventSpawnDirector,
  SpawnDirectorConfig,
  isGameplayStateEligibleForEvents,
} from './spawnDirector';
import {
  DynamicEventActionContext,
  DynamicEventAudioCue,
  DynamicEventCategory,
  DynamicEventDefinition,
  DynamicEventFailureReason,
  DynamicEventHandler,
  DynamicEventHostBridge,
  DynamicEventHudSummary,
  DynamicEventMinimapMarker,
  DynamicEventPositionValidator,
  DynamicEventRng,
  DynamicEventRuntimeInstance,
  DynamicEventState,
  DynamicEventWorldSnapshot,
  EVENT_CATEGORY_MARKER_COLORS,
} from './eventTypes';

export interface DynamicEventManagerOptions {
  hostBridge?: DynamicEventHostBridge;
  spawnConfig?: Partial<SpawnDirectorConfig>;
  rng?: DynamicEventRng;
  positionValidator?: DynamicEventPositionValidator;
  nowProvider?: () => number;
}

const DEFAULT_HOST_BRIDGE: DynamicEventHostBridge = {
  grantReward: () => true,
  pushNotification: () => {},
  playAudio: () => {},
};

function isValidEventDefinition(def: DynamicEventDefinition): boolean {
  if (!def || typeof def.id !== 'string' || def.id.trim().length === 0) return false;
  if (!def.position || !Number.isFinite(def.position.x) || !Number.isFinite(def.position.z)) {
    return false;
  }
  if (!Number.isFinite(def.activationRadius) || def.activationRadius <= 0) return false;
  if (!Number.isFinite(def.availableDurationSec) || def.availableDurationSec <= 0) return false;
  if (
    def.activeDurationSec !== null &&
    (!Number.isFinite(def.activeDurationSec) || def.activeDurationSec <= 0)
  ) {
    return false;
  }
  if (!Number.isFinite(def.cooldownSec) || def.cooldownSec < 0) return false;
  if (!def.reward || !Number.isFinite(def.reward.money) || def.reward.money < 0) return false;
  return true;
}

/**
 * Core Dynamic World Event Manager (Phase 2G-3A).
 * Orchestrates registration, spawn direction, strict lifecycle transitions,
 * active event progression, reward deduplication, persistence, and clean disposal
 * without owning concrete encounter gameplay logic.
 */
export class DynamicEventManager {
  private readonly hostBridge: DynamicEventHostBridge;
  private readonly spawnDirector: DynamicEventSpawnDirector;
  private readonly nowProvider: () => number;

  private readonly instancesById = new Map<string, DynamicEventRuntimeInstance>();
  private readonly instanceList: DynamicEventRuntimeInstance[] = [];
  private readonly categoryHandlers = new Map<DynamicEventCategory, DynamicEventHandler>();
  private readonly eventHandlers = new Map<string, DynamicEventHandler>();

  // Preserves loaded history for event IDs that may be registered after save hydration
  private persistedRecordsPool: Record<string, DynamicEventHistoryRecord> = {};
  private totalCompleted = 0;

  // Reusable marker buffer to avoid per-frame allocations when queried by minimap
  private readonly markerBuffer: DynamicEventMinimapMarker[] = [];

  private disposed = false;

  constructor(options?: DynamicEventManagerOptions) {
    this.hostBridge = options?.hostBridge ?? DEFAULT_HOST_BRIDGE;
    this.spawnDirector = new DynamicEventSpawnDirector({
      config: options?.spawnConfig,
      rng: options?.rng,
      positionValidator: options?.positionValidator,
    });
    this.nowProvider = options?.nowProvider ?? (() => Date.now());
  }

  // ---------------------------------------------------------------------------
  // REGISTRATION & EXTENSION HOOKS
  // ---------------------------------------------------------------------------

  public registerEvent(definition: DynamicEventDefinition): boolean {
    if (this.disposed) return false;
    if (!isValidEventDefinition(definition)) return false;
    if (this.instancesById.has(definition.id)) return false;

    const instance = createEventRuntimeInstance(definition);
    const saved = this.persistedRecordsPool[definition.id];
    if (saved) {
      applyPersistedRecordToInstance(instance, saved);
    }

    this.instancesById.set(definition.id, instance);
    this.instanceList.push(instance);
    return true;
  }

  public registerEvents(definitions: readonly DynamicEventDefinition[]): number {
    let registered = 0;
    for (let i = 0; i < definitions.length; i++) {
      if (this.registerEvent(definitions[i])) {
        registered += 1;
      }
    }
    return registered;
  }

  public unregisterEvent(eventId: string): boolean {
    const inst = this.instancesById.get(eventId);
    if (!inst) return false;

    if (
      inst.state === DynamicEventState.Available ||
      inst.state === DynamicEventState.Active
    ) {
      this.cleanupInstanceToInactive(inst);
    }

    const persisted = extractPersistedRecordFromInstance(inst);
    if (persisted) {
      this.persistedRecordsPool[eventId] = persisted;
    }

    this.instancesById.delete(eventId);
    const idx = this.instanceList.indexOf(inst);
    if (idx >= 0) {
      this.instanceList.splice(idx, 1);
    }
    this.eventHandlers.delete(eventId);
    return true;
  }

  public registerCategoryHandler(
    category: DynamicEventCategory,
    handler: DynamicEventHandler,
  ): void {
    if (this.disposed) return;
    this.categoryHandlers.set(category, handler);
  }

  public unregisterCategoryHandler(category: DynamicEventCategory): void {
    this.categoryHandlers.delete(category);
  }

  public registerEventHandler(eventId: string, handler: DynamicEventHandler): void {
    if (this.disposed) return;
    this.eventHandlers.set(eventId, handler);
  }

  public unregisterEventHandler(eventId: string): void {
    this.eventHandlers.delete(eventId);
  }

  private resolveHandler = (
    definition: DynamicEventDefinition,
  ): DynamicEventHandler | undefined => {
    return this.eventHandlers.get(definition.id) ?? this.categoryHandlers.get(definition.category);
  };

  // ---------------------------------------------------------------------------
  // FRAME-DRIVEN GAME LOOP UPDATE
  // ---------------------------------------------------------------------------

  /**
   * Advances cooldowns, active/available lifecycles, and spawn direction using GameEngine's dt.
   * Immediately halts all progression when disposed or when GameState !== Playing.
   */
  public update(world: Readonly<DynamicEventWorldSnapshot>): void {
    if (this.disposed) return;
    if (world.gameState !== GameState.Playing) return;
    if (this.instanceList.length === 0) return;

    const safeDt = clamp(Number.isFinite(world.dt) ? world.dt : 0, 0, 0.05);
    if (safeDt <= 0) return;

    const playerValid = isGameplayStateEligibleForEvents(world);
    let availableCount = 0;
    let activeCount = 0;

    // Pass 1: Update cooldowns and count current live instances
    for (let i = 0; i < this.instanceList.length; i++) {
      const inst = this.instanceList[i];
      if (inst.state === DynamicEventState.Cooldown) {
        inst.stateElapsedSec += safeDt;
        inst.cooldownRemainingSec = Math.max(0, inst.cooldownRemainingSec - safeDt);
        if (inst.cooldownRemainingSec <= 0) {
          transitionEventInstance(inst, DynamicEventState.Inactive);
        }
      } else if (inst.state === DynamicEventState.Available) {
        availableCount += 1;
      } else if (inst.state === DynamicEventState.Active) {
        activeCount += 1;
      }
    }

    // Pass 2: Progress Active events (timeout, vehicle/abandon checks, handler ticks)
    for (let i = 0; i < this.instanceList.length; i++) {
      const inst = this.instanceList[i];
      if (inst.state !== DynamicEventState.Active) continue;

      inst.stateElapsedSec += safeDt;
      const def = inst.definition;

      if (def.activeDurationSec !== null && inst.stateElapsedSec >= def.activeDurationSec) {
        this.failEvent(inst.id, 'timeout');
        activeCount = Math.max(0, activeCount - 1);
        continue;
      }

      if (playerValid && def.requiresVehicle && !world.inVehicle) {
        this.failEvent(inst.id, 'player_ineligible');
        activeCount = Math.max(0, activeCount - 1);
        continue;
      }

      if (
        playerValid &&
        def.canAbandon &&
        typeof def.abandonRadius === 'number' &&
        def.abandonRadius > 0
      ) {
        const dSq = distSq2D(world.playerX, world.playerZ, def.position.x, def.position.z);
        if (dSq > def.abandonRadius * def.abandonRadius) {
          this.failEvent(inst.id, 'abandoned');
          activeCount = Math.max(0, activeCount - 1);
          continue;
        }
      }

      const handler = this.resolveHandler(def);
      if (handler?.onUpdateActive && playerValid) {
        handler.onUpdateActive(inst, world, this.createActionContext(inst));
        if (inst.state !== DynamicEventState.Active) {
          activeCount = Math.max(0, activeCount - 1);
        }
      }
    }

    // Pass 3: Progress Available events (expiration or proximity activation)
    for (let i = 0; i < this.instanceList.length; i++) {
      const inst = this.instanceList[i];
      if (inst.state !== DynamicEventState.Available) continue;

      inst.stateElapsedSec += safeDt;
      const def = inst.definition;

      if (inst.stateElapsedSec >= def.availableDurationSec) {
        this.expireEvent(inst.id);
        availableCount = Math.max(0, availableCount - 1);
        continue;
      }

      if (!playerValid) continue;

      const maxStayDist =
        (def.spawnConditions?.maxDistanceFromPlayer ??
          this.spawnDirector.config.defaultMaxDistance) * 1.45;
      const dSq = distSq2D(world.playerX, world.playerZ, def.position.x, def.position.z);
      if (dSq > maxStayDist * maxStayDist) {
        this.expireEvent(inst.id);
        availableCount = Math.max(0, availableCount - 1);
        continue;
      }

      const actRad = def.activationRadius;
      if (
        activeCount < this.spawnDirector.config.maxActiveEvents &&
        dSq <= actRad * actRad &&
        (!def.requiresVehicle || world.inVehicle)
      ) {
        const handler = this.resolveHandler(def);
        if (!handler?.canActivate || handler.canActivate(inst, world)) {
          if (this.activateEvent(inst.id, world)) {
            availableCount = Math.max(0, availableCount - 1);
            activeCount += 1;
          }
        }
      }
    }

    // Pass 4: Spawn Director check (only spawns when interval elapses and limits allow)
    const selected = this.spawnDirector.stepAndSelect({
      dt: safeDt,
      world,
      instances: this.instanceList,
      availableCount,
      activeCount,
      resolveHandler: this.resolveHandler,
    });
    if (selected) {
      this.makeEventAvailable(selected.id);
    }
  }

  // ---------------------------------------------------------------------------
  // EXPLICIT LIFECYCLE TRANSITIONS
  // ---------------------------------------------------------------------------

  public makeEventAvailable(eventId: string): boolean {
    if (this.disposed) return false;
    const inst = this.instancesById.get(eventId);
    if (!inst) return false;
    if (!inst.definition.repeatable && inst.completionCount > 0) return false;
    if (this.getCountByState(DynamicEventState.Available) >= this.spawnDirector.config.maxAvailableEvents) {
      return false;
    }

    const res = transitionEventInstance(inst, DynamicEventState.Available);
    if (!res.transitioned) return false;

    const handler = this.resolveHandler(inst.definition);
    handler?.onMakeAvailable?.(inst, this.createActionContext(inst));
    return true;
  }

  public activateEvent(
    eventId: string,
    world?: Readonly<DynamicEventWorldSnapshot>,
  ): boolean {
    if (this.disposed) return false;
    const inst = this.instancesById.get(eventId);
    if (!inst) return false;
    if (this.getCountByState(DynamicEventState.Active) >= this.spawnDirector.config.maxActiveEvents) {
      return false;
    }
    if (world && inst.definition.requiresVehicle && !world.inVehicle) {
      return false;
    }

    const res = transitionEventInstance(inst, DynamicEventState.Active);
    if (!res.transitioned) return false;

    const handler = this.resolveHandler(inst.definition);
    if (handler?.onActivate && world) {
      handler.onActivate(inst, world, this.createActionContext(inst));
    }
    return true;
  }

  public completeEvent(eventId: string, bonusMoney = 0): boolean {
    if (this.disposed) return false;
    const inst = this.instancesById.get(eventId);
    if (!inst) return false;

    const res = transitionEventInstance(inst, DynamicEventState.Completed);
    if (!res.transitioned) return false;

    inst.progress = 1;
    inst.completionCount += 1;
    inst.lastOutcome = 'completed';
    inst.lastCompletedAt = this.nowProvider();
    this.totalCompleted += 1;

    // Atomic double-reward guard
    if (canIssueEventReward(inst)) {
      inst.rewardIssued = true;
      const safeBonus = Number.isFinite(bonusMoney) && bonusMoney > 0 ? Math.round(bonusMoney) : 0;
      const totalReward = Math.max(0, Math.round(inst.definition.reward.money) + safeBonus);
      if (totalReward > 0) {
        this.hostBridge.grantReward(totalReward, inst.id, inst.definition.category);
      }
    }

    const handler = this.resolveHandler(inst.definition);
    handler?.onCleanup?.(inst, DynamicEventState.Completed, this.createActionContext(inst));

    // Repeatable events with cooldown enter Cooldown; non-repeatable settle to Inactive (blocked by completionCount)
    if (inst.definition.repeatable && inst.definition.cooldownSec > 0) {
      inst.cooldownRemainingSec = inst.definition.cooldownSec;
      transitionEventInstance(inst, DynamicEventState.Cooldown);
    } else {
      transitionEventInstance(inst, DynamicEventState.Inactive);
    }

    this.notifyPersistenceChanged();
    return true;
  }

  public failEvent(eventId: string, _reason: DynamicEventFailureReason): boolean {
    if (this.disposed) return false;
    const inst = this.instancesById.get(eventId);
    if (!inst) return false;

    const res = transitionEventInstance(inst, DynamicEventState.Failed);
    if (!res.transitioned) return false;

    inst.failureCount += 1;
    inst.lastOutcome = 'failed';

    const handler = this.resolveHandler(inst.definition);
    handler?.onCleanup?.(inst, DynamicEventState.Failed, this.createActionContext(inst));

    if (inst.definition.cooldownSec > 0) {
      inst.cooldownRemainingSec = inst.definition.cooldownSec;
      transitionEventInstance(inst, DynamicEventState.Cooldown);
    } else {
      transitionEventInstance(inst, DynamicEventState.Inactive);
    }

    this.notifyPersistenceChanged();
    return true;
  }

  public expireEvent(eventId: string): boolean {
    if (this.disposed) return false;
    const inst = this.instancesById.get(eventId);
    if (!inst) return false;

    const res = transitionEventInstance(inst, DynamicEventState.Expired);
    if (!res.transitioned) return false;

    inst.lastOutcome = 'expired';

    const handler = this.resolveHandler(inst.definition);
    handler?.onCleanup?.(inst, DynamicEventState.Expired, this.createActionContext(inst));

    // Expired uncompleted events clean up cleanly back to Inactive
    transitionEventInstance(inst, DynamicEventState.Inactive);
    return true;
  }

  /**
   * Safely cancels all active and available events without issuing rewards
   * (used on mission start, return to title, continue, or busted/wasted).
   */
  public cancelActiveEvents(includeAvailable = false): void {
    for (let i = 0; i < this.instanceList.length; i++) {
      const inst = this.instanceList[i];
      if (
        inst.state === DynamicEventState.Active ||
        (includeAvailable && inst.state === DynamicEventState.Available)
      ) {
        this.cleanupInstanceToInactive(inst);
      }
    }
  }

  private cleanupInstanceToInactive(inst: DynamicEventRuntimeInstance): void {
    const handler = this.resolveHandler(inst.definition);
    transitionEventInstance(inst, DynamicEventState.Inactive);
    handler?.onCleanup?.(inst, DynamicEventState.Inactive, this.createActionContext(inst));
  }

  private createActionContext(inst: DynamicEventRuntimeInstance): DynamicEventActionContext {
    return {
      setProgress: (progress01: number, objectiveText?: string | null) => {
        if (inst.state !== DynamicEventState.Active) return;
        inst.progress = clamp(Number.isFinite(progress01) ? progress01 : 0, 0, 1);
        if (objectiveText !== undefined) {
          inst.objectiveText = objectiveText;
        }
      },
      complete: (bonusMoney?: number) => this.completeEvent(inst.id, bonusMoney),
      fail: (reason: DynamicEventFailureReason) => this.failEvent(inst.id, reason),
      notify: (
        title: string,
        subtitle: string | undefined,
        accent: HudNotification['accent'],
      ) => {
        this.hostBridge.pushNotification(title, subtitle, accent);
      },
      playAudio: (cue: DynamicEventAudioCue) => {
        this.hostBridge.playAudio(cue);
      },
    };
  }

  // ---------------------------------------------------------------------------
  // PERSISTENCE & RESET
  // ---------------------------------------------------------------------------

  public loadPersistence(rawData: unknown): void {
    const sanitized = sanitizeDynamicEventsSaveData(rawData);
    this.persistedRecordsPool = { ...sanitized.records };
    this.totalCompleted = sanitized.totalCompleted;

    for (let i = 0; i < this.instanceList.length; i++) {
      const inst = this.instanceList[i];
      const rec = this.persistedRecordsPool[inst.id];
      if (rec) {
        applyPersistedRecordToInstance(inst, rec);
      } else {
        inst.completionCount = 0;
        inst.failureCount = 0;
        inst.lastOutcome = null;
        inst.lastCompletedAt = null;
        inst.cooldownRemainingSec = 0;
        inst.state = DynamicEventState.Inactive;
        inst.stateElapsedSec = 0;
      }
    }
  }

  public exportPersistence(): DynamicEventsSaveData {
    const records: Record<string, DynamicEventHistoryRecord> = {};
    let count = 0;

    // 1. Live registered instances take priority
    for (let i = 0; i < this.instanceList.length; i++) {
      if (count >= MAX_PERSISTED_EVENT_RECORDS) break;
      const inst = this.instanceList[i];
      const rec = extractPersistedRecordFromInstance(inst);
      if (rec) {
        records[inst.id] = rec;
        count += 1;
      }
    }

    // 2. Preserve history for unregistered/future event IDs within bounded cap
    for (const [id, rec] of Object.entries(this.persistedRecordsPool)) {
      if (count >= MAX_PERSISTED_EVENT_RECORDS) break;
      if (this.instancesById.has(id)) continue;
      records[id] = { ...rec };
      count += 1;
    }

    return {
      records,
      totalCompleted: this.totalCompleted,
    };
  }

  public resetForNewGame(): void {
    this.cancelActiveEvents(true);
    this.persistedRecordsPool = {};
    this.totalCompleted = 0;
    this.spawnDirector.resetTimer(0);

    for (let i = 0; i < this.instanceList.length; i++) {
      const inst = this.instanceList[i];
      inst.state = DynamicEventState.Inactive;
      inst.stateElapsedSec = 0;
      inst.cooldownRemainingSec = 0;
      inst.progress = 0;
      inst.objectiveText = null;
      inst.rewardIssued = false;
      inst.completionCount = 0;
      inst.failureCount = 0;
      inst.lastOutcome = null;
      inst.lastCompletedAt = null;
    }

    this.notifyPersistenceChanged();
  }

  private notifyPersistenceChanged(): void {
    if (this.hostBridge.onPersistenceChanged) {
      this.hostBridge.onPersistenceChanged(this.exportPersistence());
    }
  }

  // ---------------------------------------------------------------------------
  // READ-ONLY QUERIES & FUTURE HUD / MINIMAP PROJECTIONS
  // ---------------------------------------------------------------------------

  public getSpawnDirector(): DynamicEventSpawnDirector {
    return this.spawnDirector;
  }

  public getRegisteredEventCount(): number {
    return this.instanceList.length;
  }

  public getEventInstance(eventId: string): Readonly<DynamicEventRuntimeInstance> | undefined {
    return this.instancesById.get(eventId);
  }

  public getAllInstances(): readonly Readonly<DynamicEventRuntimeInstance>[] {
    return this.instanceList;
  }

  public getCountByState(state: DynamicEventState): number {
    let n = 0;
    for (let i = 0; i < this.instanceList.length; i++) {
      if (this.instanceList[i].state === state) n += 1;
    }
    return n;
  }

  public getActiveEvent(): Readonly<DynamicEventRuntimeInstance> | null {
    for (let i = 0; i < this.instanceList.length; i++) {
      if (this.instanceList[i].state === DynamicEventState.Active) {
        return this.instanceList[i];
      }
    }
    return null;
  }

  public getTotalCompletedCount(): number {
    return this.totalCompleted;
  }

  /**
   * Returns lightweight minimap marker descriptors for all currently Available or Active events.
   * Reuses internal buffer for zero garbage collection pressure.
   */
  public getMinimapMarkers(): readonly DynamicEventMinimapMarker[] {
    this.markerBuffer.length = 0;
    for (let i = 0; i < this.instanceList.length; i++) {
      const inst = this.instanceList[i];
      if (
        inst.state !== DynamicEventState.Available &&
        inst.state !== DynamicEventState.Active
      ) {
        continue;
      }
      this.markerBuffer.push({
        eventId: inst.id,
        category: inst.definition.category,
        state: inst.state,
        x: inst.definition.position.x,
        z: inst.definition.position.z,
        label: inst.definition.name,
        color: EVENT_CATEGORY_MARKER_COLORS[inst.definition.category],
        markerRole:
          inst.definition.category === DynamicEventCategory.StreetRace ? 'race_start' : 'event',
      });
    }
    return this.markerBuffer;
  }

  /**
   * Returns a clean HUD summary when a dynamic event is active, or null otherwise.
   */
  public getActiveHudSummary(): DynamicEventHudSummary | null {
    const active = this.getActiveEvent();
    if (!active) return null;
    const def = active.definition;
    const remainingSec =
      def.activeDurationSec !== null
        ? Math.max(0, Math.ceil(def.activeDurationSec - active.stateElapsedSec))
        : null;

    return {
      eventId: active.id,
      category: def.category,
      name: def.name,
      district: def.district,
      state: active.state,
      progress: active.progress,
      objectiveText: active.objectiveText,
      remainingSec,
    };
  }

  public isDisposed(): boolean {
    return this.disposed;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.cancelActiveEvents(true);
    this.disposed = true;
    this.instancesById.clear();
    this.instanceList.length = 0;
    this.categoryHandlers.clear();
    this.eventHandlers.clear();
    this.markerBuffer.length = 0;
    this.persistedRecordsPool = {};
  }
}

export { createDefaultDynamicEventsSaveData };
