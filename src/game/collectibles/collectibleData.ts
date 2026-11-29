import { DistrictId } from '../types';
import { evaluateWorldGroundY } from '../world/worldCollision';

export const VICE_TOKEN_REWARD = 150;
export const DISTRICT_COLLECTION_BONUS = 250;
export const TOKENS_PER_DISTRICT = 5;
export const TOTAL_VICE_TOKENS = 25;

export const ON_FOOT_PICKUP_RADIUS = 1.9;
export const VEHICLE_PICKUP_RADIUS = 3.15;
export const VICE_TOKEN_HOVER_OFFSET_Y = 1.25;

export const COLLECTIBLE_DISTRICT_ORDER: readonly DistrictId[] = [
  DistrictId.OceanDrive,
  DistrictId.Downtown,
  DistrictId.Residential,
  DistrictId.Harbour,
  DistrictId.Entertainment,
] as const;

export const COLLECTIBLE_DISTRICT_LABELS: Record<DistrictId, string> = {
  [DistrictId.OceanDrive]: 'Ocean Drive',
  [DistrictId.Downtown]: 'Downtown Vice',
  [DistrictId.Residential]: 'Coral Heights',
  [DistrictId.Harbour]: 'Industrial Harbour',
  [DistrictId.Entertainment]: 'Neon Mile',
};

export interface ViceTokenDefinition {
  readonly id: string;
  readonly name: string;
  readonly district: DistrictId;
  readonly x: number;
  readonly z: number;
  readonly hoverOffsetY: number;
  readonly reward: number;
}

export interface DistrictCollectibleProgress {
  district: DistrictId;
  label: string;
  collected: number;
  total: number;
  remaining: number;
  complete: boolean;
}

export interface CollectibleProgressSummary {
  collected: number;
  total: number;
  remaining: number;
  allComplete: boolean;
  byDistrict: Record<DistrictId, DistrictCollectibleProgress>;
}

export interface CollectViceTokenResult {
  collected: boolean;
  token: ViceTokenDefinition | null;
  tokenReward: number;
  districtBonus: number;
  totalReward: number;
  completedDistrict: boolean;
  completedAll: boolean;
  nextCollectedIds: string[];
  nextMoney: number;
  districtCollectedCount: number;
  districtTotalCount: number;
  totalCollectedCount: number;
  totalCount: number;
}

/**
 * 25 deterministic, hand-verified Vice Token placements distributed evenly (5 per district)
 * across accessible public sidewalks, plazas, boardwalk, beach walkways, Marina Pier,
 * Bayside Palm Park, harbour yards, and Neon Mile entertainment promenades.
 */
export const VICE_TOKENS: readonly ViceTokenDefinition[] = [
  // Ocean Drive (5)
  {
    id: 'ocean_drive_token_01',
    name: 'Boardwalk South Promenade',
    district: DistrictId.OceanDrive,
    x: 113.5,
    z: 46.0,
    hoverOffsetY: VICE_TOKEN_HOVER_OFFSET_Y,
    reward: VICE_TOKEN_REWARD,
  },
  {
    id: 'ocean_drive_token_02',
    name: 'Marina Overlook Pier Deck',
    district: DistrictId.OceanDrive,
    x: 141.0,
    z: 96.0,
    hoverOffsetY: VICE_TOKEN_HOVER_OFFSET_Y,
    reward: VICE_TOKEN_REWARD,
  },
  {
    id: 'ocean_drive_token_03',
    name: 'Mid-Beach Sand Walkway',
    district: DistrictId.OceanDrive,
    x: 132.0,
    z: 24.0,
    hoverOffsetY: VICE_TOKEN_HOVER_OFFSET_Y,
    reward: VICE_TOKEN_REWARD,
  },
  {
    id: 'ocean_drive_token_04',
    name: 'Art Deco Hotel Promenade',
    district: DistrictId.OceanDrive,
    x: 87.2,
    z: -18.0,
    hoverOffsetY: VICE_TOKEN_HOVER_OFFSET_Y,
    reward: VICE_TOKEN_REWARD,
  },
  {
    id: 'ocean_drive_token_05',
    name: 'North Boardwalk Overlook',
    district: DistrictId.OceanDrive,
    x: 113.5,
    z: -76.0,
    hoverOffsetY: VICE_TOKEN_HOVER_OFFSET_Y,
    reward: VICE_TOKEN_REWARD,
  },

  // Downtown Vice (5)
  {
    id: 'downtown_vice_token_01',
    name: 'Vice Tower South Plaza',
    district: DistrictId.Downtown,
    x: 0.0,
    z: -46.0,
    hoverOffsetY: VICE_TOKEN_HOVER_OFFSET_Y,
    reward: VICE_TOKEN_REWARD,
  },
  {
    id: 'downtown_vice_token_02',
    name: 'Vice Tower North Promenade',
    district: DistrictId.Downtown,
    x: 0.0,
    z: -85.0,
    hoverOffsetY: VICE_TOKEN_HOVER_OFFSET_Y,
    reward: VICE_TOKEN_REWARD,
  },
  {
    id: 'downtown_vice_token_03',
    name: 'Downtown Core Pedestrian Plaza',
    district: DistrictId.Downtown,
    x: 0.0,
    z: 6.0,
    hoverOffsetY: VICE_TOKEN_HOVER_OFFSET_Y,
    reward: VICE_TOKEN_REWARD,
  },
  {
    id: 'downtown_vice_token_04',
    name: 'Bayfront Ave East Sidewalk',
    district: DistrictId.Downtown,
    x: 23.0,
    z: -2.0,
    hoverOffsetY: VICE_TOKEN_HOVER_OFFSET_Y,
    reward: VICE_TOKEN_REWARD,
  },
  {
    id: 'downtown_vice_token_05',
    name: 'Vice Blvd Corporate Sidewalk',
    district: DistrictId.Downtown,
    x: -23.0,
    z: -64.0,
    hoverOffsetY: VICE_TOKEN_HOVER_OFFSET_Y,
    reward: VICE_TOKEN_REWARD,
  },

  // Coral Heights (5)
  {
    id: 'coral_heights_token_01',
    name: 'Bayside Palm Park South Lawn',
    district: DistrictId.Residential,
    x: -64.0,
    z: -47.5,
    hoverOffsetY: VICE_TOKEN_HOVER_OFFSET_Y,
    reward: VICE_TOKEN_REWARD,
  },
  {
    id: 'coral_heights_token_02',
    name: 'Bayside Palm Park West Grove',
    district: DistrictId.Residential,
    x: -75.0,
    z: -61.0,
    hoverOffsetY: VICE_TOKEN_HOVER_OFFSET_Y,
    reward: VICE_TOKEN_REWARD,
  },
  {
    id: 'coral_heights_token_03',
    name: 'Coral Villas North Sidewalk',
    district: DistrictId.Residential,
    x: -64.0,
    z: -87.0,
    hoverOffsetY: VICE_TOKEN_HOVER_OFFSET_Y,
    reward: VICE_TOKEN_REWARD,
  },
  {
    id: 'coral_heights_token_04',
    name: 'Coral Street Apartment Sidewalk',
    district: DistrictId.Residential,
    x: -74.0,
    z: -23.0,
    hoverOffsetY: VICE_TOKEN_HOVER_OFFSET_Y,
    reward: VICE_TOKEN_REWARD,
  },
  {
    id: 'coral_heights_token_05',
    name: 'West Bayfront Residential Walkway',
    district: DistrictId.Residential,
    x: -107.0,
    z: -56.0,
    hoverOffsetY: VICE_TOKEN_HOVER_OFFSET_Y,
    reward: VICE_TOKEN_REWARD,
  },

  // Industrial Harbour (5)
  {
    id: 'industrial_harbour_token_01',
    name: 'Harbour Warehouse Central Yard',
    district: DistrictId.Harbour,
    x: -63.0,
    z: 62.0,
    hoverOffsetY: VICE_TOKEN_HOVER_OFFSET_Y,
    reward: VICE_TOKEN_REWARD,
  },
  {
    id: 'industrial_harbour_token_02',
    name: 'Harbour East Logistics Sidewalk',
    district: DistrictId.Harbour,
    x: -41.0,
    z: 64.0,
    hoverOffsetY: VICE_TOKEN_HOVER_OFFSET_Y,
    reward: VICE_TOKEN_REWARD,
  },
  {
    id: 'industrial_harbour_token_03',
    name: 'Harbour South Quay Sidewalk',
    district: DistrictId.Harbour,
    x: -64.0,
    z: 87.0,
    hoverOffsetY: VICE_TOKEN_HOVER_OFFSET_Y,
    reward: VICE_TOKEN_REWARD,
  },
  {
    id: 'industrial_harbour_token_04',
    name: 'West Pier Container Apron',
    district: DistrictId.Harbour,
    x: -107.0,
    z: 46.0,
    hoverOffsetY: VICE_TOKEN_HOVER_OFFSET_Y,
    reward: VICE_TOKEN_REWARD,
  },
  {
    id: 'industrial_harbour_token_05',
    name: 'Dockside Crane Waterfront Walkway',
    district: DistrictId.Harbour,
    x: -130.0,
    z: 64.0,
    hoverOffsetY: VICE_TOKEN_HOVER_OFFSET_Y,
    reward: VICE_TOKEN_REWARD,
  },

  // Neon Mile (5)
  {
    id: 'neon_mile_token_01',
    name: 'Neon Mile Central Club Plaza',
    district: DistrictId.Entertainment,
    x: 0.0,
    z: 64.0,
    hoverOffsetY: VICE_TOKEN_HOVER_OFFSET_Y,
    reward: VICE_TOKEN_REWARD,
  },
  {
    id: 'neon_mile_token_02',
    name: 'Solaris Club North Sidewalk',
    district: DistrictId.Entertainment,
    x: 12.0,
    z: 41.0,
    hoverOffsetY: VICE_TOKEN_HOVER_OFFSET_Y,
    reward: VICE_TOKEN_REWARD,
  },
  {
    id: 'neon_mile_token_03',
    name: 'Vice Theatre East Sidewalk',
    district: DistrictId.Entertainment,
    x: 23.0,
    z: 64.0,
    hoverOffsetY: VICE_TOKEN_HOVER_OFFSET_Y,
    reward: VICE_TOKEN_REWARD,
  },
  {
    id: 'neon_mile_token_04',
    name: 'Velvet & Amber West Sidewalk',
    district: DistrictId.Entertainment,
    x: -23.0,
    z: 62.0,
    hoverOffsetY: VICE_TOKEN_HOVER_OFFSET_Y,
    reward: VICE_TOKEN_REWARD,
  },
  {
    id: 'neon_mile_token_05',
    name: 'South Marina Club Promenade',
    district: DistrictId.Entertainment,
    x: 0.0,
    z: 106.5,
    hoverOffsetY: VICE_TOKEN_HOVER_OFFSET_Y,
    reward: VICE_TOKEN_REWARD,
  },
] as const;

export const VICE_TOKEN_BY_ID: ReadonlyMap<string, ViceTokenDefinition> = new Map(
  VICE_TOKENS.map((t) => [t.id, t]),
);

export const VALID_VICE_TOKEN_IDS: ReadonlySet<string> = new Set(VICE_TOKENS.map((t) => t.id));

export function getViceTokenById(id: string): ViceTokenDefinition | undefined {
  return VICE_TOKEN_BY_ID.get(id);
}

export function getViceTokensByDistrict(district: DistrictId): readonly ViceTokenDefinition[] {
  return VICE_TOKENS.filter((t) => t.district === district);
}

export function getViceTokenGroundY(token: Pick<ViceTokenDefinition, 'x' | 'z'>): number {
  return evaluateWorldGroundY(token.x, token.z);
}

export function getViceTokenWorldY(
  token: Pick<ViceTokenDefinition, 'x' | 'z' | 'hoverOffsetY'>,
): number {
  return evaluateWorldGroundY(token.x, token.z) + token.hoverOffsetY;
}

/**
 * Sanitizes persisted collectible IDs: keeps only known stable Vice Token IDs
 * and removes duplicates, non-strings, and invalid/unknown values.
 */
export function sanitizeCollectedCollectibleIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (let i = 0; i < raw.length; i++) {
    const val = raw[i];
    if (typeof val !== 'string') continue;
    if (!VALID_VICE_TOKEN_IDS.has(val)) continue;
    if (seen.has(val)) continue;
    seen.add(val);
    out.push(val);
  }
  return out;
}

export function getDistrictCollectibleProgress(
  collectedIds: readonly string[],
  district: DistrictId,
): DistrictCollectibleProgress {
  const sanitized = new Set(sanitizeCollectedCollectibleIds(collectedIds));
  const tokensInDistrict = VICE_TOKENS.filter((t) => t.district === district);
  let collected = 0;
  for (let i = 0; i < tokensInDistrict.length; i++) {
    if (sanitized.has(tokensInDistrict[i].id)) {
      collected += 1;
    }
  }
  const total = tokensInDistrict.length;
  return {
    district,
    label: COLLECTIBLE_DISTRICT_LABELS[district],
    collected,
    total,
    remaining: Math.max(0, total - collected),
    complete: total > 0 && collected >= total,
  };
}

export function isDistrictCollectionComplete(
  collectedIds: readonly string[],
  district: DistrictId,
): boolean {
  return getDistrictCollectibleProgress(collectedIds, district).complete;
}

export function getCollectibleProgress(
  collectedIds: readonly string[],
): CollectibleProgressSummary {
  const sanitizedList = sanitizeCollectedCollectibleIds(collectedIds);
  const sanitizedSet = new Set(sanitizedList);

  const byDistrict = {} as Record<DistrictId, DistrictCollectibleProgress>;
  for (const district of COLLECTIBLE_DISTRICT_ORDER) {
    const tokens = VICE_TOKENS.filter((t) => t.district === district);
    let count = 0;
    for (let i = 0; i < tokens.length; i++) {
      if (sanitizedSet.has(tokens[i].id)) count += 1;
    }
    const total = tokens.length;
    byDistrict[district] = {
      district,
      label: COLLECTIBLE_DISTRICT_LABELS[district],
      collected: count,
      total,
      remaining: Math.max(0, total - count),
      complete: total > 0 && count >= total,
    };
  }

  const collected = sanitizedList.length;
  const total = VICE_TOKENS.length;
  return {
    collected,
    total,
    remaining: Math.max(0, total - collected),
    allComplete: total > 0 && collected >= total,
    byDistrict,
  };
}

/**
 * Pure, atomic, exactly-once Vice Token collection transaction.
 * Derives district completion strictly from the collected IDs set so district bonuses
 * can never be granted twice or desync from saved state.
 */
export function collectViceToken(params: {
  tokenId: string;
  collectedIds: readonly string[];
  money: number;
}): CollectViceTokenResult {
  const safeMoney = Number.isFinite(params.money) ? Math.max(0, Math.round(params.money)) : 0;
  const currentIds = sanitizeCollectedCollectibleIds(params.collectedIds);
  const token = VICE_TOKEN_BY_ID.get(params.tokenId) ?? null;

  if (!token || currentIds.includes(token.id)) {
    const distProg = token
      ? getDistrictCollectibleProgress(currentIds, token.district)
      : { collected: 0, total: TOKENS_PER_DISTRICT };
    return {
      collected: false,
      token: null,
      tokenReward: 0,
      districtBonus: 0,
      totalReward: 0,
      completedDistrict: false,
      completedAll: false,
      nextCollectedIds: currentIds,
      nextMoney: safeMoney,
      districtCollectedCount: distProg.collected,
      districtTotalCount: distProg.total,
      totalCollectedCount: currentIds.length,
      totalCount: VICE_TOKENS.length,
    };
  }

  const prevDist = getDistrictCollectibleProgress(currentIds, token.district);
  const nextCollectedIds = [...currentIds, token.id];
  const nextDist = getDistrictCollectibleProgress(nextCollectedIds, token.district);

  const tokenReward = token.reward;
  const completedDistrict = !prevDist.complete && nextDist.complete;
  const districtBonus = completedDistrict ? DISTRICT_COLLECTION_BONUS : 0;
  const totalReward = tokenReward + districtBonus;
  const nextMoney = safeMoney + totalReward;
  const completedAll =
    currentIds.length < VICE_TOKENS.length && nextCollectedIds.length === VICE_TOKENS.length;

  return {
    collected: true,
    token,
    tokenReward,
    districtBonus,
    totalReward,
    completedDistrict,
    completedAll,
    nextCollectedIds,
    nextMoney,
    districtCollectedCount: nextDist.collected,
    districtTotalCount: nextDist.total,
    totalCollectedCount: nextCollectedIds.length,
    totalCount: VICE_TOKENS.length,
  };
}

/**
 * Computes minimum squared 2D distance from point (px, pz) to finite segment AB
 * along with the closest projection parameter t ∈ [0, 1].
 */
export function closestPointOnSegment2D(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): { distSq: number; t: number } {
  const abx = bx - ax;
  const abz = bz - az;
  const lenSq = abx * abx + abz * abz;
  let t = 0;
  if (lenSq > 1e-10) {
    t = ((px - ax) * abx + (pz - az) * abz) / lenSq;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
  }
  const cx = ax + abx * t;
  const cz = az + abz * t;
  const dx = px - cx;
  const dz = pz - cz;
  return { distSq: dx * dx + dz * dz, t };
}

/**
 * Deterministic swept-segment proximity query for uncollected Vice Tokens.
 * Prevents high-speed vehicles from tunnelling through pickup zones between physics frames.
 */
export function findCollectibleTokensAlongSegment(params: {
  prevX: number;
  prevZ: number;
  currX: number;
  currZ: number;
  inVehicle: boolean;
  collectedIds: ReadonlySet<string> | readonly string[];
}): ViceTokenDefinition[] {
  const radius = params.inVehicle ? VEHICLE_PICKUP_RADIUS : ON_FOOT_PICKUP_RADIUS;
  const radiusSq = radius * radius;
  const collectedSet =
    params.collectedIds instanceof Set ? params.collectedIds : new Set(params.collectedIds);

  const hits: Array<{ token: ViceTokenDefinition; t: number; idx: number }> = [];
  for (let i = 0; i < VICE_TOKENS.length; i++) {
    const token = VICE_TOKENS[i];
    if (collectedSet.has(token.id)) continue;
    const { distSq, t } = closestPointOnSegment2D(
      token.x,
      token.z,
      params.prevX,
      params.prevZ,
      params.currX,
      params.currZ,
    );
    if (distSq <= radiusSq) {
      hits.push({ token, t, idx: i });
    }
  }

  if (hits.length <= 1) {
    return hits.length === 1 ? [hits[0].token] : [];
  }

  hits.sort((a, b) => (a.t !== b.t ? a.t - b.t : a.idx - b.idx));
  return hits.map((h) => h.token);
}
