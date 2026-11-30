import * as THREE from 'three';
import { dist2D } from '../core/math';
import {
  COLLISION_MASK,
  ColliderCategory,
  ExternalVehicleFootprint,
  WorldCollisionRegistry,
  evaluateWorldGroundY,
  getVehicleCollisionExtents,
} from '../world/worldCollision';
import {
  DynamicEventActionContext,
  DynamicEventCategory,
  DynamicEventDefinition,
  DynamicEventHandler,
  DynamicEventRuntimeInstance,
  DynamicEventState,
  DynamicEventWorldSnapshot,
} from './eventTypes';
import { doesPointOverlapStreetRace } from './streetRaceData';
import { doesCivilianAssistanceOverlapPoint } from './civilianAssistanceData';
import { doesPointOverlapPoliceCheckpoint } from './policeEncounterData';
import {
  RoadIncidentSceneLayout,
  buildRoadIncidentSceneLayout,
  evaluateRoadIncidentInteractionPrompt,
  getRoadIncidentConfig,
  getRoadIncidentInteractionPoint,
  getRoadIncidentObjectiveText,
} from './roadIncidentData';
import {
  BuiltRoadIncidentScene,
  buildRoadIncidentScene,
  disposeSharedRoadIncidentAssets,
} from './roadIncidentVisuals';

const STRUCTURAL_LOS_BLOCKERS: readonly ColliderCategory[] = [
  'building',
  'container',
  'harbour_cargo',
  'harbour_machinery',
  'coastal_structure',
  'seawall',
];

interface LiveIncidentEntry {
  readonly definition: DynamicEventDefinition;
  readonly layout: RoadIncidentSceneLayout;
  readonly footprints: ExternalVehicleFootprint[];
  readonly scene: BuiltRoadIncidentScene | null;
  readonly smokePoint: { x: number; y: number; z: number } | null;
  smokeAccum: number;
}

export interface RoadIncidentSystemOptions {
  contactShadowMap: THREE.Texture | null;
  worldCollision?: WorldCollisionRegistry;
  headless?: boolean;
}

/**
 * Runtime gameplay, collision-footprint, and 3D scene handler for Road Incidents (Phase 2G-3B).
 * Plugs directly into DynamicEventManager as the DynamicEventCategory.RoadIncident handler.
 */
export class RoadIncidentSystem {
  public readonly root = new THREE.Group();
  private readonly contactShadowMap: THREE.Texture | null;
  private readonly worldCollision?: WorldCollisionRegistry;
  private readonly headless: boolean;

  private readonly liveIncidents = new Map<string, LiveIncidentEntry>();
  private readonly pooledFootprints: ExternalVehicleFootprint[] = [];
  private blinkPhase = 0;
  private disposed = false;

  constructor(options: RoadIncidentSystemOptions) {
    this.contactShadowMap = options.contactShadowMap;
    this.worldCollision = options.worldCollision;
    this.headless = options.headless ?? false;
  }

  public createHandler(): DynamicEventHandler {
    return {
      canSpawn: (def, _world, occupiedInstances) => {
        if (!occupiedInstances) return true;
        for (let i = 0; i < occupiedInstances.length; i++) {
          const other = occupiedInstances[i];
          if (
            other.state !== DynamicEventState.Available &&
            other.state !== DynamicEventState.Active
          ) {
            continue;
          }
          if (other.definition.category === DynamicEventCategory.StreetRace) {
            if (doesPointOverlapStreetRace(other.definition, def.position.x, def.position.z, 28)) {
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
      onMakeAvailable: (inst) => {
        this.ensureLiveIncident(inst.definition);
      },
      onActivate: (inst, world, ctx) => {
        this.ensureLiveIncident(inst.definition);
        const cfg = getRoadIncidentConfig(inst.definition);
        const target = getRoadIncidentInteractionPoint(inst.definition);
        const dist = dist2D(world.playerX, world.playerZ, target.x, target.z);
        const objective = getRoadIncidentObjectiveText(
          inst.definition,
          dist <= cfg.interactionDistance,
          world.inVehicle,
          world.vehicleSpeedMs,
        );
        ctx.setProgress(0, objective);
        ctx.playAudio('event_start');
        ctx.notify(
          inst.definition.name.toUpperCase(),
          objective,
          'gold',
        );
      },
      onUpdateActive: (inst, world, ctx) => {
        this.stepActiveIncident(inst, world, ctx);
      },
      onCleanup: (inst, terminalState, ctx) => {
        this.removeLiveIncident(inst.id);
        if (terminalState === DynamicEventState.Failed) {
          ctx.playAudio('event_fail');
          ctx.notify(
            'INCIDENT UNRESOLVED',
            `${inst.definition.name} — Left the area`,
            'rose',
          );
        }
      },
    };
  }

  private ensureLiveIncident(def: DynamicEventDefinition): LiveIncidentEntry {
    const existing = this.liveIncidents.get(def.id);
    if (existing) return existing;

    const layout = buildRoadIncidentSceneLayout(def);
    const footprints: ExternalVehicleFootprint[] = [];

    for (const v of layout.vehicles) {
      const ext = getVehicleCollisionExtents(v.spec);
      footprints.push({
        id: `incident_${def.id}_${v.idSuffix}`,
        x: v.x,
        z: v.z,
        heading: v.heading,
        halfW: ext.halfW,
        halfD: ext.halfD,
        speed: 0,
      });
    }
    for (const b of layout.barriers) {
      footprints.push({
        id: `incident_${def.id}_${b.idSuffix}`,
        x: b.x,
        z: b.z,
        heading: b.heading,
        halfW: b.width * 0.5,
        halfD: b.depth * 0.5,
        speed: 0,
      });
    }

    let smokePoint: { x: number; y: number; z: number } | null = null;
    for (const v of layout.vehicles) {
      if (v.hasSmoke) {
        const hoodDist = v.spec.length * 0.34;
        const hx = v.x - Math.sin(v.heading) * hoodDist;
        const hz = v.z - Math.cos(v.heading) * hoodDist;
        const hy = evaluateWorldGroundY(hx, hz) + v.spec.height * 0.72;
        smokePoint = { x: hx, y: hy, z: hz };
        break;
      }
    }

    let scene: BuiltRoadIncidentScene | null = null;
    if (!this.headless) {
      scene = buildRoadIncidentScene(layout, this.contactShadowMap);
      this.root.add(scene.root);
    }

    const entry: LiveIncidentEntry = {
      definition: def,
      layout,
      footprints,
      scene,
      smokePoint,
      smokeAccum: 0,
    };
    this.liveIncidents.set(def.id, entry);
    return entry;
  }

  private removeLiveIncident(eventId: string): void {
    const entry = this.liveIncidents.get(eventId);
    if (!entry) return;
    if (entry.scene) {
      this.root.remove(entry.scene.root);
      entry.scene.dispose();
    }
    this.liveIncidents.delete(eventId);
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

  private stepActiveIncident(
    inst: Readonly<DynamicEventRuntimeInstance>,
    world: Readonly<DynamicEventWorldSnapshot>,
    ctx: DynamicEventActionContext,
  ): void {
    const cfg = getRoadIncidentConfig(inst.definition);
    const target = getRoadIncidentInteractionPoint(inst.definition);
    const dist = dist2D(world.playerX, world.playerZ, target.x, target.z);
    const los = this.checkLineOfSight(world.playerX, world.playerZ, target.x, target.z);

    const evalRes = evaluateRoadIncidentInteractionPrompt({
      style: cfg.incidentStyle,
      distanceToTarget: dist,
      interactionDistance: cfg.interactionDistance,
      hasLineOfSight: los,
      inVehicle: world.inVehicle,
      vehicleSpeedMs: world.vehicleSpeedMs,
    });

    const objective = getRoadIncidentObjectiveText(
      inst.definition,
      dist <= cfg.interactionDistance && los,
      world.inVehicle,
      world.vehicleSpeedMs,
    );

    if (evalRes.canTriggerAction) {
      ctx.setProgress(0.55, objective);
      if (world.actionJustPressed) {
        const rewardAmt = Math.round(inst.definition.reward.money);
        const title =
          cfg.incidentStyle === 'blocked_lane'
            ? 'LANE CLEARED'
            : cfg.incidentStyle === 'accident'
              ? 'ACCIDENT RESOLVED'
              : 'MOTORIST ASSISTED';
        ctx.playAudio('event_complete');
        ctx.notify(
          title,
          `${inst.definition.name} · +$${rewardAmt.toLocaleString()}`,
          'emerald',
        );
        ctx.complete();
      }
    } else {
      ctx.setProgress(dist <= cfg.interactionDistance + 2.5 ? 0.25 : 0.1, objective);
    }
  }

  public getVehicleFootprints(): readonly ExternalVehicleFootprint[] {
    this.pooledFootprints.length = 0;
    for (const entry of this.liveIncidents.values()) {
      for (let i = 0; i < entry.footprints.length; i++) {
        this.pooledFootprints.push(entry.footprints[i]);
      }
    }
    return this.pooledFootprints;
  }

  public getLiveIncidentCount(): number {
    return this.liveIncidents.size;
  }

  public getLiveIncidentIds(): string[] {
    return Array.from(this.liveIncidents.keys());
  }

  public getLiveSceneLayout(eventId: string): RoadIncidentSceneLayout | undefined {
    return this.liveIncidents.get(eventId)?.layout;
  }

  /**
   * Computes contextual interaction prompt when player is near a live Road Incident.
   */
  public getContextualPrompt(params: {
    activeEvent: Readonly<DynamicEventRuntimeInstance> | null;
    playerX: number;
    playerZ: number;
    inVehicle: boolean;
    vehicleSpeedMs: number;
  }): string | null {
    const active = params.activeEvent;
    if (!active || active.definition.category !== DynamicEventCategory.RoadIncident) {
      return null;
    }

    const cfg = getRoadIncidentConfig(active.definition);
    const target = getRoadIncidentInteractionPoint(active.definition);
    const dist = dist2D(params.playerX, params.playerZ, target.x, target.z);
    if (dist > Math.max(8.2, cfg.interactionDistance + 2.2)) {
      return null;
    }
    const los = this.checkLineOfSight(params.playerX, params.playerZ, target.x, target.z);
    return evaluateRoadIncidentInteractionPrompt({
      style: cfg.incidentStyle,
      distanceToTarget: dist,
      interactionDistance: cfg.interactionDistance,
      hasLineOfSight: los,
      inVehicle: params.inVehicle,
      vehicleSpeedMs: params.vehicleSpeedMs,
    }).prompt;
  }

  /**
   * Updates hazard flashers and subtle radiator/hood smoke puffs while gameplay is running.
   * Must NOT be called while paused so visual timers freeze cleanly with simulation dt.
   */
  public updateVisuals(
    dt: number,
    nightFactor: number,
    emitSmoke?: (x: number, y: number, z: number, critical: boolean) => void,
  ): void {
    if (this.disposed || this.liveIncidents.size === 0) return;
    const safeDt = Math.min(Math.max(dt, 0), 0.05);
    if (safeDt <= 0) return;

    this.blinkPhase = (this.blinkPhase + safeDt * 1.45) % 1;
    const blinkerOn = this.blinkPhase < 0.5;
    const blinkIntensity = blinkerOn ? 2.4 + nightFactor * 1.1 : 0.12;
    const hlIntensity = 0.2 + nightFactor * 0.85;

    for (const entry of this.liveIncidents.values()) {
      if (entry.scene) {
        for (const hMat of entry.scene.hazardMaterials) {
          hMat.emissiveIntensity = blinkIntensity;
        }
        for (const hlMat of entry.scene.headlightMaterials) {
          hlMat.emissiveIntensity = hlIntensity;
        }
      }
      if (emitSmoke && entry.smokePoint) {
        entry.smokeAccum += safeDt;
        if (entry.smokeAccum >= 0.34) {
          entry.smokeAccum = 0;
          emitSmoke(entry.smokePoint.x, entry.smokePoint.y, entry.smokePoint.z, false);
        }
      }
    }
  }

  public clearAll(): void {
    for (const id of Array.from(this.liveIncidents.keys())) {
      this.removeLiveIncident(id);
    }
    this.pooledFootprints.length = 0;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.clearAll();
  }
}

export { disposeSharedRoadIncidentAssets };
