import * as THREE from 'three';
import { CIVILIAN_SEDAN_SPEC, ROAD_COORDS, TRAFFIC_COLORS } from '../world/cityData';
import { TrafficSignalVisual } from '../world/cityBuilder';
import { createVehicleMesh, VehicleRig } from '../vehicles/vehicleModels';
import { dampAngle, distSq2D } from '../core/math';
import {
  COLLISION_MASK,
  ExternalVehicleFootprint,
  WorldCollisionRegistry,
  clampWorldPlayablePosition,
  evaluateWorldGroundY,
  getVehicleCollisionExtents,
} from '../world/worldCollision';

interface TrafficCar {
  id: string;
  rig: VehicleRig;
  x: number;
  z: number;
  heading: number;
  speed: number;
  cruiseSpeed: number;
  axis: 'ns' | 'ew';
  dir: 1 | -1; // +1 increasing coord, -1 decreasing coord
  roadIndex: number; // index into ROAD_COORDS
  stopped: boolean;
  turnCooldown: number;
}

const LANE_OFFSET = 3.2; // right-hand driving lane offset from road center
const TRAFFIC_SEDAN_SPEC = CIVILIAN_SEDAN_SPEC;

export class TrafficSystem {
  public readonly root = new THREE.Group();
  private cars: TrafficCar[] = [];
  private signalTimer = 0;
  public nsGreen = true;

  constructor(contactShadowMap: THREE.Texture, count: number = 14) {
    for (let i = 0; i < count; i++) {
      const axis: 'ns' | 'ew' = i % 2 === 0 ? 'ns' : 'ew';
      const dir: 1 | -1 = i % 4 < 2 ? 1 : -1;
      const roadIndex = i % ROAD_COORDS.length;
      const roadCoord = ROAD_COORDS[roadIndex];
      const along = -80 + ((i * 37) % 160);

      let x = 0;
      let z = 0;
      let heading = 0;
      if (axis === 'ns') {
        // Right-hand lane: heading South (+Z, dir=+1) stays on West (-X) side? Wait:
        // Facing +Z (heading = PI): right is -X. Facing -Z (heading = 0): right is +X.
        x = roadCoord + (dir === -1 ? LANE_OFFSET : -LANE_OFFSET);
        z = along;
        heading = dir === -1 ? 0 : Math.PI;
      } else {
        // Facing +X (heading = -PI/2): right is +Z. Facing -X (heading = +PI/2): right is -Z.
        x = along;
        z = roadCoord + (dir === 1 ? LANE_OFFSET : -LANE_OFFSET);
        heading = dir === 1 ? -Math.PI / 2 : Math.PI / 2;
      }

      const color = TRAFFIC_COLORS[i % TRAFFIC_COLORS.length];
      const rig = createVehicleMesh(TRAFFIC_SEDAN_SPEC, contactShadowMap, color);
      rig.root.position.set(x, evaluateWorldGroundY(x, z), z);
      rig.root.rotation.y = heading;
      this.root.add(rig.root);

      this.cars.push({
        id: `traffic_${i}`,
        rig,
        x,
        z,
        heading,
        speed: 8 + (i % 4) * 1.4,
        cruiseSpeed: 9.5 + (i % 5) * 1.35,
        axis,
        dir,
        roadIndex,
        stopped: false,
        turnCooldown: 1.5,
      });
    }
  }

  public getObstaclePositions(): Array<{ x: number; z: number; radius: number }> {
    return this.cars.map((c) => ({ x: c.x, z: c.z, radius: 2.1 }));
  }

  public getVehicleFootprints(): ExternalVehicleFootprint[] {
    const ext = getVehicleCollisionExtents(TRAFFIC_SEDAN_SPEC);
    return this.cars.map((c) => ({
      id: c.id,
      x: c.x,
      z: c.z,
      heading: c.heading,
      halfW: ext.halfW,
      halfD: ext.halfD,
      speed: c.speed,
    }));
  }

  public resolveImpactFromPlayer(
    trafficId: string,
    pushX: number,
    pushZ: number,
    impactSpeed: number,
  ): void {
    const c = this.cars.find((car) => car.id === trafficId);
    if (!c) return;
    c.speed = 0;
    c.stopped = true;
    c.turnCooldown = Math.max(c.turnCooldown, 1.2);
    if (impactSpeed > 4) {
      c.x += pushX * 0.16;
      c.z += pushZ * 0.16;
    }
  }

  public checkCollisionWithPlayerVehicle(
    px: number,
    pz: number,
    pRadius: number,
  ): { hit: boolean; nx: number; nz: number } {
    for (let i = 0; i < this.cars.length; i++) {
      const c = this.cars[i];
      const dx = px - c.x;
      const dz = pz - c.z;
      const minDist = pRadius + 1.95;
      const dSq = dx * dx + dz * dz;
      if (dSq < minDist * minDist && dSq > 1e-4) {
        const d = Math.sqrt(dSq);
        c.speed = 0;
        c.stopped = true;
        return { hit: true, nx: dx / d, nz: dz / d };
      }
    }
    return { hit: false, nx: 0, nz: 0 };
  }

  public update(
    dt: number,
    playerX: number,
    playerZ: number,
    nightFactor: number,
    signals: readonly TrafficSignalVisual[],
    worldCollision?: WorldCollisionRegistry,
    externalVehicles?: readonly ExternalVehicleFootprint[],
  ): void {
    const safeDt = Math.min(dt, 0.05);

    // Cycle city traffic lights every 11 seconds
    this.signalTimer += safeDt;
    if (this.signalTimer >= 11) {
      this.signalTimer = 0;
      this.nsGreen = !this.nsGreen;
      for (let i = 0; i < signals.length; i++) {
        const s = signals[i];
        s.nsGreenMat.emissiveIntensity = this.nsGreen ? 2.2 : 0.05;
        s.nsRedMat.emissiveIntensity = this.nsGreen ? 0.05 : 2.2;
        s.ewGreenMat.emissiveIntensity = this.nsGreen ? 0.05 : 2.2;
        s.ewRedMat.emissiveIntensity = this.nsGreen ? 2.2 : 0.05;
      }
    }

    const hlIntensity = 0.25 + nightFactor * 2.2;
    const beamOpacity = nightFactor * 0.22;

    for (let i = 0; i < this.cars.length; i++) {
      const c = this.cars[i];
      c.turnCooldown = Math.max(0, c.turnCooldown - safeDt);

      const fx = -Math.sin(c.heading);
      const fz = -Math.cos(c.heading);
      // Right-hand basis matching worldCollision: (-fz, fx)? Wait: right = (cos, -sin) = (-fz, fx)?
      // Note: heading 0 -> f=(0,-1), right=(1,0) -> (-fz, fx) = (1, 0). Exact!
      const rx = -fz;
      const rz = fx;
      let shouldStop = false;
      let avoidLaneShift = 0;

      // 1. Check distance to player or player car ahead
      const pdx = playerX - c.x;
      const pdz = playerZ - c.z;
      const pDistSq = pdx * pdx + pdz * pdz;
      if (pDistSq < 110) {
        const fwdDot = pdx * fx + pdz * fz;
        const sideDot = Math.abs(pdx * rx + pdz * rz);
        if (fwdDot > 0.5 && fwdDot < 9.5 && sideDot < 3.0) {
          shouldStop = true;
        }
      }

      // 2. Yield to other traffic vehicles ahead
      if (!shouldStop) {
        for (let j = 0; j < this.cars.length; j++) {
          if (i === j) continue;
          const o = this.cars[j];
          if (distSq2D(c.x, c.z, o.x, o.z) < 120) {
            const odx = o.x - c.x;
            const odz = o.z - c.z;
            const fwdDot = odx * fx + odz * fz;
            const sideDot = Math.abs(odx * rx + odz * rz);
            if (fwdDot > 0.5 && fwdDot < 9.5 && sideDot < 2.5) {
              shouldStop = true;
              break;
            }
          }
        }
      }

      // 2b. Yield to or smoothly skirt parked / external / road-incident vehicles ahead
      if (!shouldStop && externalVehicles) {
        for (let j = 0; j < externalVehicles.length; j++) {
          const ev = externalVehicles[j];
          if (ev.id === c.id) continue;
          if (distSq2D(c.x, c.z, ev.x, ev.z) < 196) {
            const edx = ev.x - c.x;
            const edz = ev.z - c.z;
            const fwdDot = edx * fx + edz * fz;
            const signedSide = edx * rx + edz * rz;
            const sideAbs = Math.abs(signedSide);

            // Project oriented external footprint onto traffic forward and right vectors
            const evCos = Math.cos(ev.heading);
            const evSin = Math.sin(ev.heading);
            const effHalfSide =
              Math.abs(evCos * rx - evSin * rz) * ev.halfW +
              Math.abs(evSin * rx + evCos * rz) * ev.halfD;
            const effHalfFwd =
              Math.abs(evCos * fx - evSin * fz) * ev.halfW +
              Math.abs(evSin * fx + evCos * fz) * ev.halfD;

            const maxLook = 9.5 + effHalfFwd;
            if (fwdDot > 0.35 && fwdDot < maxLook) {
              if (sideAbs < 0.98 + effHalfSide) {
                shouldStop = true;
                break;
              } else if (sideAbs < 2.25 + effHalfSide) {
                // Curb-parked or shoulder-stranded vehicle near lane edge: nudge laterally away
                avoidLaneShift = signedSide >= 0 ? -1.25 : 1.25;
              }
            }
          }
        }
      }

      // 2c. Detect static world obstacles ahead (buildings, poles, trees, props)
      if (!shouldStop && worldCollision) {
        const ahead = worldCollision.findClosestObstacleAhead(
          c.x,
          c.z,
          fx,
          fz,
          7.5,
          0.95,
          COLLISION_MASK.TRAFFIC_VEHICLE,
        );
        if (ahead.hit) {
          if (ahead.dist < 4.4 && Math.abs(ahead.sideOffset) < 1.15) {
            shouldStop = true;
          } else {
            avoidLaneShift = ahead.sideOffset >= 0 ? -0.85 : 0.85;
          }
        }
      }

      // 3. Obey red lights when approaching central intersections
      if (!shouldStop) {
        for (let s = 0; s < signals.length; s++) {
          const sig = signals[s];
          const isRedForCar = (c.axis === 'ns' && !this.nsGreen) || (c.axis === 'ew' && this.nsGreen);
          if (!isRedForCar) continue;
          const sdx = sig.intersectionX - c.x;
          const sdz = sig.intersectionZ - c.z;
          const fwdDot = sdx * fx + sdz * fz;
          const sideDot = Math.abs(sdx * rx + sdz * rz);
          if (fwdDot > 7.5 && fwdDot < 13.5 && sideDot < 5.0) {
            shouldStop = true;
            break;
          }
        }
      }

      c.stopped = shouldStop;
      const targetSpeed = shouldStop ? 0 : c.cruiseSpeed;
      const accelRate = shouldStop ? 16 : 6;
      c.speed += (targetSpeed - c.speed) * (1 - Math.exp(-accelRate * safeDt));

      c.x += fx * c.speed * safeDt;
      c.z += fz * c.speed * safeDt;

      // 4. Intersection turning & road edge turnaround
      const coord = c.axis === 'ns' ? c.z : c.x;
      if (coord > 102 && c.dir === 1) {
        c.dir = -1;
        this.snapLane(c);
      } else if (coord < -102 && c.dir === -1) {
        c.dir = 1;
        this.snapLane(c);
      } else if (c.turnCooldown <= 0) {
        // Check if aligned with a perpendicular avenue to occasionally turn
        for (let r = 0; r < ROAD_COORDS.length; r++) {
          const targetCross = ROAD_COORDS[r];
          if (Math.abs(coord - targetCross) < 1.2) {
            const hash = Math.abs(Math.floor(c.x * 7 + c.z * 13 + i * 31)) % 10;
            if (hash < 4) {
              c.axis = c.axis === 'ns' ? 'ew' : 'ns';
              c.roadIndex = r;
              c.dir = hash % 2 === 0 ? 1 : -1;
              // Prevent driving off edge if already at outer avenue
              const curOther = c.axis === 'ns' ? c.z : c.x;
              if (curOther > 80) c.dir = -1;
              if (curOther < -80) c.dir = 1;
              c.turnCooldown = 3.2;
            } else {
              c.turnCooldown = 1.6;
            }
            break;
          }
        }
      }

      // Gently steer toward desired lane centerline (shifted temporarily around edge obstacles)
      let targetHeading = 0;
      if (c.axis === 'ns') {
        const laneX =
          ROAD_COORDS[c.roadIndex] + (c.dir === -1 ? LANE_OFFSET : -LANE_OFFSET) + avoidLaneShift * rx;
        c.x += (laneX - c.x) * (1 - Math.exp(-4.5 * safeDt));
        targetHeading = c.dir === -1 ? 0 : Math.PI;
      } else {
        const laneZ =
          ROAD_COORDS[c.roadIndex] + (c.dir === 1 ? LANE_OFFSET : -LANE_OFFSET) + avoidLaneShift * rz;
        c.z += (laneZ - c.z) * (1 - Math.exp(-4.5 * safeDt));
        targetHeading = c.dir === 1 ? -Math.PI / 2 : Math.PI / 2;
      }
      c.heading = dampAngle(c.heading, targetHeading, 6.5, safeDt);

      // Static world collision safety pass for traffic hull
      if (worldCollision) {
        const col = worldCollision.resolveVehicleHull(
          c.x,
          c.z,
          c.heading,
          TRAFFIC_SEDAN_SPEC.width,
          TRAFFIC_SEDAN_SPEC.length,
          COLLISION_MASK.TRAFFIC_VEHICLE,
        );
        if (col.hit) {
          c.x = col.x;
          c.z = col.z;
          c.speed *= 0.45;
        }
        const bounded = clampWorldPlayablePosition(c.x, c.z, 1.0, 'vehicle');
        c.x = bounded.x;
        c.z = bounded.z;
      }

      // Update visual rig
      c.rig.root.position.set(c.x, evaluateWorldGroundY(c.x, c.z), c.z);
      c.rig.root.rotation.y = c.heading;
      const spinDelta = (c.speed / 0.34) * safeDt;
      for (let w = 0; w < c.rig.wheels.length; w++) {
        c.rig.wheels[w].rotation.x -= spinDelta;
      }
      c.rig.headlightMat.emissiveIntensity = hlIntensity;
      (c.rig.headlightBeam.material as THREE.MeshBasicMaterial).opacity = beamOpacity;
      c.rig.brakeLightMat.emissiveIntensity = shouldStop ? 2.85 : 0.4 + nightFactor * 0.95;
    }
  }

  private snapLane(c: TrafficCar): void {
    if (c.axis === 'ns') {
      c.x = ROAD_COORDS[c.roadIndex] + (c.dir === -1 ? LANE_OFFSET : -LANE_OFFSET);
      c.heading = c.dir === -1 ? 0 : Math.PI;
    } else {
      c.z = ROAD_COORDS[c.roadIndex] + (c.dir === 1 ? LANE_OFFSET : -LANE_OFFSET);
      c.heading = c.dir === 1 ? -Math.PI / 2 : Math.PI / 2;
    }
  }

  public dispose(): void {
    for (const c of this.cars) c.rig.dispose();
  }
}
