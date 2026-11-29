import { DistrictId, Vec2, VehicleSpec } from '../types';
import { CIVILIAN_SEDAN_SPEC, TRAFFIC_COLORS, VEHICLE_CATALOG } from '../world/cityData';
import {
  DynamicEventCategory,
  DynamicEventDefinition,
  RoadIncidentCategoryConfig,
  RoadIncidentStyle,
} from './eventTypes';

export interface ResolvedRoadIncidentConfig {
  readonly incidentStyle: RoadIncidentStyle;
  readonly roadAxis: 'ns' | 'ew';
  readonly laneOffset: number;
  readonly requiresOnFoot: boolean;
  readonly interactionDistance: number;
  readonly interactionOffset: Vec2;
  readonly clearanceRadius: number;
}

export interface IncidentVehiclePlacement {
  readonly idSuffix: string;
  readonly spec: VehicleSpec;
  readonly color: number;
  readonly x: number;
  readonly z: number;
  readonly heading: number;
  readonly roll: number;
  readonly pitch: number;
  readonly hasPoppedHood: boolean;
  readonly hasHazardBlinkers: boolean;
  readonly hasSmoke: boolean;
}

export interface IncidentBarrierPlacement {
  readonly idSuffix: string;
  readonly x: number;
  readonly z: number;
  readonly heading: number;
  readonly width: number;
  readonly depth: number;
}

export interface IncidentConePlacement {
  readonly x: number;
  readonly z: number;
}

export interface IncidentTrianglePlacement {
  readonly x: number;
  readonly z: number;
  readonly heading: number;
}

export interface IncidentDebrisPlacement {
  readonly x: number;
  readonly z: number;
  readonly rotY: number;
  readonly scale: number;
}

export interface RoadIncidentSceneLayout {
  readonly style: RoadIncidentStyle;
  readonly vehicles: readonly IncidentVehiclePlacement[];
  readonly barriers: readonly IncidentBarrierPlacement[];
  readonly cones: readonly IncidentConePlacement[];
  readonly triangles: readonly IncidentTrianglePlacement[];
  readonly debris: readonly IncidentDebrisPlacement[];
  readonly interactionPoint: Vec2;
}

export const ROAD_INCIDENT_REWARDS: Readonly<Record<RoadIncidentStyle, number>> = {
  accident: 250,
  blocked_lane: 210,
  stranded_vehicle: 175,
};

/**
 * Deterministic, hand-verified Road Incidents distributed evenly across all 5 city districts
 * (3 per district = 15 total, covering all 3 incident styles in every district).
 * All positions sit squarely on paved road corridors outside crosswalk bands,
 * Vice Tokens, Street Activities, and parked starter vehicles.
 */
export const ROAD_INCIDENTS: readonly DynamicEventDefinition[] = [
  // =========================================================================
  // OCEAN DRIVE (3)
  // =========================================================================
  {
    id: 'road_ocean_accident',
    category: DynamicEventCategory.RoadIncident,
    name: 'Ocean Drive Fender Bender',
    description: 'Two coastal commuters collided mid-block near the palm promenade.',
    district: DistrictId.OceanDrive,
    position: { x: 96, z: 64 },
    activationRadius: 20,
    abandonRadius: 55,
    availableDurationSec: 78,
    activeDurationSec: 125,
    cooldownSec: 250,
    reward: { money: ROAD_INCIDENT_REWARDS.accident, label: 'Roadside Response' },
    repeatable: true,
    requiresVehicle: false,
    canAbandon: true,
    spawnConditions: {
      minDistanceFromPlayer: 24,
      maxDistanceFromPlayer: 140,
      forbidDuringMission: true,
      forbidDuringStreetActivity: true,
      maxWantedStars: 2,
      weight: 1.15,
    },
    categoryConfig: {
      kind: DynamicEventCategory.RoadIncident,
      incidentStyle: 'accident',
      roadAxis: 'ns',
      laneOffset: -2.0,
      requiresOnFoot: true,
      interactionDistance: 4.3,
      interactionOffset: { x: 2.3, z: -2.4 },
      clearanceRadius: 2.2,
    },
  },
  {
    id: 'road_ocean_stranded',
    category: DynamicEventCategory.RoadIncident,
    name: 'Coral St Overheated Cruiser',
    description: 'A tourist sedan pulled onto the eastbound shoulder with radiator steam.',
    district: DistrictId.OceanDrive,
    position: { x: 64, z: -32 },
    activationRadius: 20,
    abandonRadius: 55,
    availableDurationSec: 75,
    activeDurationSec: 120,
    cooldownSec: 240,
    reward: { money: ROAD_INCIDENT_REWARDS.stranded_vehicle, label: 'Roadside Assist' },
    repeatable: true,
    requiresVehicle: false,
    canAbandon: true,
    spawnConditions: {
      minDistanceFromPlayer: 26,
      maxDistanceFromPlayer: 140,
      forbidDuringMission: true,
      forbidDuringStreetActivity: true,
      maxWantedStars: 2,
      weight: 1.05,
    },
    categoryConfig: {
      kind: DynamicEventCategory.RoadIncident,
      incidentStyle: 'stranded_vehicle',
      roadAxis: 'ew',
      laneOffset: 4.2,
      requiresOnFoot: true,
      interactionDistance: 4.3,
      interactionOffset: { x: 2.2, z: 1.6 },
      clearanceRadius: 2.0,
    },
  },
  {
    id: 'road_ocean_blocked',
    category: DynamicEventCategory.RoadIncident,
    name: 'Palm Shore Utility Blockage',
    description: 'A service truck and safety barriers are restricting one lane.',
    district: DistrictId.OceanDrive,
    position: { x: 64, z: -96 },
    activationRadius: 20,
    abandonRadius: 55,
    availableDurationSec: 75,
    activeDurationSec: 120,
    cooldownSec: 245,
    reward: { money: ROAD_INCIDENT_REWARDS.blocked_lane, label: 'Lane Clearance' },
    repeatable: true,
    requiresVehicle: false,
    canAbandon: true,
    spawnConditions: {
      minDistanceFromPlayer: 26,
      maxDistanceFromPlayer: 140,
      forbidDuringMission: true,
      forbidDuringStreetActivity: true,
      maxWantedStars: 2,
      weight: 1.0,
    },
    categoryConfig: {
      kind: DynamicEventCategory.RoadIncident,
      incidentStyle: 'blocked_lane',
      roadAxis: 'ew',
      laneOffset: -3.2,
      requiresOnFoot: false,
      interactionDistance: 4.9,
      interactionOffset: { x: 0.4, z: -0.6 },
      clearanceRadius: 2.0,
    },
  },

  // =========================================================================
  // DOWNTOWN VICE (3)
  // =========================================================================
  {
    id: 'road_downtown_accident',
    category: DynamicEventCategory.RoadIncident,
    name: 'Vice Blvd Mid-Block Collision',
    description: 'Two vehicles clipped mid-block along Vice Blvd near the downtown core.',
    district: DistrictId.Downtown,
    position: { x: -32, z: 0 },
    activationRadius: 20,
    abandonRadius: 55,
    availableDurationSec: 80,
    activeDurationSec: 125,
    cooldownSec: 255,
    reward: { money: ROAD_INCIDENT_REWARDS.accident, label: 'Roadside Response' },
    repeatable: true,
    requiresVehicle: false,
    canAbandon: true,
    spawnConditions: {
      minDistanceFromPlayer: 26,
      maxDistanceFromPlayer: 140,
      forbidDuringMission: true,
      forbidDuringStreetActivity: true,
      maxWantedStars: 2,
      weight: 1.1,
    },
    categoryConfig: {
      kind: DynamicEventCategory.RoadIncident,
      incidentStyle: 'accident',
      roadAxis: 'ns',
      laneOffset: 1.8,
      requiresOnFoot: true,
      interactionDistance: 4.3,
      interactionOffset: { x: -2.2, z: -2.4 },
      clearanceRadius: 2.2,
    },
  },
  {
    id: 'road_downtown_stranded',
    category: DynamicEventCategory.RoadIncident,
    name: 'Vice Blvd Disabled Sedan',
    description: 'A commuter stalled along the Vice Tower curb with hazard lights flashing.',
    district: DistrictId.Downtown,
    position: { x: -32, z: -78 },
    activationRadius: 20,
    abandonRadius: 55,
    availableDurationSec: 75,
    activeDurationSec: 120,
    cooldownSec: 240,
    reward: { money: ROAD_INCIDENT_REWARDS.stranded_vehicle, label: 'Roadside Assist' },
    repeatable: true,
    requiresVehicle: false,
    canAbandon: true,
    spawnConditions: {
      minDistanceFromPlayer: 26,
      maxDistanceFromPlayer: 140,
      forbidDuringMission: true,
      forbidDuringStreetActivity: true,
      maxWantedStars: 2,
      weight: 1.0,
    },
    categoryConfig: {
      kind: DynamicEventCategory.RoadIncident,
      incidentStyle: 'stranded_vehicle',
      roadAxis: 'ns',
      laneOffset: -4.2,
      requiresOnFoot: true,
      interactionDistance: 4.3,
      interactionOffset: { x: -1.6, z: -2.2 },
      clearanceRadius: 2.0,
    },
  },
  {
    id: 'road_downtown_blocked',
    category: DynamicEventCategory.RoadIncident,
    name: 'North Bayfront Roadwork Barrier',
    description: 'Cones and a service rig are closing the northern eastbound lane.',
    district: DistrictId.Downtown,
    position: { x: 0, z: -96 },
    activationRadius: 20,
    abandonRadius: 55,
    availableDurationSec: 75,
    activeDurationSec: 120,
    cooldownSec: 245,
    reward: { money: ROAD_INCIDENT_REWARDS.blocked_lane, label: 'Lane Clearance' },
    repeatable: true,
    requiresVehicle: false,
    canAbandon: true,
    spawnConditions: {
      minDistanceFromPlayer: 26,
      maxDistanceFromPlayer: 140,
      forbidDuringMission: true,
      forbidDuringStreetActivity: true,
      maxWantedStars: 2,
      weight: 1.0,
    },
    categoryConfig: {
      kind: DynamicEventCategory.RoadIncident,
      incidentStyle: 'blocked_lane',
      roadAxis: 'ew',
      laneOffset: 3.2,
      requiresOnFoot: false,
      interactionDistance: 4.9,
      interactionOffset: { x: -0.4, z: 0.6 },
      clearanceRadius: 2.0,
    },
  },

  // =========================================================================
  // CORAL HEIGHTS / RESIDENTIAL (3)
  // =========================================================================
  {
    id: 'road_residential_accident',
    category: DynamicEventCategory.RoadIncident,
    name: 'Coral Shore Cross-Traffic Wreck',
    description: 'Two neighbourhood cars tangled along Coral North Shore Blvd.',
    district: DistrictId.Residential,
    position: { x: -78, z: -96 },
    activationRadius: 20,
    abandonRadius: 55,
    availableDurationSec: 78,
    activeDurationSec: 125,
    cooldownSec: 250,
    reward: { money: ROAD_INCIDENT_REWARDS.accident, label: 'Roadside Response' },
    repeatable: true,
    requiresVehicle: false,
    canAbandon: true,
    spawnConditions: {
      minDistanceFromPlayer: 26,
      maxDistanceFromPlayer: 140,
      forbidDuringMission: true,
      forbidDuringStreetActivity: true,
      maxWantedStars: 2,
      weight: 1.05,
    },
    categoryConfig: {
      kind: DynamicEventCategory.RoadIncident,
      incidentStyle: 'accident',
      roadAxis: 'ew',
      laneOffset: 1.8,
      requiresOnFoot: true,
      interactionDistance: 4.3,
      interactionOffset: { x: -2.4, z: -2.1 },
      clearanceRadius: 2.2,
    },
  },
  {
    id: 'road_residential_stranded',
    category: DynamicEventCategory.RoadIncident,
    name: 'Harbour Way North Breakdown',
    description: 'A resident sedan broke down along the Coral Heights villas curb.',
    district: DistrictId.Residential,
    position: { x: -96, z: -80 },
    activationRadius: 20,
    abandonRadius: 55,
    availableDurationSec: 75,
    activeDurationSec: 120,
    cooldownSec: 240,
    reward: { money: ROAD_INCIDENT_REWARDS.stranded_vehicle, label: 'Roadside Assist' },
    repeatable: true,
    requiresVehicle: false,
    canAbandon: true,
    spawnConditions: {
      minDistanceFromPlayer: 26,
      maxDistanceFromPlayer: 140,
      forbidDuringMission: true,
      forbidDuringStreetActivity: true,
      maxWantedStars: 2,
      weight: 1.0,
    },
    categoryConfig: {
      kind: DynamicEventCategory.RoadIncident,
      incidentStyle: 'stranded_vehicle',
      roadAxis: 'ns',
      laneOffset: 4.2,
      requiresOnFoot: true,
      interactionDistance: 4.3,
      interactionOffset: { x: 1.6, z: -2.2 },
      clearanceRadius: 2.0,
    },
  },
  {
    id: 'road_residential_blocked',
    category: DynamicEventCategory.RoadIncident,
    name: 'Bayside Park Utility Lane Closure',
    description: 'A parked utility vehicle and road barrier are narrowing Coral Heights West.',
    district: DistrictId.Residential,
    position: { x: -96, z: -12 },
    activationRadius: 20,
    abandonRadius: 55,
    availableDurationSec: 75,
    activeDurationSec: 120,
    cooldownSec: 245,
    reward: { money: ROAD_INCIDENT_REWARDS.blocked_lane, label: 'Lane Clearance' },
    repeatable: true,
    requiresVehicle: false,
    canAbandon: true,
    spawnConditions: {
      minDistanceFromPlayer: 26,
      maxDistanceFromPlayer: 140,
      forbidDuringMission: true,
      forbidDuringStreetActivity: true,
      maxWantedStars: 2,
      weight: 1.0,
    },
    categoryConfig: {
      kind: DynamicEventCategory.RoadIncident,
      incidentStyle: 'blocked_lane',
      roadAxis: 'ns',
      laneOffset: -3.2,
      requiresOnFoot: false,
      interactionDistance: 4.9,
      interactionOffset: { x: -0.6, z: -0.4 },
      clearanceRadius: 2.0,
    },
  },

  // =========================================================================
  // INDUSTRIAL HARBOUR (3)
  // =========================================================================
  {
    id: 'road_harbour_accident',
    category: DynamicEventCategory.RoadIncident,
    name: 'Harbour Dockside Pileup',
    description: 'A dockworker SUV and sedan tangled outside Warehouse 1.',
    district: DistrictId.Harbour,
    position: { x: -96, z: 64 },
    activationRadius: 20,
    abandonRadius: 55,
    availableDurationSec: 78,
    activeDurationSec: 125,
    cooldownSec: 250,
    reward: { money: ROAD_INCIDENT_REWARDS.accident, label: 'Roadside Response' },
    repeatable: true,
    requiresVehicle: false,
    canAbandon: true,
    spawnConditions: {
      minDistanceFromPlayer: 26,
      maxDistanceFromPlayer: 140,
      forbidDuringMission: true,
      forbidDuringStreetActivity: true,
      maxWantedStars: 2,
      weight: 1.1,
    },
    categoryConfig: {
      kind: DynamicEventCategory.RoadIncident,
      incidentStyle: 'accident',
      roadAxis: 'ns',
      laneOffset: -2.0,
      requiresOnFoot: true,
      interactionDistance: 4.3,
      interactionOffset: { x: 2.3, z: -2.4 },
      clearanceRadius: 2.2,
    },
  },
  {
    id: 'road_harbour_stranded',
    category: DynamicEventCategory.RoadIncident,
    name: 'West Quay Stalled Hauler',
    description: 'A harbour SUV lost power near the cold-storage pier gate.',
    district: DistrictId.Harbour,
    position: { x: -96, z: 12 },
    activationRadius: 20,
    abandonRadius: 55,
    availableDurationSec: 75,
    activeDurationSec: 120,
    cooldownSec: 240,
    reward: { money: ROAD_INCIDENT_REWARDS.stranded_vehicle, label: 'Roadside Assist' },
    repeatable: true,
    requiresVehicle: false,
    canAbandon: true,
    spawnConditions: {
      minDistanceFromPlayer: 26,
      maxDistanceFromPlayer: 140,
      forbidDuringMission: true,
      forbidDuringStreetActivity: true,
      maxWantedStars: 2,
      weight: 1.0,
    },
    categoryConfig: {
      kind: DynamicEventCategory.RoadIncident,
      incidentStyle: 'stranded_vehicle',
      roadAxis: 'ns',
      laneOffset: 4.2,
      requiresOnFoot: true,
      interactionDistance: 4.3,
      interactionOffset: { x: 1.6, z: -2.2 },
      clearanceRadius: 2.0,
    },
  },
  {
    id: 'road_harbour_blocked',
    category: DynamicEventCategory.RoadIncident,
    name: 'Quay Blvd Freight Obstruction',
    description: 'Temporary freight barriers are holding up eastbound harbour traffic.',
    district: DistrictId.Harbour,
    position: { x: -48, z: 96 },
    activationRadius: 20,
    abandonRadius: 55,
    availableDurationSec: 75,
    activeDurationSec: 120,
    cooldownSec: 245,
    reward: { money: ROAD_INCIDENT_REWARDS.blocked_lane, label: 'Lane Clearance' },
    repeatable: true,
    requiresVehicle: false,
    canAbandon: true,
    spawnConditions: {
      minDistanceFromPlayer: 26,
      maxDistanceFromPlayer: 140,
      forbidDuringMission: true,
      forbidDuringStreetActivity: true,
      maxWantedStars: 2,
      weight: 1.0,
    },
    categoryConfig: {
      kind: DynamicEventCategory.RoadIncident,
      incidentStyle: 'blocked_lane',
      roadAxis: 'ew',
      laneOffset: 3.2,
      requiresOnFoot: false,
      interactionDistance: 4.9,
      interactionOffset: { x: -0.4, z: 0.6 },
      clearanceRadius: 2.0,
    },
  },

  // =========================================================================
  // NEON MILE / ENTERTAINMENT (3)
  // =========================================================================
  {
    id: 'road_entertainment_accident',
    category: DynamicEventCategory.RoadIncident,
    name: 'Velvet Strip Midnight Crash',
    description: 'Two club-district cars spun across the avenue outside Club Velvet.',
    district: DistrictId.Entertainment,
    position: { x: -32, z: 79 },
    activationRadius: 20,
    abandonRadius: 55,
    availableDurationSec: 78,
    activeDurationSec: 125,
    cooldownSec: 250,
    reward: { money: ROAD_INCIDENT_REWARDS.accident, label: 'Roadside Response' },
    repeatable: true,
    requiresVehicle: false,
    canAbandon: true,
    spawnConditions: {
      minDistanceFromPlayer: 26,
      maxDistanceFromPlayer: 140,
      forbidDuringMission: true,
      forbidDuringStreetActivity: true,
      maxWantedStars: 2,
      weight: 1.1,
    },
    categoryConfig: {
      kind: DynamicEventCategory.RoadIncident,
      incidentStyle: 'accident',
      roadAxis: 'ns',
      laneOffset: 1.8,
      requiresOnFoot: true,
      interactionDistance: 4.3,
      interactionOffset: { x: -2.2, z: -2.4 },
      clearanceRadius: 2.2,
    },
  },
  {
    id: 'road_entertainment_stranded',
    category: DynamicEventCategory.RoadIncident,
    name: 'Solaris Strip Stranded Valet Sedan',
    description: 'A luxury sedan stalled on the Bayfront South curb near the theaters.',
    district: DistrictId.Entertainment,
    position: { x: 32, z: 48 },
    activationRadius: 20,
    abandonRadius: 55,
    availableDurationSec: 75,
    activeDurationSec: 120,
    cooldownSec: 240,
    reward: { money: ROAD_INCIDENT_REWARDS.stranded_vehicle, label: 'Roadside Assist' },
    repeatable: true,
    requiresVehicle: false,
    canAbandon: true,
    spawnConditions: {
      minDistanceFromPlayer: 26,
      maxDistanceFromPlayer: 140,
      forbidDuringMission: true,
      forbidDuringStreetActivity: true,
      maxWantedStars: 2,
      weight: 1.0,
    },
    categoryConfig: {
      kind: DynamicEventCategory.RoadIncident,
      incidentStyle: 'stranded_vehicle',
      roadAxis: 'ns',
      laneOffset: -4.2,
      requiresOnFoot: true,
      interactionDistance: 4.3,
      interactionOffset: { x: -1.6, z: -2.2 },
      clearanceRadius: 2.0,
    },
  },
  {
    id: 'road_entertainment_blocked',
    category: DynamicEventCategory.RoadIncident,
    name: 'Neon Mile Stage Rigging Blockage',
    description: 'Cones and a crew utility truck are closing the westbound Neon Mile lane.',
    district: DistrictId.Entertainment,
    position: { x: -14, z: 32 },
    activationRadius: 20,
    abandonRadius: 55,
    availableDurationSec: 75,
    activeDurationSec: 120,
    cooldownSec: 245,
    reward: { money: ROAD_INCIDENT_REWARDS.blocked_lane, label: 'Lane Clearance' },
    repeatable: true,
    requiresVehicle: false,
    canAbandon: true,
    spawnConditions: {
      minDistanceFromPlayer: 26,
      maxDistanceFromPlayer: 140,
      forbidDuringMission: true,
      forbidDuringStreetActivity: true,
      maxWantedStars: 2,
      weight: 1.0,
    },
    categoryConfig: {
      kind: DynamicEventCategory.RoadIncident,
      incidentStyle: 'blocked_lane',
      roadAxis: 'ew',
      laneOffset: -3.2,
      requiresOnFoot: false,
      interactionDistance: 4.9,
      interactionOffset: { x: 0.4, z: -0.6 },
      clearanceRadius: 2.0,
    },
  },
] as const;

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function getRoadIncidentConfig(
  def: DynamicEventDefinition,
): ResolvedRoadIncidentConfig {
  const cfg = def.categoryConfig as RoadIncidentCategoryConfig | undefined;
  const style: RoadIncidentStyle = cfg?.incidentStyle ?? 'accident';
  const roadAxis: 'ns' | 'ew' = cfg?.roadAxis ?? 'ns';
  const defaultLaneOffset =
    style === 'stranded_vehicle' ? 4.2 : style === 'blocked_lane' ? 3.2 : -1.8;
  const laneOffset = cfg?.laneOffset ?? defaultLaneOffset;
  const requiresOnFoot = cfg?.requiresOnFoot ?? style !== 'blocked_lane';
  const interactionDistance =
    cfg?.interactionDistance ?? (style === 'blocked_lane' ? 4.9 : 4.3);
  const interactionOffset = cfg?.interactionOffset ?? { x: 0, z: 0 };
  const clearanceRadius = cfg?.clearanceRadius ?? 2.0;

  return {
    incidentStyle: style,
    roadAxis,
    laneOffset,
    requiresOnFoot,
    interactionDistance,
    interactionOffset,
    clearanceRadius,
  };
}

export function getRoadIncidentInteractionPoint(def: DynamicEventDefinition): Vec2 {
  const cfg = getRoadIncidentConfig(def);
  return {
    x: def.position.x + cfg.interactionOffset.x,
    z: def.position.z + cfg.interactionOffset.z,
  };
}

export function getRoadIncidentObjectiveText(
  def: DynamicEventDefinition,
  inRange = false,
  inVehicle = false,
  vehicleSpeedMs = 0,
): string {
  const cfg = getRoadIncidentConfig(def);
  if (cfg.incidentStyle === 'accident') {
    if (inRange && inVehicle) return 'Exit your vehicle [F] to investigate the accident';
    if (inRange) return 'Press [E] to assist motorists & clear accident';
    return 'Approach on foot and press [E] to investigate accident';
  }
  if (cfg.incidentStyle === 'stranded_vehicle') {
    if (inRange && inVehicle) return 'Exit your vehicle [F] to assist the stranded driver';
    if (inRange) return 'Press [E] to help restart the stranded vehicle';
    return 'Pull up, exit vehicle, and press [E] to assist driver';
  }
  if (inRange && inVehicle && vehicleSpeedMs > 3.5) {
    return 'Slow down and press [E] to clear the blocked lane';
  }
  if (inRange) return 'Press [E] to clear the lane obstruction';
  return 'Stop beside the obstruction and press [E] to clear lane';
}

export function evaluateRoadIncidentInteractionPrompt(params: {
  style: RoadIncidentStyle;
  distanceToTarget: number;
  interactionDistance: number;
  hasLineOfSight: boolean;
  inVehicle: boolean;
  vehicleSpeedMs: number;
}): { canTriggerAction: boolean; prompt: string | null } {
  const { style, distanceToTarget, interactionDistance, hasLineOfSight, inVehicle, vehicleSpeedMs } =
    params;

  if (!hasLineOfSight) {
    return { canTriggerAction: false, prompt: null };
  }

  if (style === 'blocked_lane') {
    if (distanceToTarget <= interactionDistance) {
      if (inVehicle && vehicleSpeedMs > 3.5) {
        return {
          canTriggerAction: false,
          prompt: 'Slow Down to Clear Blocked Lane',
        };
      }
      return {
        canTriggerAction: true,
        prompt: 'Press [E] to Clear Blocked Lane',
      };
    }
    if (distanceToTarget <= 7.8 && inVehicle && vehicleSpeedMs > 3.5) {
      return {
        canTriggerAction: false,
        prompt: 'Slow Down Near Roadwork to Clear Lane [E]',
      };
    }
    return { canTriggerAction: false, prompt: null };
  }

  const isAccident = style === 'accident';
  if (inVehicle) {
    if (distanceToTarget <= Math.max(6.2, interactionDistance + 1.8)) {
      return {
        canTriggerAction: false,
        prompt: isAccident
          ? 'Press [F] to Exit Vehicle & Investigate Accident'
          : 'Press [F] to Exit Vehicle & Assist Motorist',
      };
    }
    return { canTriggerAction: false, prompt: null };
  }

  if (distanceToTarget <= interactionDistance) {
    return {
      canTriggerAction: true,
      prompt: isAccident
        ? 'Press [E] to Investigate & Clear Accident'
        : 'Press [E] to Assist Stranded Motorist',
    };
  }
  return { canTriggerAction: false, prompt: null };
}

/**
 * Pure deterministic layout solver computing exact vehicle, barrier, cone, warning triangle,
 * and debris placements strictly within the 14m asphalt corridor for each incident style.
 */
export function buildRoadIncidentSceneLayout(
  def: DynamicEventDefinition,
): RoadIncidentSceneLayout {
  const cfg = getRoadIncidentConfig(def);
  const seed = hashString(def.id);
  const colorA = TRAFFIC_COLORS[seed % TRAFFIC_COLORS.length];
  const colorB = TRAFFIC_COLORS[(seed + 3) % TRAFFIC_COLORS.length];

  const cx = def.position.x;
  const cz = def.position.z;
  const isNs = cfg.roadAxis === 'ns';
  const baseHeading = isNs ? 0 : -Math.PI / 2;

  // Map road-local (lateral, longitudinal) into world XZ while keeping lateral strictly within ±7m
  const toWorld = (lat: number, lon: number): Vec2 =>
    isNs ? { x: cx + lat, z: cz + lon } : { x: cx + lon, z: cz + lat };

  const sign = cfg.laneOffset >= 0 ? 1 : -1;
  const interactionPoint = getRoadIncidentInteractionPoint(def);

  if (cfg.incidentStyle === 'accident') {
    const pA = toWorld(sign * 1.9, -1.65);
    const pB = toWorld(-sign * 0.45, 2.05);
    const tri = toWorld(sign * 2.4, -6.2);
    const c1 = toWorld(sign * 3.8, -4.6);
    const c2 = toWorld(sign * 0.8, -4.3);
    const c3 = toWorld(-sign * 2.1, 5.2);
    const c4 = toWorld(sign * 1.4, 5.4);
    const d1 = toWorld(sign * 0.6, 0.2);
    const d2 = toWorld(sign * 1.4, 0.7);
    const d3 = toWorld(-sign * 0.2, -0.4);

    return {
      style: 'accident',
      vehicles: [
        {
          idSuffix: '0',
          spec: CIVILIAN_SEDAN_SPEC,
          color: colorA,
          x: pA.x,
          z: pA.z,
          heading: baseHeading + sign * 0.46,
          roll: sign * 0.04,
          pitch: 0.035,
          hasPoppedHood: true,
          hasHazardBlinkers: true,
          hasSmoke: true,
        },
        {
          idSuffix: '1',
          spec:
            seed % 3 === 0
              ? VEHICLE_CATALOG.solstice_royale
              : CIVILIAN_SEDAN_SPEC,
          color: seed % 3 === 0 ? VEHICLE_CATALOG.solstice_royale.color : colorB,
          x: pB.x,
          z: pB.z,
          heading: baseHeading + Math.PI - sign * 0.34,
          roll: -sign * 0.03,
          pitch: -0.025,
          hasPoppedHood: false,
          hasHazardBlinkers: true,
          hasSmoke: false,
        },
      ],
      barriers: [],
      cones: [c1, c2, c3, c4],
      triangles: [{ x: tri.x, z: tri.z, heading: baseHeading }],
      debris: [
        { x: d1.x, z: d1.z, rotY: 0.4, scale: 1.0 },
        { x: d2.x, z: d2.z, rotY: 1.9, scale: 0.85 },
        { x: d3.x, z: d3.z, rotY: 2.7, scale: 1.1 },
      ],
      interactionPoint,
    };
  }

  if (cfg.incidentStyle === 'stranded_vehicle') {
    const laneLat = Math.max(-4.5, Math.min(4.5, cfg.laneOffset));
    const pVeh = toWorld(laneLat, 0);
    const tri = toWorld(laneLat, -4.4);
    const c1 = toWorld(laneLat - sign * 1.35, -2.5);
    const c2 = toWorld(laneLat - sign * 1.45, 0.2);
    const c3 = toWorld(laneLat - sign * 1.35, 2.7);
    const spec =
      seed % 2 === 0 ? VEHICLE_CATALOG.solstice_royale : CIVILIAN_SEDAN_SPEC;
    const vehColor =
      seed % 2 === 0 ? colorA : TRAFFIC_COLORS[(seed + 2) % TRAFFIC_COLORS.length];

    return {
      style: 'stranded_vehicle',
      vehicles: [
        {
          idSuffix: '0',
          spec,
          color: vehColor,
          x: pVeh.x,
          z: pVeh.z,
          heading: baseHeading + (laneLat >= 0 ? -0.06 : 0.06),
          roll: 0,
          pitch: 0.015,
          hasPoppedHood: true,
          hasHazardBlinkers: true,
          hasSmoke: true,
        },
      ],
      barriers: [],
      cones: [c1, c2, c3],
      triangles: [{ x: tri.x, z: tri.z, heading: baseHeading }],
      debris: [],
      interactionPoint,
    };
  }

  // 'blocked_lane': utility vehicle + striped A-frame barrier + tapering cones in ONE lane only
  const laneLat = Math.max(-3.6, Math.min(3.6, cfg.laneOffset));
  const pVeh = toWorld(laneLat, 1.45);
  const pBar = toWorld(laneLat, -2.35);
  const c1 = toWorld(laneLat - sign * 1.55, -4.6);
  const c2 = toWorld(laneLat + sign * 1.45, -4.6);
  const c3 = toWorld(laneLat - sign * 1.4, -0.5);
  const c4 = toWorld(laneLat + sign * 1.45, 4.4);

  return {
    style: 'blocked_lane',
    vehicles: [
      {
        idSuffix: '0',
        spec: VEHICLE_CATALOG.bayside_titan,
        color: 0xd97706, // coastal utility amber
        x: pVeh.x,
        z: pVeh.z,
        heading: baseHeading,
        roll: 0,
        pitch: 0,
        hasPoppedHood: false,
        hasHazardBlinkers: true,
        hasSmoke: false,
      },
    ],
    barriers: [
      {
        idSuffix: 'barrier',
        x: pBar.x,
        z: pBar.z,
        heading: baseHeading,
        width: 2.75,
        depth: 0.72,
      },
    ],
    cones: [c1, c2, c3, c4],
    triangles: [],
    debris: [],
    interactionPoint,
  };
}
