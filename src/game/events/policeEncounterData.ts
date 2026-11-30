import { DistrictId, Vec2 } from '../types';
import { clamp, dist2D, distSq2D } from '../core/math';
import {
  DynamicEventCategory,
  DynamicEventDefinition,
  PoliceEncounterCategoryConfig,
  PoliceEncounterStyle,
} from './eventTypes';

export const POLICE_ENCOUNTER_REWARDS: Readonly<Record<PoliceEncounterStyle, number>> = {
  suspicious_activity: 125,
  patrol_response: 125,
  pursuit: 200,
};

/** Extra bonus awarded when an active patrol_response upgrades mid-chase to high-intensity pursuit. */
export const POLICE_PATROL_TO_PURSUIT_UPGRADE_BONUS =
  POLICE_ENCOUNTER_REWARDS.pursuit - POLICE_ENCOUNTER_REWARDS.patrol_response; // +$75 -> $200 total

export const POLICE_CHECKPOINT_PROMPT_RADIUS_M = 14.0;
export const POLICE_CHECKPOINT_ACCEPT_RADIUS_M = 7.5;
export const POLICE_CHECKPOINT_ACCEPT_MAX_SPEED_MS = 2.8;
export const POLICE_CHECKPOINT_STAY_RADIUS_M = 9.0;
export const POLICE_CHECKPOINT_STAY_MAX_SPEED_MS = 3.6;
export const POLICE_CHECKPOINT_INSPECTION_DURATION_SEC = 4.0;
export const POLICE_CHECKPOINT_GRACE_PERIOD_SEC = 1.8;
export const POLICE_CHECKPOINT_REFUSAL_HEAT_DELTA = 18;
export const POLICE_CHECKPOINT_REFUSAL_MIN_STARS = 1;

export interface ResolvedPoliceEncounterConfig {
  readonly encounterStyle: PoliceEncounterStyle;
  readonly triggerWantedStars: number;
  readonly maxWantedStars: number;
  readonly roadAxis: 'ns' | 'ew';
  readonly shoulderSign: 1 | -1;
  readonly cruiserHeading: number;
  readonly stopOffset: Vec2;
  readonly interactionDistance: number;
  readonly acceptMaxSpeedMs: number;
  readonly inspectionDurationSec: number;
  readonly gracePeriodSec: number;
  readonly refusalHeatDelta: number;
  readonly refusalMinStars: number;
  readonly checkpointLabel: string;
}

export interface PoliceCheckpointLayout {
  readonly cruiserPos: Vec2;
  readonly cruiserHeading: number;
  readonly stopPos: Vec2;
  readonly cones: readonly Vec2[];
}

/**
 * 15 deterministic Police Encounter definitions evenly distributed across all 5 districts
 * (3 per district: 1 suspicious_activity routine check, 1 patrol_response, 1 high-intensity pursuit).
 * Every position sits on paved city road corridors clear of intersections, buildings, water,
 * Vice Tokens, Street Activities, Road Incidents, Street Races, Civilian Assistance, and starter cars.
 */
export const POLICE_ENCOUNTERS: readonly DynamicEventDefinition[] = [
  // =========================================================================
  // OCEAN DRIVE (3)
  // =========================================================================
  {
    id: 'police_suspicious_ocean',
    category: DynamicEventCategory.PoliceEncounter,
    name: 'VCPD Routine Check — Coral St East',
    description: 'A VCPD patrol cruiser is conducting a routine roadside vehicle check along Coral St.',
    district: DistrictId.OceanDrive,
    position: { x: 76, z: -32 },
    direction: { x: 1, z: 0 },
    activationRadius: 14,
    abandonRadius: 65,
    availableDurationSec: 88,
    activeDurationSec: 25,
    cooldownSec: 340,
    reward: {
      money: POLICE_ENCOUNTER_REWARDS.suspicious_activity,
      label: 'VCPD Cooperation Bonus',
    },
    repeatable: true,
    requiresVehicle: false,
    canAbandon: true,
    spawnConditions: {
      minDistanceFromPlayer: 26,
      maxDistanceFromPlayer: 145,
      forbidDuringMission: true,
      forbidDuringStreetActivity: true,
      maxWantedStars: 0,
      weight: 1.05,
    },
    categoryConfig: {
      kind: DynamicEventCategory.PoliceEncounter,
      encounterStyle: 'suspicious_activity',
      triggerWantedStars: 0,
      maxWantedStars: 0,
      roadAxis: 'ew',
      shoulderSign: 1,
      cruiserHeading: -Math.PI / 2,
      stopOffset: { x: 5.2, z: 4.5 },
      interactionDistance: POLICE_CHECKPOINT_ACCEPT_RADIUS_M,
      acceptMaxSpeedMs: POLICE_CHECKPOINT_ACCEPT_MAX_SPEED_MS,
      inspectionDurationSec: POLICE_CHECKPOINT_INSPECTION_DURATION_SEC,
      gracePeriodSec: POLICE_CHECKPOINT_GRACE_PERIOD_SEC,
      refusalHeatDelta: POLICE_CHECKPOINT_REFUSAL_HEAT_DELTA,
      refusalMinStars: POLICE_CHECKPOINT_REFUSAL_MIN_STARS,
      checkpointLabel: 'Coral St East Pull-Over',
    },
  },
  {
    id: 'police_patrol_ocean',
    category: DynamicEventCategory.PoliceEncounter,
    name: 'VCPD Ocean Drive Dispatch',
    description: 'VCPD patrol cruisers are responding to a wanted alert along Ocean Drive.',
    district: DistrictId.OceanDrive,
    position: { x: 61, z: 32 },
    activationRadius: 240,
    availableDurationSec: 45,
    activeDurationSec: null,
    cooldownSec: 180,
    reward: {
      money: POLICE_ENCOUNTER_REWARDS.patrol_response,
      label: 'VCPD Dispatch Evasion Bonus',
    },
    repeatable: true,
    requiresVehicle: false,
    canAbandon: false,
    spawnConditions: {
      minWantedStars: 1,
      maxWantedStars: 2,
      forbidDuringMission: true,
      forbidDuringStreetActivity: true,
      weight: 1.0,
    },
    categoryConfig: {
      kind: DynamicEventCategory.PoliceEncounter,
      encounterStyle: 'patrol_response',
      triggerWantedStars: 1,
      maxWantedStars: 2,
    },
  },
  {
    id: 'police_pursuit_ocean',
    category: DynamicEventCategory.PoliceEncounter,
    name: 'VCPD Coastal Emergency Pursuit',
    description: 'High-intensity VCPD interceptor units are converging along the Ocean Drive corridor.',
    district: DistrictId.OceanDrive,
    position: { x: 96, z: 108 },
    activationRadius: 240,
    availableDurationSec: 45,
    activeDurationSec: null,
    cooldownSec: 210,
    reward: {
      money: POLICE_ENCOUNTER_REWARDS.pursuit,
      label: 'High-Intensity Evasion Bonus',
    },
    repeatable: true,
    requiresVehicle: false,
    canAbandon: false,
    spawnConditions: {
      minWantedStars: 3,
      maxWantedStars: 5,
      requireInVehicle: true,
      forbidDuringMission: true,
      forbidDuringStreetActivity: true,
      weight: 1.0,
    },
    categoryConfig: {
      kind: DynamicEventCategory.PoliceEncounter,
      encounterStyle: 'pursuit',
      triggerWantedStars: 3,
      maxWantedStars: 5,
    },
  },

  // =========================================================================
  // DOWNTOWN VICE (3)
  // =========================================================================
  {
    id: 'police_suspicious_downtown',
    category: DynamicEventCategory.PoliceEncounter,
    name: 'VCPD Routine Check — Bayfront East',
    description: 'A VCPD traffic patrol has set up a roadside safety check east of Bayfront Ave.',
    district: DistrictId.Downtown,
    position: { x: 48, z: -32 },
    direction: { x: -1, z: 0 },
    activationRadius: 14,
    abandonRadius: 65,
    availableDurationSec: 88,
    activeDurationSec: 25,
    cooldownSec: 340,
    reward: {
      money: POLICE_ENCOUNTER_REWARDS.suspicious_activity,
      label: 'VCPD Cooperation Bonus',
    },
    repeatable: true,
    requiresVehicle: false,
    canAbandon: true,
    spawnConditions: {
      minDistanceFromPlayer: 26,
      maxDistanceFromPlayer: 145,
      forbidDuringMission: true,
      forbidDuringStreetActivity: true,
      maxWantedStars: 0,
      weight: 1.05,
    },
    categoryConfig: {
      kind: DynamicEventCategory.PoliceEncounter,
      encounterStyle: 'suspicious_activity',
      triggerWantedStars: 0,
      maxWantedStars: 0,
      roadAxis: 'ew',
      shoulderSign: -1,
      cruiserHeading: Math.PI / 2,
      stopOffset: { x: -5.2, z: -4.5 },
      interactionDistance: POLICE_CHECKPOINT_ACCEPT_RADIUS_M,
      acceptMaxSpeedMs: POLICE_CHECKPOINT_ACCEPT_MAX_SPEED_MS,
      inspectionDurationSec: POLICE_CHECKPOINT_INSPECTION_DURATION_SEC,
      gracePeriodSec: POLICE_CHECKPOINT_GRACE_PERIOD_SEC,
      refusalHeatDelta: POLICE_CHECKPOINT_REFUSAL_HEAT_DELTA,
      refusalMinStars: POLICE_CHECKPOINT_REFUSAL_MIN_STARS,
      checkpointLabel: 'Bayfront East Pull-Over',
    },
  },
  {
    id: 'police_patrol_downtown',
    category: DynamicEventCategory.PoliceEncounter,
    name: 'VCPD Downtown Core Dispatch',
    description: 'Downtown VCPD patrol units have been dispatched to intercept your vehicle.',
    district: DistrictId.Downtown,
    position: { x: 32, z: -110 },
    activationRadius: 240,
    availableDurationSec: 45,
    activeDurationSec: null,
    cooldownSec: 180,
    reward: {
      money: POLICE_ENCOUNTER_REWARDS.patrol_response,
      label: 'VCPD Dispatch Evasion Bonus',
    },
    repeatable: true,
    requiresVehicle: false,
    canAbandon: false,
    spawnConditions: {
      minWantedStars: 1,
      maxWantedStars: 2,
      forbidDuringMission: true,
      forbidDuringStreetActivity: true,
      weight: 1.0,
    },
    categoryConfig: {
      kind: DynamicEventCategory.PoliceEncounter,
      encounterStyle: 'patrol_response',
      triggerWantedStars: 1,
      maxWantedStars: 2,
    },
  },
  {
    id: 'police_pursuit_downtown',
    category: DynamicEventCategory.PoliceEncounter,
    name: 'VCPD Downtown Lockdown Pursuit',
    description: 'High-priority VCPD pursuit directive issued across the Downtown Vice grid.',
    district: DistrictId.Downtown,
    position: { x: -32, z: -110 },
    activationRadius: 240,
    availableDurationSec: 45,
    activeDurationSec: null,
    cooldownSec: 210,
    reward: {
      money: POLICE_ENCOUNTER_REWARDS.pursuit,
      label: 'High-Intensity Evasion Bonus',
    },
    repeatable: true,
    requiresVehicle: false,
    canAbandon: false,
    spawnConditions: {
      minWantedStars: 3,
      maxWantedStars: 5,
      requireInVehicle: true,
      forbidDuringMission: true,
      forbidDuringStreetActivity: true,
      weight: 1.0,
    },
    categoryConfig: {
      kind: DynamicEventCategory.PoliceEncounter,
      encounterStyle: 'pursuit',
      triggerWantedStars: 3,
      maxWantedStars: 5,
    },
  },

  // =========================================================================
  // CORAL HEIGHTS / RESIDENTIAL (3)
  // =========================================================================
  {
    id: 'police_suspicious_coral',
    category: DynamicEventCategory.PoliceEncounter,
    name: 'VCPD Routine Check — Harbour Way',
    description: 'A Coral Heights patrol unit is performing a calm roadside registration check.',
    district: DistrictId.Residential,
    position: { x: -96, z: -45 },
    direction: { x: 0, z: -1 },
    activationRadius: 14,
    abandonRadius: 65,
    availableDurationSec: 88,
    activeDurationSec: 25,
    cooldownSec: 340,
    reward: {
      money: POLICE_ENCOUNTER_REWARDS.suspicious_activity,
      label: 'VCPD Cooperation Bonus',
    },
    repeatable: true,
    requiresVehicle: false,
    canAbandon: true,
    spawnConditions: {
      minDistanceFromPlayer: 26,
      maxDistanceFromPlayer: 145,
      forbidDuringMission: true,
      forbidDuringStreetActivity: true,
      maxWantedStars: 0,
      weight: 1.05,
    },
    categoryConfig: {
      kind: DynamicEventCategory.PoliceEncounter,
      encounterStyle: 'suspicious_activity',
      triggerWantedStars: 0,
      maxWantedStars: 0,
      roadAxis: 'ns',
      shoulderSign: 1,
      cruiserHeading: 0,
      stopOffset: { x: 4.5, z: -5.2 },
      interactionDistance: POLICE_CHECKPOINT_ACCEPT_RADIUS_M,
      acceptMaxSpeedMs: POLICE_CHECKPOINT_ACCEPT_MAX_SPEED_MS,
      inspectionDurationSec: POLICE_CHECKPOINT_INSPECTION_DURATION_SEC,
      gracePeriodSec: POLICE_CHECKPOINT_GRACE_PERIOD_SEC,
      refusalHeatDelta: POLICE_CHECKPOINT_REFUSAL_HEAT_DELTA,
      refusalMinStars: POLICE_CHECKPOINT_REFUSAL_MIN_STARS,
      checkpointLabel: 'Harbour Way Curb Check',
    },
  },
  {
    id: 'police_patrol_coral',
    category: DynamicEventCategory.PoliceEncounter,
    name: 'VCPD Coral Heights Dispatch',
    description: 'Neighbourhood patrol units are moving to intercept your trail in Coral Heights.',
    district: DistrictId.Residential,
    position: { x: -43, z: -96 },
    activationRadius: 240,
    availableDurationSec: 45,
    activeDurationSec: null,
    cooldownSec: 180,
    reward: {
      money: POLICE_ENCOUNTER_REWARDS.patrol_response,
      label: 'VCPD Dispatch Evasion Bonus',
    },
    repeatable: true,
    requiresVehicle: false,
    canAbandon: false,
    spawnConditions: {
      minWantedStars: 1,
      maxWantedStars: 2,
      forbidDuringMission: true,
      forbidDuringStreetActivity: true,
      weight: 1.0,
    },
    categoryConfig: {
      kind: DynamicEventCategory.PoliceEncounter,
      encounterStyle: 'patrol_response',
      triggerWantedStars: 1,
      maxWantedStars: 2,
    },
  },
  {
    id: 'police_pursuit_coral',
    category: DynamicEventCategory.PoliceEncounter,
    name: 'VCPD Coral Heights Interceptor Sweep',
    description: 'High-intensity VCPD pursuit units are sealing off Coral Heights avenues.',
    district: DistrictId.Residential,
    position: { x: -108, z: -32 },
    activationRadius: 240,
    availableDurationSec: 45,
    activeDurationSec: null,
    cooldownSec: 210,
    reward: {
      money: POLICE_ENCOUNTER_REWARDS.pursuit,
      label: 'High-Intensity Evasion Bonus',
    },
    repeatable: true,
    requiresVehicle: false,
    canAbandon: false,
    spawnConditions: {
      minWantedStars: 3,
      maxWantedStars: 5,
      requireInVehicle: true,
      forbidDuringMission: true,
      forbidDuringStreetActivity: true,
      weight: 1.0,
    },
    categoryConfig: {
      kind: DynamicEventCategory.PoliceEncounter,
      encounterStyle: 'pursuit',
      triggerWantedStars: 3,
      maxWantedStars: 5,
    },
  },

  // =========================================================================
  // VICE INDUSTRIAL HARBOUR (3)
  // =========================================================================
  {
    id: 'police_suspicious_harbour',
    category: DynamicEventCategory.PoliceEncounter,
    name: 'VCPD Routine Check — West Quay',
    description: 'Port security and VCPD are running a routine freight-corridor vehicle check.',
    district: DistrictId.Harbour,
    position: { x: -96, z: 108 },
    direction: { x: 0, z: -1 },
    activationRadius: 14,
    abandonRadius: 65,
    availableDurationSec: 88,
    activeDurationSec: 25,
    cooldownSec: 340,
    reward: {
      money: POLICE_ENCOUNTER_REWARDS.suspicious_activity,
      label: 'VCPD Cooperation Bonus',
    },
    repeatable: true,
    requiresVehicle: false,
    canAbandon: true,
    spawnConditions: {
      minDistanceFromPlayer: 26,
      maxDistanceFromPlayer: 145,
      forbidDuringMission: true,
      forbidDuringStreetActivity: true,
      maxWantedStars: 0,
      weight: 1.05,
    },
    categoryConfig: {
      kind: DynamicEventCategory.PoliceEncounter,
      encounterStyle: 'suspicious_activity',
      triggerWantedStars: 0,
      maxWantedStars: 0,
      roadAxis: 'ns',
      shoulderSign: 1,
      cruiserHeading: 0,
      stopOffset: { x: 4.5, z: -4.8 },
      interactionDistance: POLICE_CHECKPOINT_ACCEPT_RADIUS_M,
      acceptMaxSpeedMs: POLICE_CHECKPOINT_ACCEPT_MAX_SPEED_MS,
      inspectionDurationSec: POLICE_CHECKPOINT_INSPECTION_DURATION_SEC,
      gracePeriodSec: POLICE_CHECKPOINT_GRACE_PERIOD_SEC,
      refusalHeatDelta: POLICE_CHECKPOINT_REFUSAL_HEAT_DELTA,
      refusalMinStars: POLICE_CHECKPOINT_REFUSAL_MIN_STARS,
      checkpointLabel: 'West Quay Freight Check',
    },
  },
  {
    id: 'police_patrol_harbour',
    category: DynamicEventCategory.PoliceEncounter,
    name: 'VCPD Industrial Harbour Dispatch',
    description: 'Harbour patrol units are responding to a wanted alert near the West Quay docks.',
    district: DistrictId.Harbour,
    position: { x: -108, z: 32 },
    activationRadius: 240,
    availableDurationSec: 45,
    activeDurationSec: null,
    cooldownSec: 180,
    reward: {
      money: POLICE_ENCOUNTER_REWARDS.patrol_response,
      label: 'VCPD Dispatch Evasion Bonus',
    },
    repeatable: true,
    requiresVehicle: false,
    canAbandon: false,
    spawnConditions: {
      minWantedStars: 1,
      maxWantedStars: 2,
      forbidDuringMission: true,
      forbidDuringStreetActivity: true,
      weight: 1.0,
    },
    categoryConfig: {
      kind: DynamicEventCategory.PoliceEncounter,
      encounterStyle: 'patrol_response',
      triggerWantedStars: 1,
      maxWantedStars: 2,
    },
  },
  {
    id: 'police_pursuit_harbour',
    category: DynamicEventCategory.PoliceEncounter,
    name: 'VCPD Harbour Perimeter Pursuit',
    description: 'High-intensity VCPD pursuit directive active across Vice Industrial Harbour.',
    district: DistrictId.Harbour,
    position: { x: -108, z: 96 },
    activationRadius: 240,
    availableDurationSec: 45,
    activeDurationSec: null,
    cooldownSec: 210,
    reward: {
      money: POLICE_ENCOUNTER_REWARDS.pursuit,
      label: 'High-Intensity Evasion Bonus',
    },
    repeatable: true,
    requiresVehicle: false,
    canAbandon: false,
    spawnConditions: {
      minWantedStars: 3,
      maxWantedStars: 5,
      requireInVehicle: true,
      forbidDuringMission: true,
      forbidDuringStreetActivity: true,
      weight: 1.0,
    },
    categoryConfig: {
      kind: DynamicEventCategory.PoliceEncounter,
      encounterStyle: 'pursuit',
      triggerWantedStars: 3,
      maxWantedStars: 5,
    },
  },

  // =========================================================================
  // NEON MILE / ENTERTAINMENT (3)
  // =========================================================================
  {
    id: 'police_suspicious_neon',
    category: DynamicEventCategory.PoliceEncounter,
    name: 'VCPD Routine Check — Neon Mile East',
    description: 'A VCPD cruiser is stationed along Neon Mile East for a routine vehicle inspection.',
    district: DistrictId.Entertainment,
    position: { x: 48, z: 32 },
    direction: { x: -1, z: 0 },
    activationRadius: 14,
    abandonRadius: 65,
    availableDurationSec: 88,
    activeDurationSec: 25,
    cooldownSec: 340,
    reward: {
      money: POLICE_ENCOUNTER_REWARDS.suspicious_activity,
      label: 'VCPD Cooperation Bonus',
    },
    repeatable: true,
    requiresVehicle: false,
    canAbandon: true,
    spawnConditions: {
      minDistanceFromPlayer: 26,
      maxDistanceFromPlayer: 145,
      forbidDuringMission: true,
      forbidDuringStreetActivity: true,
      maxWantedStars: 0,
      weight: 1.05,
    },
    categoryConfig: {
      kind: DynamicEventCategory.PoliceEncounter,
      encounterStyle: 'suspicious_activity',
      triggerWantedStars: 0,
      maxWantedStars: 0,
      roadAxis: 'ew',
      shoulderSign: -1,
      cruiserHeading: Math.PI / 2,
      stopOffset: { x: -5.2, z: -4.5 },
      interactionDistance: POLICE_CHECKPOINT_ACCEPT_RADIUS_M,
      acceptMaxSpeedMs: POLICE_CHECKPOINT_ACCEPT_MAX_SPEED_MS,
      inspectionDurationSec: POLICE_CHECKPOINT_INSPECTION_DURATION_SEC,
      gracePeriodSec: POLICE_CHECKPOINT_GRACE_PERIOD_SEC,
      refusalHeatDelta: POLICE_CHECKPOINT_REFUSAL_HEAT_DELTA,
      refusalMinStars: POLICE_CHECKPOINT_REFUSAL_MIN_STARS,
      checkpointLabel: 'Neon Mile East Pull-Over',
    },
  },
  {
    id: 'police_patrol_neon',
    category: DynamicEventCategory.PoliceEncounter,
    name: 'VCPD Neon Mile Dispatch',
    description: 'VCPD patrol cruisers are responding to a wanted alert on the Neon Mile strip.',
    district: DistrictId.Entertainment,
    position: { x: 32, z: 110 },
    activationRadius: 240,
    availableDurationSec: 45,
    activeDurationSec: null,
    cooldownSec: 180,
    reward: {
      money: POLICE_ENCOUNTER_REWARDS.patrol_response,
      label: 'VCPD Dispatch Evasion Bonus',
    },
    repeatable: true,
    requiresVehicle: false,
    canAbandon: false,
    spawnConditions: {
      minWantedStars: 1,
      maxWantedStars: 2,
      forbidDuringMission: true,
      forbidDuringStreetActivity: true,
      weight: 1.0,
    },
    categoryConfig: {
      kind: DynamicEventCategory.PoliceEncounter,
      encounterStyle: 'patrol_response',
      triggerWantedStars: 1,
      maxWantedStars: 2,
    },
  },
  {
    id: 'police_pursuit_neon',
    category: DynamicEventCategory.PoliceEncounter,
    name: 'VCPD Neon Strip Emergency Pursuit',
    description: 'High-intensity VCPD pursuit units are closing in through Neon Mile.',
    district: DistrictId.Entertainment,
    position: { x: -32, z: 110 },
    activationRadius: 240,
    availableDurationSec: 45,
    activeDurationSec: null,
    cooldownSec: 210,
    reward: {
      money: POLICE_ENCOUNTER_REWARDS.pursuit,
      label: 'High-Intensity Evasion Bonus',
    },
    repeatable: true,
    requiresVehicle: false,
    canAbandon: false,
    spawnConditions: {
      minWantedStars: 3,
      maxWantedStars: 5,
      requireInVehicle: true,
      forbidDuringMission: true,
      forbidDuringStreetActivity: true,
      weight: 1.0,
    },
    categoryConfig: {
      kind: DynamicEventCategory.PoliceEncounter,
      encounterStyle: 'pursuit',
      triggerWantedStars: 3,
      maxWantedStars: 5,
    },
  },
] as const;

export function getPoliceEncounterConfig(
  def: DynamicEventDefinition,
): ResolvedPoliceEncounterConfig {
  const raw = def.categoryConfig as PoliceEncounterCategoryConfig | undefined;
  const style: PoliceEncounterStyle =
    raw && raw.kind === DynamicEventCategory.PoliceEncounter
      ? raw.encounterStyle
      : 'suspicious_activity';

  const roadAxis: 'ns' | 'ew' = raw?.roadAxis ?? 'ns';
  const shoulderSign: 1 | -1 = raw?.shoulderSign ?? 1;
  const defaultHeading = roadAxis === 'ns' ? 0 : -Math.PI / 2;

  return {
    encounterStyle: style,
    triggerWantedStars:
      raw?.triggerWantedStars ?? (style === 'pursuit' ? 3 : style === 'patrol_response' ? 1 : 0),
    maxWantedStars:
      raw?.maxWantedStars ?? (style === 'pursuit' ? 5 : style === 'patrol_response' ? 2 : 0),
    roadAxis,
    shoulderSign,
    cruiserHeading: raw?.cruiserHeading ?? defaultHeading,
    stopOffset:
      raw?.stopOffset ??
      (roadAxis === 'ns'
        ? { x: shoulderSign * 4.5, z: -5.2 }
        : { x: 5.2, z: shoulderSign * 4.5 }),
    interactionDistance: raw?.interactionDistance ?? POLICE_CHECKPOINT_ACCEPT_RADIUS_M,
    acceptMaxSpeedMs: raw?.acceptMaxSpeedMs ?? POLICE_CHECKPOINT_ACCEPT_MAX_SPEED_MS,
    inspectionDurationSec: raw?.inspectionDurationSec ?? POLICE_CHECKPOINT_INSPECTION_DURATION_SEC,
    gracePeriodSec: raw?.gracePeriodSec ?? POLICE_CHECKPOINT_GRACE_PERIOD_SEC,
    refusalHeatDelta: raw?.refusalHeatDelta ?? POLICE_CHECKPOINT_REFUSAL_HEAT_DELTA,
    refusalMinStars: raw?.refusalMinStars ?? POLICE_CHECKPOINT_REFUSAL_MIN_STARS,
    checkpointLabel: raw?.checkpointLabel ?? 'VCPD Pull-Over Zone',
  };
}

/**
 * Deterministic roadside pull-over layout placing the parked VCPD Interceptor strictly on the outer
 * road shoulder (±4.5m from road centerline), keeping the opposite lane and center unobstructed.
 */
export function buildPoliceCheckpointLayout(
  def: DynamicEventDefinition,
): PoliceCheckpointLayout {
  const cfg = getPoliceEncounterConfig(def);
  const cx = def.position.x;
  const cz = def.position.z;
  const lateral = cfg.shoulderSign * 4.5;

  const cruiserPos: Vec2 =
    cfg.roadAxis === 'ns' ? { x: cx + lateral, z: cz } : { x: cx, z: cz + lateral };
  const stopPos: Vec2 = {
    x: cx + cfg.stopOffset.x,
    z: cz + cfg.stopOffset.z,
  };

  // Three small safety cones tapering behind the cruiser on the shoulder
  const fx = -Math.sin(cfg.cruiserHeading);
  const fz = -Math.cos(cfg.cruiserHeading);
  const rx = Math.cos(cfg.cruiserHeading);
  const rz = -Math.sin(cfg.cruiserHeading);
  const inwardSign = cfg.roadAxis === 'ns' ? -cfg.shoulderSign : cfg.shoulderSign;

  const cones: Vec2[] = [
    {
      x: cruiserPos.x - fx * 3.8 + rx * inwardSign * 1.15,
      z: cruiserPos.z - fz * 3.8 + rz * inwardSign * 1.15,
    },
    {
      x: cruiserPos.x - fx * 1.2 + rx * inwardSign * 1.35,
      z: cruiserPos.z - fz * 1.2 + rz * inwardSign * 1.35,
    },
    {
      x: stopPos.x + fx * 3.1 + rx * inwardSign * 1.1,
      z: stopPos.z + fz * 3.1 + rz * inwardSign * 1.1,
    },
  ];

  return {
    cruiserPos,
    cruiserHeading: cfg.cruiserHeading,
    stopPos,
    cones,
  };
}

export function doesPointOverlapPoliceCheckpoint(
  def: DynamicEventDefinition,
  x: number,
  z: number,
  clearanceRadius = 22,
): boolean {
  const cfg = getPoliceEncounterConfig(def);
  if (cfg.encounterStyle !== 'suspicious_activity') {
    return false;
  }
  const rSq = clearanceRadius * clearanceRadius;
  if (distSq2D(x, z, def.position.x, def.position.z) <= rSq) return true;
  const layout = buildPoliceCheckpointLayout(def);
  if (distSq2D(x, z, layout.cruiserPos.x, layout.cruiserPos.z) <= rSq) return true;
  if (distSq2D(x, z, layout.stopPos.x, layout.stopPos.z) <= rSq) return true;
  return false;
}

export interface SuspiciousCheckPromptResult {
  readonly prompt: string | null;
  readonly canAccept: boolean;
}

export function evaluateSuspiciousCheckPrompt(params: {
  distanceToStop: number;
  interactionDistance: number;
  acceptMaxSpeedMs: number;
  inVehicle: boolean;
  vehicleSpeedMs: number;
  wantedStars: number;
  hasLineOfSight: boolean;
  hasActiveMission: boolean;
  hasActiveStreetActivity: boolean;
}): SuspiciousCheckPromptResult {
  if (
    params.wantedStars > 0 ||
    params.hasActiveMission ||
    params.hasActiveStreetActivity ||
    !params.hasLineOfSight
  ) {
    return { prompt: null, canAccept: false };
  }

  const maxPromptDist = Math.max(POLICE_CHECKPOINT_PROMPT_RADIUS_M, params.interactionDistance + 4);
  if (params.distanceToStop > maxPromptDist) {
    return { prompt: null, canAccept: false };
  }

  if (!params.inVehicle) {
    return {
      prompt: 'VCPD ROUTINE CHECK — Enter a vehicle to pull over',
      canAccept: false,
    };
  }

  if (params.distanceToStop > params.interactionDistance) {
    return {
      prompt: 'VCPD ROUTINE CHECK — Slow down and pull over',
      canAccept: false,
    };
  }

  if (params.vehicleSpeedMs > params.acceptMaxSpeedMs) {
    return {
      prompt: 'VCPD ROUTINE CHECK — Stop inside pull-over zone',
      canAccept: false,
    };
  }

  return {
    prompt: 'VCPD ROUTINE CHECK — Press [E] to Cooperate',
    canAccept: true,
  };
}

export interface RoutineInspectionStepInput {
  playerX: number;
  playerZ: number;
  stopX: number;
  stopZ: number;
  inVehicle: boolean;
  vehicleSpeedMs: number;
  elapsedSec: number;
  durationSec: number;
  graceRemainingSec: number;
  gracePeriodSec: number;
  stayRadiusM?: number;
  stayMaxSpeedMs?: number;
  dt: number;
}

export interface RoutineInspectionStepResult {
  elapsedSec: number;
  progress01: number;
  remainingSec: number;
  graceRemainingSec: number;
  holdingSteady: boolean;
  completed: boolean;
  abandoned: boolean;
}

/**
 * Pure deterministic inspection progression step for an accepted VCPD routine check.
 * Advances only while the player remains stopped inside the pull-over zone; brief physics
 * drift is absorbed by the grace timer before failing as an abandoned stop.
 */
export function stepRoutineInspection(
  input: RoutineInspectionStepInput,
): RoutineInspectionStepResult {
  const safeDt = clamp(Number.isFinite(input.dt) ? input.dt : 0, 0, 0.05);
  const stayRadius = input.stayRadiusM ?? POLICE_CHECKPOINT_STAY_RADIUS_M;
  const stayMaxSpeed = input.stayMaxSpeedMs ?? POLICE_CHECKPOINT_STAY_MAX_SPEED_MS;
  const duration = Math.max(0.5, input.durationSec);

  const dist = dist2D(input.playerX, input.playerZ, input.stopX, input.stopZ);
  const holdingSteady =
    input.inVehicle && dist <= stayRadius && input.vehicleSpeedMs <= stayMaxSpeed;

  let elapsedSec = Math.max(0, input.elapsedSec);
  let graceRemainingSec = clamp(input.graceRemainingSec, 0, input.gracePeriodSec);

  const fastFlee = dist > stayRadius * 2.5;

  if (holdingSteady) {
    elapsedSec = Math.min(duration, elapsedSec + safeDt);
    graceRemainingSec = input.gracePeriodSec;
  } else {
    graceRemainingSec = fastFlee ? 0 : Math.max(0, graceRemainingSec - safeDt);
  }

  const abandoned = !holdingSteady && graceRemainingSec <= 0;
  const completed = !abandoned && elapsedSec >= duration;
  const progress01 = clamp(elapsedSec / duration, 0, 1);
  const remainingSec = Math.max(0, duration - elapsedSec);

  return {
    elapsedSec,
    progress01,
    remainingSec,
    graceRemainingSec,
    holdingSteady,
    completed,
    abandoned,
  };
}

export function getPoliceEncounterObjectiveText(params: {
  style: PoliceEncounterStyle;
  escaping: boolean;
  holdingSteady?: boolean;
  inspectionRemainingSec?: number;
  graceRemainingSec?: number;
}): string {
  if (params.style === 'suspicious_activity') {
    if (params.holdingSteady === false) {
      const g = Math.max(1, Math.ceil(params.graceRemainingSec ?? 1));
      return `STOP IMMEDIATELY — Remain in pull-over zone (${g}s)`;
    }
    const rem = Math.max(0, params.inspectionRemainingSec ?? 0);
    return `VEHICLE INSPECTION IN PROGRESS (${rem.toFixed(1)}s)`;
  }

  if (params.style === 'pursuit') {
    return params.escaping
      ? 'HIGH-INTENSITY PURSUIT — STAY OUT OF SIGHT TO ESCAPE'
      : 'HIGH-INTENSITY PURSUIT — EVADE ALL PATROLS';
  }

  return params.escaping
    ? 'VCPD DISPATCH — STAY CLEAR UNTIL WANTED CLEARS'
    : 'LOSE THE RESPONDING PATROL';
}
