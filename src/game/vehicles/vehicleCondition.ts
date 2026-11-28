import { clamp } from '../core/math';

export const MIN_VEHICLE_CONDITION = 0;
export const MAX_VEHICLE_CONDITION = 100;
export const REPAIR_COST_PER_POINT = 10;
export const VEHICLE_DAMAGE_COOLDOWN_SEC = 0.75;
export const MIN_DAMAGE_IMPACT_SPEED = 4.5; // m/s (~16 km/h) — tiny parking taps stay damage-free

export type VehicleConditionTier =
  | 'excellent'
  | 'good'
  | 'damaged'
  | 'heavily_damaged'
  | 'critical'
  | 'extremely_damaged';

export type VehicleConditionTone = 'healthy' | 'damaged' | 'critical';

export interface VehicleConditionDescriptor {
  tier: VehicleConditionTier;
  label: string;
  shortLabel: string;
  tone: VehicleConditionTone;
  isCritical: boolean;
}

export interface VehiclePerformanceModifiers {
  accelScale: number;
  maxSpeedScale: number;
  reverseSpeedScale: number;
  turnScale: number;
  gripScale: number;
}

export interface CrashDamageResult {
  nextCondition: number;
  damageApplied: number;
  nextCooldownSec: number;
  notifyDamage: boolean;
  enteredCritical: boolean;
}

export interface RepairVehicleInput {
  specId: string;
  unlockedVehicleIds: readonly string[];
  vehicleConditions: Readonly<Record<string, number>>;
  money: number;
}

export interface RepairVehicleResult {
  ok: boolean;
  reason?: 'not_owned' | 'already_mint' | 'insufficient_funds';
  cost: number;
  previousCondition: number;
  nextCondition: number;
  nextMoney: number;
  nextVehicleConditions: Record<string, number>;
  message: string;
}

/**
 * Clamps and normalizes any saved/runtime condition value into [0, 100] integer points.
 */
export function normalizeVehicleCondition(value: unknown, fallback: number = MAX_VEHICLE_CONDITION): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return clamp(Math.round(fallback), MIN_VEHICLE_CONDITION, MAX_VEHICLE_CONDITION);
  }
  return clamp(Math.round(value), MIN_VEHICLE_CONDITION, MAX_VEHICLE_CONDITION);
}

/**
 * Classifies condition [0..100] into clear human-readable tiers & HUD severity tones.
 */
export function describeVehicleCondition(condition: number): VehicleConditionDescriptor {
  const c = normalizeVehicleCondition(condition);
  if (c >= 100) {
    return {
      tier: 'excellent',
      label: 'Excellent Condition',
      shortLabel: 'EXCELLENT',
      tone: 'healthy',
      isCritical: false,
    };
  }
  if (c >= 75) {
    return {
      tier: 'good',
      label: 'Good Condition',
      shortLabel: 'GOOD',
      tone: 'healthy',
      isCritical: false,
    };
  }
  if (c >= 50) {
    return {
      tier: 'damaged',
      label: 'Damaged',
      shortLabel: 'DAMAGED',
      tone: 'damaged',
      isCritical: false,
    };
  }
  if (c >= 25) {
    return {
      tier: 'heavily_damaged',
      label: 'Heavily Damaged',
      shortLabel: 'HEAVY DMG',
      tone: 'damaged',
      isCritical: false,
    };
  }
  if (c >= 1) {
    return {
      tier: 'critical',
      label: 'Critical Condition',
      shortLabel: 'CRITICAL',
      tone: 'critical',
      isCritical: true,
    };
  }
  return {
    tier: 'extremely_damaged',
    label: 'Extremely Damaged',
    shortLabel: 'WRECKED',
    tone: 'critical',
    isCritical: true,
  };
}

/**
 * Computes deterministic crash damage points from normal collision impact speed (m/s).
 * Tiny parking bumps (< 4.5 m/s) cause 0 damage; high-speed crashes scale up sharply.
 */
export function calculateCrashDamage(impactSpeed: number): number {
  if (!Number.isFinite(impactSpeed) || impactSpeed < MIN_DAMAGE_IMPACT_SPEED) {
    return 0;
  }
  const excess = impactSpeed - MIN_DAMAGE_IMPACT_SPEED;
  const raw = excess * 0.85 + excess * excess * 0.018;
  return clamp(Math.round(raw), 1, 48);
}

/**
 * Evaluates a collision event against a vehicle's current condition & impact deduplication cooldown.
 */
export function applyVehicleCrashDamage(params: {
  currentCondition: number;
  impactSpeed: number;
  cooldownRemainingSec: number;
}): CrashDamageResult {
  const current = normalizeVehicleCondition(params.currentCondition);
  const cooldown = Math.max(0, Number.isFinite(params.cooldownRemainingSec) ? params.cooldownRemainingSec : 0);

  if (cooldown > 0 || current <= 0) {
    return {
      nextCondition: current,
      damageApplied: 0,
      nextCooldownSec: cooldown,
      notifyDamage: false,
      enteredCritical: false,
    };
  }

  const potentialDamage = calculateCrashDamage(params.impactSpeed);
  if (potentialDamage <= 0) {
    return {
      nextCondition: current,
      damageApplied: 0,
      nextCooldownSec: 0,
      notifyDamage: false,
      enteredCritical: false,
    };
  }

  const damageApplied = Math.min(current, potentialDamage);
  const nextCondition = Math.max(MIN_VEHICLE_CONDITION, current - damageApplied);
  const enteredCritical = current > 24 && nextCondition <= 24;
  const notifyDamage = damageApplied >= 3 || enteredCritical || nextCondition === 0;

  return {
    nextCondition,
    damageApplied,
    nextCooldownSec: VEHICLE_DAMAGE_COOLDOWN_SEC,
    notifyDamage,
    enteredCritical,
  };
}

/**
 * Returns deterministic handling & powertrain multipliers for the vehicle's condition tier.
 * Healthy vehicles (75–100) keep exact 1.0x catalog handling; damaged vehicles remain drivable.
 */
export function getVehiclePerformanceModifiers(condition: number): VehiclePerformanceModifiers {
  const c = normalizeVehicleCondition(condition);
  if (c >= 75) {
    return {
      accelScale: 1.0,
      maxSpeedScale: 1.0,
      reverseSpeedScale: 1.0,
      turnScale: 1.0,
      gripScale: 1.0,
    };
  }
  if (c >= 50) {
    return {
      accelScale: 0.86,
      maxSpeedScale: 0.94,
      reverseSpeedScale: 0.94,
      turnScale: 0.9,
      gripScale: 0.94,
    };
  }
  if (c >= 25) {
    return {
      accelScale: 0.68,
      maxSpeedScale: 0.78,
      reverseSpeedScale: 0.82,
      turnScale: 0.78,
      gripScale: 0.84,
    };
  }
  if (c >= 1) {
    return {
      accelScale: 0.48,
      maxSpeedScale: 0.58,
      reverseSpeedScale: 0.68,
      turnScale: 0.68,
      gripScale: 0.75,
    };
  }
  return {
    accelScale: 0.34,
    maxSpeedScale: 0.4,
    reverseSpeedScale: 0.58,
    turnScale: 0.6,
    gripScale: 0.68,
  };
}

/**
 * Deterministic Garage repair pricing: missing condition points * $10, rounded to whole dollars.
 */
export function calculateVehicleRepairCost(condition: number): number {
  const normalized = normalizeVehicleCondition(condition);
  const missingPoints = Math.max(0, MAX_VEHICLE_CONDITION - normalized);
  return Math.round(missingPoints * REPAIR_COST_PER_POINT);
}

/**
 * Pure Garage repair transaction handler. Restores only the requested owned vehicle to 100%.
 */
export function repairOwnedVehicle(input: RepairVehicleInput): RepairVehicleResult {
  const owned = input.unlockedVehicleIds.includes(input.specId);
  const currentCondition = normalizeVehicleCondition(input.vehicleConditions[input.specId], MAX_VEHICLE_CONDITION);
  const safeMoney = Math.max(0, Math.round(Number.isFinite(input.money) ? input.money : 0));

  if (!owned) {
    return {
      ok: false,
      reason: 'not_owned',
      cost: 0,
      previousCondition: currentCondition,
      nextCondition: currentCondition,
      nextMoney: safeMoney,
      nextVehicleConditions: { ...input.vehicleConditions },
      message: 'Vehicle not owned yet',
    };
  }

  if (currentCondition >= MAX_VEHICLE_CONDITION) {
    return {
      ok: false,
      reason: 'already_mint',
      cost: 0,
      previousCondition: MAX_VEHICLE_CONDITION,
      nextCondition: MAX_VEHICLE_CONDITION,
      nextMoney: safeMoney,
      nextVehicleConditions: { ...input.vehicleConditions, [input.specId]: MAX_VEHICLE_CONDITION },
      message: 'Already at 100% condition',
    };
  }

  const cost = calculateVehicleRepairCost(currentCondition);
  if (safeMoney < cost) {
    return {
      ok: false,
      reason: 'insufficient_funds',
      cost,
      previousCondition: currentCondition,
      nextCondition: currentCondition,
      nextMoney: safeMoney,
      nextVehicleConditions: { ...input.vehicleConditions },
      message: `Insufficient funds — need $${cost.toLocaleString()}`,
    };
  }

  const nextMoney = safeMoney - cost;
  const nextVehicleConditions: Record<string, number> = {
    ...input.vehicleConditions,
    [input.specId]: MAX_VEHICLE_CONDITION,
  };

  return {
    ok: true,
    cost,
    previousCondition: currentCondition,
    nextCondition: MAX_VEHICLE_CONDITION,
    nextMoney,
    nextVehicleConditions,
    message: `Repaired to 100% (-$${cost.toLocaleString()})`,
  };
}
