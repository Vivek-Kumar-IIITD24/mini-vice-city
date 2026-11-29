import {
  DistrictId,
  StreetActivityMedal,
  StreetActivityRecord,
  StreetActivityType,
} from '../types';
import { clamp } from '../core/math';

export const TOTAL_STREET_ACTIVITIES = 10;
export const TOTAL_SPEED_TRAPS = 5;
export const TOTAL_DRIFT_ZONES = 5;

export const MEDAL_TOTAL_REWARDS: Readonly<Record<StreetActivityMedal, number>> = {
  none: 0,
  bronze: 100,
  silver: 200,
  gold: 350,
};

export const MEDAL_RANK: Readonly<Record<StreetActivityMedal, number>> = {
  none: 0,
  bronze: 1,
  silver: 2,
  gold: 3,
};

export const MAX_TOTAL_ACTIVITY_REWARDS = TOTAL_STREET_ACTIVITIES * MEDAL_TOTAL_REWARDS.gold; // $3,500

export const ACTIVITY_DISTRICT_ORDER: readonly DistrictId[] = [
  DistrictId.OceanDrive,
  DistrictId.Downtown,
  DistrictId.Residential,
  DistrictId.Harbour,
  DistrictId.Entertainment,
] as const;

export const ACTIVITY_DISTRICT_LABELS: Readonly<Record<DistrictId, string>> = {
  [DistrictId.OceanDrive]: 'Ocean Drive',
  [DistrictId.Downtown]: 'Downtown Vice',
  [DistrictId.Residential]: 'Coral Heights',
  [DistrictId.Harbour]: 'Industrial Harbour',
  [DistrictId.Entertainment]: 'Neon Mile',
};

export const SPEED_TRAP_MAX_VALID_KMH = 260;
export const SPEED_TRAP_MIN_FORWARD_MS = 1.0;
export const SPEED_TRAP_REARM_COOLDOWN_SEC = 1.6;
export const SPEED_TRAP_REARM_EXIT_DIST = 10.0;

export const DRIFT_MIN_SPEED_KMH = 25;
export const DRIFT_MIN_SLIP_DEG = 12;
export const DRIFT_MAX_SLIP_DEG = 60;
export const DRIFT_SCORE_MULTIPLIER = 340;
export const DRIFT_MAX_VALID_SCORE = 2500;

export interface StreetActivityThresholds {
  readonly bronze: number;
  readonly silver: number;
  readonly gold: number;
}

export interface StreetActivityRewards {
  readonly bronze: number;
  readonly silver: number;
  readonly gold: number;
}

export interface StreetActivityDefinition {
  readonly id: string;
  readonly name: string;
  readonly district: DistrictId;
  readonly type: StreetActivityType;
  readonly roadLabel: string;
  readonly x: number;
  readonly z: number;
  /** Unit forward travel direction vector along the road. */
  readonly dirX: number;
  readonly dirZ: number;
  /** Visual yaw matching Three.js convention where local -Z is forward (dirX = -sin(yaw), dirZ = -cos(yaw)). */
  readonly yaw: number;
  /** Usable road width for gate crossing or drift corridor (meters). */
  readonly width: number;
  /** Length along road axis (0 for Speed Trap plane, 40m for Drift Zone). */
  readonly length: number;
  readonly thresholds: StreetActivityThresholds;
  readonly rewards: StreetActivityRewards;
}

const STANDARD_REWARDS: StreetActivityRewards = {
  bronze: MEDAL_TOTAL_REWARDS.bronze,
  silver: MEDAL_TOTAL_REWARDS.silver,
  gold: MEDAL_TOTAL_REWARDS.gold,
};

/**
 * 10 deterministic, hand-verified Street Activities distributed evenly across all 5 districts:
 * 5 Speed Traps + 5 Drift Zones (1 of each per district).
 * All coordinates are verified strictly inside their district boundaries, on paved roads,
 * outside intersections and protected crosswalk bands, and clear of static collision props.
 */
export const STREET_ACTIVITIES: readonly StreetActivityDefinition[] = [
  // Ocean Drive (1 Speed Trap, 1 Drift Zone)
  {
    id: 'ocean_drive_speed_trap',
    name: 'Ocean Drive Speed Trap',
    district: DistrictId.OceanDrive,
    type: 'speed_trap',
    roadLabel: 'Ocean Dr (Northbound)',
    x: 96,
    z: 0,
    dirX: 0,
    dirZ: -1,
    yaw: 0,
    width: 14,
    length: 0,
    thresholds: { bronze: 60, silver: 80, gold: 98 },
    rewards: STANDARD_REWARDS,
  },
  {
    id: 'ocean_drive_drift_zone',
    name: 'Ocean Drive Drift Zone',
    district: DistrictId.OceanDrive,
    type: 'drift_zone',
    roadLabel: 'Ocean Dr North',
    x: 96,
    z: -64,
    dirX: 0,
    dirZ: -1,
    yaw: 0,
    width: 13.4,
    length: 40,
    thresholds: { bronze: 50, silver: 100, gold: 165 },
    rewards: STANDARD_REWARDS,
  },

  // Downtown Vice (1 Speed Trap, 1 Drift Zone)
  {
    id: 'downtown_speed_trap',
    name: 'Bayfront Tower Speed Trap',
    district: DistrictId.Downtown,
    type: 'speed_trap',
    roadLabel: 'Bayfront Ave (Northbound)',
    x: 32,
    z: -60,
    dirX: 0,
    dirZ: -1,
    yaw: 0,
    width: 14,
    length: 0,
    thresholds: { bronze: 60, silver: 78, gold: 95 },
    rewards: STANDARD_REWARDS,
  },
  {
    id: 'downtown_drift_zone',
    name: 'Vice Plaza Drift Zone',
    district: DistrictId.Downtown,
    type: 'drift_zone',
    roadLabel: 'Coral St Core',
    x: 0,
    z: -32,
    dirX: 1,
    dirZ: 0,
    yaw: -Math.PI / 2,
    width: 13.4,
    length: 40,
    thresholds: { bronze: 50, silver: 100, gold: 170 },
    rewards: STANDARD_REWARDS,
  },

  // Coral Heights (1 Speed Trap, 1 Drift Zone)
  {
    id: 'coral_heights_speed_trap',
    name: 'Coral Coast Speed Trap',
    district: DistrictId.Residential,
    type: 'speed_trap',
    roadLabel: 'Harbour Way (Northbound)',
    x: -96,
    z: -60,
    dirX: 0,
    dirZ: -1,
    yaw: 0,
    width: 14,
    length: 0,
    thresholds: { bronze: 58, silver: 75, gold: 92 },
    rewards: STANDARD_REWARDS,
  },
  {
    id: 'coral_heights_drift_zone',
    name: 'Bayside Park Drift Zone',
    district: DistrictId.Residential,
    type: 'drift_zone',
    roadLabel: 'Coral St West',
    x: -64,
    z: -32,
    dirX: -1,
    dirZ: 0,
    yaw: Math.PI / 2,
    width: 13.4,
    length: 40,
    thresholds: { bronze: 50, silver: 95, gold: 160 },
    rewards: STANDARD_REWARDS,
  },

  // Industrial Harbour (1 Speed Trap, 1 Drift Zone)
  {
    id: 'harbour_speed_trap',
    name: 'Harbour Quay Speed Trap',
    district: DistrictId.Harbour,
    type: 'speed_trap',
    roadLabel: 'Marina Blvd (Westbound)',
    x: -64,
    z: 96,
    dirX: -1,
    dirZ: 0,
    yaw: Math.PI / 2,
    width: 14,
    length: 0,
    thresholds: { bronze: 58, silver: 76, gold: 94 },
    rewards: STANDARD_REWARDS,
  },
  {
    id: 'harbour_drift_zone',
    name: 'Harbour Freight Drift Zone',
    district: DistrictId.Harbour,
    type: 'drift_zone',
    roadLabel: 'Neon Mile West',
    x: -64,
    z: 32,
    dirX: -1,
    dirZ: 0,
    yaw: Math.PI / 2,
    width: 13.4,
    length: 40,
    thresholds: { bronze: 50, silver: 100, gold: 165 },
    rewards: STANDARD_REWARDS,
  },

  // Neon Mile (1 Speed Trap, 1 Drift Zone)
  {
    id: 'neon_mile_speed_trap',
    name: 'Neon Mile Speed Trap',
    district: DistrictId.Entertainment,
    type: 'speed_trap',
    roadLabel: 'Neon Mile (Eastbound)',
    x: 6,
    z: 32,
    dirX: 1,
    dirZ: 0,
    yaw: -Math.PI / 2,
    width: 14,
    length: 0,
    thresholds: { bronze: 56, silver: 74, gold: 90 },
    rewards: STANDARD_REWARDS,
  },
  {
    id: 'neon_mile_drift_zone',
    name: 'Marina Club Drift Zone',
    district: DistrictId.Entertainment,
    type: 'drift_zone',
    roadLabel: 'Marina Blvd Core',
    x: 0,
    z: 96,
    dirX: 1,
    dirZ: 0,
    yaw: -Math.PI / 2,
    width: 13.4,
    length: 40,
    thresholds: { bronze: 50, silver: 105, gold: 175 },
    rewards: STANDARD_REWARDS,
  },
] as const;

export const STREET_ACTIVITY_BY_ID: ReadonlyMap<string, StreetActivityDefinition> = new Map(
  STREET_ACTIVITIES.map((a) => [a.id, a]),
);

export const VALID_STREET_ACTIVITY_IDS: ReadonlySet<string> = new Set(
  STREET_ACTIVITIES.map((a) => a.id),
);

export const SPEED_TRAP_ACTIVITIES: readonly StreetActivityDefinition[] = STREET_ACTIVITIES.filter(
  (a) => a.type === 'speed_trap',
);

export const DRIFT_ZONE_ACTIVITIES: readonly StreetActivityDefinition[] = STREET_ACTIVITIES.filter(
  (a) => a.type === 'drift_zone',
);

export function getStreetActivityById(id: string): StreetActivityDefinition | undefined {
  return STREET_ACTIVITY_BY_ID.get(id);
}

export function getStreetActivitiesByDistrict(
  district: DistrictId,
): readonly StreetActivityDefinition[] {
  return STREET_ACTIVITIES.filter((a) => a.district === district);
}

export function createEmptyStreetActivityRecord(): StreetActivityRecord {
  return {
    bestScore: 0,
    bestMedal: 'none',
    attempts: 0,
  };
}

export function createDefaultStreetActivityRecords(): Record<string, StreetActivityRecord> {
  const out: Record<string, StreetActivityRecord> = {};
  for (let i = 0; i < STREET_ACTIVITIES.length; i++) {
    out[STREET_ACTIVITIES[i].id] = createEmptyStreetActivityRecord();
  }
  return out;
}

export function cloneStreetActivityRecords(
  records: Record<string, StreetActivityRecord>,
): Record<string, StreetActivityRecord> {
  const out = createDefaultStreetActivityRecords();
  for (let i = 0; i < STREET_ACTIVITIES.length; i++) {
    const id = STREET_ACTIVITIES[i].id;
    const rec = records[id];
    if (rec) {
      out[id] = {
        bestScore: rec.bestScore,
        bestMedal: rec.bestMedal,
        attempts: rec.attempts,
      };
    }
  }
  return out;
}

const VALID_MEDALS = new Set<StreetActivityMedal>(['none', 'bronze', 'silver', 'gold']);

export function evaluateActivityMedal(
  activity: Pick<StreetActivityDefinition, 'thresholds'>,
  score: number,
): StreetActivityMedal {
  if (!Number.isFinite(score) || score <= 0) return 'none';
  if (score >= activity.thresholds.gold) return 'gold';
  if (score >= activity.thresholds.silver) return 'silver';
  if (score >= activity.thresholds.bronze) return 'bronze';
  return 'none';
}

export function getNextMedalTarget(
  activity: Pick<StreetActivityDefinition, 'thresholds'>,
  score: number,
): { threshold: number | null; label: 'BRONZE' | 'SILVER' | 'GOLD' | null } {
  const safeScore = Number.isFinite(score) && score > 0 ? score : 0;
  if (safeScore < activity.thresholds.bronze) {
    return { threshold: activity.thresholds.bronze, label: 'BRONZE' };
  }
  if (safeScore < activity.thresholds.silver) {
    return { threshold: activity.thresholds.silver, label: 'SILVER' };
  }
  if (safeScore < activity.thresholds.gold) {
    return { threshold: activity.thresholds.gold, label: 'GOLD' };
  }
  return { threshold: null, label: null };
}

export function formatActivityMedalLabel(medal: StreetActivityMedal): string {
  if (medal === 'gold') return 'GOLD';
  if (medal === 'silver') return 'SILVER';
  if (medal === 'bronze') return 'BRONZE';
  return 'NONE';
}

export function formatActivityScore(
  type: StreetActivityType,
  score: number,
): string {
  const safe = Number.isFinite(score) ? Math.max(0, Math.round(score)) : 0;
  return type === 'speed_trap' ? `${safe} KM/H` : `${safe} PTS`;
}

/**
 * Sanitizes persisted street activity records while keeping older or partially corrupted saves valid.
 * Strips unknown IDs, repairs non-finite/negative scores and attempts, validates medal strings,
 * and ensures every known activity has a clean independent record entry.
 */
export function sanitizeStreetActivityRecords(
  raw: unknown,
): Record<string, StreetActivityRecord> {
  const defaults = createDefaultStreetActivityRecords();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return defaults;
  }

  const obj = raw as Record<string, unknown>;
  for (let i = 0; i < STREET_ACTIVITIES.length; i++) {
    const def = STREET_ACTIVITIES[i];
    const entry = obj[def.id];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      continue;
    }
    const rec = entry as Record<string, unknown>;
    const maxCap = def.type === 'speed_trap' ? SPEED_TRAP_MAX_VALID_KMH : DRIFT_MAX_VALID_SCORE;
    const rawScore =
      typeof rec.bestScore === 'number' && Number.isFinite(rec.bestScore) && rec.bestScore >= 0
        ? Math.min(maxCap, Math.round(rec.bestScore))
        : 0;
    const rawAttempts =
      typeof rec.attempts === 'number' && Number.isFinite(rec.attempts) && rec.attempts >= 0
        ? Math.floor(rec.attempts)
        : rawScore > 0
          ? 1
          : 0;

    // Derive medal from sanitized score, capped by valid stored medal if consistent
    const scoreMedal = evaluateActivityMedal(def, rawScore);
    const storedMedal: StreetActivityMedal =
      typeof rec.bestMedal === 'string' && VALID_MEDALS.has(rec.bestMedal as StreetActivityMedal)
        ? (rec.bestMedal as StreetActivityMedal)
        : 'none';
    const bestMedal =
      MEDAL_RANK[scoreMedal] >= MEDAL_RANK[storedMedal]
        ? scoreMedal
        : rawScore > 0
          ? storedMedal
          : 'none';

    defaults[def.id] = {
      bestScore: rawScore,
      bestMedal,
      attempts: Math.max(rawAttempts, rawScore > 0 ? 1 : 0),
    };
  }

  return defaults;
}

export interface StreetActivityProgressSummary {
  total: number;
  attemptedCount: number;
  medaledCount: number;
  bronzeCount: number;
  silverCount: number;
  goldCount: number;
  totalRewardsEarned: number;
  maxTotalRewards: number;
}

export function getStreetActivityProgressSummary(
  records: Record<string, StreetActivityRecord>,
): StreetActivityProgressSummary {
  const safe = sanitizeStreetActivityRecords(records);
  let attemptedCount = 0;
  let medaledCount = 0;
  let bronzeCount = 0;
  let silverCount = 0;
  let goldCount = 0;
  let totalRewardsEarned = 0;

  for (let i = 0; i < STREET_ACTIVITIES.length; i++) {
    const rec = safe[STREET_ACTIVITIES[i].id];
    if (rec.attempts > 0) attemptedCount += 1;
    if (rec.bestMedal !== 'none') medaledCount += 1;
    if (rec.bestMedal === 'bronze') bronzeCount += 1;
    else if (rec.bestMedal === 'silver') silverCount += 1;
    else if (rec.bestMedal === 'gold') goldCount += 1;
    totalRewardsEarned += MEDAL_TOTAL_REWARDS[rec.bestMedal];
  }

  return {
    total: STREET_ACTIVITIES.length,
    attemptedCount,
    medaledCount,
    bronzeCount,
    silverCount,
    goldCount,
    totalRewardsEarned,
    maxTotalRewards: MAX_TOTAL_ACTIVITY_REWARDS,
  };
}

export interface StreetActivitySubmissionResult {
  accepted: boolean;
  activity: StreetActivityDefinition | null;
  score: number;
  achievedMedal: StreetActivityMedal;
  previousBestScore: number;
  previousBestMedal: StreetActivityMedal;
  nextBestScore: number;
  nextBestMedal: StreetActivityMedal;
  isNewPersonalBest: boolean;
  isMedalImproved: boolean;
  rewardEarned: number;
  nextMoney: number;
  nextRecords: Record<string, StreetActivityRecord>;
}

/**
 * Pure, atomic street activity result & incremental medal-reward transaction.
 * Guarantees:
 * - Bronze pays $100 once, Silver upgrade pays +$100 ($200 total), Gold upgrade pays +$150 ($350 total).
 * - Jumping straight from None to Gold pays $350; Bronze to Gold pays +$250.
 * - Repeating the same or lower medal pays $0 (still updates personal best score if beaten).
 * - Invalid IDs, negative/NaN scores, or unrealistic Speed Trap speeds are safely rejected.
 */
export function submitStreetActivityResult(params: {
  activityId: string;
  score: number;
  records: Record<string, StreetActivityRecord>;
  money: number;
}): StreetActivitySubmissionResult {
  const safeMoney = Number.isFinite(params.money) ? Math.max(0, Math.round(params.money)) : 0;
  const safeRecords = sanitizeStreetActivityRecords(params.records);
  const activity = STREET_ACTIVITY_BY_ID.get(params.activityId) ?? null;

  if (!activity || !Number.isFinite(params.score) || params.score < 0) {
    return {
      accepted: false,
      activity: null,
      score: 0,
      achievedMedal: 'none',
      previousBestScore: 0,
      previousBestMedal: 'none',
      nextBestScore: 0,
      nextBestMedal: 'none',
      isNewPersonalBest: false,
      isMedalImproved: false,
      rewardEarned: 0,
      nextMoney: safeMoney,
      nextRecords: safeRecords,
    };
  }

  if (activity.type === 'speed_trap' && params.score > SPEED_TRAP_MAX_VALID_KMH) {
    return {
      accepted: false,
      activity,
      score: 0,
      achievedMedal: 'none',
      previousBestScore: safeRecords[activity.id].bestScore,
      previousBestMedal: safeRecords[activity.id].bestMedal,
      nextBestScore: safeRecords[activity.id].bestScore,
      nextBestMedal: safeRecords[activity.id].bestMedal,
      isNewPersonalBest: false,
      isMedalImproved: false,
      rewardEarned: 0,
      nextMoney: safeMoney,
      nextRecords: safeRecords,
    };
  }

  const maxCap = activity.type === 'speed_trap' ? SPEED_TRAP_MAX_VALID_KMH : DRIFT_MAX_VALID_SCORE;
  const roundedScore = Math.min(maxCap, Math.max(0, Math.round(params.score)));
  const prev = safeRecords[activity.id];
  const achievedMedal = evaluateActivityMedal(activity, roundedScore);

  const prevRank = MEDAL_RANK[prev.bestMedal];
  const newRank = MEDAL_RANK[achievedMedal];
  const isMedalImproved = newRank > prevRank;
  const nextBestMedal: StreetActivityMedal = isMedalImproved ? achievedMedal : prev.bestMedal;
  const rewardEarned = isMedalImproved
    ? Math.max(0, MEDAL_TOTAL_REWARDS[nextBestMedal] - MEDAL_TOTAL_REWARDS[prev.bestMedal])
    : 0;

  const isNewPersonalBest = roundedScore > prev.bestScore && roundedScore > 0;
  const nextBestScore = Math.max(prev.bestScore, roundedScore);
  const nextMoney = safeMoney + rewardEarned;

  const nextRecords: Record<string, StreetActivityRecord> = {
    ...safeRecords,
    [activity.id]: {
      bestScore: nextBestScore,
      bestMedal: nextBestMedal,
      attempts: prev.attempts + 1,
    },
  };

  return {
    accepted: true,
    activity,
    score: roundedScore,
    achievedMedal,
    previousBestScore: prev.bestScore,
    previousBestMedal: prev.bestMedal,
    nextBestScore,
    nextBestMedal,
    isNewPersonalBest,
    isMedalImproved,
    rewardEarned,
    nextMoney,
    nextRecords,
  };
}

// ---------------------------------------------------------------------------
// PURE SPEED TRAP SWEPT-SEGMENT CROSSING DETECTION
// ---------------------------------------------------------------------------

export interface SpeedTrapCrossingResult {
  crossed: boolean;
  speedKmh: number;
  crossingT: number;
}

/**
 * Pure swept-segment gate crossing detector.
 * Detects forward crossings of the finite measurement gate plane between (prevX, prevZ) and (currX, currZ),
 * rejecting reverse driving, wrong-direction crossings, off-width misses, and non-finite/unrealistic speeds.
 */
export function detectSpeedTrapCrossing(params: {
  activity: StreetActivityDefinition;
  prevX: number;
  prevZ: number;
  currX: number;
  currZ: number;
  vx: number;
  vz: number;
  forwardSpeedMs: number;
  dt?: number;
}): SpeedTrapCrossingResult {
  const { activity, prevX, prevZ, currX, currZ, vx, vz, forwardSpeedMs } = params;
  if (activity.type !== 'speed_trap') {
    return { crossed: false, speedKmh: 0, crossingT: 0 };
  }
  if (
    !Number.isFinite(prevX) ||
    !Number.isFinite(prevZ) ||
    !Number.isFinite(currX) ||
    !Number.isFinite(currZ) ||
    !Number.isFinite(vx) ||
    !Number.isFinite(vz) ||
    !Number.isFinite(forwardSpeedMs)
  ) {
    return { crossed: false, speedKmh: 0, crossingT: 0 };
  }

  // Reject reversing vehicles or near-stationary creeps
  if (forwardSpeedMs < SPEED_TRAP_MIN_FORWARD_MS) {
    return { crossed: false, speedKmh: 0, crossingT: 0 };
  }

  const dxPrev = prevX - activity.x;
  const dzPrev = prevZ - activity.z;
  const dxCurr = currX - activity.x;
  const dzCurr = currZ - activity.z;

  // Signed distance along permitted forward travel axis
  const sPrev = dxPrev * activity.dirX + dzPrev * activity.dirZ;
  const sCurr = dxCurr * activity.dirX + dzCurr * activity.dirZ;

  // Must strictly cross from approach side (< 0) to exit side (>= 0)
  if (!(sPrev < 0 && sCurr >= 0)) {
    return { crossed: false, speedKmh: 0, crossingT: 0 };
  }

  const denom = sCurr - sPrev;
  if (denom <= 1e-6) {
    return { crossed: false, speedKmh: 0, crossingT: 0 };
  }

  // Velocity must also align with permitted travel direction
  const velAlongGate = vx * activity.dirX + vz * activity.dirZ;
  if (velAlongGate <= SPEED_TRAP_MIN_FORWARD_MS) {
    return { crossed: false, speedKmh: 0, crossingT: 0 };
  }

  const t = clamp(-sPrev / denom, 0, 1);
  const crossX = prevX + (currX - prevX) * t;
  const crossZ = prevZ + (currZ - prevZ) * t;

  // Perpendicular axis across gate width: right = (-dirZ, dirX)
  const rightX = -activity.dirZ;
  const rightZ = activity.dirX;
  const lateralOffset = (crossX - activity.x) * rightX + (crossZ - activity.z) * rightZ;

  if (Math.abs(lateralOffset) > activity.width * 0.5) {
    return { crossed: false, speedKmh: 0, crossingT: 0 };
  }

  // Compute genuine crossing speed in km/h from physics velocity (or segment displacement if dt supplied)
  const velSpeedMs = Math.hypot(vx, vz);
  const segSpeedMs =
    params.dt && Number.isFinite(params.dt) && params.dt > 0.0005
      ? Math.hypot(currX - prevX, currZ - prevZ) / params.dt
      : velSpeedMs;
  const measuredMs = Math.min(velSpeedMs, Math.max(velSpeedMs * 0.85, segSpeedMs));
  const speedKmh = measuredMs * 3.6;

  if (!Number.isFinite(speedKmh) || speedKmh <= 0 || speedKmh > SPEED_TRAP_MAX_VALID_KMH) {
    return { crossed: false, speedKmh: 0, crossingT: 0 };
  }

  return {
    crossed: true,
    speedKmh,
    crossingT: t,
  };
}

// ---------------------------------------------------------------------------
// PURE DRIFT ZONE CONTAINMENT & FRAME-RATE-INDEPENDENT DRIFT SCORING
// ---------------------------------------------------------------------------

/**
 * Checks whether world point (x, z) lies inside the oriented rectangular Drift Zone.
 */
export function isPointInsideDriftZone(
  x: number,
  z: number,
  activity: StreetActivityDefinition,
): boolean {
  if (activity.type !== 'drift_zone') return false;
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false;

  const dx = x - activity.x;
  const dz = z - activity.z;
  const along = dx * activity.dirX + dz * activity.dirZ;
  const rightX = -activity.dirZ;
  const rightZ = activity.dirX;
  const across = dx * rightX + dz * rightZ;

  return Math.abs(along) <= activity.length * 0.5 && Math.abs(across) <= activity.width * 0.5;
}

export interface DriftSampleResult {
  isDrifting: boolean;
  slipDeg: number;
  speedKmh: number;
  validDriftFactor: number;
  speedFactor: number;
  pointsDelta: number;
}

/**
 * Deterministic, frame-rate-independent drift score evaluation from genuine vehicle body state.
 * Rejects stationary steering, reversing, straight driving (<12 deg slip), low speed (<25 km/h),
 * spinouts (>60 deg slip), and non-finite inputs.
 */
export function evaluateDriftSample(params: {
  heading: number;
  vx: number;
  vz: number;
  dt: number;
  antiSpinScale?: number;
}): DriftSampleResult {
  const { heading, vx, vz, dt } = params;
  if (
    !Number.isFinite(heading) ||
    !Number.isFinite(vx) ||
    !Number.isFinite(vz) ||
    !Number.isFinite(dt) ||
    dt <= 0
  ) {
    return {
      isDrifting: false,
      slipDeg: 0,
      speedKmh: 0,
      validDriftFactor: 0,
      speedFactor: 0,
      pointsDelta: 0,
    };
  }

  const speedMs = Math.hypot(vx, vz);
  const speedKmh = speedMs * 3.6;

  // Match Three.js / vehiclePhysics convention: forward = (-sin(h), -cos(h)), right = (cos(h), -sin(h))
  const fx = -Math.sin(heading);
  const fz = -Math.cos(heading);
  const rx = Math.cos(heading);
  const rz = -Math.sin(heading);

  const forwardVel = vx * fx + vz * fz;
  const lateralVel = vx * rx + vz * rz;

  if (speedKmh < DRIFT_MIN_SPEED_KMH || forwardVel <= 1.5) {
    return {
      isDrifting: false,
      slipDeg: 0,
      speedKmh,
      validDriftFactor: 0,
      speedFactor: 0,
      pointsDelta: 0,
    };
  }

  const slipRad = Math.atan2(Math.abs(lateralVel), forwardVel);
  const slipDeg = slipRad * (180 / Math.PI);

  if (slipDeg < DRIFT_MIN_SLIP_DEG || slipDeg > DRIFT_MAX_SLIP_DEG) {
    return {
      isDrifting: false,
      slipDeg,
      speedKmh,
      validDriftFactor: 0,
      speedFactor: 0,
      pointsDelta: 0,
    };
  }

  // Smooth controllable drift curve: ramps 0.28 -> 1.0 from 12° to 38°, gently tapers 1.0 -> 0.65 from 38° to 60°
  const validDriftFactor =
    slipDeg <= 38
      ? 0.28 + 0.72 * ((slipDeg - DRIFT_MIN_SLIP_DEG) / (38 - DRIFT_MIN_SLIP_DEG))
      : 1.0 - 0.35 * ((slipDeg - 38) / (DRIFT_MAX_SLIP_DEG - 38));

  const speedFactor = clamp((speedKmh - 16) / 48, 0.42, 1.45);
  const safeDt = clamp(dt, 0, 0.05);
  const antiSpin = clamp(params.antiSpinScale ?? 1, 0, 1);
  const pointsDelta =
    validDriftFactor * speedFactor * safeDt * DRIFT_SCORE_MULTIPLIER * antiSpin;

  return {
    isDrifting: pointsDelta > 0,
    slipDeg,
    speedKmh,
    validDriftFactor,
    speedFactor,
    pointsDelta,
  };
}
