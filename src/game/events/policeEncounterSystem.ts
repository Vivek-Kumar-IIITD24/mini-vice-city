import * as THREE from 'three';
import { GameState, MinimapBlip } from '../types';
import { dist2D } from '../core/math';
import { VEHICLE_CATALOG } from '../world/cityData';
import {
  COLLISION_MASK,
  ColliderCategory,
  ExternalVehicleFootprint,
  WorldCollisionRegistry,
  evaluateWorldGroundY,
  getVehicleCollisionExtents,
} from '../world/worldCollision';
import { PolicePursuitTelemetry, PoliceResponseMode } from '../police/policeSystem';
import { isEventEligibleByHistory } from './eventLifecycle';
import { DynamicEventManager } from './dynamicEventManager';
import {
  DynamicEventActionContext,
  DynamicEventCategory,
  DynamicEventDefinition,
  DynamicEventHandler,
  DynamicEventHudSummary,
  DynamicEventRuntimeInstance,
  DynamicEventState,
  DynamicEventWorldSnapshot,
  PoliceEncounterHudMeta,
  PoliceEncounterStyle,
} from './eventTypes';
import {
  POLICE_CHECKPOINT_STAY_MAX_SPEED_MS,
  POLICE_CHECKPOINT_STAY_RADIUS_M,
  POLICE_PATROL_TO_PURSUIT_UPGRADE_BONUS,
  ResolvedPoliceEncounterConfig,
  buildPoliceCheckpointLayout,
  doesPointOverlapPoliceCheckpoint,
  evaluateSuspiciousCheckPrompt,
  getPoliceEncounterConfig,
  getPoliceEncounterObjectiveText,
  stepRoutineInspection,
} from './policeEncounterData';
import {
  BuiltPoliceCheckpointScene,
  buildPoliceCheckpointScene,
  disposeSharedPoliceEncounterAssets,
  updatePoliceCheckpointVisuals,
} from './policeEncounterVisuals';
import { doesPointOverlapStreetRace } from './streetRaceData';
import { doesCivilianAssistanceOverlapPoint } from './civilianAssistanceData';

export interface PoliceEncounterSystemOptions {
  readonly contactShadowMap?: THREE.Texture;
  readonly worldCollision?: WorldCollisionRegistry;
  readonly headless?: boolean;
  readonly onReportInfraction: (heatDelta: number, minStars: number) => number;
  readonly onSetResponseMode: (mode: PoliceResponseMode) => void;
  readonly onResetResponseMode: () => void;
  readonly onEncounterBurst?: (x: number, y: number, z: number, colorHex: number) => void;
}

interface LivePoliceCheckpointEntry {
  readonly eventId: string;
  readonly def: DynamicEventDefinition;
  readonly config: ResolvedPoliceEncounterConfig;
  readonly stopX: number;
  readonly stopZ: number;
  readonly footprint: ExternalVehicleFootprint;
  readonly scene: BuiltPoliceCheckpointScene | null;
  active: boolean;
  inspectionElapsedSec: number;
  graceRemainingSec: number;
  holdingSteady: boolean;
  refusedStop: boolean;
}

interface LiveWantedEncounterEntry {
  readonly eventId: string;
  readonly def: DynamicEventDefinition;
  effectiveStyle: 'patrol_response' | 'pursuit';
  upgradedToPursuit: boolean;
  sawWantedStars: boolean;
  peakWantedStars: number;
}

export interface PoliceEncounterDebugState {
  readonly liveCheckpointIds: readonly string[];
  readonly activeWantedEncounterId: string | null;
  readonly activeWantedEffectiveStyle: 'patrol_response' | 'pursuit' | null;
  readonly upgradedToPursuit: boolean;
  readonly policeTelemetry: PolicePursuitTelemetry;
  readonly checkpointFootprintCount: number;
}

const DEFAULT_TELEMETRY: PolicePursuitTelemetry = {
  activeUnitCount: 0,
  maxUnitCount: 4,
  wantedStars: 0,
  escaping: false,
  escapeRatio: 0,
  nearestUnitDistance: Infinity,
  responseMode: 'standard',
};

const STRUCTURAL_LOS_BLOCKERS: readonly ColliderCategory[] = [
  'building',
  'container',
  'harbour_cargo',
  'harbour_machinery',
  'coastal_structure',
  'seawall',
];

/**
 * Modular Phase 2G-3E Police Encounter gameplay system.
 * Coordinates three styles under DynamicEventManager while keeping PoliceSystem authoritative
 * for wanted stars, patrol units, pursuit AI, sirens, escape timers, and bust mechanics.
 */
export class PoliceEncounterSystem {
  public readonly root = new THREE.Group();

  private readonly contactShadowMap?: THREE.Texture;
  private readonly worldCollision?: WorldCollisionRegistry;
  private readonly headless: boolean;
  private readonly onReportInfraction: (heatDelta: number, minStars: number) => number;
  private readonly onSetResponseMode: (mode: PoliceResponseMode) => void;
  private readonly onResetResponseMode: () => void;
  private readonly onEncounterBurst?: (x: number, y: number, z: number, colorHex: number) => void;

  private readonly checkpoints = new Map<string, LivePoliceCheckpointEntry>();
  private activeWantedEncounter: LiveWantedEncounterEntry | null = null;
  private policeTelemetry: PolicePursuitTelemetry = DEFAULT_TELEMETRY;
  private escapedStarsThisFrame = 0;

  constructor(options: PoliceEncounterSystemOptions) {
    this.contactShadowMap = options.contactShadowMap;
    this.worldCollision = options.worldCollision;
    this.headless = options.headless ?? false;
    this.onReportInfraction = options.onReportInfraction;
    this.onSetResponseMode = options.onSetResponseMode;
    this.onResetResponseMode = options.onResetResponseMode;
    this.onEncounterBurst = options.onEncounterBurst;
  }

  /**
   * Feeds read-only per-frame telemetry from the authoritative PoliceSystem right after
   * `PoliceSystem.update()` and before `syncWantedResponse()` / `DynamicEventManager.update()`.
   */
  public setFramePoliceState(
    telemetry: PolicePursuitTelemetry,
    escapedStarsThisFrame: number,
  ): void {
    this.policeTelemetry = telemetry;
    this.escapedStarsThisFrame = Math.max(0, Math.floor(escapedStarsThisFrame));
  }

  /**
   * Coordinates wanted-driven `patrol_response` and `pursuit` encounters with DynamicEventManager:
   * - Expires unaccepted 0-star routine checks once wanted stars appear (zero penalty).
   * - Upgrades an active `patrol_response` in-place to high-intensity `pursuit` at 3+ stars while driving.
   * - Activates a single wanted-driven encounter when no dynamic event is active and PoliceSystem units are live.
   * Never replaces an unrelated active event (e.g. street race, road incident, civilian assistance).
   */
  public syncWantedResponse(
    manager: DynamicEventManager,
    world: Readonly<DynamicEventWorldSnapshot>,
  ): void {
    if (
      world.gameState !== GameState.Playing ||
      world.hasActiveMission ||
      world.hasActiveStreetActivity
    ) {
      return;
    }

    if (world.wantedStars <= 0) {
      return;
    }

    // Routine checks require 0 wanted stars; cleanly expire any merely-available checkpoints
    const allInstances = manager.getAllInstances();
    for (let i = 0; i < allInstances.length; i++) {
      const inst = allInstances[i];
      if (
        inst.state === DynamicEventState.Available &&
        inst.definition.category === DynamicEventCategory.PoliceEncounter
      ) {
        const cfg = getPoliceEncounterConfig(inst.definition);
        if (cfg.encounterStyle === 'suspicious_activity') {
          manager.expireEvent(inst.id);
        }
      }
    }

    const activeEvent = manager.getActiveEvent();

    // Never replace or disturb any already-active dynamic event
    // (Note: patrol_response -> pursuit escalation is performed in-place inside stepActiveWantedEncounter via ctx)
    if (activeEvent !== null) {
      return;
    }

    // Patrol/Pursuit encounters reuse live PoliceSystem units — wait until at least 1 unit is deployed
    if (this.policeTelemetry.activeUnitCount <= 0) {
      return;
    }

    const desiredStyle: 'patrol_response' | 'pursuit' =
      world.wantedStars >= 3 && world.inVehicle ? 'pursuit' : 'patrol_response';

    const candidate = this.selectEligibleWantedEncounter(allInstances, desiredStyle, world);
    if (!candidate) {
      return;
    }

    if (candidate.state === DynamicEventState.Inactive) {
      let staged = manager.makeEventAvailable(candidate.id);
      if (!staged) {
        // Free a single unaccepted Available slot (farthest from player) so wanted dispatch can activate cleanly
        let farthestAvail: DynamicEventRuntimeInstance | null = null;
        let farthestDistSq = -1;
        for (let i = 0; i < allInstances.length; i++) {
          const other = allInstances[i];
          if (other.state !== DynamicEventState.Available || other.id === candidate.id) continue;
          const dx = other.definition.position.x - world.playerX;
          const dz = other.definition.position.z - world.playerZ;
          const dSq = dx * dx + dz * dz;
          if (dSq > farthestDistSq) {
            farthestDistSq = dSq;
            farthestAvail = other;
          }
        }
        if (farthestAvail) {
          manager.expireEvent(farthestAvail.id);
          staged = manager.makeEventAvailable(candidate.id);
        }
      }
      if (!staged) return;
    }
    if (candidate.state === DynamicEventState.Available) {
      manager.activateEvent(candidate.id, world);
    }
  }

  private selectEligibleWantedEncounter(
    instances: readonly DynamicEventRuntimeInstance[],
    style: 'patrol_response' | 'pursuit',
    world: Readonly<DynamicEventWorldSnapshot>,
  ): DynamicEventRuntimeInstance | null {
    let districtMatch: DynamicEventRuntimeInstance | null = null;
    let fallbackNearest: DynamicEventRuntimeInstance | null = null;
    let fallbackDistSq = Infinity;

    for (let i = 0; i < instances.length; i++) {
      const inst = instances[i];
      if (inst.definition.category !== DynamicEventCategory.PoliceEncounter) continue;
      const cfg = getPoliceEncounterConfig(inst.definition);
      if (cfg.encounterStyle !== style) continue;
      if (
        inst.state !== DynamicEventState.Inactive &&
        inst.state !== DynamicEventState.Available
      ) {
        continue;
      }
      if (inst.state === DynamicEventState.Inactive && !isEventEligibleByHistory(inst)) {
        continue;
      }
      if (world.wantedStars < cfg.triggerWantedStars || world.wantedStars > cfg.maxWantedStars) {
        continue;
      }
      if (style === 'pursuit' && !world.inVehicle) {
        continue;
      }

      if (inst.definition.district === world.district) {
        districtMatch = inst;
        break;
      }

      const dx = inst.definition.position.x - world.playerX;
      const dz = inst.definition.position.z - world.playerZ;
      const dSq = dx * dx + dz * dz;
      if (dSq < fallbackDistSq) {
        fallbackDistSq = dSq;
        fallbackNearest = inst;
      }
    }

    return districtMatch ?? fallbackNearest;
  }

  public createHandler(): DynamicEventHandler {
    return {
      canSpawn: (def, world, occupiedInstances) => {
        const cfg = getPoliceEncounterConfig(def);

        // Wanted-driven patrol/pursuit encounters require active PoliceSystem units and matching stars
        if (cfg.encounterStyle === 'patrol_response' || cfg.encounterStyle === 'pursuit') {
          if (this.policeTelemetry.activeUnitCount <= 0) return false;
          if (
            world.wantedStars < cfg.triggerWantedStars ||
            world.wantedStars > cfg.maxWantedStars
          ) {
            return false;
          }
          if (cfg.encounterStyle === 'pursuit' && !world.inVehicle) {
            return false;
          }
          // Do not stage patrol and pursuit simultaneously for the same wanted episode
          if (occupiedInstances) {
            for (let i = 0; i < occupiedInstances.length; i++) {
              const other = occupiedInstances[i];
              if (other.id === def.id) continue;
              if (
                other.state !== DynamicEventState.Available &&
                other.state !== DynamicEventState.Active
              ) {
                continue;
              }
              if (other.definition.category === DynamicEventCategory.PoliceEncounter) {
                const otherCfg = getPoliceEncounterConfig(other.definition);
                if (
                  otherCfg.encounterStyle === 'patrol_response' ||
                  otherCfg.encounterStyle === 'pursuit'
                ) {
                  return false;
                }
              }
            }
          }
          return true;
        }

        // Suspicious-activity routine check: strictly 0 wanted stars & non-overlapping with other staged events
        if (world.wantedStars > 0) return false;
        if (!occupiedInstances) return true;

        for (let i = 0; i < occupiedInstances.length; i++) {
          const other = occupiedInstances[i];
          if (other.id === def.id) continue;
          if (
            other.state !== DynamicEventState.Available &&
            other.state !== DynamicEventState.Active
          ) {
            continue;
          }
          if (other.definition.category === DynamicEventCategory.StreetRace) {
            if (
              doesPointOverlapStreetRace(
                other.definition,
                def.position.x,
                def.position.z,
                28,
              )
            ) {
              return false;
            }
          } else if (other.definition.category === DynamicEventCategory.CivilianAssistance) {
            if (
              doesCivilianAssistanceOverlapPoint(
                other.definition,
                def.position.x,
                def.position.z,
                24,
              )
            ) {
              return false;
            }
          } else if (other.definition.category === DynamicEventCategory.RoadIncident) {
            if (
              doesPointOverlapPoliceCheckpoint(
                def,
                other.definition.position.x,
                other.definition.position.z,
                24,
              )
            ) {
              return false;
            }
          } else if (other.definition.category === DynamicEventCategory.PoliceEncounter) {
            const otherCfg = getPoliceEncounterConfig(other.definition);
            if (otherCfg.encounterStyle === 'suspicious_activity') {
              // Avoid crowding two simultaneous checkpoints
              if (
                doesPointOverlapPoliceCheckpoint(
                  def,
                  other.definition.position.x,
                  other.definition.position.z,
                  26,
                )
              ) {
                return false;
              }
            }
          }
        }
        return true;
      },

      canActivate: (inst, world) => {
        const cfg = getPoliceEncounterConfig(inst.definition);
        if (cfg.encounterStyle === 'suspicious_activity') {
          if (world.wantedStars > 0) return false;
          const entry = this.checkpoints.get(inst.id);
          const layout = entry ? null : buildPoliceCheckpointLayout(inst.definition);
          const stopX = entry ? entry.stopX : layout!.stopPos.x;
          const stopZ = entry ? entry.stopZ : layout!.stopPos.z;
          const dist = dist2D(world.playerX, world.playerZ, stopX, stopZ);
          const los = this.checkLineOfSight(world.playerX, world.playerZ, stopX, stopZ);
          const evalRes = evaluateSuspiciousCheckPrompt({
            distanceToStop: dist,
            interactionDistance: cfg.interactionDistance,
            acceptMaxSpeedMs: cfg.acceptMaxSpeedMs,
            inVehicle: world.inVehicle,
            vehicleSpeedMs: world.vehicleSpeedMs,
            wantedStars: world.wantedStars,
            hasLineOfSight: los,
            hasActiveMission: world.hasActiveMission,
            hasActiveStreetActivity: world.hasActiveStreetActivity,
          });
          // Require explicit [E] interaction while stopped in vehicle — never auto-accept on pass-by
          return evalRes.canAccept && world.actionJustPressed;
        }

        // Patrol response & High-intensity pursuit activate automatically from wanted state (no [E] needed)
        if (this.policeTelemetry.activeUnitCount <= 0) return false;
        if (
          world.wantedStars < cfg.triggerWantedStars ||
          world.wantedStars > cfg.maxWantedStars
        ) {
          return false;
        }
        if (cfg.encounterStyle === 'pursuit' && !world.inVehicle) {
          return false;
        }
        return true;
      },

      onMakeAvailable: (inst, ctx) => {
        const cfg = getPoliceEncounterConfig(inst.definition);
        if (cfg.encounterStyle === 'suspicious_activity') {
          this.ensureCheckpointEntry(inst.definition);
          ctx.playAudio('police_checkpoint_discover');
          ctx.notify(
            'VCPD ROUTINE CHECK',
            `${cfg.checkpointLabel} — Pull over & press [E] to cooperate`,
            'cyan',
          );
        }
      },

      onActivate: (inst, world, ctx) => {
        const cfg = getPoliceEncounterConfig(inst.definition);
        if (cfg.encounterStyle === 'suspicious_activity') {
          const entry = this.ensureCheckpointEntry(inst.definition);
          entry.active = true;
          entry.inspectionElapsedSec = 0;
          entry.graceRemainingSec = cfg.gracePeriodSec;
          entry.holdingSteady = true;
          entry.refusedStop = false;

          const objective = getPoliceEncounterObjectiveText({
            style: 'suspicious_activity',
            escaping: false,
            holdingSteady: true,
            inspectionRemainingSec: cfg.inspectionDurationSec,
          });
          ctx.setProgress(0, objective);
          ctx.playAudio('police_checkpoint_accept');
          ctx.notify(
            'VEHICLE INSPECTION IN PROGRESS',
            'Remain stopped inside the pull-over zone',
            'cyan',
          );
          return;
        }

        const effectiveStyle: 'patrol_response' | 'pursuit' =
          cfg.encounterStyle === 'pursuit' ? 'pursuit' : 'patrol_response';
        this.activeWantedEncounter = {
          eventId: inst.id,
          def: inst.definition,
          effectiveStyle,
          upgradedToPursuit: false,
          sawWantedStars: world.wantedStars > 0,
          peakWantedStars: world.wantedStars,
        };

        if (effectiveStyle === 'pursuit') {
          this.onSetResponseMode('high_intensity');
          const objective = getPoliceEncounterObjectiveText({
            style: 'pursuit',
            escaping: this.policeTelemetry.escaping,
          });
          ctx.setProgress(this.policeTelemetry.escapeRatio, objective);
          ctx.playAudio('police_pursuit_escalate');
          ctx.notify(
            'VCPD EMERGENCY RESPONSE',
            'High-intensity pursuit — Evade all patrols',
            'rose',
          );
        } else {
          this.onResetResponseMode();
          const objective = getPoliceEncounterObjectiveText({
            style: 'patrol_response',
            escaping: this.policeTelemetry.escaping,
          });
          ctx.setProgress(this.policeTelemetry.escapeRatio, objective);
          ctx.playAudio('police_dispatch');
          ctx.notify(
            'VCPD DISPATCH',
            'Patrol units responding to your location',
            'rose',
          );
        }
      },

      onUpdateActive: (inst, world, ctx) => {
        const cfg = getPoliceEncounterConfig(inst.definition);
        if (cfg.encounterStyle === 'suspicious_activity') {
          this.stepActiveRoutineCheck(inst, world, ctx);
          return;
        }
        this.stepActiveWantedEncounter(inst, world, ctx);
      },

      onCleanup: (inst, terminalState, ctx) => {
        const cfg = getPoliceEncounterConfig(inst.definition);
        if (cfg.encounterStyle === 'suspicious_activity') {
          const entry = this.checkpoints.get(inst.id);
          const refused = Boolean(entry?.refusedStop);
          this.removeCheckpointEntry(inst.id);

          if (terminalState === DynamicEventState.Failed && refused) {
            ctx.playAudio('police_checkpoint_refused');
            ctx.notify(
              'VCPD STOP REFUSED',
              'Fleeing an active inspection alerted nearby VCPD units',
              'rose',
            );
          } else if (terminalState === DynamicEventState.Failed) {
            ctx.playAudio('event_fail');
          }
          // NEVER call clearWanted() during event cleanup
          return;
        }

        if (this.activeWantedEncounter?.eventId === inst.id) {
          this.activeWantedEncounter = null;
        }
        // Always reset temporary dynamic response mode on every exit path
        this.onResetResponseMode();
        // NEVER call clearWanted() here — PoliceSystem owns wanted state
      },
    };
  }

  private stepActiveRoutineCheck(
    inst: Readonly<DynamicEventRuntimeInstance>,
    world: Readonly<DynamicEventWorldSnapshot>,
    ctx: DynamicEventActionContext,
  ): void {
    const entry = this.checkpoints.get(inst.id);
    if (!entry) {
      ctx.fail('objective_failed');
      return;
    }

    // If wanted stars appeared externally while inspecting, end inspection without double infraction
    if (world.wantedStars > 0) {
      entry.refusedStop = false;
      ctx.fail('player_ineligible');
      return;
    }

    const res = stepRoutineInspection({
      playerX: world.playerX,
      playerZ: world.playerZ,
      stopX: entry.stopX,
      stopZ: entry.stopZ,
      inVehicle: world.inVehicle,
      vehicleSpeedMs: world.vehicleSpeedMs,
      elapsedSec: entry.inspectionElapsedSec,
      durationSec: entry.config.inspectionDurationSec,
      graceRemainingSec: entry.graceRemainingSec,
      gracePeriodSec: entry.config.gracePeriodSec,
      stayRadiusM: POLICE_CHECKPOINT_STAY_RADIUS_M,
      stayMaxSpeedMs: POLICE_CHECKPOINT_STAY_MAX_SPEED_MS,
      dt: world.dt,
    });

    entry.inspectionElapsedSec = res.elapsedSec;
    entry.graceRemainingSec = res.graceRemainingSec;
    entry.holdingSteady = res.holdingSteady;

    if (res.abandoned) {
      entry.refusedStop = true;
      // Only abandoning an ALREADY ACCEPTED inspection reports an infraction to PoliceSystem
      this.onReportInfraction(
        entry.config.refusalHeatDelta,
        entry.config.refusalMinStars,
      );
      ctx.fail('abandoned');
      return;
    }

    const objective = getPoliceEncounterObjectiveText({
      style: 'suspicious_activity',
      escaping: false,
      holdingSteady: res.holdingSteady,
      inspectionRemainingSec: res.remainingSec,
      graceRemainingSec: res.graceRemainingSec,
    });
    ctx.setProgress(res.progress01, objective);

    if (res.completed) {
      if (this.onEncounterBurst) {
        const y = evaluateWorldGroundY(entry.stopX, entry.stopZ) + 1.4;
        this.onEncounterBurst(entry.stopX, y, entry.stopZ, 0x38bdf8);
      }
      ctx.playAudio('police_checkpoint_clear');
      ctx.notify(
        'VCPD CHECK CLEARED',
        `All clear — Cooperation bonus (+$${inst.definition.reward.money})`,
        'emerald',
      );
      ctx.complete(0);
    }
  }

  private stepActiveWantedEncounter(
    inst: Readonly<DynamicEventRuntimeInstance>,
    world: Readonly<DynamicEventWorldSnapshot>,
    ctx: DynamicEventActionContext,
  ): void {
    const entry = this.activeWantedEncounter;
    if (!entry || entry.eventId !== inst.id) {
      ctx.fail('objective_failed');
      return;
    }

    if (world.wantedStars > 0) {
      entry.sawWantedStars = true;
      entry.peakWantedStars = Math.max(entry.peakWantedStars, world.wantedStars);
    }

    // Complete once authoritative PoliceSystem clears wanted stars via genuine escape
    if (world.wantedStars === 0) {
      if (this.escapedStarsThisFrame > 0 && entry.sawWantedStars) {
        const isPursuit = entry.effectiveStyle === 'pursuit';
        const bonusMoney = entry.upgradedToPursuit
          ? POLICE_PATROL_TO_PURSUIT_UPGRADE_BONUS
          : 0;
        const totalEventBonus = inst.definition.reward.money + bonusMoney;

        if (this.onEncounterBurst) {
          const y = evaluateWorldGroundY(world.playerX, world.playerZ) + 1.6;
          this.onEncounterBurst(world.playerX, y, world.playerZ, 0x34d399);
        }
        ctx.playAudio('police_evaded');
        ctx.notify(
          isPursuit
            ? 'PURSUIT LOST — VCPD UNABLE TO REACQUIRE'
            : 'VCPD RESPONSE EVADED',
          isPursuit
            ? `High-intensity evasion bonus (+$${totalEventBonus})`
            : `Dispatch evasion bonus (+$${totalEventBonus})`,
          'emerald',
        );
        ctx.complete(bonusMoney);
      } else {
        ctx.fail('player_ineligible');
      }
      return;
    }

    // Upgrade an active patrol_response in-place to high-intensity pursuit when stars reach 3+ while driving
    if (
      entry.effectiveStyle === 'patrol_response' &&
      world.wantedStars >= 3 &&
      world.inVehicle
    ) {
      entry.effectiveStyle = 'pursuit';
      entry.upgradedToPursuit = true;
      this.onSetResponseMode('high_intensity');
      const escalatedObjective = getPoliceEncounterObjectiveText({
        style: 'pursuit',
        escaping: this.policeTelemetry.escaping,
      });
      ctx.setProgress(this.policeTelemetry.escapeRatio, escalatedObjective);
      ctx.playAudio('police_pursuit_escalate');
      ctx.notify(
        'VCPD EMERGENCY RESPONSE',
        'High-intensity pursuit — Evade all patrols',
        'rose',
      );
      return;
    }

    // Keep temporary response mode strictly aligned with effective style
    if (entry.effectiveStyle === 'pursuit') {
      this.onSetResponseMode('high_intensity');
    } else {
      this.onResetResponseMode();
    }

    const objective = getPoliceEncounterObjectiveText({
      style: entry.effectiveStyle,
      escaping: this.policeTelemetry.escaping,
    });
    ctx.setProgress(this.policeTelemetry.escapeRatio, objective);
  }

  private ensureCheckpointEntry(def: DynamicEventDefinition): LivePoliceCheckpointEntry {
    const existing = this.checkpoints.get(def.id);
    if (existing) return existing;

    const config = getPoliceEncounterConfig(def);
    const layout = buildPoliceCheckpointLayout(def);
    const ext = getVehicleCollisionExtents(VEHICLE_CATALOG.vcpd_interceptor);

    const footprint: ExternalVehicleFootprint = {
      id: `police_check_${def.id}`,
      x: layout.cruiserPos.x,
      z: layout.cruiserPos.z,
      heading: layout.cruiserHeading,
      halfW: ext.halfW,
      halfD: ext.halfD,
      speed: 0,
    };

    let scene: BuiltPoliceCheckpointScene | null = null;
    if (!this.headless && this.contactShadowMap) {
      scene = buildPoliceCheckpointScene(def, this.contactShadowMap);
      this.root.add(scene.root);
    }

    const entry: LivePoliceCheckpointEntry = {
      eventId: def.id,
      def,
      config,
      stopX: layout.stopPos.x,
      stopZ: layout.stopPos.z,
      footprint,
      scene,
      active: false,
      inspectionElapsedSec: 0,
      graceRemainingSec: config.gracePeriodSec,
      holdingSteady: true,
      refusedStop: false,
    };
    this.checkpoints.set(def.id, entry);
    return entry;
  }

  private removeCheckpointEntry(eventId: string): void {
    const entry = this.checkpoints.get(eventId);
    if (!entry) return;
    if (entry.scene) {
      this.root.remove(entry.scene.root);
      entry.scene.dispose();
    }
    this.checkpoints.delete(eventId);
  }

  public getVehicleFootprints(): ExternalVehicleFootprint[] {
    const out: ExternalVehicleFootprint[] = [];
    for (const entry of this.checkpoints.values()) {
      out.push(entry.footprint);
    }
    return out;
  }

  public getContextualPrompt(params: {
    availableInstances: readonly DynamicEventRuntimeInstance[];
    activeEvent: Readonly<DynamicEventRuntimeInstance> | null;
    playerX: number;
    playerZ: number;
    inVehicle: boolean;
    vehicleSpeedMs: number;
    wantedStars: number;
    hasActiveMission: boolean;
    hasActiveStreetActivity: boolean;
  }): string | null {
    if (params.activeEvent !== null) return null;
    if (params.wantedStars > 0 || params.hasActiveMission || params.hasActiveStreetActivity) {
      return null;
    }

    let bestPrompt: string | null = null;
    let bestDist = Infinity;

    for (let i = 0; i < params.availableInstances.length; i++) {
      const inst = params.availableInstances[i];
      if (
        inst.state !== DynamicEventState.Available ||
        inst.definition.category !== DynamicEventCategory.PoliceEncounter
      ) {
        continue;
      }
      const cfg = getPoliceEncounterConfig(inst.definition);
      if (cfg.encounterStyle !== 'suspicious_activity') continue;

      const entry = this.checkpoints.get(inst.id);
      const stopX = entry ? entry.stopX : buildPoliceCheckpointLayout(inst.definition).stopPos.x;
      const stopZ = entry ? entry.stopZ : buildPoliceCheckpointLayout(inst.definition).stopPos.z;
      const dist = dist2D(params.playerX, params.playerZ, stopX, stopZ);
      if (dist >= bestDist) continue;

      const los = this.checkLineOfSight(params.playerX, params.playerZ, stopX, stopZ);
      const evalRes = evaluateSuspiciousCheckPrompt({
        distanceToStop: dist,
        interactionDistance: cfg.interactionDistance,
        acceptMaxSpeedMs: cfg.acceptMaxSpeedMs,
        inVehicle: params.inVehicle,
        vehicleSpeedMs: params.vehicleSpeedMs,
        wantedStars: params.wantedStars,
        hasLineOfSight: los,
        hasActiveMission: params.hasActiveMission,
        hasActiveStreetActivity: params.hasActiveStreetActivity,
      });
      if (evalRes.prompt) {
        bestDist = dist;
        bestPrompt = evalRes.prompt;
      }
    }

    return bestPrompt;
  }

  /**
   * Minimap marker projection:
   * - `suspicious_activity`: renders a dedicated edge-clamped `'police_checkpoint'` marker.
   * - `patrol_response` / `pursuit`: returns `[]` so existing real-time red `PoliceSystem`
   *   vehicle blips remain authoritative without duplicate or misleading fixed markers.
   */
  public getMinimapBlipsForEvent(
    inst: Readonly<DynamicEventRuntimeInstance>,
  ): MinimapBlip[] {
    if (inst.definition.category !== DynamicEventCategory.PoliceEncounter) {
      return [];
    }
    const cfg = getPoliceEncounterConfig(inst.definition);
    if (cfg.encounterStyle !== 'suspicious_activity') {
      return [];
    }
    const entry = this.checkpoints.get(inst.id);
    const stopX = entry ? entry.stopX : buildPoliceCheckpointLayout(inst.definition).stopPos.x;
    const stopZ = entry ? entry.stopZ : buildPoliceCheckpointLayout(inst.definition).stopPos.z;
    return [
      {
        x: stopX,
        z: stopZ,
        kind: 'event',
        color: '#3b82f6',
        label: cfg.checkpointLabel,
        eventCategory: DynamicEventCategory.PoliceEncounter,
        markerRole: 'police_checkpoint',
      },
    ];
  }

  public enrichHudSummary(
    summary: DynamicEventHudSummary | null,
  ): DynamicEventHudSummary | null {
    if (!summary || summary.category !== DynamicEventCategory.PoliceEncounter) {
      return summary;
    }

    const checkpoint = this.checkpoints.get(summary.eventId);
    if (checkpoint) {
      const duration = Math.max(0.5, checkpoint.config.inspectionDurationSec);
      const progress01 = Math.max(
        0,
        Math.min(1, checkpoint.inspectionElapsedSec / duration),
      );
      const remainingSec = Math.max(0, duration - checkpoint.inspectionElapsedSec);
      const meta: PoliceEncounterHudMeta = {
        style: 'suspicious_activity',
        stage: 'inspecting',
        wantedStars: this.policeTelemetry.wantedStars,
        activePoliceUnits: this.policeTelemetry.activeUnitCount,
        maxPoliceUnits: this.policeTelemetry.maxUnitCount,
        escaping: false,
        escapeRatio: 0,
        inspectionProgress01: progress01,
        inspectionRemainingSec: Math.round(remainingSec * 10) / 10,
        graceRemainingSec: checkpoint.holdingSteady
          ? null
          : Math.max(0, Math.ceil(checkpoint.graceRemainingSec)),
        checkpointLabel: checkpoint.config.checkpointLabel,
        upgradedToPursuit: false,
      };
      return {
        ...summary,
        policeEncounter: meta,
      };
    }

    const wanted = this.activeWantedEncounter;
    if (wanted && wanted.eventId === summary.eventId) {
      const isPursuit = wanted.effectiveStyle === 'pursuit';
      const meta: PoliceEncounterHudMeta = {
        style: wanted.effectiveStyle,
        stage: isPursuit ? 'high_intensity' : 'patrol_response',
        wantedStars: this.policeTelemetry.wantedStars,
        activePoliceUnits: this.policeTelemetry.activeUnitCount,
        maxPoliceUnits: this.policeTelemetry.maxUnitCount,
        escaping: this.policeTelemetry.escaping,
        escapeRatio: this.policeTelemetry.escapeRatio,
        inspectionProgress01: null,
        inspectionRemainingSec: null,
        graceRemainingSec: null,
        checkpointLabel: null,
        upgradedToPursuit: wanted.upgradedToPursuit,
      };
      return {
        ...summary,
        name: wanted.upgradedToPursuit ? 'VCPD High-Intensity Pursuit' : summary.name,
        policeEncounter: meta,
      };
    }

    return summary;
  }

  public updateVisuals(dt: number, nightFactor: number): void {
    const safeDt = Math.min(Math.max(dt, 0), 0.05);
    for (const entry of this.checkpoints.values()) {
      if (!entry.scene) continue;
      const progress01 =
        entry.config.inspectionDurationSec > 0
          ? entry.inspectionElapsedSec / entry.config.inspectionDurationSec
          : 0;
      updatePoliceCheckpointVisuals(
        entry.scene,
        safeDt,
        nightFactor,
        entry.active,
        progress01,
      );
    }
  }

  public getLiveCheckpointCount(): number {
    return this.checkpoints.size;
  }

  public getDebugState(): PoliceEncounterDebugState {
    return {
      liveCheckpointIds: Array.from(this.checkpoints.keys()),
      activeWantedEncounterId: this.activeWantedEncounter?.eventId ?? null,
      activeWantedEffectiveStyle: this.activeWantedEncounter?.effectiveStyle ?? null,
      upgradedToPursuit: this.activeWantedEncounter?.upgradedToPursuit ?? false,
      policeTelemetry: this.policeTelemetry,
      checkpointFootprintCount: this.checkpoints.size,
    };
  }

  public clearAll(): void {
    for (const id of Array.from(this.checkpoints.keys())) {
      this.removeCheckpointEntry(id);
    }
    this.activeWantedEncounter = null;
    this.onResetResponseMode();
  }

  public dispose(): void {
    this.clearAll();
  }

  private checkLineOfSight(ax: number, az: number, bx: number, bz: number): boolean {
    if (!this.worldCollision) return true;
    return this.worldCollision.hasLineOfSight(
      ax,
      az,
      bx,
      bz,
      COLLISION_MASK.ALL,
      STRUCTURAL_LOS_BLOCKERS,
    );
  }
}

export { disposeSharedPoliceEncounterAssets };
