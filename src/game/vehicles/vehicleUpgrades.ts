import { clamp } from '../core/math';
import {
  VehicleSpec,
  VehicleUpgradeCategory,
  VehicleUpgradeLevels,
} from '../types';
import { VEHICLE_CATALOG } from '../world/cityData';
import {
  getVehiclePerformanceModifiers,
  normalizeVehicleCondition,
} from './vehicleCondition';

export const MIN_UPGRADE_LEVEL = 0;
export const MAX_UPGRADE_LEVEL = 3;

export const UPGRADE_CATEGORIES: readonly VehicleUpgradeCategory[] = [
  'engine',
  'handling',
  'brakes',
] as const;

export const UPGRADE_STAGE_LABELS: readonly string[] = [
  'Stock',
  'Stage 1',
  'Stage 2',
  'Stage 3',
] as const;

export const UPGRADE_COSTS: Readonly<Record<VehicleUpgradeCategory, readonly [number, number, number]>> = {
  engine: [900, 1500, 2400],
  handling: [700, 1200, 1900],
  brakes: [550, 950, 1500],
} as const;

export const UPGRADE_CATEGORY_LABELS: Readonly<Record<VehicleUpgradeCategory, string>> = {
  engine: 'Engine',
  handling: 'Handling',
  brakes: 'Brakes',
} as const;

export const ENGINE_MAX_SPEED_BONUS_PER_STAGE = 0.04;
export const ENGINE_ACCEL_BONUS_PER_STAGE = 0.08;
export const HANDLING_TURN_BONUS_PER_STAGE = 0.05;
export const HANDLING_GRIP_BONUS_PER_STAGE = 0.07;
export const BRAKES_FORCE_BONUS_PER_STAGE = 0.12;

export interface VehicleUpgradeModifiers {
  maxSpeedScale: number;
  accelScale: number;
  turnScale: number;
  gripScale: number;
  brakingScale: number;
}

export interface EffectiveVehicleMetrics {
  baseTopSpeedKmh: number;
  upgradedTopSpeedKmh: number;
  effectiveTopSpeedKmh: number;
  baseAccel: number;
  upgradedAccel: number;
  effectiveAccel: number;
  baseBraking: number;
  upgradedBraking: number;
  effectiveBraking: number;
  baseTurnRate: number;
  upgradedTurnRate: number;
  effectiveTurnRate: number;
  baseGrip: number;
  upgradedGrip: number;
  effectiveGrip: number;
  isDamagedDegraded: boolean;
  upgradeModifiers: VehicleUpgradeModifiers;
}

export interface PurchaseUpgradeInput {
  specId: string;
  category: VehicleUpgradeCategory | string;
  unlockedVehicleIds: readonly string[];
  vehicleUpgrades: Readonly<Record<string, Partial<VehicleUpgradeLevels> | undefined>>;
  money: number;
  catalog?: Readonly<Record<string, VehicleSpec>>;
}

export interface PurchaseUpgradeResult {
  ok: boolean;
  reason?:
    | 'invalid_vehicle'
    | 'not_owned'
    | 'invalid_category'
    | 'already_max'
    | 'insufficient_funds';
  cost: number;
  previousLevel: number;
  nextLevel: number;
  nextMoney: number;
  nextVehicleUpgrades: Record<string, VehicleUpgradeLevels>;
  message: string;
}

export function isValidUpgradeCategory(value: unknown): value is VehicleUpgradeCategory {
  return value === 'engine' || value === 'handling' || value === 'brakes';
}

export function createStockUpgrades(): VehicleUpgradeLevels {
  return { engine: 0, handling: 0, brakes: 0 };
}

export function normalizeUpgradeLevel(value: unknown, fallback: number = MIN_UPGRADE_LEVEL): number {
  const safeFallback = clamp(Math.round(fallback), MIN_UPGRADE_LEVEL, MAX_UPGRADE_LEVEL);
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return safeFallback;
  }
  return clamp(Math.round(value), MIN_UPGRADE_LEVEL, MAX_UPGRADE_LEVEL);
}

export function normalizeVehicleUpgrades(raw: unknown): VehicleUpgradeLevels {
  if (!raw || typeof raw !== 'object') {
    return createStockUpgrades();
  }
  const obj = raw as Record<string, unknown>;
  return {
    engine: normalizeUpgradeLevel(obj.engine, 0),
    handling: normalizeUpgradeLevel(obj.handling, 0),
    brakes: normalizeUpgradeLevel(obj.brakes, 0),
  };
}

export function cloneVehicleUpgradesMap(
  source: Readonly<Record<string, Partial<VehicleUpgradeLevels> | undefined>> | undefined,
): Record<string, VehicleUpgradeLevels> {
  const out: Record<string, VehicleUpgradeLevels> = {};
  if (!source) return out;
  for (const [specId, levels] of Object.entries(source)) {
    out[specId] = normalizeVehicleUpgrades(levels);
  }
  return out;
}

export function normalizeAllVehicleUpgrades(
  raw: unknown,
  unlockedVehicleIds: readonly string[],
): Record<string, VehicleUpgradeLevels> {
  const result: Record<string, VehicleUpgradeLevels> = {};
  const rawMap =
    raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};

  for (const id of unlockedVehicleIds) {
    result[id] = normalizeVehicleUpgrades(rawMap[id]);
  }
  for (const [k, v] of Object.entries(rawMap)) {
    if (typeof k === 'string' && !(k in result) && VEHICLE_CATALOG[k]) {
      result[k] = normalizeVehicleUpgrades(v);
    }
  }
  return result;
}

export function getUpgradeStageLabel(level: number): string {
  const safeLevel = normalizeUpgradeLevel(level);
  return UPGRADE_STAGE_LABELS[safeLevel] ?? 'Stock';
}

export function getNextUpgradeCost(
  category: VehicleUpgradeCategory,
  currentLevel: number,
): number | null {
  const safeLevel = normalizeUpgradeLevel(currentLevel);
  if (safeLevel >= MAX_UPGRADE_LEVEL) return null;
  return UPGRADE_COSTS[category][safeLevel];
}

export function getUpgradeCumulativeSummary(
  category: VehicleUpgradeCategory,
  level: number,
): string {
  const safeLevel = normalizeUpgradeLevel(level);
  if (safeLevel === 0) return 'Stock spec';
  if (category === 'engine') {
    return `+${Math.round(safeLevel * ENGINE_MAX_SPEED_BONUS_PER_STAGE * 100)}% Speed · +${Math.round(safeLevel * ENGINE_ACCEL_BONUS_PER_STAGE * 100)}% Accel`;
  }
  if (category === 'handling') {
    return `+${Math.round(safeLevel * HANDLING_TURN_BONUS_PER_STAGE * 100)}% Turn · +${Math.round(safeLevel * HANDLING_GRIP_BONUS_PER_STAGE * 100)}% Grip`;
  }
  return `+${Math.round(safeLevel * BRAKES_FORCE_BONUS_PER_STAGE * 100)}% Braking`;
}

export function getNextUpgradeBonusSummary(
  category: VehicleUpgradeCategory,
  currentLevel: number,
): string | null {
  const safeLevel = normalizeUpgradeLevel(currentLevel);
  if (safeLevel >= MAX_UPGRADE_LEVEL) return null;
  const nextLevel = safeLevel + 1;
  if (category === 'engine') {
    return `Stage ${nextLevel}: +${Math.round(nextLevel * ENGINE_MAX_SPEED_BONUS_PER_STAGE * 100)}% Speed, +${Math.round(nextLevel * ENGINE_ACCEL_BONUS_PER_STAGE * 100)}% Accel`;
  }
  if (category === 'handling') {
    return `Stage ${nextLevel}: +${Math.round(nextLevel * HANDLING_TURN_BONUS_PER_STAGE * 100)}% Turn, +${Math.round(nextLevel * HANDLING_GRIP_BONUS_PER_STAGE * 100)}% Grip`;
  }
  return `Stage ${nextLevel}: +${Math.round(nextLevel * BRAKES_FORCE_BONUS_PER_STAGE * 100)}% Braking`;
}

export function getVehicleUpgradeModifiers(
  upgrades?: Partial<VehicleUpgradeLevels> | null,
): VehicleUpgradeModifiers {
  const engine = normalizeUpgradeLevel(upgrades?.engine, 0);
  const handling = normalizeUpgradeLevel(upgrades?.handling, 0);
  const brakes = normalizeUpgradeLevel(upgrades?.brakes, 0);

  return {
    maxSpeedScale: 1 + engine * ENGINE_MAX_SPEED_BONUS_PER_STAGE,
    accelScale: 1 + engine * ENGINE_ACCEL_BONUS_PER_STAGE,
    turnScale: 1 + handling * HANDLING_TURN_BONUS_PER_STAGE,
    gripScale: 1 + handling * HANDLING_GRIP_BONUS_PER_STAGE,
    brakingScale: 1 + brakes * BRAKES_FORCE_BONUS_PER_STAGE,
  };
}

export function getEffectiveVehicleMetrics(
  spec: VehicleSpec,
  upgrades?: Partial<VehicleUpgradeLevels> | null,
  condition: number = 100,
): EffectiveVehicleMetrics {
  const upg = getVehicleUpgradeModifiers(upgrades);
  const safeCond = normalizeVehicleCondition(condition, 100);
  const cond = getVehiclePerformanceModifiers(safeCond);

  const upgradedMaxSpeed = spec.maxSpeed * upg.maxSpeedScale;
  const upgradedAccel = spec.acceleration * upg.accelScale;
  const upgradedBraking = spec.braking * upg.brakingScale;
  const upgradedTurnRate = spec.turnRate * upg.turnScale;
  const upgradedGrip = spec.grip * upg.gripScale;

  const effectiveMaxSpeed = upgradedMaxSpeed * cond.maxSpeedScale;
  const effectiveAccel = upgradedAccel * cond.accelScale;
  const effectiveBraking = upgradedBraking;
  const effectiveTurnRate = upgradedTurnRate * cond.turnScale;
  const effectiveGrip = upgradedGrip * cond.gripScale;

  return {
    baseTopSpeedKmh: Math.round(spec.maxSpeed * 3.6),
    upgradedTopSpeedKmh: Math.round(upgradedMaxSpeed * 3.6),
    effectiveTopSpeedKmh: Math.round(effectiveMaxSpeed * 3.6),
    baseAccel: spec.acceleration,
    upgradedAccel,
    effectiveAccel,
    baseBraking: spec.braking,
    upgradedBraking,
    effectiveBraking,
    baseTurnRate: spec.turnRate,
    upgradedTurnRate,
    effectiveTurnRate,
    baseGrip: spec.grip,
    upgradedGrip,
    effectiveGrip,
    isDamagedDegraded:
      cond.maxSpeedScale < 1 ||
      cond.accelScale < 1 ||
      cond.turnScale < 1 ||
      cond.gripScale < 1,
    upgradeModifiers: upg,
  };
}

export function purchaseVehicleUpgrade(input: PurchaseUpgradeInput): PurchaseUpgradeResult {
  const catalog = input.catalog ?? VEHICLE_CATALOG;
  const spec = catalog[input.specId];
  const safeMoney = Math.max(0, Math.round(Number.isFinite(input.money) ? input.money : 0));
  const nextVehicleUpgrades = cloneVehicleUpgradesMap(input.vehicleUpgrades);

  if (!spec) {
    return {
      ok: false,
      reason: 'invalid_vehicle',
      cost: 0,
      previousLevel: 0,
      nextLevel: 0,
      nextMoney: safeMoney,
      nextVehicleUpgrades,
      message: 'Vehicle not found',
    };
  }

  if (!input.unlockedVehicleIds.includes(input.specId)) {
    return {
      ok: false,
      reason: 'not_owned',
      cost: 0,
      previousLevel: 0,
      nextLevel: 0,
      nextMoney: safeMoney,
      nextVehicleUpgrades,
      message: `Purchase ${spec.name} before installing upgrades`,
    };
  }

  if (!isValidUpgradeCategory(input.category)) {
    return {
      ok: false,
      reason: 'invalid_category',
      cost: 0,
      previousLevel: 0,
      nextLevel: 0,
      nextMoney: safeMoney,
      nextVehicleUpgrades,
      message: 'Invalid upgrade category',
    };
  }

  const currentLevels = normalizeVehicleUpgrades(nextVehicleUpgrades[input.specId]);
  nextVehicleUpgrades[input.specId] = currentLevels;
  const previousLevel = currentLevels[input.category];

  if (previousLevel >= MAX_UPGRADE_LEVEL) {
    return {
      ok: false,
      reason: 'already_max',
      cost: 0,
      previousLevel: MAX_UPGRADE_LEVEL,
      nextLevel: MAX_UPGRADE_LEVEL,
      nextMoney: safeMoney,
      nextVehicleUpgrades,
      message: `${UPGRADE_CATEGORY_LABELS[input.category]} already at Stage 3 (Max Level)`,
    };
  }

  const cost = getNextUpgradeCost(input.category, previousLevel);
  if (cost === null) {
    return {
      ok: false,
      reason: 'already_max',
      cost: 0,
      previousLevel,
      nextLevel: previousLevel,
      nextMoney: safeMoney,
      nextVehicleUpgrades,
      message: `${UPGRADE_CATEGORY_LABELS[input.category]} already at Max Level`,
    };
  }

  if (safeMoney < cost) {
    return {
      ok: false,
      reason: 'insufficient_funds',
      cost,
      previousLevel,
      nextLevel: previousLevel,
      nextMoney: safeMoney,
      nextVehicleUpgrades,
      message: `Insufficient funds — need $${cost.toLocaleString()} for ${UPGRADE_CATEGORY_LABELS[input.category]} Stage ${previousLevel + 1}`,
    };
  }

  const nextLevel = previousLevel + 1;
  const nextMoney = safeMoney - cost;
  nextVehicleUpgrades[input.specId] = {
    ...currentLevels,
    [input.category]: nextLevel,
  };

  return {
    ok: true,
    cost,
    previousLevel,
    nextLevel,
    nextMoney,
    nextVehicleUpgrades,
    message: `${UPGRADE_CATEGORY_LABELS[input.category]} upgraded to Stage ${nextLevel} (-$${cost.toLocaleString()})`,
  };
}
