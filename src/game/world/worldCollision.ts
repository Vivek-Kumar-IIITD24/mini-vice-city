import {
  ROAD_COORDS,
  ROAD_WIDTH,
} from './cityData';
import { VehicleSpec } from '../types';
import {
  BEACH_ACCESS_Z,
  evaluateBeachSurfaceWorldY,
  sampleShorelineContourX,
} from './coastalShorelineAssets';
import {
  CURB_RAMP_MIN_Y,
  SIDEWALK_CORNER_LANDING_SPAN,
  SIDEWALK_SLAB_TOP_Y,
  isPointInDrivingRoad,
} from './streetscapeAssets';

export const COLLISION_MASK = {
  NONE: 0,
  PLAYER: 1 << 0,
  DRIVABLE_VEHICLE: 1 << 1,
  TRAFFIC_VEHICLE: 1 << 2,
  PEDESTRIAN: 1 << 3,
  ALL: (1 << 0) | (1 << 1) | (1 << 2) | (1 << 3),
} as const;

export type ColliderCategory =
  | 'building'
  | 'container'
  | 'tree'
  | 'pole'
  | 'furniture'
  | 'outdoor_prop'
  | 'harbour_cargo'
  | 'harbour_machinery'
  | 'crane_leg'
  | 'coastal_structure'
  | 'coastal_railing'
  | 'watercraft'
  | 'seawall'
  | 'park_fountain';

interface BaseCollider {
  id: string;
  category: ColliderCategory;
  minY: number;
  maxY: number;
  mask: number;
  // Precomputed broadphase AABB bounds
  bMinX: number;
  bMaxX: number;
  bMinZ: number;
  bMaxZ: number;
}

export interface CircleCollider extends BaseCollider {
  kind: 'circle';
  x: number;
  z: number;
  radius: number;
}

export interface AabbCollider extends BaseCollider {
  kind: 'aabb';
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface ObbCollider extends BaseCollider {
  kind: 'obb';
  x: number;
  z: number;
  halfW: number;
  halfD: number;
  rotY: number;
  cos: number;
  sin: number;
}

export interface CapsuleCollider extends BaseCollider {
  kind: 'capsule';
  ax: number;
  az: number;
  bx: number;
  bz: number;
  radius: number;
}

export type WorldColliderShape =
  | CircleCollider
  | AabbCollider
  | ObbCollider
  | CapsuleCollider;

export type CircleColliderInput = {
  kind: 'circle';
  id: string;
  category: ColliderCategory;
  x: number;
  z: number;
  radius: number;
  minY?: number;
  maxY?: number;
  mask?: number;
};

export type AabbColliderInput = {
  kind: 'aabb';
  id: string;
  category: ColliderCategory;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY?: number;
  maxY?: number;
  mask?: number;
};

export type ObbColliderInput = {
  kind: 'obb';
  id: string;
  category: ColliderCategory;
  x: number;
  z: number;
  halfW: number;
  halfD: number;
  rotY: number;
  minY?: number;
  maxY?: number;
  mask?: number;
};

export type CapsuleColliderInput = {
  kind: 'capsule';
  id: string;
  category: ColliderCategory;
  ax: number;
  az: number;
  bx: number;
  bz: number;
  radius: number;
  minY?: number;
  maxY?: number;
  mask?: number;
};

export type WorldColliderInput =
  | CircleColliderInput
  | AabbColliderInput
  | ObbColliderInput
  | CapsuleColliderInput;

export interface ExternalVehicleFootprint {
  id: string;
  x: number;
  z: number;
  heading: number;
  halfW: number;
  halfD: number;
  speed?: number;
}

export interface CircleCollisionResult {
  x: number;
  z: number;
  hit: boolean;
  normalX: number;
  normalZ: number;
  hitId: string | null;
  hitCategory: ColliderCategory | null;
  maxPenetration: number;
}

export interface VehicleCollisionResult {
  x: number;
  z: number;
  hit: boolean;
  normalX: number;
  normalZ: number;
  hitId: string | null;
  hitCategory: ColliderCategory | 'external_vehicle' | null;
  hitExternalVehicleId: string | null;
  maxPenetration: number;
}

export interface ObstacleAheadHit {
  hit: boolean;
  dist: number;
  sideOffset: number; // +right / -left relative to query forward ray
  normalX: number;
  normalZ: number;
  id: string | null;
  category: ColliderCategory | null;
}

export interface WorldCollisionStats {
  totalCount: number;
  duplicateRejectedCount: number;
  invalidRejectedCount: number;
  countsByCategory: Record<ColliderCategory, number>;
}

const GRID_MIN = -168;
const GRID_CELL_SIZE = 16;
const GRID_DIM = 24; // covers [-168 .. +216] across X & Z

function clampGridCoord(v: number): number {
  const c = Math.floor((v - GRID_MIN) / GRID_CELL_SIZE);
  if (c < 0) return 0;
  if (c >= GRID_DIM) return GRID_DIM - 1;
  return c;
}

function emptyCategoryCounts(): Record<ColliderCategory, number> {
  return {
    building: 0,
    container: 0,
    tree: 0,
    pole: 0,
    furniture: 0,
    outdoor_prop: 0,
    harbour_cargo: 0,
    harbour_machinery: 0,
    crane_leg: 0,
    coastal_structure: 0,
    coastal_railing: 0,
    watercraft: 0,
    seawall: 0,
    park_fountain: 0,
  };
}

/**
 * Centralized deterministic static world-collision registry with zero-allocation
 * spatial-grid broadphase and multi-primitive analytical narrowphase.
 */
export class WorldCollisionRegistry {
  public readonly shapes: WorldColliderShape[] = [];
  private readonly idIndex = new Map<string, number>();
  private readonly cells: number[][];
  private readonly overflowBucket: number[] = [];
  private seenStamp = new Uint32Array(256);
  private currentStamp = 1;
  private readonly scratchIndices: number[] = [];
  private readonly scratchNormal = { x: 0, z: 0 };

  public duplicateRejectedCount = 0;
  public invalidRejectedCount = 0;
  public readonly countsByCategory: Record<ColliderCategory, number> = emptyCategoryCounts();

  constructor() {
    this.cells = new Array<number[]>(GRID_DIM * GRID_DIM);
    for (let i = 0; i < this.cells.length; i++) {
      this.cells[i] = [];
    }
  }

  public addCollider(input: WorldColliderInput): boolean {
    if (!input.id) {
      this.invalidRejectedCount += 1;
      return false;
    }
    if (this.idIndex.has(input.id)) {
      this.duplicateRejectedCount += 1;
      return false;
    }

    const minY = input.minY ?? 0;
    const maxY = input.maxY ?? 3;
    const mask = input.mask ?? COLLISION_MASK.ALL;
    if (!Number.isFinite(minY) || !Number.isFinite(maxY)) {
      this.invalidRejectedCount += 1;
      return false;
    }

    let shape: WorldColliderShape;
    if (input.kind === 'circle') {
      if (
        !Number.isFinite(input.x) ||
        !Number.isFinite(input.z) ||
        !Number.isFinite(input.radius) ||
        input.radius <= 0
      ) {
        this.invalidRejectedCount += 1;
        return false;
      }
      shape = {
        kind: 'circle',
        id: input.id,
        category: input.category,
        x: input.x,
        z: input.z,
        radius: input.radius,
        minY,
        maxY,
        mask,
        bMinX: input.x - input.radius,
        bMaxX: input.x + input.radius,
        bMinZ: input.z - input.radius,
        bMaxZ: input.z + input.radius,
      };
    } else if (input.kind === 'aabb') {
      if (
        !Number.isFinite(input.minX) ||
        !Number.isFinite(input.maxX) ||
        !Number.isFinite(input.minZ) ||
        !Number.isFinite(input.maxZ) ||
        input.maxX <= input.minX ||
        input.maxZ <= input.minZ
      ) {
        this.invalidRejectedCount += 1;
        return false;
      }
      shape = {
        kind: 'aabb',
        id: input.id,
        category: input.category,
        minX: input.minX,
        maxX: input.maxX,
        minZ: input.minZ,
        maxZ: input.maxZ,
        minY,
        maxY,
        mask,
        bMinX: input.minX,
        bMaxX: input.maxX,
        bMinZ: input.minZ,
        bMaxZ: input.maxZ,
      };
    } else if (input.kind === 'obb') {
      if (
        !Number.isFinite(input.x) ||
        !Number.isFinite(input.z) ||
        !Number.isFinite(input.halfW) ||
        !Number.isFinite(input.halfD) ||
        !Number.isFinite(input.rotY) ||
        input.halfW <= 0 ||
        input.halfD <= 0
      ) {
        this.invalidRejectedCount += 1;
        return false;
      }
      const cos = Math.cos(input.rotY);
      const sin = Math.sin(input.rotY);
      const extX = Math.abs(cos) * input.halfW + Math.abs(sin) * input.halfD;
      const extZ = Math.abs(sin) * input.halfW + Math.abs(cos) * input.halfD;
      shape = {
        kind: 'obb',
        id: input.id,
        category: input.category,
        x: input.x,
        z: input.z,
        halfW: input.halfW,
        halfD: input.halfD,
        rotY: input.rotY,
        cos,
        sin,
        minY,
        maxY,
        mask,
        bMinX: input.x - extX,
        bMaxX: input.x + extX,
        bMinZ: input.z - extZ,
        bMaxZ: input.z + extZ,
      };
    } else {
      if (
        !Number.isFinite(input.ax) ||
        !Number.isFinite(input.az) ||
        !Number.isFinite(input.bx) ||
        !Number.isFinite(input.bz) ||
        !Number.isFinite(input.radius) ||
        input.radius <= 0
      ) {
        this.invalidRejectedCount += 1;
        return false;
      }
      shape = {
        kind: 'capsule',
        id: input.id,
        category: input.category,
        ax: input.ax,
        az: input.az,
        bx: input.bx,
        bz: input.bz,
        radius: input.radius,
        minY,
        maxY,
        mask,
        bMinX: Math.min(input.ax, input.bx) - input.radius,
        bMaxX: Math.max(input.ax, input.bx) + input.radius,
        bMinZ: Math.min(input.az, input.bz) - input.radius,
        bMaxZ: Math.max(input.az, input.bz) + input.radius,
      };
    }

    const idx = this.shapes.length;
    this.shapes.push(shape);
    this.idIndex.set(shape.id, idx);
    this.countsByCategory[shape.category] += 1;

    if (idx >= this.seenStamp.length) {
      const next = new Uint32Array(this.seenStamp.length * 2);
      next.set(this.seenStamp);
      this.seenStamp = next;
    }

    const maxGridWorld = GRID_MIN + GRID_DIM * GRID_CELL_SIZE;
    if (
      shape.bMaxX < GRID_MIN ||
      shape.bMinX > maxGridWorld ||
      shape.bMaxZ < GRID_MIN ||
      shape.bMinZ > maxGridWorld
    ) {
      this.overflowBucket.push(idx);
    } else {
      const cx0 = clampGridCoord(shape.bMinX);
      const cx1 = clampGridCoord(shape.bMaxX);
      const cz0 = clampGridCoord(shape.bMinZ);
      const cz1 = clampGridCoord(shape.bMaxZ);
      for (let gz = cz0; gz <= cz1; gz++) {
        for (let gx = cx0; gx <= cx1; gx++) {
          this.cells[gz * GRID_DIM + gx].push(idx);
        }
      }
    }

    return true;
  }

  public hasCollider(id: string): boolean {
    return this.idIndex.has(id);
  }

  public getColliderById(id: string): WorldColliderShape | undefined {
    const idx = this.idIndex.get(id);
    return idx === undefined ? undefined : this.shapes[idx];
  }

  public getStats(): WorldCollisionStats {
    return {
      totalCount: this.shapes.length,
      duplicateRejectedCount: this.duplicateRejectedCount,
      invalidRejectedCount: this.invalidRejectedCount,
      countsByCategory: { ...this.countsByCategory },
    };
  }

  public clear(): void {
    this.shapes.length = 0;
    this.idIndex.clear();
    for (let i = 0; i < this.cells.length; i++) {
      this.cells[i].length = 0;
    }
    this.overflowBucket.length = 0;
    this.duplicateRejectedCount = 0;
    this.invalidRejectedCount = 0;
    const reset = emptyCategoryCounts();
    for (const k of Object.keys(reset) as ColliderCategory[]) {
      this.countsByCategory[k] = 0;
    }
  }

  /**
   * Populates `outIndices` with unique collider indices whose broadphase AABB
   * overlaps the query rectangle and matches `mask`.
   */
  public queryIndices(
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
    mask: number,
    outIndices: number[],
  ): void {
    outIndices.length = 0;
    this.currentStamp += 1;
    if (this.currentStamp >= 0xfffffff0) {
      this.seenStamp.fill(0);
      this.currentStamp = 1;
    }
    const stamp = this.currentStamp;

    const cx0 = clampGridCoord(minX);
    const cx1 = clampGridCoord(maxX);
    const cz0 = clampGridCoord(minZ);
    const cz1 = clampGridCoord(maxZ);

    for (let gz = cz0; gz <= cz1; gz++) {
      const rowOffset = gz * GRID_DIM;
      for (let gx = cx0; gx <= cx1; gx++) {
        const bucket = this.cells[rowOffset + gx];
        for (let i = 0; i < bucket.length; i++) {
          const idx = bucket[i];
          if (this.seenStamp[idx] === stamp) continue;
          this.seenStamp[idx] = stamp;
          const s = this.shapes[idx];
          if ((s.mask & mask) === 0) continue;
          if (s.bMaxX < minX || s.bMinX > maxX || s.bMaxZ < minZ || s.bMinZ > maxZ) continue;
          outIndices.push(idx);
        }
      }
    }

    for (let i = 0; i < this.overflowBucket.length; i++) {
      const idx = this.overflowBucket[i];
      if (this.seenStamp[idx] === stamp) continue;
      this.seenStamp[idx] = stamp;
      const s = this.shapes[idx];
      if ((s.mask & mask) === 0) continue;
      if (s.bMaxX < minX || s.bMinX > maxX || s.bMaxZ < minZ || s.bMinZ > maxZ) continue;
      outIndices.push(idx);
    }
  }

  /**
   * Resolves a dynamic 2D circle (player, pedestrian, etc.) against all matching
   * static shapes in the spatial hash using multi-pass penetration relaxation.
   */
  public resolveCircle(
    startX: number,
    startZ: number,
    radius: number,
    mask: number,
    maxPasses = 4,
  ): CircleCollisionResult {
    let x = startX;
    let z = startZ;
    let hit = false;
    let normalX = 0;
    let normalZ = 0;
    let hitId: string | null = null;
    let hitCategory: ColliderCategory | null = null;
    let maxPenetration = 0;

    const pad = radius + 0.5;
    this.queryIndices(x - pad, x + pad, z - pad, z + pad, mask, this.scratchIndices);
    if (this.scratchIndices.length === 0) {
      return { x, z, hit: false, normalX: 0, normalZ: 0, hitId: null, hitCategory: null, maxPenetration: 0 };
    }

    for (let pass = 0; pass < maxPasses; pass++) {
      let movedInPass = false;
      for (let i = 0; i < this.scratchIndices.length; i++) {
        const s = this.shapes[this.scratchIndices[i]];
        const pen = resolveCircleVsShape(x, z, radius, s, this.scratchNormal);
        if (pen > 1e-6) {
          x += this.scratchNormal.x * pen;
          z += this.scratchNormal.z * pen;
          hit = true;
          movedInPass = true;
          if (pen >= maxPenetration) {
            maxPenetration = pen;
            normalX = this.scratchNormal.x;
            normalZ = this.scratchNormal.z;
            hitId = s.id;
            hitCategory = s.category;
          }
        }
      }
      if (!movedInPass) break;
    }

    return { x, z, hit, normalX, normalZ, hitId, hitCategory, maxPenetration };
  }

  /**
   * Resolves an oriented vehicle rectangular footprint (width along local X,
   * length along local Z rotated by heading) against all static world colliders
   * AND optional external vehicle footprints (parked vehicles, AI traffic, police).
   */
  public resolveVehicleHull(
    startX: number,
    startZ: number,
    heading: number,
    width: number,
    length: number,
    mask: number,
    externalVehicles?: readonly ExternalVehicleFootprint[],
    selfVehicleId?: string,
    maxPasses = 3,
  ): VehicleCollisionResult {
    let x = startX;
    let z = startZ;
    const halfW = width * 0.48;
    const halfD = length * 0.48;
    const cos = Math.cos(heading);
    const sin = Math.sin(heading);
    const boundingRadius = Math.hypot(halfW, halfD) + 0.5;

    let hit = false;
    let normalX = 0;
    let normalZ = 0;
    let hitId: string | null = null;
    let hitCategory: ColliderCategory | 'external_vehicle' | null = null;
    let hitExternalVehicleId: string | null = null;
    let maxPenetration = 0;

    this.queryIndices(
      x - boundingRadius,
      x + boundingRadius,
      z - boundingRadius,
      z + boundingRadius,
      mask,
      this.scratchIndices,
    );

    for (let pass = 0; pass < maxPasses; pass++) {
      let movedInPass = false;

      // 1. Static world shapes
      for (let i = 0; i < this.scratchIndices.length; i++) {
        const s = this.shapes[this.scratchIndices[i]];
        const pen = resolveObbVsShape(x, z, halfW, halfD, cos, sin, s, this.scratchNormal);
        if (pen > 1e-6) {
          x += this.scratchNormal.x * pen;
          z += this.scratchNormal.z * pen;
          hit = true;
          movedInPass = true;
          if (pen >= maxPenetration) {
            maxPenetration = pen;
            normalX = this.scratchNormal.x;
            normalZ = this.scratchNormal.z;
            hitId = s.id;
            hitCategory = s.category;
            hitExternalVehicleId = null;
          }
        }
      }

      // 2. External vehicles (parked cars, active car, AI traffic)
      if (externalVehicles) {
        for (let i = 0; i < externalVehicles.length; i++) {
          const ev = externalVehicles[i];
          if (selfVehicleId && ev.id === selfVehicleId) continue;
          const dx = x - ev.x;
          const dz = z - ev.z;
          const maxReach = boundingRadius + Math.hypot(ev.halfW, ev.halfD);
          if (dx * dx + dz * dz > maxReach * maxReach) continue;

          const pen = resolveObbVsObb(
            x,
            z,
            halfW,
            halfD,
            cos,
            sin,
            ev.x,
            ev.z,
            ev.halfW,
            ev.halfD,
            Math.cos(ev.heading),
            Math.sin(ev.heading),
            this.scratchNormal,
          );
          if (pen > 1e-6) {
            x += this.scratchNormal.x * pen;
            z += this.scratchNormal.z * pen;
            hit = true;
            movedInPass = true;
            if (pen >= maxPenetration) {
              maxPenetration = pen;
              normalX = this.scratchNormal.x;
              normalZ = this.scratchNormal.z;
              hitId = ev.id;
              hitCategory = 'external_vehicle';
              hitExternalVehicleId = ev.id;
            }
          }
        }
      }

      if (!movedInPass) break;
    }

    return {
      x,
      z,
      hit,
      normalX,
      normalZ,
      hitId,
      hitCategory,
      hitExternalVehicleId,
      maxPenetration,
    };
  }

  /**
   * Sweeps a forward corridor from (x, z) along unit direction (dirX, dirZ) to find
   * the closest blocking obstacle within `lookAhead` and corridor `halfWidth`.
   * Used for lightweight pedestrian steering and AI traffic obstacle yielding.
   */
  public findClosestObstacleAhead(
    x: number,
    z: number,
    dirX: number,
    dirZ: number,
    lookAhead: number,
    halfWidth: number,
    mask: number,
  ): ObstacleAheadHit {
    const endX = x + dirX * lookAhead;
    const endZ = z + dirZ * lookAhead;
    const minX = Math.min(x, endX) - halfWidth - 1.5;
    const maxX = Math.max(x, endX) + halfWidth + 1.5;
    const minZ = Math.min(z, endZ) - halfWidth - 1.5;
    const maxZ = Math.max(z, endZ) + halfWidth + 1.5;

    this.queryIndices(minX, maxX, minZ, maxZ, mask, this.scratchIndices);

    let bestDist = Infinity;
    let bestSide = 0;
    let bestNx = 0;
    let bestNz = 0;
    let bestId: string | null = null;
    let bestCat: ColliderCategory | null = null;

    // Perpendicular right vector in XZ plane: (dirZ, -dirX) or (-dirZ, dirX)
    const rightX = -dirZ;
    const rightZ = dirX;

    for (let i = 0; i < this.scratchIndices.length; i++) {
      const s = this.shapes[this.scratchIndices[i]];
      let cx = 0;
      let cz = 0;
      let effR = 0.4;
      if (s.kind === 'circle') {
        cx = s.x;
        cz = s.z;
        effR = s.radius;
      } else if (s.kind === 'aabb') {
        cx = (s.minX + s.maxX) * 0.5;
        cz = (s.minZ + s.maxZ) * 0.5;
        effR = Math.max(s.maxX - s.minX, s.maxZ - s.minZ) * 0.5;
      } else if (s.kind === 'obb') {
        cx = s.x;
        cz = s.z;
        effR = Math.max(s.halfW, s.halfD);
      } else {
        // Capsule: project query point onto segment for accurate local center
        const vx = s.bx - s.ax;
        const vz = s.bz - s.az;
        const lenSq = vx * vx + vz * vz;
        const projX = x + dirX * Math.min(lookAhead * 0.5, 1.5);
        const projZ = z + dirZ * Math.min(lookAhead * 0.5, 1.5);
        const t =
          lenSq > 1e-6
            ? Math.max(0, Math.min(1, ((projX - s.ax) * vx + (projZ - s.az) * vz) / lenSq))
            : 0;
        cx = s.ax + vx * t;
        cz = s.az + vz * t;
        effR = s.radius;
      }

      const relX = cx - x;
      const relZ = cz - z;
      const along = relX * dirX + relZ * dirZ;
      if (along < -effR * 0.5 || along > lookAhead + effR) continue;
      const side = relX * rightX + relZ * rightZ;
      const clearSide = halfWidth + effR;
      if (Math.abs(side) > clearSide) continue;

      const edgeDist = Math.max(0, along - effR);
      if (edgeDist < bestDist) {
        bestDist = edgeDist;
        bestSide = side;
        bestId = s.id;
        bestCat = s.category;
        const nLen = Math.hypot(relX, relZ);
        if (nLen > 1e-5) {
          bestNx = -relX / nLen;
          bestNz = -relZ / nLen;
        } else {
          bestNx = -dirX;
          bestNz = -dirZ;
        }
      }
    }

    return {
      hit: bestId !== null,
      dist: bestDist,
      sideOffset: bestSide,
      normalX: bestNx,
      normalZ: bestNz,
      id: bestId,
      category: bestCat,
    };
  }

  /**
   * Returns true if the horizontal segment (ax, az) -> (bx, bz) has unobstructed line of sight
   * against static world colliders matching `mask` (and optional category filter).
   */
  public hasLineOfSight(
    ax: number,
    az: number,
    bx: number,
    bz: number,
    mask: number,
    blockingCategories?: readonly ColliderCategory[],
  ): boolean {
    if (
      !Number.isFinite(ax) ||
      !Number.isFinite(az) ||
      !Number.isFinite(bx) ||
      !Number.isFinite(bz)
    ) {
      return false;
    }
    const minX = Math.min(ax, bx) - 0.1;
    const maxX = Math.max(ax, bx) + 0.1;
    const minZ = Math.min(az, bz) - 0.1;
    const maxZ = Math.max(az, bz) + 0.1;
    this.queryIndices(minX, maxX, minZ, maxZ, mask, this.scratchIndices);

    for (let i = 0; i < this.scratchIndices.length; i++) {
      const s = this.shapes[this.scratchIndices[i]];
      if (blockingCategories && !blockingCategories.includes(s.category)) {
        continue;
      }
      if (segmentIntersectsShape(ax, az, bx, bz, s)) {
        return false;
      }
    }
    return true;
  }
}

// =========================================================================
// PURE ANALYTICAL COLLISION PRIMITIVE SOLVERS (Zero-Allocation, Finite Safe)
// =========================================================================

function resolveCircleVsShape(
  cx: number,
  cz: number,
  radius: number,
  shape: WorldColliderShape,
  outNormal: { x: number; z: number },
): number {
  if (shape.kind === 'circle') {
    const dx = cx - shape.x;
    const dz = cz - shape.z;
    const minDist = radius + shape.radius;
    const dSq = dx * dx + dz * dz;
    if (dSq >= minDist * minDist) return 0;
    const d = Math.sqrt(dSq);
    if (d < 1e-6) {
      outNormal.x = 1;
      outNormal.z = 0;
      return minDist;
    }
    outNormal.x = dx / d;
    outNormal.z = dz / d;
    return minDist - d;
  }

  if (shape.kind === 'aabb') {
    return resolveCircleVsAlignedBox(
      cx,
      cz,
      radius,
      shape.minX,
      shape.maxX,
      shape.minZ,
      shape.maxZ,
      outNormal,
    );
  }

  if (shape.kind === 'obb') {
    // Transform circle center into OBB local frame (wx = lx*cos + lz*sin, wz = -lx*sin + lz*cos)
    const dx = cx - shape.x;
    const dz = cz - shape.z;
    const lx = dx * shape.cos - dz * shape.sin;
    const lz = dx * shape.sin + dz * shape.cos;
    const pen = resolveCircleVsAlignedBox(
      lx,
      lz,
      radius,
      -shape.halfW,
      shape.halfW,
      -shape.halfD,
      shape.halfD,
      outNormal,
    );
    if (pen <= 0) return 0;
    const nlx = outNormal.x;
    const nlz = outNormal.z;
    outNormal.x = nlx * shape.cos + nlz * shape.sin;
    outNormal.z = -nlx * shape.sin + nlz * shape.cos;
    return pen;
  }

  // Capsule
  const abx = shape.bx - shape.ax;
  const abz = shape.bz - shape.az;
  const lenSq = abx * abx + abz * abz;
  const t =
    lenSq > 1e-8
      ? Math.max(0, Math.min(1, ((cx - shape.ax) * abx + (cz - shape.az) * abz) / lenSq))
      : 0;
  const px = shape.ax + abx * t;
  const pz = shape.az + abz * t;
  const dx = cx - px;
  const dz = cz - pz;
  const minDist = radius + shape.radius;
  const dSq = dx * dx + dz * dz;
  if (dSq >= minDist * minDist) return 0;
  const d = Math.sqrt(dSq);
  if (d < 1e-6) {
    // Deterministic perpendicular to capsule axis if center coincides
    const segLen = Math.sqrt(lenSq);
    if (segLen > 1e-5) {
      outNormal.x = -abz / segLen;
      outNormal.z = abx / segLen;
    } else {
      outNormal.x = 1;
      outNormal.z = 0;
    }
    return minDist;
  }
  outNormal.x = dx / d;
  outNormal.z = dz / d;
  return minDist - d;
}

function resolveCircleVsAlignedBox(
  cx: number,
  cz: number,
  radius: number,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  outNormal: { x: number; z: number },
): number {
  const closestX = Math.max(minX, Math.min(cx, maxX));
  const closestZ = Math.max(minZ, Math.min(cz, maxZ));
  const dx = cx - closestX;
  const dz = cz - closestZ;
  const dSq = dx * dx + dz * dz;

  if (dSq >= radius * radius) return 0;

  if (dSq > 1e-8) {
    const d = Math.sqrt(dSq);
    outNormal.x = dx / d;
    outNormal.z = dz / d;
    return radius - d;
  }

  // Circle center is inside AABB: push toward nearest box face
  const dLeft = Math.abs(cx - minX);
  const dRight = Math.abs(maxX - cx);
  const dTop = Math.abs(cz - minZ);
  const dBottom = Math.abs(maxZ - cz);
  const m = Math.min(dLeft, dRight, dTop, dBottom);

  if (m === dLeft) {
    outNormal.x = -1;
    outNormal.z = 0;
  } else if (m === dRight) {
    outNormal.x = 1;
    outNormal.z = 0;
  } else if (m === dTop) {
    outNormal.x = 0;
    outNormal.z = -1;
  } else {
    outNormal.x = 0;
    outNormal.z = 1;
  }
  return m + radius;
}

function resolveObbVsShape(
  vx: number,
  vz: number,
  vhw: number,
  vhd: number,
  vCos: number,
  vSin: number,
  shape: WorldColliderShape,
  outNormal: { x: number; z: number },
): number {
  if (shape.kind === 'circle') {
    // Transform circle center into vehicle OBB local frame
    const dx = shape.x - vx;
    const dz = shape.z - vz;
    const lx = dx * vCos - dz * vSin;
    const lz = dx * vSin + dz * vCos;
    // Push circle relative to aligned vehicle box, then negate to push vehicle
    const pen = resolveCircleVsAlignedBox(
      lx,
      lz,
      shape.radius,
      -vhw,
      vhw,
      -vhd,
      vhd,
      outNormal,
    );
    if (pen <= 0) return 0;
    const nlx = -outNormal.x;
    const nlz = -outNormal.z;
    outNormal.x = nlx * vCos + nlz * vSin;
    outNormal.z = -nlx * vSin + nlz * vCos;
    return pen;
  }

  if (shape.kind === 'aabb') {
    const cx = (shape.minX + shape.maxX) * 0.5;
    const cz = (shape.minZ + shape.maxZ) * 0.5;
    const hw = (shape.maxX - shape.minX) * 0.5;
    const hd = (shape.maxZ - shape.minZ) * 0.5;
    return resolveObbVsObb(vx, vz, vhw, vhd, vCos, vSin, cx, cz, hw, hd, 1, 0, outNormal);
  }

  if (shape.kind === 'obb') {
    return resolveObbVsObb(
      vx,
      vz,
      vhw,
      vhd,
      vCos,
      vSin,
      shape.x,
      shape.z,
      shape.halfW,
      shape.halfD,
      shape.cos,
      shape.sin,
      outNormal,
    );
  }

  // OBB vs Capsule: transform segment endpoints into vehicle OBB local space and find closest point
  const dax = shape.ax - vx;
  const daz = shape.az - vz;
  const dbx = shape.bx - vx;
  const dbz = shape.bz - vz;
  const lax = dax * vCos - daz * vSin;
  const laz = dax * vSin + daz * vCos;
  const lbx = dbx * vCos - dbz * vSin;
  const lbz = dbx * vSin + dbz * vCos;

  // Test multiple samples + clamped segment point to aligned box [-vhw..vhw, -vhd..vhd]
  const segX = lbx - lax;
  const segZ = lbz - laz;
  const segLenSq = segX * segX + segZ * segZ;

  // Project box center (0,0) onto segment, plus endpoints & clamp points against edges
  let bestT = segLenSq > 1e-8 ? Math.max(0, Math.min(1, -(lax * segX + laz * segZ) / segLenSq)) : 0;
  let bestDistSq = Infinity;

  const evalCandidate = (tVal: number) => {
    const px = lax + segX * tVal;
    const pz = laz + segZ * tVal;
    const cx = Math.max(-vhw, Math.min(px, vhw));
    const cz = Math.max(-vhd, Math.min(pz, vhd));
    const dSq = (px - cx) * (px - cx) + (pz - cz) * (pz - cz);
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestT = tVal;
    }
  };

  evalCandidate(0);
  evalCandidate(1);
  evalCandidate(bestT);
  if (Math.abs(segX) > 1e-6) {
    evalCandidate(Math.max(0, Math.min(1, (-vhw - lax) / segX)));
    evalCandidate(Math.max(0, Math.min(1, (vhw - lax) / segX)));
  }
  if (Math.abs(segZ) > 1e-6) {
    evalCandidate(Math.max(0, Math.min(1, (-vhd - laz) / segZ)));
    evalCandidate(Math.max(0, Math.min(1, (vhd - laz) / segZ)));
  }

  const px = lax + segX * bestT;
  const pz = laz + segZ * bestT;
  const pen = resolveCircleVsAlignedBox(
    px,
    pz,
    shape.radius,
    -vhw,
    vhw,
    -vhd,
    vhd,
    outNormal,
  );
  if (pen <= 0) return 0;
  const nlx = -outNormal.x;
  const nlz = -outNormal.z;
  outNormal.x = nlx * vCos + nlz * vSin;
  outNormal.z = -nlx * vSin + nlz * vCos;
  return pen;
}

/**
 * Exact 2D Separating Axis Theorem (SAT) overlap & Minimum Translation Vector (MTV)
 * pushing OBB A out of OBB B. Normal points from B toward A.
 */
function resolveObbVsObb(
  ax: number,
  az: number,
  ahw: number,
  ahd: number,
  aCos: number,
  aSin: number,
  bx: number,
  bz: number,
  bhw: number,
  bhd: number,
  bCos: number,
  bSin: number,
  outNormal: { x: number; z: number },
): number {
  const dx = ax - bx;
  const dz = az - bz;

  // Axes of A: uAx = (aCos, -aSin), uAz = (aSin, aCos)
  // Axes of B: uBx = (bCos, -bSin), uBz = (bSin, bCos)
  let minOverlap = Infinity;
  let bestAxisX = 1;
  let bestAxisZ = 0;

  const axesX0 = aCos;
  const axesZ0 = -aSin;
  const axesX1 = aSin;
  const axesZ1 = aCos;
  const axesX2 = bCos;
  const axesZ2 = -bSin;
  const axesX3 = bSin;
  const axesZ3 = bCos;

  for (let k = 0; k < 4; k++) {
    const ux = k === 0 ? axesX0 : k === 1 ? axesX1 : k === 2 ? axesX2 : axesX3;
    const uz = k === 0 ? axesZ0 : k === 1 ? axesZ1 : k === 2 ? axesZ2 : axesZ3;

    const projA =
      ahw * Math.abs(axesX0 * ux + axesZ0 * uz) +
      ahd * Math.abs(axesX1 * ux + axesZ1 * uz);
    const projB =
      bhw * Math.abs(axesX2 * ux + axesZ2 * uz) +
      bhd * Math.abs(axesX3 * ux + axesZ3 * uz);

    const centerDist = dx * ux + dz * uz;
    const overlap = projA + projB - Math.abs(centerDist);
    if (overlap <= 0) return 0;

    if (overlap < minOverlap) {
      minOverlap = overlap;
      const sign = centerDist >= 0 ? 1 : -1;
      bestAxisX = ux * sign;
      bestAxisZ = uz * sign;
    }
  }

  outNormal.x = bestAxisX;
  outNormal.z = bestAxisZ;
  return minOverlap;
}

export function getVehicleCollisionExtents(spec: VehicleSpec): { halfW: number; halfD: number } {
  return {
    halfW: spec.width * 0.48,
    halfD: spec.length * 0.48,
  };
}

function segmentIntersectsAabb(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
): boolean {
  const dx = bx - ax;
  const dz = bz - az;
  let tMin = 0;
  let tMax = 1;

  if (Math.abs(dx) < 1e-8) {
    if (ax < minX || ax > maxX) return false;
  } else {
    const invDx = 1 / dx;
    let t1 = (minX - ax) * invDx;
    let t2 = (maxX - ax) * invDx;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return false;
  }

  if (Math.abs(dz) < 1e-8) {
    if (az < minZ || az > maxZ) return false;
  } else {
    const invDz = 1 / dz;
    let t1 = (minZ - az) * invDz;
    let t2 = (maxZ - az) * invDz;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return false;
  }

  return tMin <= tMax;
}

function distSqPointToSegment(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const vx = bx - ax;
  const vz = bz - az;
  const lenSq = vx * vx + vz * vz;
  if (lenSq <= 1e-8) {
    return (px - ax) * (px - ax) + (pz - az) * (pz - az);
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / lenSq));
  const cx = ax + vx * t;
  const cz = az + vz * t;
  return (px - cx) * (px - cx) + (pz - cz) * (pz - cz);
}

function segmentIntersectsShape(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  shape: WorldColliderShape,
): boolean {
  if (shape.kind === 'aabb') {
    return segmentIntersectsAabb(ax, az, bx, bz, shape.minX, shape.maxX, shape.minZ, shape.maxZ);
  }
  if (shape.kind === 'obb') {
    const dax = ax - shape.x;
    const daz = az - shape.z;
    const dbx = bx - shape.x;
    const dbz = bz - shape.z;
    const lax = dax * shape.cos - daz * shape.sin;
    const laz = dax * shape.sin + daz * shape.cos;
    const lbx = dbx * shape.cos - dbz * shape.sin;
    const lbz = dbx * shape.sin + dbz * shape.cos;
    return segmentIntersectsAabb(
      lax,
      laz,
      lbx,
      lbz,
      -shape.halfW,
      shape.halfW,
      -shape.halfD,
      shape.halfD,
    );
  }
  if (shape.kind === 'circle') {
    return distSqPointToSegment(shape.x, shape.z, ax, az, bx, bz) <= shape.radius * shape.radius;
  }
  // Capsule: sample endpoints and midpoint proximity + endpoints distance
  const rSq = shape.radius * shape.radius;
  for (let s = 0; s <= 4; s++) {
    const t = s * 0.25;
    const sx = ax + (bx - ax) * t;
    const sz = az + (bz - az) * t;
    if (distSqPointToSegment(sx, sz, shape.ax, shape.az, shape.bx, shape.bz) <= rSq) {
      return true;
    }
  }
  return false;
}

// =========================================================================
// CONTINUOUS WORLD GROUND ELEVATION & CONTROLLED COAST/PIER PLAYABLE BOUNDS
// =========================================================================

/**
 * Unified world-space ground height evaluator covering:
 * - Marina Overlook Pier deck (0.475m) & western transition ramp (0.16m -> 0.475m)
 * - 5 Timber beach-access ramps (0.16m -> beach berm height)
 * - Ocean Drive wooden boardwalk (0.16m) & north/south end ramps
 * - 9 Inner-city raised block sidewalks (0.095m) & crosswalk curb ramps
 * - Coral Heights Bayside Palm Park lawn (0.14m)
 * - Driving asphalt roads (0.048m)
 * - Contoured golden beach sand & shoreline slope
 */
export function evaluateWorldGroundY(x: number, z: number): number {
  // 1. Marina Overlook Pier & smooth western transition ramp (z ∈ [90, 102])
  if (z >= 90.0 && z <= 102.0) {
    if (x >= 118.275 && x <= 155.1) {
      return 0.475;
    }
    if (x >= 115.925 && x < 118.275) {
      const t = (x - 115.925) / (118.275 - 115.925);
      return 0.16 + (0.475 - 0.16) * t;
    }
  }

  // 2. Five designated timber beach-access ramps (x ∈ [118.2, 121.4], az ± 2.3)
  if (x >= 118.2 && x <= 121.4) {
    for (const az of BEACH_ACCESS_Z) {
      if (Math.abs(z - az) <= 2.3) {
        const t = (x - 118.2) / 3.2;
        const sandEdgeY = evaluateBeachSurfaceWorldY(121.4, az);
        return 0.16 + (sandEdgeY - 0.16) * t;
      }
    }
  }

  // 3. Ocean Drive wooden boardwalk (x ∈ [108.75, 118.25], z ∈ [-126, 126]) + end ramps
  if (x >= 108.75 && x <= 118.25) {
    const absZ = Math.abs(z);
    if (absZ <= 126.0) {
      return 0.16;
    }
    if (absZ <= 127.9) {
      const t = 1 - (absZ - 126.0) / 1.9;
      return 0.16 * t;
    }
  }

  // 4. Beach sand east of boardwalk (outside pier & ramps)
  if (x > 118.25 && Math.abs(z) <= 137.0) {
    return evaluateBeachSurfaceWorldY(x, z);
  }

  // 5. East Ocean Drive concrete sidewalk strip west of boardwalk
  if (x >= 103.25 && x < 108.75) {
    const inCrossStreet = ROAD_COORDS.some((rc) => Math.abs(z - rc) < ROAD_WIDTH * 0.5 + 3.0);
    if (!inCrossStreet && Math.abs(z) <= 86.0) {
      return SIDEWALK_SLAB_TOP_Y;
    }
  }

  // 6. Nine raised city-block sidewalks & corner crosswalk curb ramps
  for (const bx of [-64, 0, 64]) {
    const dx = Math.abs(x - bx);
    if (dx > 24.8) continue;
    for (const bz of [-64, 0, 64]) {
      const dz = Math.abs(z - bz);
      if (dz > 24.8) continue;
      if (dx >= 21.22 || dz >= 21.22) {
        const rampStart = 21.25 + SIDEWALK_CORNER_LANDING_SPAN;
        if (dx > rampStart && dz > 21.25) {
          const t = Math.min(1, (dx - rampStart) / (24.75 - rampStart));
          return SIDEWALK_SLAB_TOP_Y + (CURB_RAMP_MIN_Y - SIDEWALK_SLAB_TOP_Y) * t;
        }
        if (dz > rampStart && dx > 21.25) {
          const t = Math.min(1, (dz - rampStart) / (24.75 - rampStart));
          return SIDEWALK_SLAB_TOP_Y + (CURB_RAMP_MIN_Y - SIDEWALK_SLAB_TOP_Y) * t;
        }
        return SIDEWALK_SLAB_TOP_Y;
      }
    }
  }

  // 7. Coral Heights Bayside Palm Park lawn (-64, -56), 36 x 24
  if (x >= -82.0 && x <= -46.0 && z >= -68.0 && z <= -44.0) {
    return 0.14;
  }

  // 8. Asphalt road network
  if (isPointInDrivingRoad(x, z, 0)) {
    return 0.048;
  }

  return 0;
}

/**
 * Playable island + contoured shoreline + controlled Marina Pier boundary clamping.
 * - Keeps West/North/South edges inside coastal seawalls.
 * - Stops open beach movement along the natural scalloped Atlantic shoreline contour.
 * - Grants full west-to-east traversal strictly along the Marina Overlook Pier deck
 *   without ever allowing walking sideways off the pier into open ocean.
 */
export function clampWorldPlayablePosition(
  x: number,
  z: number,
  radius: number,
  entityKind: 'player' | 'vehicle' = 'player',
): { x: number; z: number; clamped: boolean } {
  const minX = -137.4 + radius;
  const minZ = -135.8 + radius;
  const maxZ = 135.8 - radius;

  let nx = x;
  let nz = z;
  let clamped = false;

  if (nx < minX) {
    nx = minX;
    clamped = true;
  }
  if (nz < minZ) {
    nz = minZ;
    clamped = true;
  } else if (nz > maxZ) {
    nz = maxZ;
    clamped = true;
  }

  const pierZMin = 90.22 + radius;
  const pierZMax = 101.78 - radius;
  const pierXMax = 154.55 - radius;
  const shoreMaxX = sampleShorelineContourX(nz) - 0.55 - radius;

  // Controlled Marina Pier extension: strictly inside pier rails [90.22..101.78] east of boardwalk entrance
  const inPierCorridor = nx >= 116.5 && nz >= 90.0 && nz <= 102.0;

  if (inPierCorridor && entityKind === 'player') {
    if (nx > shoreMaxX) {
      // Offshore portion of pier: keep strictly inside pier width & east overlook rail
      if (nz < pierZMin) {
        nz = pierZMin;
        clamped = true;
      } else if (nz > pierZMax) {
        nz = pierZMax;
        clamped = true;
      }
    }
    if (nx > pierXMax) {
      nx = pierXMax;
      clamped = true;
    }
  } else if (inPierCorridor && entityKind === 'vehicle') {
    if (nx > shoreMaxX) {
      if (nz < pierZMin) {
        nz = pierZMin;
        clamped = true;
      } else if (nz > pierZMax) {
        nz = pierZMax;
        clamped = true;
      }
    }
    if (nx > pierXMax) {
      nx = pierXMax;
      clamped = true;
    }
  } else {
    // Open beach: follow natural contoured surf line
    if (nx > shoreMaxX) {
      nx = shoreMaxX;
      clamped = true;
    }
  }

  return { x: nx, z: nz, clamped };
}
