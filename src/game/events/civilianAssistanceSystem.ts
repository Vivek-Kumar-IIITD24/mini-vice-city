import * as THREE from 'three';
import { MinimapBlip } from '../types';
import { clamp, dist2D, wrapAngle } from '../core/math';
import { CIVILIAN_SEDAN_SPEC } from '../world/cityData';
import {
  COLLISION_MASK,
  ColliderCategory,
  ExternalVehicleFootprint,
  WorldCollisionRegistry,
  evaluateWorldGroundY,
  getVehicleCollisionExtents,
} from '../world/worldCollision';
import {
  PedestrianAnimatorState,
  applyPedestrianPoseToRig,
  createInitialPedestrianAnimatorState,
  stepPedestrianAnimation,
} from '../pedestrians/pedestrianAnimator';
import { VehicleRig, createVehicleMesh } from '../vehicles/vehicleModels';
import {
  VehicleBodyState,
  createInitialVehicleState,
  stepVehiclePhysics,
} from '../vehicles/vehiclePhysics';
import {
  CivilianAssistanceHudMeta,
  CivilianAssistanceStyle,
  DynamicEventActionContext,
  DynamicEventCategory,
  DynamicEventDefinition,
  DynamicEventHandler,
  DynamicEventHudSummary,
  DynamicEventRuntimeInstance,
  DynamicEventState,
  DynamicEventWorldSnapshot,
} from './eventTypes';
import { doesPointOverlapStreetRace } from './streetRaceData';
import { doesPointOverlapPoliceCheckpoint } from './policeEncounterData';
import {
  CIVILIAN_DELIVERY_DROPOFF_RADIUS_M,
  CIVILIAN_ESCORT_ARRIVAL_RADIUS_M,
  CIVILIAN_ESCORT_CLEAN_BONUS,
  ResolvedCivilianAssistanceConfig,
  buildEscortSteeringControl,
  doesCivilianAssistanceOverlapPoint,
  evaluateCivilianAssistanceAcceptPrompt,
  evaluateCivilianAssistanceDropoffPrompt,
  getCivilianAssistanceConfig,
  getCivilianAssistanceObjectiveText,
  stepRescueNpcNavigation,
} from './civilianAssistanceData';
import {
  BuiltCivilianNpcVisual,
  ZoneBeaconGroup,
  buildCivilianNpcEncounterVisuals,
  createAssistanceZoneBeacon,
  disposeSharedCivilianAssistanceAssets,
  getAssistanceAccentHex,
} from './civilianAssistanceVisuals';

const STRUCTURAL_LOS_BLOCKERS: readonly ColliderCategory[] = [
  'building',
  'container',
  'harbour_cargo',
  'harbour_machinery',
  'coastal_structure',
  'seawall',
];

interface LiveCivilianEncounter {
  readonly definition: DynamicEventDefinition;
  readonly config: ResolvedCivilianAssistanceConfig;
  readonly style: CivilianAssistanceStyle;
  stage: 'available' | 'guiding' | 'carrying' | 'escorting';

  // NPC / Delivery visual
  npcX: number;
  npcZ: number;
  npcHeading: number;
  npcWaypointIndex: number;
  pedAnim: PedestrianAnimatorState;
  npcVisual: BuiltCivilianNpcVisual | null;

  // Delivery state
  packageCollected: boolean;

  // Escort state
  vehBody: VehicleBodyState | null;
  vehRig: VehicleRig | null;
  vehStartBeacon: ZoneBeaconGroup | null;
  vehDestBeacon: ZoneBeaconGroup | null;
  footprint: ExternalVehicleFootprint | null;
  escortWaypointIndex: number;
  stuckTimer: number;
  reverseTimer: number;
  accompaniedTimeSec: number;
  totalEscortTimeSec: number;

  // Shared accompaniment / grace tracking
  initialDistanceToDest: number;
  graceRemainingSec: number;
  separated: boolean;
  failureNotified: boolean;
}

export interface CivilianAssistanceSystemOptions {
  contactShadowMap: THREE.Texture | null;
  worldCollision?: WorldCollisionRegistry;
  headless?: boolean;
  onParcelCarryChanged?: (carrying: boolean) => void;
  onAssistanceBurst?: (x: number, y: number, z: number, colorHex: number) => void;
}

export interface CivilianAssistanceDebugState {
  eventId: string;
  style: CivilianAssistanceStyle;
  stage: LiveCivilianEncounter['stage'];
  npcX: number;
  npcZ: number;
  npcWaypointIndex: number;
  packageCollected: boolean;
  escortX: number | null;
  escortZ: number | null;
  escortSpeedMs: number | null;
  escortWaypointIndex: number;
  graceRemainingSec: number;
  separated: boolean;
  accompaniedRatio: number;
}

/**
 * Runtime handler, 3D visual coordinator, and collision footprint provider
 * for Civilian Assistance encounters (Rescue, Delivery, and Escort — Phase 2G-3D).
 */
export class CivilianAssistanceSystem {
  public readonly root = new THREE.Group();
  private readonly contactShadowMap: THREE.Texture | null;
  private readonly worldCollision?: WorldCollisionRegistry;
  private readonly headless: boolean;
  private readonly onParcelCarryChanged?: (carrying: boolean) => void;
  private readonly onAssistanceBurst?: (x: number, y: number, z: number, colorHex: number) => void;

  private readonly liveEncounters = new Map<string, LiveCivilianEncounter>();
  private readonly pooledFootprints: ExternalVehicleFootprint[] = [];
  private externalVehicles: readonly ExternalVehicleFootprint[] = [];
  private wetRoadFactor = 0;
  private animTime = 0;
  private disposed = false;

  constructor(options: CivilianAssistanceSystemOptions) {
    this.contactShadowMap = options.contactShadowMap;
    this.worldCollision = options.worldCollision;
    this.headless = options.headless ?? false;
    this.onParcelCarryChanged = options.onParcelCarryChanged;
    this.onAssistanceBurst = options.onAssistanceBurst;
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
          } else if (other.definition.category === DynamicEventCategory.RoadIncident) {
            if (
              doesCivilianAssistanceOverlapPoint(
                def,
                other.definition.position.x,
                other.definition.position.z,
                24,
              )
            ) {
              return false;
            }
          } else if (other.definition.category === DynamicEventCategory.CivilianAssistance) {
            if (
              doesCivilianAssistanceOverlapPoint(
                def,
                other.definition.position.x,
                other.definition.position.z,
                26,
              )
            ) {
              return false;
            }
          } else if (other.definition.category === DynamicEventCategory.PoliceEncounter) {
            if (
              doesPointOverlapPoliceCheckpoint(
                other.definition,
                def.position.x,
                def.position.z,
                24,
              )
            ) {
              return false;
            }
          }
        }
        return true;
      },

      canActivate: (inst, world) => {
        const cfg = getCivilianAssistanceConfig(inst.definition);
        const live = this.liveEncounters.get(inst.id);
        const anchorX =
          live?.vehBody?.x ?? live?.npcX ?? inst.definition.position.x;
        const anchorZ =
          live?.vehBody?.z ?? live?.npcZ ?? inst.definition.position.z;
        const dist = dist2D(world.playerX, world.playerZ, anchorX, anchorZ);
        const los = this.checkLineOfSight(world.playerX, world.playerZ, anchorX, anchorZ);
        const res = evaluateCivilianAssistanceAcceptPrompt({
          style: cfg.assistanceStyle,
          distance: dist,
          interactionDistance: cfg.interactionDistance,
          requiresOnFootForAccept: cfg.requiresOnFootForAccept,
          requiresVehicle: cfg.requiresVehicle,
          inVehicle: world.inVehicle,
          vehicleSpeedMs: world.vehicleSpeedMs,
          hasLineOfSight: los,
          hasActiveMission: world.hasActiveMission,
          hasActiveStreetActivity: world.hasActiveStreetActivity,
        });
        return res.canAccept && world.actionJustPressed;
      },

      onMakeAvailable: (inst, ctx) => {
        this.ensureLiveEncounter(inst.definition);
        const cfg = getCivilianAssistanceConfig(inst.definition);
        ctx.playAudio('event_available');
        const label =
          cfg.assistanceStyle === 'rescue'
            ? 'RESCUE REQUEST'
            : cfg.assistanceStyle === 'delivery'
              ? 'COURIER DELIVERY'
              : 'CIVILIAN ESCORT';
        ctx.notify(label, inst.definition.name, 'emerald');
      },

      onActivate: (inst, _world, ctx) => {
        const entry = this.ensureLiveEncounter(inst.definition);
        this.activateEncounter(entry, ctx);
      },

      onUpdateActive: (inst, world, ctx) => {
        const entry = this.liveEncounters.get(inst.id);
        if (!entry) return;
        this.stepActiveEncounter(entry, world, ctx);
      },

      onCleanup: (inst, terminalState, ctx) => {
        const entry = this.liveEncounters.get(inst.id);
        const alreadyNotified = entry?.failureNotified ?? false;
        const wasCarrying = entry?.packageCollected ?? false;
        this.removeLiveEncounter(inst.id);
        if (wasCarrying) {
          this.onParcelCarryChanged?.(false);
        }
        if (terminalState === DynamicEventState.Failed && !alreadyNotified) {
          ctx.playAudio('event_fail');
          ctx.notify(
            'ASSISTANCE FAILED',
            `${inst.definition.name} — Encounter abandoned`,
            'rose',
          );
        }
      },
    };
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

  private ensureLiveEncounter(def: DynamicEventDefinition): LiveCivilianEncounter {
    const existing = this.liveEncounters.get(def.id);
    if (existing) return existing;

    const cfg = getCivilianAssistanceConfig(def);
    const startHeading = def.direction
      ? Math.atan2(-def.direction.x, -def.direction.z)
      : 0;
    const initialDist = Math.max(
      1,
      dist2D(def.position.x, def.position.z, cfg.destination.x, cfg.destination.z),
    );

    if (cfg.assistanceStyle === 'escort') {
      const vehBody = createInitialVehicleState(
        def.position.x,
        def.position.z,
        startHeading,
      );
      const ext = getVehicleCollisionExtents(CIVILIAN_SEDAN_SPEC);
      const footprint: ExternalVehicleFootprint = {
        id: `escort_${def.id}_veh`,
        x: vehBody.x,
        z: vehBody.z,
        heading: vehBody.heading,
        halfW: ext.halfW,
        halfD: ext.halfD,
        speed: 0,
      };

      let vehRig: VehicleRig | null = null;
      let vehStartBeacon: ZoneBeaconGroup | null = null;
      let vehDestBeacon: ZoneBeaconGroup | null = null;

      if (!this.headless) {
        const shadowTex =
          this.contactShadowMap ?? new THREE.DataTexture(new Uint8Array([0, 0, 0, 128]), 1, 1);
        vehRig = createVehicleMesh(CIVILIAN_SEDAN_SPEC, shadowTex, cfg.escortColor);
        vehRig.root.position.set(
          vehBody.x,
          evaluateWorldGroundY(vehBody.x, vehBody.z),
          vehBody.z,
        );
        vehRig.root.rotation.y = vehBody.heading;
        this.root.add(vehRig.root);

        vehStartBeacon = createAssistanceZoneBeacon(
          this.contactShadowMap,
          getAssistanceAccentHex('escort'),
          1.45,
        );
        vehStartBeacon.root.position.set(
          vehBody.x,
          evaluateWorldGroundY(vehBody.x, vehBody.z),
          vehBody.z,
        );
        this.root.add(vehStartBeacon.root);

        vehDestBeacon = createAssistanceZoneBeacon(
          this.contactShadowMap,
          0x10b981,
          2.1,
        );
        vehDestBeacon.root.position.set(
          cfg.destination.x,
          evaluateWorldGroundY(cfg.destination.x, cfg.destination.z),
          cfg.destination.z,
        );
        vehDestBeacon.root.visible = false;
        this.root.add(vehDestBeacon.root);
      }

      const entry: LiveCivilianEncounter = {
        definition: def,
        config: cfg,
        style: 'escort',
        stage: 'available',
        npcX: def.position.x,
        npcZ: def.position.z,
        npcHeading: startHeading,
        npcWaypointIndex: 0,
        pedAnim: createInitialPedestrianAnimatorState(),
        npcVisual: null,
        packageCollected: false,
        vehBody,
        vehRig,
        vehStartBeacon,
        vehDestBeacon,
        footprint,
        escortWaypointIndex: 0,
        stuckTimer: 0,
        reverseTimer: 0,
        accompaniedTimeSec: 0,
        totalEscortTimeSec: 0,
        initialDistanceToDest: initialDist,
        graceRemainingSec: cfg.gracePeriodSec,
        separated: false,
        failureNotified: false,
      };
      this.liveEncounters.set(def.id, entry);
      return entry;
    }

    // Rescue or Delivery encounter (pedestrian NPC + optional pickup parcel crate)
    const pedAnim = createInitialPedestrianAnimatorState();
    let npcVisual: BuiltCivilianNpcVisual | null = null;
    if (!this.headless) {
      npcVisual = buildCivilianNpcEncounterVisuals({
        style: cfg.assistanceStyle,
        variantIndex: cfg.npcVariantIndex,
        startX: def.position.x,
        startZ: def.position.z,
        startHeading,
        destX: cfg.destination.x,
        destZ: cfg.destination.z,
        contactShadowMap: this.contactShadowMap,
      });
      applyPedestrianPoseToRig(npcVisual.pedRig, pedAnim);
      this.root.add(npcVisual.root);
    }

    const entry: LiveCivilianEncounter = {
      definition: def,
      config: cfg,
      style: cfg.assistanceStyle,
      stage: 'available',
      npcX: def.position.x,
      npcZ: def.position.z,
      npcHeading: startHeading,
      npcWaypointIndex: 0,
      pedAnim,
      npcVisual,
      packageCollected: false,
      vehBody: null,
      vehRig: null,
      vehStartBeacon: null,
      vehDestBeacon: null,
      footprint: null,
      escortWaypointIndex: 0,
      stuckTimer: 0,
      reverseTimer: 0,
      accompaniedTimeSec: 0,
      totalEscortTimeSec: 0,
      initialDistanceToDest: initialDist,
      graceRemainingSec: cfg.gracePeriodSec,
      separated: false,
      failureNotified: false,
    };
    this.liveEncounters.set(def.id, entry);
    return entry;
  }

  private activateEncounter(
    entry: LiveCivilianEncounter,
    ctx: DynamicEventActionContext,
  ): void {
    const { definition: def, config: cfg, style } = entry;

    if (style === 'rescue') {
      entry.stage = 'guiding';
      entry.graceRemainingSec = cfg.gracePeriodSec;
      entry.separated = false;
      if (entry.npcVisual) {
        entry.npcVisual.startBeacon.root.visible = false;
        entry.npcVisual.destBeacon.root.visible = true;
      }
      const distToDest = dist2D(entry.npcX, entry.npcZ, cfg.destination.x, cfg.destination.z);
      const obj = getCivilianAssistanceObjectiveText({
        style: 'rescue',
        stage: 'guiding',
        destinationLabel: cfg.destinationLabel,
        distToTargetM: distToDest,
        separated: false,
        graceRemainingSec: null,
      });
      ctx.setProgress(0.05, obj);
      ctx.playAudio('assistance_accept');
      ctx.notify('RESCUE IN PROGRESS', `Lead civilian safely to ${cfg.destinationLabel}`, 'emerald');
      return;
    }

    if (style === 'delivery') {
      if (entry.packageCollected) return; // Double-pickup guard
      entry.packageCollected = true;
      entry.stage = 'carrying';
      this.onParcelCarryChanged?.(true);
      if (entry.npcVisual) {
        entry.npcVisual.startBeacon.root.visible = false;
        if (entry.npcVisual.pickupParcel) {
          entry.npcVisual.pickupParcel.visible = false;
        }
        entry.npcVisual.destBeacon.root.visible = true;
      }
      this.onAssistanceBurst?.(
        def.position.x,
        evaluateWorldGroundY(def.position.x, def.position.z) + 0.85,
        def.position.z,
        0x2dd4bf,
      );
      const obj = getCivilianAssistanceObjectiveText({
        style: 'delivery',
        stage: 'carrying',
        destinationLabel: cfg.destinationLabel,
        distToTargetM: entry.initialDistanceToDest,
        separated: false,
        graceRemainingSec: null,
      });
      ctx.setProgress(0.35, obj);
      ctx.playAudio('assistance_pickup');
      ctx.notify('PARCEL COLLECTED', `Deliver to ${cfg.destinationLabel}`, 'cyan');
      return;
    }

    // Escort
    entry.stage = 'escorting';
    entry.graceRemainingSec = cfg.gracePeriodSec;
    entry.separated = false;
    entry.accompaniedTimeSec = 0;
    entry.totalEscortTimeSec = 0;
    if (entry.vehStartBeacon) entry.vehStartBeacon.root.visible = false;
    if (entry.vehDestBeacon) entry.vehDestBeacon.root.visible = true;

    const obj = getCivilianAssistanceObjectiveText({
      style: 'escort',
      stage: 'escorting',
      destinationLabel: cfg.destinationLabel,
      distToTargetM: entry.initialDistanceToDest,
      separated: false,
      graceRemainingSec: null,
    });
    ctx.setProgress(0.05, obj);
    ctx.playAudio('assistance_escort_start');
    ctx.notify(
      'ESCORT STARTED',
      `Stay within ${Math.round(cfg.followMaxDistance)}m of the civilian sedan`,
      'cyan',
    );
  }

  private stepActiveEncounter(
    entry: LiveCivilianEncounter,
    world: Readonly<DynamicEventWorldSnapshot>,
    ctx: DynamicEventActionContext,
  ): void {
    const safeDt = clamp(Number.isFinite(world.dt) ? world.dt : 0, 0, 0.05);
    const { definition: def, config: cfg, style } = entry;

    if (style === 'rescue') {
      const stepRes = stepRescueNpcNavigation({
        npcX: entry.npcX,
        npcZ: entry.npcZ,
        npcHeading: entry.npcHeading,
        waypointIndex: entry.npcWaypointIndex,
        waypoints: cfg.safeWaypoints,
        destination: cfg.destination,
        playerX: world.playerX,
        playerZ: world.playerZ,
        followMaxDistance: cfg.followMaxDistance,
        graceRemainingSec: entry.graceRemainingSec,
        gracePeriodSec: cfg.gracePeriodSec,
        dt: safeDt,
        worldCollision: this.worldCollision,
        externalVehicles: this.externalVehicles,
      });

      const prevNpcHeading = entry.npcHeading;
      entry.npcX = stepRes.x;
      entry.npcZ = stepRes.z;
      entry.npcHeading = stepRes.heading;
      entry.npcWaypointIndex = stepRes.waypointIndex;
      entry.graceRemainingSec = stepRes.graceRemainingSec;
      entry.separated = stepRes.separated;

      if (entry.npcVisual) {
        stepPedestrianAnimation(entry.pedAnim, {
          dt: safeDt,
          actualSpeed: stepRes.moveSpeed,
          headingDelta: wrapAngle(entry.npcHeading - prevNpcHeading),
          state: stepRes.moveSpeed > 0.2 ? 'walk' : 'idle',
          heightScale: entry.npcVisual.pedRig.heightScale,
        });
        applyPedestrianPoseToRig(entry.npcVisual.pedRig, entry.pedAnim);
        const gy = evaluateWorldGroundY(entry.npcX, entry.npcZ);
        entry.npcVisual.pedRig.root.position.set(entry.npcX, gy, entry.npcZ);
        entry.npcVisual.pedRig.bodyRig.rotation.y = entry.npcHeading;
      }

      if (stepRes.abandoned) {
        entry.failureNotified = true;
        ctx.playAudio('event_fail');
        ctx.notify('RESCUE FAILED', `${def.name} — Left civilian behind`, 'rose');
        ctx.fail('abandoned');
        return;
      }

      if (stepRes.reachedDestination) {
        const rewardAmt = Math.round(def.reward.money);
        this.onAssistanceBurst?.(
          cfg.destination.x,
          evaluateWorldGroundY(cfg.destination.x, cfg.destination.z) + 1.0,
          cfg.destination.z,
          0x10b981,
        );
        ctx.playAudio('assistance_deliver');
        ctx.playAudio('event_complete');
        ctx.notify(
          'CIVILIAN RESCUED',
          `${def.name} · +$${rewardAmt.toLocaleString()}`,
          'emerald',
        );
        ctx.complete();
        return;
      }

      const progress = clamp(1 - stepRes.distToDestination / entry.initialDistanceToDest, 0.05, 0.96);
      const obj = getCivilianAssistanceObjectiveText({
        style: 'rescue',
        stage: 'guiding',
        destinationLabel: cfg.destinationLabel,
        distToTargetM: stepRes.distToDestination,
        separated: entry.separated,
        graceRemainingSec: entry.separated ? entry.graceRemainingSec : null,
      });
      ctx.setProgress(progress, obj);
      return;
    }

    if (style === 'delivery') {
      const distToDest = dist2D(
        world.playerX,
        world.playerZ,
        cfg.destination.x,
        cfg.destination.z,
      );
      const los = this.checkLineOfSight(
        world.playerX,
        world.playerZ,
        cfg.destination.x,
        cfg.destination.z,
      );
      const dropEval = evaluateCivilianAssistanceDropoffPrompt({
        distanceToDropoff: distToDest,
        inVehicle: world.inVehicle,
        vehicleSpeedMs: world.vehicleSpeedMs,
        hasLineOfSight: los,
        destinationLabel: cfg.destinationLabel,
      });

      if (dropEval.canDeliver && world.actionJustPressed) {
        entry.packageCollected = false;
        this.onParcelCarryChanged?.(false);
        const rewardAmt = Math.round(def.reward.money);
        this.onAssistanceBurst?.(
          cfg.destination.x,
          evaluateWorldGroundY(cfg.destination.x, cfg.destination.z) + 1.0,
          cfg.destination.z,
          0x2dd4bf,
        );
        ctx.playAudio('assistance_deliver');
        ctx.playAudio('event_complete');
        ctx.notify(
          'PARCEL DELIVERED',
          `${def.name} · +$${rewardAmt.toLocaleString()}`,
          'emerald',
        );
        ctx.complete();
        return;
      }

      const travelRatio = clamp(1 - distToDest / entry.initialDistanceToDest, 0, 1);
      const progress = clamp(0.35 + travelRatio * 0.62, 0.35, 0.97);
      const obj = getCivilianAssistanceObjectiveText({
        style: 'delivery',
        stage: 'carrying',
        destinationLabel: cfg.destinationLabel,
        distToTargetM: distToDest,
        separated: false,
        graceRemainingSec: null,
      });
      ctx.setProgress(progress, obj);
      return;
    }

    // Escort simulation using real VehiclePhysics
    const body = entry.vehBody;
    const footprint = entry.footprint;
    if (!body || !footprint) return;

    const distToPlayer = dist2D(world.playerX, world.playerZ, body.x, body.z);
    entry.totalEscortTimeSec += safeDt;

    if (distToPlayer <= cfg.followMaxDistance) {
      entry.separated = false;
      entry.accompaniedTimeSec += safeDt;
      entry.graceRemainingSec = cfg.gracePeriodSec;
    } else {
      entry.separated = true;
      entry.graceRemainingSec = Math.max(0, entry.graceRemainingSec - safeDt);
    }

    if (entry.separated && entry.graceRemainingSec <= 0) {
      entry.failureNotified = true;
      ctx.playAudio('event_fail');
      ctx.notify(
        'ESCORT LOST',
        `${def.name} — Strayed too far from civilian vehicle`,
        'rose',
      );
      ctx.fail('abandoned');
      return;
    }

    const distToDest = dist2D(body.x, body.z, cfg.destination.x, cfg.destination.z);
    const speedMag = Math.hypot(body.vx, body.vz);

    if (entry.reverseTimer > 0) {
      entry.reverseTimer = Math.max(0, entry.reverseTimer - safeDt);
    } else if (speedMag < 0.7 && distToDest > 10 && !entry.separated) {
      entry.stuckTimer += safeDt;
      if (entry.stuckTimer >= 1.8) {
        entry.stuckTimer = 0;
        entry.reverseTimer = 1.05;
      }
    } else {
      entry.stuckTimer = 0;
    }

    const ctrl = buildEscortSteeringControl({
      x: body.x,
      z: body.z,
      heading: body.heading,
      speedMs: speedMag,
      waypointIndex: entry.escortWaypointIndex,
      waypoints: cfg.escortWaypoints,
      destination: cfg.destination,
      playerX: world.playerX,
      playerZ: world.playerZ,
      followMaxDistance: cfg.followMaxDistance,
      reverseTimer: entry.reverseTimer,
      externalVehicles: this.externalVehicles,
      selfVehicleId: footprint.id,
    });
    entry.escortWaypointIndex = ctrl.waypointIndex;

    const nextBody = stepVehiclePhysics(
      body,
      CIVILIAN_SEDAN_SPEC,
      {
        throttle: ctrl.throttle,
        brake: ctrl.brake,
        steer: ctrl.steer,
        handbrake: ctrl.handbrake,
      },
      safeDt,
      [],
      this.wetRoadFactor,
      {
        worldCollision: this.worldCollision,
        externalVehicles: this.externalVehicles,
        selfVehicleId: footprint.id,
      },
    );
    entry.vehBody = nextBody;
    footprint.x = nextBody.x;
    footprint.z = nextBody.z;
    footprint.heading = nextBody.heading;
    footprint.speed = nextBody.speed;

    if (entry.vehRig) {
      entry.vehRig.root.position.set(
        nextBody.x,
        evaluateWorldGroundY(nextBody.x, nextBody.z),
        nextBody.z,
      );
      entry.vehRig.root.rotation.y = nextBody.heading;
      entry.vehRig.bodyGroup.rotation.x = nextBody.pitch;
      entry.vehRig.bodyGroup.rotation.z = nextBody.roll;
      entry.vehRig.frontLeftPivot.rotation.y = nextBody.steerAngle;
      entry.vehRig.frontRightPivot.rotation.y = nextBody.steerAngle;
      for (let w = 0; w < entry.vehRig.wheels.length; w++) {
        entry.vehRig.wheels[w].rotation.x = -nextBody.wheelSpin;
      }
      entry.vehRig.brakeLightMat.emissiveIntensity =
        nextBody.braking || nextBody.reversing ? 3.1 : 0.7;
    }

    const postDistToDest = dist2D(nextBody.x, nextBody.z, cfg.destination.x, cfg.destination.z);
    const postDistToPlayer = dist2D(world.playerX, world.playerZ, nextBody.x, nextBody.z);

    if (
      postDistToDest <= CIVILIAN_ESCORT_ARRIVAL_RADIUS_M &&
      postDistToPlayer <= cfg.followMaxDistance
    ) {
      const accompaniedRatio =
        entry.totalEscortTimeSec > 0
          ? clamp(entry.accompaniedTimeSec / entry.totalEscortTimeSec, 0, 1)
          : 1;
      const bonus = accompaniedRatio >= 0.85 ? CIVILIAN_ESCORT_CLEAN_BONUS : 0;
      const totalAmt = Math.round(def.reward.money) + bonus;
      this.onAssistanceBurst?.(
        nextBody.x,
        evaluateWorldGroundY(nextBody.x, nextBody.z) + 1.2,
        nextBody.z,
        0x38bdf8,
      );
      ctx.playAudio('assistance_deliver');
      ctx.playAudio('event_complete');
      ctx.notify(
        'ESCORT COMPLETE',
        bonus > 0
          ? `${def.name} · Clean Escort +$${totalAmt.toLocaleString()}`
          : `${def.name} · +$${totalAmt.toLocaleString()}`,
        'emerald',
      );
      ctx.complete(bonus);
      return;
    }

    const progress = clamp(1 - postDistToDest / entry.initialDistanceToDest, 0.05, 0.96);
    const obj = getCivilianAssistanceObjectiveText({
      style: 'escort',
      stage: 'escorting',
      destinationLabel: cfg.destinationLabel,
      distToTargetM: postDistToDest,
      separated: entry.separated,
      graceRemainingSec: entry.separated ? entry.graceRemainingSec : null,
    });
    ctx.setProgress(progress, obj);
  }

  private removeLiveEncounter(eventId: string): void {
    const entry = this.liveEncounters.get(eventId);
    if (!entry) return;
    if (entry.npcVisual) {
      this.root.remove(entry.npcVisual.root);
      entry.npcVisual.dispose();
    }
    if (entry.vehRig) {
      this.root.remove(entry.vehRig.root);
      entry.vehRig.dispose();
    }
    if (entry.vehStartBeacon) {
      this.root.remove(entry.vehStartBeacon.root);
      entry.vehStartBeacon.dispose();
    }
    if (entry.vehDestBeacon) {
      this.root.remove(entry.vehDestBeacon.root);
      entry.vehDestBeacon.dispose();
    }
    this.liveEncounters.delete(eventId);
  }

  public getVehicleFootprints(): readonly ExternalVehicleFootprint[] {
    this.pooledFootprints.length = 0;
    for (const entry of this.liveEncounters.values()) {
      if (entry.footprint) {
        this.pooledFootprints.push(entry.footprint);
      }
    }
    return this.pooledFootprints;
  }

  public isCarryingParcel(): boolean {
    for (const entry of this.liveEncounters.values()) {
      if (entry.packageCollected) return true;
    }
    return false;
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
    const active = params.activeEvent;
    if (active && active.definition.category === DynamicEventCategory.CivilianAssistance) {
      const entry = this.liveEncounters.get(active.id);
      if (entry && entry.style === 'delivery' && entry.packageCollected) {
        const dist = dist2D(
          params.playerX,
          params.playerZ,
          entry.config.destination.x,
          entry.config.destination.z,
        );
        if (dist <= CIVILIAN_DELIVERY_DROPOFF_RADIUS_M + 2.5) {
          const los = this.checkLineOfSight(
            params.playerX,
            params.playerZ,
            entry.config.destination.x,
            entry.config.destination.z,
          );
          return evaluateCivilianAssistanceDropoffPrompt({
            distanceToDropoff: dist,
            inVehicle: params.inVehicle,
            vehicleSpeedMs: params.vehicleSpeedMs,
            hasLineOfSight: los,
            destinationLabel: entry.config.destinationLabel,
          }).prompt;
        }
      }
      return null;
    }

    if (active !== null) return null;

    let bestPrompt: string | null = null;
    let bestDist = Infinity;

    for (let i = 0; i < params.availableInstances.length; i++) {
      const inst = params.availableInstances[i];
      if (
        inst.state !== DynamicEventState.Available ||
        inst.definition.category !== DynamicEventCategory.CivilianAssistance
      ) {
        continue;
      }
      const cfg = getCivilianAssistanceConfig(inst.definition);
      const live = this.liveEncounters.get(inst.id);
      const ax = live?.vehBody?.x ?? live?.npcX ?? inst.definition.position.x;
      const az = live?.vehBody?.z ?? live?.npcZ ?? inst.definition.position.z;
      const dist = dist2D(params.playerX, params.playerZ, ax, az);
      if (dist >= bestDist) continue;
      const los = this.checkLineOfSight(params.playerX, params.playerZ, ax, az);
      const res = evaluateCivilianAssistanceAcceptPrompt({
        style: cfg.assistanceStyle,
        distance: dist,
        interactionDistance: cfg.interactionDistance,
        requiresOnFootForAccept: cfg.requiresOnFootForAccept,
        requiresVehicle: cfg.requiresVehicle,
        inVehicle: params.inVehicle,
        vehicleSpeedMs: params.vehicleSpeedMs,
        hasLineOfSight: los,
        hasActiveMission: params.hasActiveMission,
        hasActiveStreetActivity: params.hasActiveStreetActivity,
      });
      if (res.prompt) {
        bestDist = dist;
        bestPrompt = res.prompt;
      }
    }

    return bestPrompt;
  }

  public getMinimapBlipsForEvent(
    inst: Readonly<DynamicEventRuntimeInstance>,
  ): MinimapBlip[] {
    if (inst.definition.category !== DynamicEventCategory.CivilianAssistance) {
      return [];
    }
    const cfg = getCivilianAssistanceConfig(inst.definition);
    const live = this.liveEncounters.get(inst.id);
    const accentColor =
      cfg.assistanceStyle === 'rescue'
        ? '#34d399'
        : cfg.assistanceStyle === 'delivery'
          ? '#2dd4bf'
          : '#38bdf8';

    if (inst.state === DynamicEventState.Available) {
      const x = live?.vehBody?.x ?? live?.npcX ?? inst.definition.position.x;
      const z = live?.vehBody?.z ?? live?.npcZ ?? inst.definition.position.z;
      return [
        {
          x,
          z,
          kind: 'event',
          color: accentColor,
          label: inst.definition.name,
          eventCategory: DynamicEventCategory.CivilianAssistance,
          markerRole:
            cfg.assistanceStyle === 'delivery' ? 'assistance_pickup' : 'assistance_start',
        },
      ];
    }

    if (inst.state !== DynamicEventState.Active) return [];

    const out: MinimapBlip[] = [];
    if (cfg.assistanceStyle === 'rescue') {
      if (live) {
        out.push({
          x: live.npcX,
          z: live.npcZ,
          kind: 'event',
          color: '#34d399',
          label: 'Civilian',
          eventCategory: DynamicEventCategory.CivilianAssistance,
          markerRole: 'assistance_npc',
        });
      }
      out.push({
        x: cfg.destination.x,
        z: cfg.destination.z,
        kind: 'event',
        color: '#10b981',
        label: cfg.destinationLabel,
        eventCategory: DynamicEventCategory.CivilianAssistance,
        markerRole: 'assistance_dropoff',
      });
      return out;
    }

    if (cfg.assistanceStyle === 'delivery') {
      out.push({
        x: cfg.destination.x,
        z: cfg.destination.z,
        kind: 'event',
        color: '#2dd4bf',
        label: cfg.destinationLabel,
        eventCategory: DynamicEventCategory.CivilianAssistance,
        markerRole: 'assistance_dropoff',
      });
      return out;
    }

    // Escort
    if (live?.vehBody) {
      out.push({
        x: live.vehBody.x,
        z: live.vehBody.z,
        kind: 'event',
        color: '#38bdf8',
        label: 'Escort Vehicle',
        eventCategory: DynamicEventCategory.CivilianAssistance,
        markerRole: 'assistance_escort_veh',
      });
    }
    out.push({
      x: cfg.destination.x,
      z: cfg.destination.z,
      kind: 'event',
      color: '#10b981',
      label: cfg.destinationLabel,
      eventCategory: DynamicEventCategory.CivilianAssistance,
      markerRole: 'assistance_escort_dest',
    });
    return out;
  }

  public enrichHudSummary(
    summary: DynamicEventHudSummary | null,
    playerX: number,
    playerZ: number,
  ): DynamicEventHudSummary | null {
    if (!summary || summary.category !== DynamicEventCategory.CivilianAssistance) {
      return summary;
    }
    const entry = this.liveEncounters.get(summary.eventId);
    if (!entry) return summary;

    const cfg = entry.config;
    let distToTargetM = 0;
    let distToPartnerM: number | null = null;
    let maxPartnerDistanceM: number | null = null;

    if (entry.style === 'rescue') {
      distToTargetM = dist2D(entry.npcX, entry.npcZ, cfg.destination.x, cfg.destination.z);
      distToPartnerM = dist2D(playerX, playerZ, entry.npcX, entry.npcZ);
      maxPartnerDistanceM = cfg.followMaxDistance;
    } else if (entry.style === 'delivery') {
      distToTargetM = dist2D(playerX, playerZ, cfg.destination.x, cfg.destination.z);
    } else if (entry.vehBody) {
      distToTargetM = dist2D(
        entry.vehBody.x,
        entry.vehBody.z,
        cfg.destination.x,
        cfg.destination.z,
      );
      distToPartnerM = dist2D(playerX, playerZ, entry.vehBody.x, entry.vehBody.z);
      maxPartnerDistanceM = cfg.followMaxDistance;
    }

    const accompaniedRatio =
      entry.totalEscortTimeSec > 0
        ? clamp(entry.accompaniedTimeSec / entry.totalEscortTimeSec, 0, 1)
        : 1;

    const meta: CivilianAssistanceHudMeta = {
      style: entry.style,
      stage:
        entry.stage === 'available'
          ? entry.style === 'delivery'
            ? 'pickup'
            : entry.style === 'escort'
              ? 'escorting'
              : 'guiding'
          : entry.stage,
      destinationLabel: cfg.destinationLabel,
      distanceToTargetM: Math.round(distToTargetM),
      distanceToPartnerM: distToPartnerM !== null ? Math.round(distToPartnerM) : null,
      maxPartnerDistanceM: maxPartnerDistanceM !== null ? Math.round(maxPartnerDistanceM) : null,
      graceRemainingSec: entry.separated ? Math.ceil(entry.graceRemainingSec) : null,
      packageCollected: entry.packageCollected,
      escortWaypointIndex: entry.escortWaypointIndex,
      escortWaypointTotal: cfg.escortWaypoints.length,
      accompaniedRatio,
    };

    return {
      ...summary,
      civilianAssistance: meta,
    };
  }

  /**
   * Advances pulsing beacons, rotating delivery crate, idle pedestrian animations,
   * and escort vehicle headlights. Must NOT run while paused.
   */
  public updateVisuals(dt: number, nightFactor: number): void {
    if (this.disposed || this.liveEncounters.size === 0) return;
    const safeDt = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.05);
    if (safeDt <= 0) return;

    this.animTime += safeDt;
    const pulse = 0.72 + Math.sin(this.animTime * 4.2) * 0.24;
    const colOpacity = 0.16 + Math.sin(this.animTime * 3.1) * 0.06;

    for (const entry of this.liveEncounters.values()) {
      if (entry.npcVisual) {
        if (entry.stage === 'available') {
          // Idle breathing / subtle stance animation while waiting
          stepPedestrianAnimation(entry.pedAnim, {
            dt: safeDt,
            actualSpeed: 0,
            headingDelta: 0,
            state: 'idle',
            heightScale: entry.npcVisual.pedRig.heightScale,
          });
          applyPedestrianPoseToRig(entry.npcVisual.pedRig, entry.pedAnim);
        }
        entry.npcVisual.startBeacon.ringMat.opacity = pulse;
        entry.npcVisual.startBeacon.columnMat.opacity = colOpacity;
        entry.npcVisual.destBeacon.ringMat.opacity = pulse;
        entry.npcVisual.destBeacon.columnMat.opacity = colOpacity;

        if (entry.npcVisual.pickupParcel && entry.npcVisual.pickupParcel.visible) {
          const baseY =
            evaluateWorldGroundY(
              entry.npcVisual.pickupParcel.position.x,
              entry.npcVisual.pickupParcel.position.z,
            ) + 0.44;
          entry.npcVisual.pickupParcel.position.y =
            baseY + Math.sin(this.animTime * 3.0) * 0.05;
          entry.npcVisual.pickupParcel.rotation.y += safeDt * 1.1;
        }
      }

      if (entry.vehStartBeacon) {
        entry.vehStartBeacon.ringMat.opacity = pulse;
        entry.vehStartBeacon.columnMat.opacity = colOpacity;
      }
      if (entry.vehDestBeacon) {
        entry.vehDestBeacon.ringMat.opacity = pulse;
        entry.vehDestBeacon.columnMat.opacity = colOpacity;
      }
      if (entry.vehRig) {
        entry.vehRig.headlightMat.emissiveIntensity =
          (entry.stage === 'escorting' ? 1.1 : 0.35) + nightFactor * 2.1;
        (entry.vehRig.headlightBeam.material as THREE.MeshBasicMaterial).opacity =
          entry.stage === 'escorting' ? 0.04 + nightFactor * 0.22 : nightFactor * 0.06;
      }
    }
  }

  public getLiveEncounterCount(): number {
    return this.liveEncounters.size;
  }

  public getLiveEncounterDebugState(eventId: string): CivilianAssistanceDebugState | null {
    const entry = this.liveEncounters.get(eventId);
    if (!entry) return null;
    const accompaniedRatio =
      entry.totalEscortTimeSec > 0
        ? clamp(entry.accompaniedTimeSec / entry.totalEscortTimeSec, 0, 1)
        : 1;
    return {
      eventId,
      style: entry.style,
      stage: entry.stage,
      npcX: entry.npcX,
      npcZ: entry.npcZ,
      npcWaypointIndex: entry.npcWaypointIndex,
      packageCollected: entry.packageCollected,
      escortX: entry.vehBody ? entry.vehBody.x : null,
      escortZ: entry.vehBody ? entry.vehBody.z : null,
      escortSpeedMs: entry.vehBody ? Math.hypot(entry.vehBody.vx, entry.vehBody.vz) : null,
      escortWaypointIndex: entry.escortWaypointIndex,
      graceRemainingSec: entry.graceRemainingSec,
      separated: entry.separated,
      accompaniedRatio,
    };
  }

  public clearAll(): void {
    const wasCarrying = this.isCarryingParcel();
    for (const id of Array.from(this.liveEncounters.keys())) {
      this.removeLiveEncounter(id);
    }
    this.pooledFootprints.length = 0;
    if (wasCarrying) {
      this.onParcelCarryChanged?.(false);
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.clearAll();
  }
}

export { disposeSharedCivilianAssistanceAssets };
