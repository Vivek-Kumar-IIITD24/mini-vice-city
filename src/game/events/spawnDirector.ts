import { GameState } from '../types';
import { clamp, createSeededRng, distSq2D, getDistrictAt } from '../core/math';
import { clampWorldPlayablePosition } from '../world/worldCollision';
import { isEventEligibleByHistory } from './eventLifecycle';
import {
  DynamicEventDefinition,
  DynamicEventHandler,
  DynamicEventPositionValidator,
  DynamicEventRng,
  DynamicEventRuntimeInstance,
  DynamicEventState,
  DynamicEventWorldSnapshot,
} from './eventTypes';

export interface SpawnDirectorConfig {
  readonly spawnIntervalSec: number;
  readonly defaultMinDistance: number;
  readonly defaultMaxDistance: number;
  readonly minEventSeparation: number;
  readonly maxAvailableEvents: number;
  readonly maxActiveEvents: number;
  readonly districtMatchBonusWeight: number;
  readonly collisionClearanceRadius: number;
}

export const DEFAULT_SPAWN_DIRECTOR_CONFIG: SpawnDirectorConfig = {
  spawnIntervalSec: 18,
  defaultMinDistance: 28,
  defaultMaxDistance: 145,
  minEventSeparation: 32,
  maxAvailableEvents: 2,
  maxActiveEvents: 1,
  districtMatchBonusWeight: 2.5,
  collisionClearanceRadius: 1.5,
};

export interface SpawnDirectorOptions {
  config?: Partial<SpawnDirectorConfig>;
  rng?: DynamicEventRng;
  positionValidator?: DynamicEventPositionValidator;
}

/**
 * Checks whether the current gameplay state allows dynamic events to spawn or progress.
 */
export function isGameplayStateEligibleForEvents(
  world: Readonly<DynamicEventWorldSnapshot>,
): boolean {
  if (world.gameState !== GameState.Playing) return false;
  if (
    !Number.isFinite(world.playerX) ||
    !Number.isFinite(world.playerZ) ||
    !Number.isFinite(world.playerHeading) ||
    !Number.isFinite(world.playerHealth)
  ) {
    return false;
  }
  if (world.playerHealth <= 0) return false;
  return true;
}

function isTimeHourInRange(hour: number, start: number, end: number): boolean {
  const norm = ((hour % 24) + 24) % 24;
  const s = ((start % 24) + 24) % 24;
  const e = ((end % 24) + 24) % 24;
  if (s <= e) {
    return norm >= s && norm <= e;
  }
  // Wraps across midnight (e.g. 20:00 -> 05:00)
  return norm >= s || norm <= e;
}

/**
 * Validates that an event position is finite, inside its declared district boundary,
 * within playable island limits, and clear of world collision obstacles when a validator is provided.
 */
export function isEventPositionValid(
  definition: DynamicEventDefinition,
  clearanceRadius: number,
  positionValidator?: DynamicEventPositionValidator,
): boolean {
  const { x, z } = definition.position;
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false;

  if (getDistrictAt(x, z) !== definition.district) {
    return false;
  }

  const safeClearance = Math.max(0.5, clearanceRadius);
  const entityKind = definition.requiresVehicle ? 'vehicle' : 'player';
  const playable = clampWorldPlayablePosition(x, z, safeClearance, entityKind);
  if (playable.clamped) {
    return false;
  }

  if (positionValidator && !positionValidator(x, z, safeClearance, definition.requiresVehicle)) {
    return false;
  }

  return true;
}

/**
 * Intelligent, deterministic Spawn Director controlling when and where dynamic events become available.
 * Reuses internal candidate buffers to avoid per-frame allocations.
 */
export class DynamicEventSpawnDirector {
  public readonly config: SpawnDirectorConfig;

  private readonly rng: DynamicEventRng;
  private readonly positionValidator?: DynamicEventPositionValidator;
  private spawnTimerSec = 0;

  // Reusable selection buffers (zero per-frame allocations)
  private readonly candidateInstances: DynamicEventRuntimeInstance[] = [];
  private readonly candidateWeights: number[] = [];

  constructor(options?: SpawnDirectorOptions) {
    const merged = { ...DEFAULT_SPAWN_DIRECTOR_CONFIG, ...(options?.config ?? {}) };
    this.config = {
      spawnIntervalSec: Math.max(0.1, merged.spawnIntervalSec),
      defaultMinDistance: Math.max(0, merged.defaultMinDistance),
      defaultMaxDistance: Math.max(merged.defaultMinDistance + 1, merged.defaultMaxDistance),
      minEventSeparation: Math.max(0, merged.minEventSeparation),
      maxAvailableEvents: Math.max(0, Math.floor(merged.maxAvailableEvents)),
      maxActiveEvents: Math.max(0, Math.floor(merged.maxActiveEvents)),
      districtMatchBonusWeight: Math.max(1, merged.districtMatchBonusWeight),
      collisionClearanceRadius: Math.max(0.5, merged.collisionClearanceRadius),
    };
    this.rng = options?.rng ?? createSeededRng(0x27c3a91d);
    this.positionValidator = options?.positionValidator;
  }

  public resetTimer(initialElapsedSec = 0): void {
    this.spawnTimerSec = clamp(
      Number.isFinite(initialElapsedSec) ? initialElapsedSec : 0,
      0,
      this.config.spawnIntervalSec,
    );
  }

  public getSpawnTimerSec(): number {
    return this.spawnTimerSec;
  }

  /**
   * Evaluates whether a single registered event instance is eligible to spawn right now.
   */
  public isInstanceEligible(
    instance: Readonly<DynamicEventRuntimeInstance>,
    world: Readonly<DynamicEventWorldSnapshot>,
    occupiedInstances: readonly DynamicEventRuntimeInstance[],
    handler?: DynamicEventHandler,
  ): boolean {
    if (!isGameplayStateEligibleForEvents(world)) return false;
    if (!isEventEligibleByHistory(instance)) return false;

    const def = instance.definition;
    if (!isEventPositionValid(def, this.config.collisionClearanceRadius, this.positionValidator)) {
      return false;
    }

    const cond = def.spawnConditions;
    const minDist = cond?.minDistanceFromPlayer ?? this.config.defaultMinDistance;
    const maxDist = cond?.maxDistanceFromPlayer ?? this.config.defaultMaxDistance;
    if (minDist > maxDist) return false;

    const dSq = distSq2D(world.playerX, world.playerZ, def.position.x, def.position.z);
    if (dSq < minDist * minDist || dSq > maxDist * maxDist) {
      return false;
    }

    // Prevent multiple events spawning at nearly identical positions
    const minSepSq = this.config.minEventSeparation * this.config.minEventSeparation;
    for (let i = 0; i < occupiedInstances.length; i++) {
      const other = occupiedInstances[i];
      if (other.id === instance.id) continue;
      if (
        other.state !== DynamicEventState.Available &&
        other.state !== DynamicEventState.Active
      ) {
        continue;
      }
      const sepSq = distSq2D(
        def.position.x,
        def.position.z,
        other.definition.position.x,
        other.definition.position.z,
      );
      if (sepSq < minSepSq) {
        return false;
      }
    }

    // Gameplay & environmental spawn conditions
    if (cond) {
      if (cond.requireInVehicle && !world.inVehicle) return false;
      if (cond.forbidInVehicle && world.inVehicle) return false;
      if (typeof cond.minWantedStars === 'number' && world.wantedStars < cond.minWantedStars) {
        return false;
      }
      if (typeof cond.maxWantedStars === 'number' && world.wantedStars > cond.maxWantedStars) {
        return false;
      }
      if (cond.forbidDuringMission && world.hasActiveMission) return false;
      if (cond.forbidDuringStreetActivity && world.hasActiveStreetActivity) return false;
      if (cond.allowedWeather && !cond.allowedWeather.includes(world.weather)) {
        return false;
      }
      if (
        cond.timeRangeHours &&
        !isTimeHourInRange(world.timeHours, cond.timeRangeHours.start, cond.timeRangeHours.end)
      ) {
        return false;
      }
    }

    if (handler?.canSpawn && !handler.canSpawn(def, world, occupiedInstances)) {
      return false;
    }

    return true;
  }

  /**
   * Advances spawn cadence using frame delta time and selects at most one eligible event to spawn.
   * Performs an O(1) early exit when no events are registered, gameplay is paused, or caps are reached.
   */
  public stepAndSelect(params: {
    dt: number;
    world: Readonly<DynamicEventWorldSnapshot>;
    instances: readonly DynamicEventRuntimeInstance[];
    availableCount: number;
    activeCount: number;
    resolveHandler: (def: DynamicEventDefinition) => DynamicEventHandler | undefined;
  }): DynamicEventRuntimeInstance | null {
    const { dt, world, instances, availableCount, activeCount, resolveHandler } = params;
    if (instances.length === 0) return null;
    if (!isGameplayStateEligibleForEvents(world)) return null;
    if (availableCount >= this.config.maxAvailableEvents) return null;
    if (activeCount >= this.config.maxActiveEvents) return null;

    const safeDt = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.05);
    this.spawnTimerSec += safeDt;
    if (this.spawnTimerSec < this.config.spawnIntervalSec) {
      return null;
    }

    this.spawnTimerSec = 0;
    return this.selectCandidate(world, instances, resolveHandler);
  }

  /**
   * Deterministically selects one eligible event using district-aware weighting and the injected RNG.
   */
  public selectCandidate(
    world: Readonly<DynamicEventWorldSnapshot>,
    instances: readonly DynamicEventRuntimeInstance[],
    resolveHandler: (def: DynamicEventDefinition) => DynamicEventHandler | undefined,
  ): DynamicEventRuntimeInstance | null {
    this.candidateInstances.length = 0;
    this.candidateWeights.length = 0;

    let totalWeight = 0;
    for (let i = 0; i < instances.length; i++) {
      const inst = instances[i];
      const handler = resolveHandler(inst.definition);
      if (!this.isInstanceEligible(inst, world, instances, handler)) {
        continue;
      }
      const baseWeight = Math.max(0.01, inst.definition.spawnConditions?.weight ?? 1);
      const districtBoost =
        inst.definition.district === world.district ? this.config.districtMatchBonusWeight : 1;
      const weight = baseWeight * districtBoost;
      this.candidateInstances.push(inst);
      this.candidateWeights.push(weight);
      totalWeight += weight;
    }

    if (this.candidateInstances.length === 0 || totalWeight <= 0) {
      return null;
    }

    const rawRoll = this.rng();
    const clampedRoll = Number.isFinite(rawRoll) ? clamp(rawRoll, 0, 0.9999999) : 0;
    let cursor = clampedRoll * totalWeight;

    for (let i = 0; i < this.candidateInstances.length; i++) {
      cursor -= this.candidateWeights[i];
      if (cursor <= 0) {
        return this.candidateInstances[i];
      }
    }

    return this.candidateInstances[this.candidateInstances.length - 1];
  }
}
