import * as THREE from 'three';
import {
  MinimapBlip,
  Vec2,
  VehicleUpgradeLevels,
} from '../types';
import { clamp, dist2D, wrapAngle } from '../core/math';
import {
  COLLISION_MASK,
  ExternalVehicleFootprint,
  WorldCollisionRegistry,
  evaluateWorldGroundY,
  getVehicleCollisionExtents,
} from '../world/worldCollision';
import { VehicleRig, createVehicleMesh } from '../vehicles/vehicleModels';
import {
  VehicleBodyState,
  VehicleControlInput,
  createInitialVehicleState,
  stepVehiclePhysics,
} from '../vehicles/vehiclePhysics';
import {
  DynamicEventActionContext,
  DynamicEventCategory,
  DynamicEventDefinition,
  DynamicEventHandler,
  DynamicEventHudSummary,
  DynamicEventRuntimeInstance,
  DynamicEventState,
  DynamicEventWorldSnapshot,
  StreetRaceHudMeta,
} from './eventTypes';
import {
  STREET_RACE_DEFAULT_CORRIDOR_RADIUS_M,
  StreetRaceRivalTemplate,
  advanceRaceCheckpointProgress,
  buildStreetRaceGridLayout,
  buildStreetRaceRivalTemplates,
  computeHeadingToward,
  distanceToStreetRaceRoute,
  doesPointOverlapStreetRace,
  evaluateStreetRacePrompt,
  formatRaceClock,
  formatStreetRaceOrdinal,
  getStreetRaceConfig,
  getStreetRacePlacementPayout,
  rankStreetRacers,
} from './streetRaceData';
import {
  BuiltStreetRaceScene,
  buildStreetRaceScene,
  disposeSharedStreetRaceAssets,
} from './streetRaceVisuals';
import { getPoliceEncounterConfig } from './policeEncounterData';

interface LiveRaceRival {
  readonly index: number;
  readonly footprintId: string;
  template: StreetRaceRivalTemplate;
  rig: VehicleRig | null;
  body: VehicleBodyState;
  prevX: number;
  prevZ: number;
  waypointIndex: number;
  checkpointIndex: number;
  finished: boolean;
  finishOrder: number;
  finishTimeSec: number;
  stuckTimer: number;
  reverseTimer: number;
  footprint: ExternalVehicleFootprint;
}

interface LiveStreetRaceEntry {
  readonly definition: DynamicEventDefinition;
  readonly scene: BuiltStreetRaceScene | null;
  readonly rivals: LiveRaceRival[];
  phase: 'available' | 'countdown' | 'racing';
  countdownRemainingSec: number;
  lastCountdownInteger: number;
  goFlashSec: number;
  raceElapsedSec: number;
  playerPrevX: number;
  playerPrevZ: number;
  playerCheckpointIndex: number;
  playerFinished: boolean;
  playerFinishOrder: number;
  playerFinishTimeSec: number;
  nextFinishOrder: number;
  currentPlacement: number;
  resultNotified: boolean;
}

export interface StreetRaceSystemOptions {
  contactShadowMap: THREE.Texture | null;
  worldCollision?: WorldCollisionRegistry;
  headless?: boolean;
  onStagePlayerVehicle?: (x: number, z: number, heading: number) => void;
  getPlayerUpgrades?: (specId: string | null) => Partial<VehicleUpgradeLevels> | undefined;
  onCheckpointBurst?: (x: number, y: number, z: number, isFinish: boolean) => void;
}

/**
 * Runtime gameplay, AI rival racing physics, 3D gate/gantry visuals,
 * and minimap/HUD coordinator for Street-Racing Encounters (Phase 2G-3C).
 */
export class StreetRaceSystem {
  public readonly root = new THREE.Group();
  private readonly contactShadowMap: THREE.Texture | null;
  private readonly worldCollision?: WorldCollisionRegistry;
  private readonly headless: boolean;
  private readonly onStagePlayerVehicle?: (x: number, z: number, heading: number) => void;
  private readonly getPlayerUpgrades?: (
    specId: string | null,
  ) => Partial<VehicleUpgradeLevels> | undefined;
  private readonly onCheckpointBurst?: (x: number, y: number, z: number, isFinish: boolean) => void;

  private readonly liveRaces = new Map<string, LiveStreetRaceEntry>();
  private readonly pooledFootprints: ExternalVehicleFootprint[] = [];
  private externalVehicles: readonly ExternalVehicleFootprint[] = [];
  private wetRoadFactor = 0;
  private animTime = 0;
  private disposed = false;

  constructor(options: StreetRaceSystemOptions) {
    this.contactShadowMap = options.contactShadowMap;
    this.worldCollision = options.worldCollision;
    this.headless = options.headless ?? false;
    this.onStagePlayerVehicle = options.onStagePlayerVehicle;
    this.getPlayerUpgrades = options.getPlayerUpgrades;
    this.onCheckpointBurst = options.onCheckpointBurst;
  }

  public setFrameEnvironment(
    externalVehicles: readonly ExternalVehicleFootprint[],
    wetRoadFactor: number,
  ): void {
    this.externalVehicles = externalVehicles;
    this.wetRoadFactor = clamp(Number.isFinite(wetRoadFactor) ? wetRoadFactor : 0, 0, 1);
  }

  public createHandler(): DynamicEventHandler {
    return {
      canSpawn: (def, _world, occupiedInstances) => {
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
          if (other.definition.category === DynamicEventCategory.RoadIncident) {
            if (
              doesPointOverlapStreetRace(
                def,
                other.definition.position.x,
                other.definition.position.z,
                28,
              )
            ) {
              return false;
            }
          } else if (other.definition.category === DynamicEventCategory.StreetRace) {
            if (
              doesPointOverlapStreetRace(
                def,
                other.definition.position.x,
                other.definition.position.z,
                28,
              )
            ) {
              return false;
            }
          } else if (other.definition.category === DynamicEventCategory.CivilianAssistance) {
            if (
              doesPointOverlapStreetRace(
                def,
                other.definition.position.x,
                other.definition.position.z,
                28,
              )
            ) {
              return false;
            }
          } else if (other.definition.category === DynamicEventCategory.PoliceEncounter) {
            const pCfg = getPoliceEncounterConfig(other.definition);
            if (
              pCfg.encounterStyle === 'suspicious_activity' &&
              doesPointOverlapStreetRace(
                def,
                other.definition.position.x,
                other.definition.position.z,
                28,
              )
            ) {
              return false;
            }
          }
        }
        return true;
      },
      canActivate: (inst, world) => {
        const dist = dist2D(
          world.playerX,
          world.playerZ,
          inst.definition.position.x,
          inst.definition.position.z,
        );
        const promptRes = evaluateStreetRacePrompt({
          raceName: inst.definition.name,
          distanceToStart: dist,
          inVehicle: world.inVehicle,
          vehicleSpeedMs: world.vehicleSpeedMs,
          hasActiveMission: world.hasActiveMission,
          hasActiveStreetActivity: world.hasActiveStreetActivity,
        });
        return promptRes.canAccept && world.actionJustPressed;
      },
      onMakeAvailable: (inst, ctx) => {
        this.ensureLiveRace(inst.definition, null);
        ctx.playAudio('event_available');
        ctx.notify(
          'STREET RACE CHALLENGE',
          `${inst.definition.name} — Pull up to start line & press [E]`,
          'cyan',
        );
      },
      onActivate: (inst, world, ctx) => {
        const entry = this.ensureLiveRace(inst.definition, world.vehicleSpecId);
        this.prepareRaceStart(entry, world, ctx);
      },
      onUpdateActive: (inst, world, ctx) => {
        this.stepActiveRace(inst, world, ctx);
      },
      onCleanup: (inst, terminalState, ctx) => {
        const entry = this.liveRaces.get(inst.id);
        const alreadyNotified = entry?.resultNotified ?? false;
        this.removeLiveRace(inst.id);
        if (terminalState === DynamicEventState.Failed && !alreadyNotified) {
          ctx.playAudio('race_loss');
          const reasonMsg = !inst.definition.requiresVehicle
            ? 'Race failed'
            : `${inst.definition.name} — Race cancelled`;
          ctx.notify('STREET RACE ENDED', reasonMsg, 'rose');
        }
      },
    };
  }

  private ensureLiveRace(
    def: DynamicEventDefinition,
    playerSpecId: string | null,
  ): LiveStreetRaceEntry {
    const existing = this.liveRaces.get(def.id);
    if (existing) {
      return existing;
    }

    const grid = buildStreetRaceGridLayout(def);
    const upgrades = this.getPlayerUpgrades?.(playerSpecId);
    const templates = buildStreetRaceRivalTemplates(def, playerSpecId, upgrades);

    const rivals: LiveRaceRival[] = [];
    for (let i = 0; i < grid.rivalSlots.length; i++) {
      const slot = grid.rivalSlots[i];
      const template = templates[i % templates.length];
      const ext = getVehicleCollisionExtents(template.spec);
      let rig: VehicleRig | null = null;
      if (!this.headless && this.contactShadowMap) {
        rig = createVehicleMesh(template.spec, this.contactShadowMap, template.color);
        rig.root.position.set(slot.x, evaluateWorldGroundY(slot.x, slot.z), slot.z);
        rig.root.rotation.y = slot.heading;
        this.root.add(rig.root);
      }

      const body = createInitialVehicleState(slot.x, slot.z, slot.heading);
      const footprintId = `race_${def.id}_ai_${i}`;
      rivals.push({
        index: i,
        footprintId,
        template,
        rig,
        body,
        prevX: slot.x,
        prevZ: slot.z,
        waypointIndex: 0,
        checkpointIndex: 0,
        finished: false,
        finishOrder: 0,
        finishTimeSec: Infinity,
        stuckTimer: 0,
        reverseTimer: 0,
        footprint: {
          id: footprintId,
          x: slot.x,
          z: slot.z,
          heading: slot.heading,
          halfW: ext.halfW,
          halfD: ext.halfD,
          speed: 0,
        },
      });
    }

    let scene: BuiltStreetRaceScene | null = null;
    if (!this.headless) {
      scene = buildStreetRaceScene(def);
      this.root.add(scene.root);
    }

    const entry: LiveStreetRaceEntry = {
      definition: def,
      scene,
      rivals,
      phase: 'available',
      countdownRemainingSec: 0,
      lastCountdownInteger: 4,
      goFlashSec: 0,
      raceElapsedSec: 0,
      playerPrevX: def.position.x,
      playerPrevZ: def.position.z,
      playerCheckpointIndex: 0,
      playerFinished: false,
      playerFinishOrder: 0,
      playerFinishTimeSec: Infinity,
      nextFinishOrder: 1,
      currentPlacement: rivals.length + 1,
      resultNotified: false,
    };

    this.liveRaces.set(def.id, entry);
    return entry;
  }

  private prepareRaceStart(
    entry: LiveStreetRaceEntry,
    world: Readonly<DynamicEventWorldSnapshot>,
    ctx: DynamicEventActionContext,
  ): void {
    const def = entry.definition;
    const cfg = getStreetRaceConfig(def);
    const grid = buildStreetRaceGridLayout(def);
    const upgrades = this.getPlayerUpgrades?.(world.vehicleSpecId);
    const templates = buildStreetRaceRivalTemplates(def, world.vehicleSpecId, upgrades);

    // Re-stage all rivals neatly on the starting grid facing startHeading
    for (let i = 0; i < entry.rivals.length; i++) {
      const r = entry.rivals[i];
      const slot = grid.rivalSlots[i] ?? grid.rivalSlots[0];
      r.template = templates[i % templates.length];
      r.body = createInitialVehicleState(slot.x, slot.z, slot.heading);
      r.prevX = slot.x;
      r.prevZ = slot.z;
      r.waypointIndex = 0;
      r.checkpointIndex = 0;
      r.finished = false;
      r.finishOrder = 0;
      r.finishTimeSec = Infinity;
      r.stuckTimer = 0;
      r.reverseTimer = 0;
      r.footprint.x = slot.x;
      r.footprint.z = slot.z;
      r.footprint.heading = slot.heading;
      r.footprint.speed = 0;
      if (r.rig) {
        r.rig.root.position.set(slot.x, evaluateWorldGroundY(slot.x, slot.z), slot.z);
        r.rig.root.rotation.y = slot.heading;
      }
    }

    // Align player cleanly on their grid slot
    this.onStagePlayerVehicle?.(grid.playerSlot.x, grid.playerSlot.z, grid.playerSlot.heading);

    entry.phase = 'countdown';
    entry.countdownRemainingSec = cfg.countdownDurationSec ?? 3.0;
    entry.lastCountdownInteger = Math.ceil(entry.countdownRemainingSec);
    entry.goFlashSec = 0;
    entry.raceElapsedSec = 0;
    entry.playerPrevX = grid.playerSlot.x;
    entry.playerPrevZ = grid.playerSlot.z;
    entry.playerCheckpointIndex = 0;
    entry.playerFinished = false;
    entry.playerFinishOrder = 0;
    entry.playerFinishTimeSec = Infinity;
    entry.nextFinishOrder = 1;
    entry.currentPlacement = entry.rivals.length + 1;
    entry.resultNotified = false;

    ctx.setProgress(0, `Line up — Starting in ${entry.lastCountdownInteger}...`);
    ctx.playAudio('race_countdown');
    ctx.notify(def.name.toUpperCase(), 'Racers staged — Hold on the grid!', 'cyan');
  }

  private removeLiveRace(eventId: string): void {
    const entry = this.liveRaces.get(eventId);
    if (!entry) return;
    if (entry.scene) {
      this.root.remove(entry.scene.root);
      entry.scene.dispose();
    }
    for (const r of entry.rivals) {
      if (r.rig) {
        this.root.remove(r.rig.root);
        r.rig.dispose();
      }
    }
    this.liveRaces.delete(eventId);
  }

  private stepActiveRace(
    inst: Readonly<DynamicEventRuntimeInstance>,
    world: Readonly<DynamicEventWorldSnapshot>,
    ctx: DynamicEventActionContext,
  ): void {
    const entry = this.liveRaces.get(inst.id);
    if (!entry) return;

    const cfg = getStreetRaceConfig(inst.definition);
    const cps = cfg.checkpointPositions;
    const totalGates = cps.length + 1;
    const safeDt = clamp(Number.isFinite(world.dt) ? world.dt : 0, 0, 0.05);

    // Phase 1: Countdown (player & rivals held at grid until GO!)
    if (entry.phase === 'countdown') {
      entry.countdownRemainingSec = Math.max(0, entry.countdownRemainingSec - safeDt);
      if (entry.countdownRemainingSec > 0) {
        const countInt = Math.max(1, Math.min(3, Math.ceil(entry.countdownRemainingSec)));
        if (countInt < entry.lastCountdownInteger) {
          entry.lastCountdownInteger = countInt;
          ctx.playAudio('race_countdown');
        }
        ctx.setProgress(0, `Starting in ${countInt}...`);
        return;
      }

      // Transition to live GO!
      entry.phase = 'racing';
      entry.goFlashSec = 0.85;
      entry.lastCountdownInteger = 0;
      entry.playerPrevX = world.playerX;
      entry.playerPrevZ = world.playerZ;
      for (const r of entry.rivals) {
        r.prevX = r.body.x;
        r.prevZ = r.body.z;
      }
      ctx.playAudio('race_go');
    }

    // Phase 2: Live Racing
    entry.raceElapsedSec += safeDt;
    if (entry.goFlashSec > 0) {
      entry.goFlashSec = Math.max(0, entry.goFlashSec - safeDt);
    }

    // Check off-route corridor abandon
    const corridorLimit = cfg.routeCorridorRadius ?? STREET_RACE_DEFAULT_CORRIDOR_RADIUS_M;
    const routeDist = distanceToStreetRaceRoute(inst.definition, world.playerX, world.playerZ);
    if (routeDist > corridorLimit) {
      entry.resultNotified = true;
      ctx.playAudio('race_loss');
      ctx.notify('RACE ABANDONED', `${inst.definition.name} — Strayed off route`, 'rose');
      ctx.fail('abandoned');
      return;
    }

    // Step AI rivals with real arcade vehicle physics
    this.stepAiRivals(entry, safeDt, world);

    // Advance player swept-segment checkpoint & finish progression
    if (!entry.playerFinished) {
      const cpStep = advanceRaceCheckpointProgress({
        prevX: entry.playerPrevX,
        prevZ: entry.playerPrevZ,
        currX: world.playerX,
        currZ: world.playerZ,
        checkpointIndex: entry.playerCheckpointIndex,
        checkpoints: cps,
        finish: cfg.finishPosition,
      });
      entry.playerPrevX = world.playerX;
      entry.playerPrevZ = world.playerZ;

      if (cpStep.checkpointHit) {
        entry.playerCheckpointIndex = cpStep.nextCheckpointIndex;
        ctx.playAudio('race_checkpoint');
        const hitSpec = cps[entry.playerCheckpointIndex - 1];
        if (hitSpec) {
          this.onCheckpointBurst?.(
            hitSpec.x,
            evaluateWorldGroundY(hitSpec.x, hitSpec.z) + 1.6,
            hitSpec.z,
            false,
          );
        }
      }

      if (cpStep.finished) {
        entry.playerFinished = true;
        entry.playerFinishOrder = entry.nextFinishOrder++;
        entry.playerFinishTimeSec = entry.raceElapsedSec;
        this.onCheckpointBurst?.(
          cfg.finishPosition.x,
          evaluateWorldGroundY(cfg.finishPosition.x, cfg.finishPosition.z) + 1.8,
          cfg.finishPosition.z,
          true,
        );
      }
    }

    // Compute live rankings across player & all rivals
    const rankingList = rankStreetRacers(
      [
        {
          id: 'player',
          isPlayer: true,
          finished: entry.playerFinished,
          finishOrder: entry.playerFinishOrder,
          finishTimeSec: entry.playerFinishTimeSec,
          checkpointIndex: entry.playerCheckpointIndex,
          x: world.playerX,
          z: world.playerZ,
        },
        ...entry.rivals.map((r) => ({
          id: r.footprintId,
          isPlayer: false,
          finished: r.finished,
          finishOrder: r.finishOrder,
          finishTimeSec: r.finishTimeSec,
          checkpointIndex: r.checkpointIndex,
          x: r.body.x,
          z: r.body.z,
        })),
      ],
      cps,
      cfg.finishPosition,
    );

    const playerPosIndex = rankingList.findIndex((p) => p.isPlayer);
    entry.currentPlacement = playerPosIndex >= 0 ? playerPosIndex + 1 : rankingList.length;

    // Resolve race completion as soon as player finishes
    if (entry.playerFinished) {
      const totalRacers = entry.rivals.length + 1;
      const payout = getStreetRacePlacementPayout(
        entry.currentPlacement,
        totalRacers,
        inst.definition.reward.money,
      );
      entry.resultNotified = true;
      const ord = formatStreetRaceOrdinal(entry.currentPlacement);
      const clock = formatRaceClock(entry.playerFinishTimeSec);

      if (payout.isPodiumWin) {
        ctx.playAudio(entry.currentPlacement === 1 ? 'race_win' : 'event_complete');
        ctx.notify(
          `${ord} PLACE FINISH!`,
          `${inst.definition.name} · ${clock} · +$${payout.totalMoney.toLocaleString()}`,
          entry.currentPlacement === 1 ? 'gold' : 'emerald',
        );
        ctx.complete(payout.bonusMoney);
      } else {
        ctx.playAudio('race_loss');
        ctx.notify(
          `${ord} PLACE — NO PRIZE`,
          `${inst.definition.name} · ${clock} · Finished out of podium`,
          'rose',
        );
        ctx.fail('objective_failed');
      }
      return;
    }

    // Update live race HUD progress & objective text
    const nextTarget =
      entry.playerCheckpointIndex < cps.length
        ? cps[entry.playerCheckpointIndex]
        : cfg.finishPosition;
    const progressRatio = clamp(entry.playerCheckpointIndex / Math.max(1, totalGates), 0, 0.99);
    const gateLabel =
      entry.playerCheckpointIndex < cps.length
        ? `Checkpoint ${entry.playerCheckpointIndex + 1}/${cps.length}${nextTarget.label ? ` · ${nextTarget.label}` : ''}`
        : `Sprint to ${cfg.finishPosition.label ?? 'Finish Line'}`;

    ctx.setProgress(
      progressRatio,
      `${formatStreetRaceOrdinal(entry.currentPlacement)}/${entry.rivals.length + 1} · ${gateLabel}`,
    );
  }

  private stepAiRivals(
    entry: LiveStreetRaceEntry,
    dt: number,
    world: Readonly<DynamicEventWorldSnapshot>,
  ): void {
    const cfg = getStreetRaceConfig(entry.definition);
    const cps = cfg.checkpointPositions;
    const waypoints: readonly Vec2[] = cfg.aiWaypoints ?? [
      ...cps.map((c) => ({ x: c.x, z: c.z })),
      { x: cfg.finishPosition.x, z: cfg.finishPosition.z },
    ];

    // Build combined obstacle footprints including player vehicle so rivals avoid player and each other
    const combinedFootprints: ExternalVehicleFootprint[] = [...this.externalVehicles];
    const hasPlayerFp = combinedFootprints.some(
      (f) => Math.hypot(f.x - world.playerX, f.z - world.playerZ) < 1.2,
    );
    if (!hasPlayerFp && world.inVehicle) {
      combinedFootprints.push({
        id: 'race_player_proxy',
        x: world.playerX,
        z: world.playerZ,
        heading: world.playerHeading,
        halfW: 1.05,
        halfD: 2.35,
        speed: world.vehicleSpeedMs,
      });
    }
    for (const r of entry.rivals) {
      if (!combinedFootprints.some((f) => f.id === r.footprintId)) {
        combinedFootprints.push(r.footprint);
      }
    }

    for (let i = 0; i < entry.rivals.length; i++) {
      const r = entry.rivals[i];
      if (r.finished) {
        // Coast cleanly to a stop beyond the finish line
        r.body = stepVehiclePhysics(
          r.body,
          r.template.spec,
          { throttle: 0, brake: 0.45, steer: 0, handbrake: false },
          dt,
          [],
          this.wetRoadFactor,
          {
            worldCollision: this.worldCollision,
            externalVehicles: combinedFootprints,
            selfVehicleId: r.footprintId,
          },
        );
        r.footprint.x = r.body.x;
        r.footprint.z = r.body.z;
        r.footprint.heading = r.body.heading;
        r.footprint.speed = r.body.speed;
        continue;
      }

      const wpIdx = Math.min(r.waypointIndex, waypoints.length - 1);
      const targetWp = waypoints[wpIdx];
      const nextWp = waypoints[Math.min(wpIdx + 1, waypoints.length - 1)];
      const distWp = dist2D(r.body.x, r.body.z, targetWp.x, targetWp.z);
      if (distWp < 8.5 && r.waypointIndex < waypoints.length - 1) {
        r.waypointIndex += 1;
      }

      const activeWp = waypoints[Math.min(r.waypointIndex, waypoints.length - 1)];
      const followingWp = waypoints[Math.min(r.waypointIndex + 1, waypoints.length - 1)];
      const distActive = dist2D(r.body.x, r.body.z, activeWp.x, activeWp.z);

      // Compute lane-staggered aim point that converges cleanly onto intersection center before corners
      const approachHeading = computeHeadingToward(r.body.x, r.body.z, activeWp.x, activeWp.z);
      const laneAtten = clamp((distActive - 12) / 14, 0, 1);
      const lat = r.template.laneOffset * laneAtten;
      const aimX = activeWp.x + Math.cos(approachHeading) * lat;
      const aimZ = activeWp.z - Math.sin(approachHeading) * lat;

      // Lookahead obstacle avoidance bias against walls/other vehicles
      const avoidSteer = this.computeAiAvoidanceBias(
        r,
        combinedFootprints,
      );

      // Stuck recovery detection
      if (r.reverseTimer > 0) {
        r.reverseTimer = Math.max(0, r.reverseTimer - dt);
      } else if (Math.abs(r.body.speed) < 1.2 && r.body.impactSpeed >= 0) {
        r.stuckTimer += dt;
        if (r.stuckTimer > 1.35) {
          r.reverseTimer = 0.65;
          r.stuckTimer = 0;
        }
      } else {
        r.stuckTimer = 0;
      }

      let control: VehicleControlInput;
      if (r.reverseTimer > 0) {
        const desiredH = computeHeadingToward(r.body.x, r.body.z, aimX, aimZ);
        const err = wrapAngle(desiredH - r.body.heading);
        control = {
          throttle: 0,
          brake: 1,
          steer: clamp(-Math.sign(err || 1) * 0.85, -1, 1),
          handbrake: false,
        };
      } else {
        const desiredH = computeHeadingToward(r.body.x, r.body.z, aimX, aimZ);
        const err = wrapAngle(desiredH - r.body.heading);
        const steer = clamp(err / 0.52 + avoidSteer, -1, 1);

        const nextHeading =
          followingWp !== activeWp
            ? computeHeadingToward(activeWp.x, activeWp.z, followingWp.x, followingWp.z)
            : approachHeading;
        const upcomingTurn = Math.abs(wrapAngle(nextHeading - approachHeading));

        let throttle = 1;
        let brake = 0;

        if (Math.abs(err) > 0.72 && r.body.speed > 13.5) {
          throttle = 0;
          brake = 0.65;
        } else if (upcomingTurn > 0.65 && distActive < 22 && r.body.speed > 14.5) {
          throttle = 0;
          brake = distActive < 13.5 ? 0.6 : 0.25;
        } else if (Math.abs(err) > 0.42) {
          throttle = 0.76;
        }

        control = { throttle, brake, steer, handbrake: false };
      }

      r.prevX = r.body.x;
      r.prevZ = r.body.z;
      r.body = stepVehiclePhysics(
        r.body,
        r.template.spec,
        control,
        dt,
        [],
        this.wetRoadFactor,
        {
          worldCollision: this.worldCollision,
          externalVehicles: combinedFootprints,
          selfVehicleId: r.footprintId,
        },
      );

      // Keep footprint synced in real time
      r.footprint.x = r.body.x;
      r.footprint.z = r.body.z;
      r.footprint.heading = r.body.heading;
      r.footprint.speed = r.body.speed;

      // Swept-segment checkpoint & finish progression for AI rival
      const aiCp = advanceRaceCheckpointProgress({
        prevX: r.prevX,
        prevZ: r.prevZ,
        currX: r.body.x,
        currZ: r.body.z,
        checkpointIndex: r.checkpointIndex,
        checkpoints: cps,
        finish: cfg.finishPosition,
      });
      if (aiCp.checkpointHit) {
        r.checkpointIndex = aiCp.nextCheckpointIndex;
      }
      if (aiCp.finished) {
        r.finished = true;
        r.finishOrder = entry.nextFinishOrder++;
        r.finishTimeSec = entry.raceElapsedSec;
      }
    }
  }

  private computeAiAvoidanceBias(
    r: LiveRaceRival,
    footprints: readonly ExternalVehicleFootprint[],
  ): number {
    const fx = -Math.sin(r.body.heading);
    const fz = -Math.cos(r.body.heading);
    const rx = Math.cos(r.body.heading);
    const rz = -Math.sin(r.body.heading);

    let bias = 0;

    // 1. Probe left & right forward whiskers against static world obstacles
    if (this.worldCollision) {
      const lookDist = 6.5 + Math.min(6.0, Math.abs(r.body.speed) * 0.28);
      const lx = r.body.x + fx * lookDist - rx * 1.45;
      const lz = r.body.z + fz * lookDist - rz * 1.45;
      const rxProbe = r.body.x + fx * lookDist + rx * 1.45;
      const rzProbe = r.body.z + fz * lookDist + rz * 1.45;

      const hitLeft = this.worldCollision.resolveCircle(
        lx,
        lz,
        1.2,
        COLLISION_MASK.DRIVABLE_VEHICLE,
      ).hit;
      const hitRight = this.worldCollision.resolveCircle(
        rxProbe,
        rzProbe,
        1.2,
        COLLISION_MASK.DRIVABLE_VEHICLE,
      ).hit;

      if (hitLeft && !hitRight) bias -= 0.45; // steer right
      else if (hitRight && !hitLeft) bias += 0.45; // steer left
    }

    // 2. Gentle side-by-side separation from nearby racers
    for (let j = 0; j < footprints.length; j++) {
      const fp = footprints[j];
      if (fp.id === r.footprintId) continue;
      const dx = fp.x - r.body.x;
      const dz = fp.z - r.body.z;
      const dSq = dx * dx + dz * dz;
      if (dSq > 64 || dSq < 0.01) continue;
      const fwdDot = dx * fx + dz * fz;
      if (fwdDot < -1.0 || fwdDot > 8.0) continue;
      const latDot = dx * rx + dz * rz;
      if (Math.abs(latDot) < 2.9) {
        // Negative steer turns right (+rx), positive steer turns left (-rx)
        bias += latDot >= 0 ? 0.35 : -0.35;
      }
    }

    return clamp(bias, -0.65, 0.65);
  }

  /**
   * Updates 3D vehicle rigs, gantry countdown lamps, and checkpoint gate animation.
   * Should be called only while gameplay is active (not paused) so visuals freeze cleanly on Pause.
   */
  public updateVisuals(dt: number, nightFactor: number): void {
    if (this.disposed || this.liveRaces.size === 0) return;
    const safeDt = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.05);
    if (safeDt <= 0) return;

    this.animTime += safeDt;

    for (const entry of this.liveRaces.values()) {
      for (const r of entry.rivals) {
        if (!r.rig) continue;
        r.rig.root.position.set(r.body.x, evaluateWorldGroundY(r.body.x, r.body.z), r.body.z);
        r.rig.root.rotation.y = r.body.heading;
        r.rig.bodyGroup.rotation.x = r.body.pitch;
        r.rig.bodyGroup.rotation.z = r.body.roll;
        r.rig.frontLeftPivot.rotation.y = r.body.steerAngle;
        r.rig.frontRightPivot.rotation.y = r.body.steerAngle;
        for (let w = 0; w < r.rig.wheels.length; w++) {
          r.rig.wheels[w].rotation.x = -r.body.wheelSpin;
        }
        r.rig.headlightMat.emissiveIntensity = 0.8 + nightFactor * 2.2;
        (r.rig.headlightBeam.material as THREE.MeshBasicMaterial).opacity =
          0.04 + nightFactor * 0.24;
        r.rig.brakeLightMat.emissiveIntensity =
          r.body.braking || entry.phase === 'countdown' ? 3.0 : 0.4 + nightFactor * 1.1;
      }

      if (entry.scene) {
        let countdownVal: number | null = null;
        if (entry.phase === 'countdown') {
          countdownVal = Math.max(1, Math.min(3, Math.ceil(entry.countdownRemainingSec)));
        } else if (entry.phase === 'racing' && entry.goFlashSec > 0) {
          countdownVal = 0;
        }
        entry.scene.updateVisuals({
          animTime: this.animTime,
          nightFactor,
          phase: entry.phase === 'racing' && entry.goFlashSec > 0 ? 'countdown' : entry.phase,
          countdownValue: countdownVal,
          checkpointIndex: entry.playerCheckpointIndex,
        });
      }
    }
  }

  public isPlayerLaunchLocked(): boolean {
    for (const entry of this.liveRaces.values()) {
      if (entry.phase === 'countdown' && entry.countdownRemainingSec > 0) {
        return true;
      }
    }
    return false;
  }

  public getVehicleFootprints(): readonly ExternalVehicleFootprint[] {
    this.pooledFootprints.length = 0;
    for (const entry of this.liveRaces.values()) {
      for (let i = 0; i < entry.rivals.length; i++) {
        this.pooledFootprints.push(entry.rivals[i].footprint);
      }
    }
    return this.pooledFootprints;
  }

  public getContextualPrompt(params: {
    availableInstances: readonly Readonly<DynamicEventRuntimeInstance>[];
    activeEvent: Readonly<DynamicEventRuntimeInstance> | null;
    playerX: number;
    playerZ: number;
    inVehicle: boolean;
    vehicleSpeedMs: number;
    hasActiveMission: boolean;
    hasActiveStreetActivity: boolean;
  }): string | null {
    if (params.activeEvent) return null;

    let closestInst: Readonly<DynamicEventRuntimeInstance> | null = null;
    let closestDist = Infinity;

    for (let i = 0; i < params.availableInstances.length; i++) {
      const inst = params.availableInstances[i];
      if (
        inst.state !== DynamicEventState.Available ||
        inst.definition.category !== DynamicEventCategory.StreetRace
      ) {
        continue;
      }
      const d = dist2D(
        params.playerX,
        params.playerZ,
        inst.definition.position.x,
        inst.definition.position.z,
      );
      if (d < closestDist) {
        closestDist = d;
        closestInst = inst;
      }
    }

    if (!closestInst) return null;

    return evaluateStreetRacePrompt({
      raceName: closestInst.definition.name,
      distanceToStart: closestDist,
      inVehicle: params.inVehicle,
      vehicleSpeedMs: params.vehicleSpeedMs,
      hasActiveMission: params.hasActiveMission,
      hasActiveStreetActivity: params.hasActiveStreetActivity,
    }).prompt;
  }

  public getActiveRaceHudMeta(eventId: string): StreetRaceHudMeta | undefined {
    const entry = this.liveRaces.get(eventId);
    if (!entry || entry.phase === 'available') return undefined;

    const cfg = getStreetRaceConfig(entry.definition);
    let countdownValue: number | null = null;
    let hudPhase: 'countdown' | 'racing' = entry.phase;
    if (entry.phase === 'countdown') {
      countdownValue = Math.max(1, Math.min(3, Math.ceil(entry.countdownRemainingSec)));
    } else if (entry.goFlashSec > 0) {
      countdownValue = 0;
    }

    return {
      phase: hudPhase,
      countdownValue,
      placement: entry.currentPlacement,
      totalRacers: entry.rivals.length + 1,
      checkpointIndex: entry.playerCheckpointIndex,
      totalCheckpoints: cfg.checkpointPositions.length,
      raceElapsedSec: entry.raceElapsedSec,
    };
  }

  public enrichHudSummary(summary: DynamicEventHudSummary | null): DynamicEventHudSummary | null {
    if (!summary || summary.category !== DynamicEventCategory.StreetRace) {
      return summary;
    }
    const meta = this.getActiveRaceHudMeta(summary.eventId);
    if (!meta) return summary;
    return {
      ...summary,
      streetRace: meta,
    };
  }

  public getActiveRaceMinimapBlips(eventId: string): MinimapBlip[] {
    const entry = this.liveRaces.get(eventId);
    if (!entry || entry.phase === 'available') return [];

    const cfg = getStreetRaceConfig(entry.definition);
    const blips: MinimapBlip[] = [];

    // AI rival vehicle markers
    for (const r of entry.rivals) {
      blips.push({
        x: r.body.x,
        z: r.body.z,
        kind: 'event',
        color: '#f43f5e',
        eventCategory: DynamicEventCategory.StreetRace,
        markerRole: 'race_rival',
      });
    }

    // Active checkpoint or finish gate marker
    if (entry.playerCheckpointIndex < cfg.checkpointPositions.length) {
      const cp = cfg.checkpointPositions[entry.playerCheckpointIndex];
      blips.push({
        x: cp.x,
        z: cp.z,
        kind: 'event',
        color: '#22d3ee',
        label: cp.label ?? 'Checkpoint',
        eventCategory: DynamicEventCategory.StreetRace,
        markerRole: 'race_checkpoint',
      });
    }

    // Always project finish gate distinctly once racing (clamped when final leg)
    blips.push({
      x: cfg.finishPosition.x,
      z: cfg.finishPosition.z,
      kind: 'event',
      color: '#10b981',
      label: cfg.finishPosition.label ?? 'Finish',
      eventCategory: DynamicEventCategory.StreetRace,
      markerRole: 'race_finish',
    });

    return blips;
  }

  public getLiveRaceCount(): number {
    return this.liveRaces.size;
  }

  public getLiveRaceDebugState(eventId: string):
    | {
        phase: 'available' | 'countdown' | 'racing';
        countdownRemainingSec: number;
        raceElapsedSec: number;
        playerCheckpointIndex: number;
        currentPlacement: number;
        rivals: ReadonlyArray<{
          id: string;
          x: number;
          z: number;
          heading: number;
          speed: number;
          checkpointIndex: number;
          finished: boolean;
        }>;
      }
    | undefined {
    const entry = this.liveRaces.get(eventId);
    if (!entry) return undefined;
    return {
      phase: entry.phase,
      countdownRemainingSec: entry.countdownRemainingSec,
      raceElapsedSec: entry.raceElapsedSec,
      playerCheckpointIndex: entry.playerCheckpointIndex,
      currentPlacement: entry.currentPlacement,
      rivals: entry.rivals.map((r) => ({
        id: r.footprintId,
        x: r.body.x,
        z: r.body.z,
        heading: r.body.heading,
        speed: r.body.speed,
        checkpointIndex: r.checkpointIndex,
        finished: r.finished,
      })),
    };
  }

  public clearAll(): void {
    for (const id of Array.from(this.liveRaces.keys())) {
      this.removeLiveRace(id);
    }
    this.pooledFootprints.length = 0;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.clearAll();
  }
}

export { disposeSharedStreetRaceAssets };
