import { DistrictId, Vec2, VehicleSpec } from '../types';
import { dist2D, distSq2D, wrapAngle } from '../core/math';
import { TRAFFIC_COLORS, VEHICLE_CATALOG } from '../world/cityData';
import { getVehicleUpgradeModifiers } from '../vehicles/vehicleUpgrades';
import {
  DynamicEventCategory,
  DynamicEventDefinition,
  StreetRaceCategoryConfig,
  StreetRaceCheckpointSpec,
} from './eventTypes';

export interface StreetRaceRivalTemplate {
  readonly name: string;
  readonly spec: VehicleSpec;
  readonly color: number;
  readonly accentColor: number;
  readonly speedScale: number;
  readonly accelScale: number;
  readonly turnScale: number;
  readonly laneOffset: number;
}

export interface StreetRaceGridSlot {
  readonly x: number;
  readonly z: number;
  readonly heading: number;
}

export interface StreetRaceGridLayout {
  readonly playerSlot: StreetRaceGridSlot;
  readonly rivalSlots: readonly StreetRaceGridSlot[];
}

export interface StreetRacePlacementPayout {
  readonly placement: number;
  readonly totalRacers: number;
  readonly isPodiumWin: boolean;
  readonly baseReward: number;
  readonly bonusMoney: number;
  readonly totalMoney: number;
}

export const STREET_RACE_BASE_THIRD_PLACE_REWARD = 150;

export const STREET_RACE_ACCEPT_MAX_SPEED_MS = 4.2;
export const STREET_RACE_ACCEPT_RADIUS_M = 8.5;
export const STREET_RACE_PROMPT_RADIUS_M = 12.5;
export const STREET_RACE_COUNTDOWN_SEC = 3.0;
export const STREET_RACE_DEFAULT_CORRIDOR_RADIUS_M = 88;

const RIVAL_PALETTES: readonly { color: number; accent: number; name: string }[] = [
  { color: 0x06b6d4, accent: 0x0f172a, name: 'Vega' },
  { color: 0xf43f5e, accent: 0x18181b, name: 'Dante' },
  { color: 0xa855f7, accent: 0x090d16, name: 'Sora' },
  { color: 0xf59e0b, accent: 0x111827, name: 'Cruz' },
  { color: 0x10b981, accent: 0x0f172a, name: 'Mako' },
];

/**
 * 5 curated street-racing routes across all 5 districts.
 * Every start line, grid slot, checkpoint, finish gate, and AI turn waypoint sits squarely
 * on paved `ROAD_COORDS` corridors clear of crosswalk bands, starter spawns, and collectibles.
 */
export const STREET_RACES: readonly DynamicEventDefinition[] = [
  {
    id: 'street_race_ocean_sprint',
    category: DynamicEventCategory.StreetRace,
    name: 'Ocean Drive Twilight Sprint',
    description: 'High-speed coastal tear up Ocean Drive and across North Bayfront into Downtown.',
    district: DistrictId.OceanDrive,
    position: { x: 96, z: 14 },
    direction: { x: 0, z: -1 },
    activationRadius: 10,
    abandonRadius: 210,
    availableDurationSec: 85,
    activeDurationSec: 120,
    cooldownSec: 220,
    reward: { money: STREET_RACE_BASE_THIRD_PLACE_REWARD, label: 'Street Race Purse' },
    repeatable: true,
    requiresVehicle: true,
    canAbandon: true,
    spawnConditions: {
      minDistanceFromPlayer: 26,
      maxDistanceFromPlayer: 145,
      forbidDuringMission: true,
      forbidDuringStreetActivity: true,
      maxWantedStars: 2,
      weight: 1.15,
    },
    categoryConfig: {
      kind: DynamicEventCategory.StreetRace,
      opponentCount: 2,
      startHeading: 0,
      countdownDurationSec: STREET_RACE_COUNTDOWN_SEC,
      routeCorridorRadius: 90,
      checkpointPositions: [
        { x: 96, z: -18, radius: 9.5, label: 'Ocean Blvd North' },
        { x: 96, z: -64, radius: 9.5, label: 'North Coast Corner' },
        { x: 78, z: -96, radius: 9.5, label: 'Bayfront Straight' },
        { x: 32, z: -78, radius: 9.5, label: 'Downtown Descent' },
      ],
      finishPosition: { x: 32, z: -16, radius: 10.0, label: 'Downtown Plaza Finish' },
      aiWaypoints: [
        { x: 96, z: -18 },
        { x: 96, z: -64 },
        { x: 96, z: -96 },
        { x: 78, z: -96 },
        { x: 32, z: -96 },
        { x: 32, z: -78 },
        { x: 32, z: -16 },
      ],
    },
  },
  {
    id: 'street_race_downtown_run',
    category: DynamicEventCategory.StreetRace,
    name: 'Vice Tower Crosstown Circuit',
    description: 'Four-car technical street run looping Vice Tower and the Financial Grid.',
    district: DistrictId.Downtown,
    position: { x: 32, z: 0 },
    direction: { x: 0, z: -1 },
    activationRadius: 10,
    abandonRadius: 200,
    availableDurationSec: 85,
    activeDurationSec: 125,
    cooldownSec: 230,
    reward: { money: STREET_RACE_BASE_THIRD_PLACE_REWARD, label: 'Street Race Purse' },
    repeatable: true,
    requiresVehicle: true,
    canAbandon: true,
    spawnConditions: {
      minDistanceFromPlayer: 26,
      maxDistanceFromPlayer: 145,
      forbidDuringMission: true,
      forbidDuringStreetActivity: true,
      maxWantedStars: 2,
      weight: 1.15,
    },
    categoryConfig: {
      kind: DynamicEventCategory.StreetRace,
      opponentCount: 3,
      startHeading: 0,
      countdownDurationSec: STREET_RACE_COUNTDOWN_SEC,
      routeCorridorRadius: 88,
      checkpointPositions: [
        { x: 32, z: -52, radius: 9.5, label: 'Vice Tower Straight' },
        { x: 14, z: -96, radius: 9.5, label: 'North Causeway' },
        { x: -32, z: -64, radius: 9.5, label: 'Midtown Return' },
        { x: -12, z: -32, radius: 9.5, label: 'Financial Crosstown' },
      ],
      finishPosition: { x: 16, z: -32, radius: 10.0, label: 'Downtown Finish' },
      aiWaypoints: [
        { x: 32, z: -52 },
        { x: 32, z: -96 },
        { x: 14, z: -96 },
        { x: -32, z: -96 },
        { x: -32, z: -64 },
        { x: -32, z: -32 },
        { x: -12, z: -32 },
        { x: 16, z: -32 },
      ],
    },
  },
  {
    id: 'street_race_coral_coastal',
    category: DynamicEventCategory.StreetRace,
    name: 'Coral Heights Park Dash',
    description: 'Sweeping boulevard sprint circling Coral Heights Park to the west.',
    district: DistrictId.Residential,
    position: { x: -96, z: -12 },
    direction: { x: 0, z: 1 },
    activationRadius: 10,
    abandonRadius: 190,
    availableDurationSec: 85,
    activeDurationSec: 120,
    cooldownSec: 220,
    reward: { money: STREET_RACE_BASE_THIRD_PLACE_REWARD, label: 'Street Race Purse' },
    repeatable: true,
    requiresVehicle: true,
    canAbandon: true,
    spawnConditions: {
      minDistanceFromPlayer: 26,
      maxDistanceFromPlayer: 145,
      forbidDuringMission: true,
      forbidDuringStreetActivity: true,
      maxWantedStars: 2,
      weight: 1.1,
    },
    categoryConfig: {
      kind: DynamicEventCategory.StreetRace,
      opponentCount: 2,
      startHeading: Math.PI,
      countdownDurationSec: STREET_RACE_COUNTDOWN_SEC,
      routeCorridorRadius: 85,
      checkpointPositions: [
        { x: -96, z: 12, radius: 9.5, label: 'Westside Avenue' },
        { x: -56, z: 32, radius: 9.5, label: 'Coral Park Turn' },
        { x: -32, z: -12, radius: 9.5, label: 'Central Spine' },
        { x: -52, z: -32, radius: 9.5, label: 'Parkway Home Stretch' },
      ],
      finishPosition: { x: -80, z: -32, radius: 10.0, label: 'Coral Heights Finish' },
      aiWaypoints: [
        { x: -96, z: 12 },
        { x: -96, z: 32 },
        { x: -56, z: 32 },
        { x: -32, z: 32 },
        { x: -32, z: -12 },
        { x: -32, z: -32 },
        { x: -52, z: -32 },
        { x: -80, z: -32 },
      ],
    },
  },
  {
    id: 'street_race_harbour_run',
    category: DynamicEventCategory.StreetRace,
    name: 'Harbour Freight Cannonball',
    description: 'Four-car industrial sprint blasting off South Quay up to Westside Bayfront.',
    district: DistrictId.Harbour,
    position: { x: -96, z: 54 },
    direction: { x: 0, z: 1 },
    activationRadius: 10,
    abandonRadius: 215,
    availableDurationSec: 85,
    activeDurationSec: 130,
    cooldownSec: 230,
    reward: { money: STREET_RACE_BASE_THIRD_PLACE_REWARD, label: 'Street Race Purse' },
    repeatable: true,
    requiresVehicle: true,
    canAbandon: true,
    spawnConditions: {
      minDistanceFromPlayer: 26,
      maxDistanceFromPlayer: 145,
      forbidDuringMission: true,
      forbidDuringStreetActivity: true,
      maxWantedStars: 2,
      weight: 1.1,
    },
    categoryConfig: {
      kind: DynamicEventCategory.StreetRace,
      opponentCount: 3,
      startHeading: Math.PI,
      countdownDurationSec: STREET_RACE_COUNTDOWN_SEC,
      routeCorridorRadius: 92,
      checkpointPositions: [
        { x: -64, z: 96, radius: 9.5, label: 'Quay Straightaway' },
        { x: -32, z: 64, radius: 9.5, label: 'Container Corridor' },
        { x: -32, z: 0, radius: 9.5, label: 'Bayfront Spine' },
        { x: -64, z: -32, radius: 9.5, label: 'Bayside Curve' },
      ],
      finishPosition: { x: -96, z: -12, radius: 10.0, label: 'West Quay Finish' },
      aiWaypoints: [
        { x: -96, z: 96 },
        { x: -64, z: 96 },
        { x: -32, z: 96 },
        { x: -32, z: 64 },
        { x: -32, z: 0 },
        { x: -32, z: -32 },
        { x: -64, z: -32 },
        { x: -96, z: -32 },
        { x: -96, z: -12 },
      ],
    },
  },
  {
    id: 'street_race_neon_night',
    category: DynamicEventCategory.StreetRace,
    name: 'Neon Mile Midnight Showdown',
    description: 'High-stakes S-bend shootout through Club Velvet to the South Marina Strip.',
    district: DistrictId.Entertainment,
    position: { x: 32, z: 68 },
    direction: { x: 0, z: -1 },
    activationRadius: 10,
    abandonRadius: 175,
    availableDurationSec: 85,
    activeDurationSec: 120,
    cooldownSec: 220,
    reward: { money: STREET_RACE_BASE_THIRD_PLACE_REWARD, label: 'Street Race Purse' },
    repeatable: true,
    requiresVehicle: true,
    canAbandon: true,
    spawnConditions: {
      minDistanceFromPlayer: 26,
      maxDistanceFromPlayer: 145,
      forbidDuringMission: true,
      forbidDuringStreetActivity: true,
      maxWantedStars: 2,
      weight: 1.15,
    },
    categoryConfig: {
      kind: DynamicEventCategory.StreetRace,
      opponentCount: 3,
      startHeading: 0,
      countdownDurationSec: STREET_RACE_COUNTDOWN_SEC,
      routeCorridorRadius: 86,
      checkpointPositions: [
        { x: 32, z: 48, radius: 9.5, label: 'Solaris Strip' },
        { x: 0, z: 32, radius: 9.5, label: 'Neon Mile Sweep' },
        { x: -32, z: 64, radius: 9.5, label: 'Club Velvet Chicane' },
        { x: 0, z: 96, radius: 9.5, label: 'Marina Causeway' },
      ],
      finishPosition: { x: 64, z: 96, radius: 10.0, label: 'South Marina Finish' },
      aiWaypoints: [
        { x: 32, z: 48 },
        { x: 32, z: 32 },
        { x: 0, z: 32 },
        { x: -32, z: 32 },
        { x: -32, z: 64 },
        { x: -32, z: 96 },
        { x: 0, z: 96 },
        { x: 64, z: 96 },
      ],
    },
  },
] as const;

export function getStreetRaceConfig(def: DynamicEventDefinition): StreetRaceCategoryConfig {
  const cfg = def.categoryConfig as StreetRaceCategoryConfig | undefined;
  if (cfg && cfg.kind === DynamicEventCategory.StreetRace) {
    return cfg;
  }
  return {
    kind: DynamicEventCategory.StreetRace,
    opponentCount: 2,
    startHeading: 0,
    countdownDurationSec: STREET_RACE_COUNTDOWN_SEC,
    routeCorridorRadius: STREET_RACE_DEFAULT_CORRIDOR_RADIUS_M,
    checkpointPositions: [],
    finishPosition: { x: def.position.x, z: def.position.z - 60, radius: 10 },
  };
}

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Computes staggered starting grid coordinates behind the start gantry on paved lanes.
 * Note: Three.js forward for `heading` is `(-sin(h), -cos(h))`; right is `(cos(h), -sin(h))`.
 */
export function buildStreetRaceGridLayout(def: DynamicEventDefinition): StreetRaceGridLayout {
  const cfg = getStreetRaceConfig(def);
  const h = cfg.startHeading;
  const fx = -Math.sin(h);
  const fz = -Math.cos(h);
  const rx = Math.cos(h);
  const rz = -Math.sin(h);

  const slotAt = (lat: number, backDist: number): StreetRaceGridSlot => ({
    x: def.position.x + rx * lat - fx * backDist,
    z: def.position.z + rz * lat - fz * backDist,
    heading: h,
  });

  const count = Math.max(1, Math.min(3, Math.round(cfg.opponentCount)));
  if (count === 1) {
    return {
      rivalSlots: [slotAt(-2.5, 2.8)],
      playerSlot: slotAt(2.5, 2.8),
    };
  }
  if (count === 2) {
    return {
      rivalSlots: [slotAt(-2.6, 2.6), slotAt(2.6, 2.6)],
      playerSlot: slotAt(0, 8.4),
    };
  }
  return {
    rivalSlots: [slotAt(-2.6, 2.6), slotAt(2.6, 2.6), slotAt(-2.6, 8.4)],
    playerSlot: slotAt(2.6, 8.4),
  };
}

/**
 * Builds fairly balanced AI challenger templates tuned to the player's current vehicle performance
 * so every race stays competitive across all 3 vehicles and garage upgrade tiers without rubber-banding.
 */
export function buildStreetRaceRivalTemplates(
  def: DynamicEventDefinition,
  playerVehicleSpecId: string | null,
  playerUpgradeLevels?: { engine?: number; handling?: number; brakes?: number },
): StreetRaceRivalTemplate[] {
  const cfg = getStreetRaceConfig(def);
  const count = Math.max(1, Math.min(3, Math.round(cfg.opponentCount)));
  const seed = hashString(def.id);

  const basePlayerSpec =
    (playerVehicleSpecId && VEHICLE_CATALOG[playerVehicleSpecId]) || VEHICLE_CATALOG.veloce_gt;
  const upg = getVehicleUpgradeModifiers(playerUpgradeLevels);
  const playerTopSpeed = basePlayerSpec.maxSpeed * upg.maxSpeedScale;
  const playerAccel = basePlayerSpec.acceleration * upg.accelScale;
  const playerTurn = basePlayerSpec.turnRate * upg.turnScale;

  // Competitive pacing tiers: lead rival challenges cleanly, pack trails slightly
  const tierFactors = [
    { spd: 0.96, acc: 0.95, trn: 1.05, lane: -2.0 },
    { spd: 0.91, acc: 0.91, trn: 1.02, lane: 2.0 },
    { spd: 0.86, acc: 0.87, trn: 1.0, lane: 0.0 },
  ];

  const baseChassisPool: readonly VehicleSpec[] = [
    VEHICLE_CATALOG.veloce_gt,
    VEHICLE_CATALOG.solstice_royale,
    VEHICLE_CATALOG.bayside_titan,
  ];

  const templates: StreetRaceRivalTemplate[] = [];
  for (let i = 0; i < count; i++) {
    const pal = RIVAL_PALETTES[(seed + i) % RIVAL_PALETTES.length];
    const chassis =
      i === 0
        ? VEHICLE_CATALOG.veloce_gt
        : baseChassisPool[(seed + i) % baseChassisPool.length];
    const tier = tierFactors[i] ?? tierFactors[tierFactors.length - 1];

    const scaledMaxSpeed = Math.max(26, playerTopSpeed * tier.spd);
    const scaledAccel = Math.max(13, playerAccel * tier.acc);
    const scaledTurn = Math.max(2.1, playerTurn * tier.trn);

    const spec: VehicleSpec = {
      ...chassis,
      id: chassis.id,
      name: `${pal.name}'s ${chassis.name}`,
      color: i === 0 ? pal.color : TRAFFIC_COLORS[(seed + i * 2) % TRAFFIC_COLORS.length],
      accentColor: pal.accent,
      maxSpeed: scaledMaxSpeed,
      acceleration: scaledAccel,
      braking: Math.max(26, chassis.braking * 1.08),
      turnRate: scaledTurn,
      grip: Math.max(chassis.grip, 8.2),
    };

    templates.push({
      name: pal.name,
      spec,
      color: spec.color,
      accentColor: spec.accentColor,
      speedScale: tier.spd,
      accelScale: tier.acc,
      turnScale: tier.trn,
      laneOffset: tier.lane,
    });
  }

  return templates;
}

/**
 * Evaluates whether the player can accept an Available Street Race right now and returns the contextual prompt.
 */
export function evaluateStreetRacePrompt(params: {
  raceName: string;
  distanceToStart: number;
  inVehicle: boolean;
  vehicleSpeedMs: number;
  hasActiveMission: boolean;
  hasActiveStreetActivity: boolean;
}): { canAccept: boolean; prompt: string | null } {
  const {
    raceName,
    distanceToStart,
    inVehicle,
    vehicleSpeedMs,
    hasActiveMission,
    hasActiveStreetActivity,
  } = params;

  if (distanceToStart > STREET_RACE_PROMPT_RADIUS_M) {
    return { canAccept: false, prompt: null };
  }
  if (hasActiveMission || hasActiveStreetActivity) {
    return { canAccept: false, prompt: null };
  }
  if (!inVehicle) {
    return {
      canAccept: false,
      prompt: `Street Race: ${raceName} — Enter a Vehicle to Accept`,
    };
  }
  if (distanceToStart > STREET_RACE_ACCEPT_RADIUS_M) {
    return {
      canAccept: false,
      prompt: `Pull Up to Start Line to Accept ${raceName}`,
    };
  }
  if (vehicleSpeedMs > STREET_RACE_ACCEPT_MAX_SPEED_MS) {
    return {
      canAccept: false,
      prompt: `Slow Down & Stop to Accept ${raceName} [E]`,
    };
  }
  return {
    canAccept: true,
    prompt: `Press [E] to Accept Street Race · ${raceName}`,
  };
}

/**
 * Squared shortest distance from point P to segment AB in XZ plane.
 */
export function distSqPointToSegment2D(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const abx = bx - ax;
  const abz = bz - az;
  const lenSq = abx * abx + abz * abz;
  if (lenSq <= 1e-6) {
    return distSq2D(px, pz, ax, az);
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / lenSq));
  const cx = ax + abx * t;
  const cz = az + abz * t;
  return distSq2D(px, pz, cx, cz);
}

/**
 * Checks sequential swept-segment progression through race checkpoints and finish line.
 * Prevents skipping checkpoints or triggering out of order.
 */
export function advanceRaceCheckpointProgress(params: {
  prevX: number;
  prevZ: number;
  currX: number;
  currZ: number;
  checkpointIndex: number;
  checkpoints: readonly StreetRaceCheckpointSpec[];
  finish: StreetRaceCheckpointSpec;
}): {
  nextCheckpointIndex: number;
  checkpointHit: boolean;
  finished: boolean;
} {
  const { prevX, prevZ, currX, currZ, checkpointIndex, checkpoints, finish } = params;
  const totalCp = checkpoints.length;

  if (checkpointIndex < totalCp) {
    const cp = checkpoints[checkpointIndex];
    const hitSq = distSqPointToSegment2D(cp.x, cp.z, prevX, prevZ, currX, currZ);
    if (hitSq <= cp.radius * cp.radius) {
      return {
        nextCheckpointIndex: checkpointIndex + 1,
        checkpointHit: true,
        finished: false,
      };
    }
    return {
      nextCheckpointIndex: checkpointIndex,
      checkpointHit: false,
      finished: false,
    };
  }

  // All sequential checkpoints cleared -> test Finish line
  const finSq = distSqPointToSegment2D(finish.x, finish.z, prevX, prevZ, currX, currZ);
  if (finSq <= finish.radius * finish.radius) {
    return {
      nextCheckpointIndex: totalCp,
      checkpointHit: false,
      finished: true,
    };
  }
  return {
    nextCheckpointIndex: checkpointIndex,
    checkpointHit: false,
    finished: false,
  };
}

export interface RaceRankingParticipant {
  readonly id: string;
  readonly isPlayer: boolean;
  readonly finished: boolean;
  readonly finishOrder: number;
  readonly finishTimeSec: number;
  readonly checkpointIndex: number;
  readonly x: number;
  readonly z: number;
}

/**
 * Deterministically ranks all active race participants (1st..Nth) by finish time -> checkpoints -> distance to next gate.
 */
export function rankStreetRacers(
  participants: readonly RaceRankingParticipant[],
  checkpoints: readonly StreetRaceCheckpointSpec[],
  finish: StreetRaceCheckpointSpec,
): RaceRankingParticipant[] {
  const targetFor = (cpIdx: number): StreetRaceCheckpointSpec =>
    cpIdx < checkpoints.length ? checkpoints[cpIdx] : finish;

  return [...participants].sort((a, b) => {
    if (a.finished && b.finished) {
      if (a.finishOrder !== b.finishOrder) return a.finishOrder - b.finishOrder;
      return a.finishTimeSec - b.finishTimeSec;
    }
    if (a.finished !== b.finished) {
      return a.finished ? -1 : 1;
    }
    if (a.checkpointIndex !== b.checkpointIndex) {
      return b.checkpointIndex - a.checkpointIndex;
    }
    const t = targetFor(a.checkpointIndex);
    const dA = distSq2D(a.x, a.z, t.x, t.z);
    const dB = distSq2D(b.x, b.z, t.x, t.z);
    return dA - dB;
  });
}

/**
 * Computes final cash payout by race finish placement:
 * 1st: $550, 2nd: $300, 3rd: $150, 4th or DNF: $0.
 */
export function getStreetRacePlacementPayout(
  placement: number,
  totalRacers: number,
  baseReward = STREET_RACE_BASE_THIRD_PLACE_REWARD,
): StreetRacePlacementPayout {
  const safeBase = Math.max(0, Math.round(baseReward));
  if (placement === 1) {
    const bonusMoney = 400;
    return {
      placement,
      totalRacers,
      isPodiumWin: true,
      baseReward: safeBase,
      bonusMoney,
      totalMoney: safeBase + bonusMoney,
    };
  }
  if (placement === 2) {
    const bonusMoney = 150;
    return {
      placement,
      totalRacers,
      isPodiumWin: true,
      baseReward: safeBase,
      bonusMoney,
      totalMoney: safeBase + bonusMoney,
    };
  }
  if (placement === 3) {
    return {
      placement,
      totalRacers,
      isPodiumWin: true,
      baseReward: safeBase,
      bonusMoney: 0,
      totalMoney: safeBase,
    };
  }
  return {
    placement,
    totalRacers,
    isPodiumWin: false,
    baseReward: 0,
    bonusMoney: 0,
    totalMoney: 0,
  };
}

export function formatStreetRaceOrdinal(pos: number): string {
  if (pos === 1) return '1ST';
  if (pos === 2) return '2ND';
  if (pos === 3) return '3RD';
  return `${pos}TH`;
}

export function formatRaceClock(sec: number): string {
  const clamped = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const mins = Math.floor(clamped / 60);
  const rem = clamped - mins * 60;
  const mm = mins < 10 ? `0${mins}` : `${mins}`;
  const ss = rem < 10 ? `0${rem.toFixed(1)}` : rem.toFixed(1);
  return `${mm}:${ss}`;
}

/**
 * Minimum distance from a world point (x, z) to any segment of a Street Race route.
 */
export function distanceToStreetRaceRoute(
  def: DynamicEventDefinition,
  x: number,
  z: number,
): number {
  const cfg = getStreetRaceConfig(def);
  const pts: Vec2[] = [
    def.position,
    ...(cfg.aiWaypoints ?? cfg.checkpointPositions),
    cfg.finishPosition,
  ];
  let bestSq = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const dSq = distSqPointToSegment2D(x, z, pts[i].x, pts[i].z, pts[i + 1].x, pts[i + 1].z);
    if (dSq < bestSq) bestSq = dSq;
  }
  if (!Number.isFinite(bestSq)) {
    return dist2D(x, z, def.position.x, def.position.z);
  }
  return Math.sqrt(bestSq);
}

/**
 * Checks whether a world point sits within `minClearance` meters of a Street Race start,
 * checkpoints, finish, or route corridor (used to prevent Road Incidents and Street Races overlapping).
 */
export function doesPointOverlapStreetRace(
  raceDef: DynamicEventDefinition,
  x: number,
  z: number,
  minClearance = 28,
): boolean {
  return distanceToStreetRaceRoute(raceDef, x, z) <= minClearance;
}

/**
 * Computes heading angle in radians (Three.js convention: 0 = -Z, +PI/2 = -X, -PI/2 = +X).
 */
export function computeHeadingToward(fromX: number, fromZ: number, toX: number, toZ: number): number {
  return Math.atan2(-(toX - fromX), -(toZ - fromZ));
}

export function computeAngleDelta(currentHeading: number, targetHeading: number): number {
  return wrapAngle(targetHeading - currentHeading);
}
