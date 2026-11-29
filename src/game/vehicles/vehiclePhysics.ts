import { ColliderBox, VehicleSpec, VehicleUpgradeLevels } from '../types';
import { clamp, clampToPlayableIsland, resolveCircleVsBoxes } from '../core/math';
import {
  COLLISION_MASK,
  ExternalVehicleFootprint,
  WorldCollisionRegistry,
  clampWorldPlayablePosition,
} from '../world/worldCollision';
import { getVehiclePerformanceModifiers } from './vehicleCondition';
import { getVehicleUpgradeModifiers } from './vehicleUpgrades';

export interface VehicleBodyState {
  x: number;
  z: number;
  heading: number; // radians, 0 = -Z (north), +PI/2 = -X (west) or standard Three.js forward = (-sin(h), -cos(h))
  vx: number;
  vz: number;
  speed: number; // signed forward speed (m/s)
  steerAngle: number; // visual wheel steer angle (-0.55..0.55)
  wheelSpin: number; // cumulative wheel rotation (rad)
  pitch: number; // suspension squat/dive (rad)
  roll: number; // suspension body roll (rad)
  braking: boolean;
  reversing: boolean;
  handbrake: boolean;
  impactSpeed: number; // >0 if collided this step
  hitExternalVehicleId?: string | null;
}

export interface StepVehiclePhysicsOptions {
  worldCollision?: WorldCollisionRegistry;
  externalVehicles?: readonly ExternalVehicleFootprint[];
  selfVehicleId?: string;
  condition?: number; // 0..100 (defaults to 100)
  upgrades?: Partial<VehicleUpgradeLevels>; // defaults to Stock (0/0/0)
}

export interface VehicleControlInput {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1 (right) to +1 (left)
  handbrake: boolean;
}

export function createInitialVehicleState(x: number, z: number, heading: number): VehicleBodyState {
  return {
    x,
    z,
    heading,
    vx: 0,
    vz: 0,
    speed: 0,
    steerAngle: 0,
    wheelSpin: 0,
    pitch: 0,
    roll: 0,
    braking: false,
    reversing: false,
    handbrake: false,
    impactSpeed: 0,
    hitExternalVehicleId: null,
  };
}

/**
 * Pure, deterministic arcade vehicle physics step.
 * Forward direction in world space for heading `h` is:
 *   fx = -Math.sin(h), fz = -Math.cos(h)
 * (Matches Three.js Object3D where local -Z is forward and +Y rotation turns left.)
 */
export function stepVehiclePhysics(
  state: VehicleBodyState,
  spec: VehicleSpec,
  input: VehicleControlInput,
  dt: number,
  colliders: readonly ColliderBox[],
  wetRoadFactor: number = 0, // 0 = dry, 1 = wet rain
  options?: StepVehiclePhysicsOptions,
): VehicleBodyState {
  const safeDt = Math.min(dt, 0.05);
  const perf = getVehiclePerformanceModifiers(options?.condition ?? 100);
  const upg = getVehicleUpgradeModifiers(options?.upgrades);
  const effectiveMaxSpeed = spec.maxSpeed * upg.maxSpeedScale * perf.maxSpeedScale;
  const effectiveReverseSpeed = spec.reverseSpeed * perf.reverseSpeedScale;
  const effectiveAccel = spec.acceleration * upg.accelScale * perf.accelScale;
  const effectiveReverseAccel = spec.acceleration * perf.accelScale;
  const effectiveBraking = spec.braking * upg.brakingScale;
  const effectiveTurnRate = spec.turnRate * upg.turnScale * perf.turnScale;

  const fx = -Math.sin(state.heading);
  const fz = -Math.cos(state.heading);
  const rx = Math.cos(state.heading);
  const rz = -Math.sin(state.heading);

  let forwardVel = state.vx * fx + state.vz * fz;
  let lateralVel = state.vx * rx + state.vz * rz;

  let braking = false;
  let reversing = false;
  let accelApplied = 0;

  if (input.handbrake) {
    braking = true;
    const isPowerSlide = input.throttle > 0 && Math.abs(forwardVel) > 6;
    const hbScale = isPowerSlide ? 0.32 : 0.85;
    const hbDecel = effectiveBraking * hbScale * (1 - wetRoadFactor * 0.25);
    if (Math.abs(forwardVel) <= hbDecel * safeDt) {
      forwardVel = 0;
    } else {
      forwardVel -= Math.sign(forwardVel) * hbDecel * safeDt;
      accelApplied = -Math.sign(forwardVel) * hbDecel;
    }
  } else {
    if (input.throttle > 0) {
      if (forwardVel < -0.5) {
        // Braking from reverse
        braking = true;
        forwardVel += effectiveBraking * input.throttle * safeDt;
        accelApplied = effectiveBraking * input.throttle;
      } else {
        // Forward acceleration with realistic top-end taper
        const speedRatio = clamp(forwardVel / Math.max(1, effectiveMaxSpeed), 0, 1);
        const torqueScale = 1 - speedRatio * 0.58;
        const deltaV = effectiveAccel * torqueScale * input.throttle * safeDt;
        forwardVel = Math.min(effectiveMaxSpeed, forwardVel + deltaV);
        accelApplied = deltaV / Math.max(safeDt, 0.001);
      }
    }

    if (input.brake > 0) {
      if (forwardVel > 0.6) {
        braking = true;
        const deltaV = effectiveBraking * input.brake * safeDt;
        forwardVel = Math.max(0, forwardVel - deltaV);
        accelApplied = -deltaV / Math.max(safeDt, 0.001);
      } else {
        reversing = true;
        const deltaV = effectiveReverseAccel * 0.65 * input.brake * safeDt;
        forwardVel = Math.max(-effectiveReverseSpeed, forwardVel - deltaV);
        accelApplied = -deltaV / Math.max(safeDt, 0.001);
      }
    }
  }

  // Rolling drag + aerodynamic drag
  const rollingDrag = input.throttle === 0 && input.brake === 0 ? 3.2 : 0.45;
  const aeroDrag = 0.006 * forwardVel * Math.abs(forwardVel);
  const dragDecel = (rollingDrag + Math.abs(aeroDrag)) * safeDt;
  if (Math.abs(forwardVel) <= dragDecel && input.throttle === 0 && input.brake === 0) {
    forwardVel = 0;
  } else if (Math.abs(forwardVel) > 0.001) {
    forwardVel -= Math.sign(forwardVel) * Math.min(Math.abs(forwardVel), dragDecel);
  }

  // Speed-dependent steering response (stable at high speed, nimble at city speeds)
  const absSpeed = Math.abs(forwardVel);
  const minTurnEngage = clamp(absSpeed / 2.2, 0, 1);
  const highSpeedAtten = 1 - clamp((absSpeed - 12) / (effectiveMaxSpeed * 1.45), 0, 0.55);
  const reverseSign = forwardVel < -0.2 ? -1 : 1;
  const handbrakeTurnBoost = input.handbrake && absSpeed > 5 ? 1.25 : 1.0;

  const targetSteerAngle = input.steer * 0.52 * highSpeedAtten;
  const steerAngle =
    state.steerAngle + (targetSteerAngle - state.steerAngle) * (1 - Math.exp(-14 * safeDt));

  const yawRate =
    input.steer *
    effectiveTurnRate *
    minTurnEngage *
    highSpeedAtten *
    handbrakeTurnBoost *
    reverseSign;

  const dYaw = yawRate * safeDt;
  const nextHeading = state.heading + dYaw;

  // Inertial lateral slip induced by yaw rotation (controlled by tire slip coupling so
  // handbrake slides kick the tail out authentically while normal upgraded handling stays planted)
  const slipCoupling = input.handbrake
    ? 0.95
    : 0.52 / (upg.gripScale * upg.gripScale);
  const slipTransfer = dYaw * slipCoupling;
  const cosSlip = Math.cos(slipTransfer);
  const sinSlip = Math.sin(slipTransfer);
  const slippedForwardVel = forwardVel * cosSlip - lateralVel * sinSlip;
  let slippedLateralVel = forwardVel * sinSlip + lateralVel * cosSlip;

  // Lateral grip damping (handling upgrade sharpens normal cornering while preserving handbrake drifting)
  const baseGrip = input.handbrake ? spec.driftGrip : spec.grip;
  const upgradeGripScale = input.handbrake ? 1.0 : upg.gripScale;
  const effectiveGrip = baseGrip * upgradeGripScale * perf.gripScale * (1 - wetRoadFactor * 0.28);
  slippedLateralVel *= Math.exp(-effectiveGrip * safeDt);
  forwardVel = slippedForwardVel;
  lateralVel = slippedLateralVel;

  // Reconstruct world velocity from updated heading
  const nfx = -Math.sin(nextHeading);
  const nfz = -Math.cos(nextHeading);
  const nrx = Math.cos(nextHeading);
  const nrz = -Math.sin(nextHeading);

  let vx = nfx * forwardVel + nrx * lateralVel;
  let vz = nfz * forwardVel + nrz * lateralVel;

  let nextX = state.x;
  let nextZ = state.z;
  let impactSpeed = 0;
  let hitExternalVehicleId: string | null = null;

  if (options?.worldCollision) {
    const worldCol = options.worldCollision;
    const totalDisp = Math.hypot(vx * safeDt, vz * safeDt);
    const substeps = Math.max(1, Math.min(6, Math.ceil(totalDisp / 0.42)));
    const subDt = safeDt / substeps;
    const boundRadius = Math.min(spec.width, spec.length) * 0.48;

    for (let s = 0; s < substeps; s++) {
      nextX += vx * subDt;
      nextZ += vz * subDt;

      const res = worldCol.resolveVehicleHull(
        nextX,
        nextZ,
        nextHeading,
        spec.width,
        spec.length,
        COLLISION_MASK.DRIVABLE_VEHICLE,
        options.externalVehicles,
        options.selfVehicleId,
      );
      if (res.hit) {
        nextX = res.x;
        nextZ = res.z;
        if (res.hitExternalVehicleId) {
          hitExternalVehicleId = res.hitExternalVehicleId;
        }
        const vn = vx * res.normalX + vz * res.normalZ;
        if (vn < 0) {
          impactSpeed = Math.max(impactSpeed, Math.abs(vn));
          const restitution = res.hitExternalVehicleId ? 0.22 : 0.16;
          vx -= (1 + restitution) * vn * res.normalX;
          vz -= (1 + restitution) * vn * res.normalZ;
          vx *= 0.84;
          vz *= 0.84;
          forwardVel = vx * nfx + vz * nfz;
        }
      }

      const island = clampWorldPlayablePosition(nextX, nextZ, boundRadius, 'vehicle');
      if (island.clamped) {
        nextX = island.x;
        nextZ = island.z;
        impactSpeed = Math.max(impactSpeed, Math.abs(forwardVel) * 0.5);
        vx *= 0.45;
        vz *= 0.45;
        forwardVel *= 0.45;
      }
    }
  } else {
    nextX = state.x + vx * safeDt;
    nextZ = state.z + vz * safeDt;

    // Legacy circle-vs-box path preserved when WorldCollisionRegistry is omitted
    const colRadius = Math.max(spec.width * 0.52, spec.length * 0.36);
    const res = resolveCircleVsBoxes(nextX, nextZ, colRadius, colliders);
    if (res.hit) {
      nextX = res.x;
      nextZ = res.z;
      const vn = vx * res.normalX + vz * res.normalZ;
      if (vn < 0) {
        impactSpeed = Math.abs(vn);
        const restitution = 0.25;
        vx -= (1 + restitution) * vn * res.normalX;
        vz -= (1 + restitution) * vn * res.normalZ;
        vx *= 0.82;
        vz *= 0.82;
        forwardVel = vx * nfx + vz * nfz;
      }
    }

    const island = clampToPlayableIsland(nextX, nextZ, colRadius);
    if (island.clamped) {
      nextX = island.x;
      nextZ = island.z;
      impactSpeed = Math.max(impactSpeed, Math.abs(forwardVel) * 0.5);
      vx *= 0.4;
      vz *= 0.4;
      forwardVel *= 0.4;
    }
  }

  // Suspension pitch (squat under accel, dive under braking) & roll (lean in turns)
  const targetPitch = clamp(-accelApplied * 0.0028, -0.055, 0.055);
  const targetRoll = clamp(-yawRate * absSpeed * 0.0042, -0.085, 0.085);
  const pitch = state.pitch + (targetPitch - state.pitch) * (1 - Math.exp(-9 * safeDt));
  const roll = state.roll + (targetRoll - state.roll) * (1 - Math.exp(-9 * safeDt));

  // Wheel rotation
  const wheelRadius = spec.height > 1.6 ? 0.42 : 0.34;
  const wheelSpin = state.wheelSpin + (forwardVel / wheelRadius) * safeDt;

  return {
    x: nextX,
    z: nextZ,
    heading: nextHeading,
    vx,
    vz,
    speed: forwardVel,
    steerAngle,
    wheelSpin,
    pitch,
    roll,
    braking,
    reversing,
    handbrake: input.handbrake,
    impactSpeed,
    hitExternalVehicleId,
  };
}

export function computeGearLabel(speedMs: number, reversing: boolean): string {
  if (reversing && speedMs < -0.5) return 'R';
  const kmh = Math.abs(speedMs) * 3.6;
  if (kmh < 2) return 'N';
  if (kmh < 32) return '1';
  if (kmh < 58) return '2';
  if (kmh < 88) return '3';
  if (kmh < 116) return '4';
  return '5';
}
