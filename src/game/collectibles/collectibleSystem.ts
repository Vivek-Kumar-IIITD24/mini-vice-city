import * as THREE from 'three';
import {
  VICE_TOKENS,
  ViceTokenDefinition,
  findCollectibleTokensAlongSegment,
  getViceTokenGroundY,
} from './collectibleData';

/**
 * Creates a crisp 5-point Vice star Shape centered at (0, 0) in XY.
 */
function createStarShape(outerR: number, innerR: number, points = 5): THREE.Shape {
  const shape = new THREE.Shape();
  const totalVerts = points * 2;
  for (let i = 0; i < totalVerts; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (i / totalVerts) * Math.PI * 2 + Math.PI / 2;
    const x = Math.cos(angle) * r;
    const y = Math.sin(angle) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  return shape;
}

/**
 * Creates a centered, beveled 3D star extrusion geometry with outward-verified normals.
 */
function createBeveledStarGeometry(
  outerR: number,
  innerR: number,
  depth: number,
  bevelThickness: number,
  bevelSize: number,
): THREE.BufferGeometry {
  const shape = createStarShape(outerR, innerR, 5);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness,
    bevelSize,
    bevelSegments: 2,
    curveSegments: 1,
  });
  geo.center();
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Procedural 3D Vice Token rendering, animation, pickup pop-out transition,
 * and swept-segment detection manager using shared InstancedMesh batches
 * (4 draw calls total for all 25 collectibles, zero per-token lights, zero per-frame allocations).
 */
export class CollectibleSystem {
  public readonly root = new THREE.Group();

  private readonly count = VICE_TOKENS.length;
  private readonly outerStarInst: THREE.InstancedMesh;
  private readonly innerCoreInst: THREE.InstancedMesh;
  private readonly emblemInst: THREE.InstancedMesh;
  private readonly groundHaloInst: THREE.InstancedMesh;

  private readonly outerStarMat: THREE.MeshStandardMaterial;
  private readonly innerCoreMat: THREE.MeshStandardMaterial;
  private readonly emblemMat: THREE.MeshStandardMaterial;
  private readonly groundHaloMat: THREE.MeshBasicMaterial;

  private readonly groundHeights: Float32Array;
  private readonly phaseOffsets: Float32Array;
  private readonly collectedFlags: Uint8Array;
  private readonly pickupAnimTimer: Float32Array;

  private readonly tokenIndexById = new Map<string, number>();
  private readonly dummy = new THREE.Object3D();
  private readonly disposables: Array<{ dispose: () => void }> = [];

  private animTime = 0;
  private readonly pickupAnimDuration = 0.28;

  constructor(initialCollectedIds: readonly string[] = []) {
    this.groundHeights = new Float32Array(this.count);
    this.phaseOffsets = new Float32Array(this.count);
    this.collectedFlags = new Uint8Array(this.count);
    this.pickupAnimTimer = new Float32Array(this.count);

    for (let i = 0; i < this.count; i++) {
      const token = VICE_TOKENS[i];
      this.tokenIndexById.set(token.id, i);
      this.groundHeights[i] = getViceTokenGroundY(token);
      // Deterministic gentle phase variation across tokens
      this.phaseOffsets[i] = i * 0.87;
    }

    // 1. Primary silhouette: Metallic Gold 5-Point Beveled Star Frame
    const outerStarGeo = createBeveledStarGeometry(0.58, 0.27, 0.09, 0.032, 0.024);
    this.outerStarMat = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0x92400e,
      emissiveIntensity: 0.38,
      metalness: 0.82,
      roughness: 0.22,
      envMapIntensity: 1.35,
    });
    this.outerStarInst = new THREE.InstancedMesh(outerStarGeo, this.outerStarMat, this.count);
    this.outerStarInst.frustumCulled = false;

    // 2. Secondary luminous inset: Vice Teal/Cyan Inner Star Core
    const innerCoreGeo = createBeveledStarGeometry(0.37, 0.175, 0.125, 0.022, 0.015);
    this.innerCoreMat = new THREE.MeshStandardMaterial({
      color: 0x2dd4bf,
      emissive: 0x14b8a6,
      emissiveIntensity: 1.25,
      metalness: 0.28,
      roughness: 0.2,
      envMapIntensity: 1.15,
    });
    this.innerCoreInst = new THREE.InstancedMesh(innerCoreGeo, this.innerCoreMat, this.count);
    this.innerCoreInst.frustumCulled = false;

    // 3. Central accent detail: Faceted Vice Magenta-Rose Geometric Crest
    const emblemGeo = new THREE.OctahedronGeometry(0.15, 0);
    emblemGeo.scale(0.85, 1.28, 0.72);
    this.emblemMat = new THREE.MeshStandardMaterial({
      color: 0xf472b6,
      emissive: 0xec4899,
      emissiveIntensity: 1.1,
      metalness: 0.35,
      roughness: 0.16,
      envMapIntensity: 1.2,
    });
    this.emblemInst = new THREE.InstancedMesh(emblemGeo, this.emblemMat, this.count);
    this.emblemInst.frustumCulled = false;

    // 4. Subtle Ground Contact Halo Ring (anchors floating medallion to surface without Z-fighting)
    const groundHaloGeo = new THREE.RingGeometry(0.42, 0.58, 24);
    groundHaloGeo.rotateX(-Math.PI / 2);
    this.groundHaloMat = new THREE.MeshBasicMaterial({
      color: 0x2dd4bf,
      transparent: true,
      opacity: 0.44,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.groundHaloInst = new THREE.InstancedMesh(groundHaloGeo, this.groundHaloMat, this.count);
    this.groundHaloInst.frustumCulled = false;

    this.root.add(
      this.outerStarInst,
      this.innerCoreInst,
      this.emblemInst,
      this.groundHaloInst,
    );

    this.disposables.push(
      outerStarGeo,
      this.outerStarMat,
      this.outerStarInst,
      innerCoreGeo,
      this.innerCoreMat,
      this.innerCoreInst,
      emblemGeo,
      this.emblemMat,
      this.emblemInst,
      groundHaloGeo,
      this.groundHaloMat,
      this.groundHaloInst,
    );

    this.syncCollectedIds(initialCollectedIds, true);
  }

  /**
   * Synchronizes visual visibility with the authoritative persisted collected ID list.
   * When `immediate` is true, collected tokens are hidden immediately without pop animation.
   */
  public syncCollectedIds(collectedIds: readonly string[], immediate = true): void {
    const collectedSet = new Set(collectedIds);
    for (let i = 0; i < this.count; i++) {
      const id = VICE_TOKENS[i].id;
      const isCol = collectedSet.has(id) ? 1 : 0;
      this.collectedFlags[i] = isCol;
      if (immediate) {
        this.pickupAnimTimer[i] = 0;
      }
    }
    this.refreshMatrices();
  }

  /**
   * Marks a single token collected and triggers a brief upward spin-shrink pickup effect.
   */
  public markCollected(tokenId: string): void {
    const idx = this.tokenIndexById.get(tokenId);
    if (idx === undefined) return;
    if (this.collectedFlags[idx] === 1) return;
    this.collectedFlags[idx] = 1;
    this.pickupAnimTimer[idx] = this.pickupAnimDuration;
    this.refreshMatrices();
  }

  /**
   * Swept-segment pickup detection against all uncollected Vice Tokens.
   */
  public detectPickupsAlongSegment(
    prevX: number,
    prevZ: number,
    currX: number,
    currZ: number,
    inVehicle: boolean,
    collectedIds: readonly string[],
  ): ViceTokenDefinition[] {
    return findCollectibleTokensAlongSegment({
      prevX,
      prevZ,
      currX,
      currZ,
      inVehicle,
      collectedIds,
    });
  }

  /**
   * Advances smooth rotation, gentle vertical float, scale pulse, and day/night luminosity.
   */
  public update(dt: number, nightFactor: number): void {
    const safeDt = Math.min(Math.max(dt, 0), 0.05);
    this.animTime += safeDt;

    // Advance any active pickup shrink animations
    for (let i = 0; i < this.count; i++) {
      if (this.pickupAnimTimer[i] > 0) {
        this.pickupAnimTimer[i] = Math.max(0, this.pickupAnimTimer[i] - safeDt);
      }
    }

    // Tasteful day/night readability balance (bright in sun, luminous at night without blowing out bloom)
    const clampedNight = Math.max(0, Math.min(1, nightFactor));
    const globalPulse = 0.5 + 0.5 * Math.sin(this.animTime * 3.0);
    this.outerStarMat.emissiveIntensity = 0.34 + clampedNight * 0.42 + globalPulse * 0.08;
    this.innerCoreMat.emissiveIntensity = 1.05 + clampedNight * 0.65 + globalPulse * 0.16;
    this.emblemMat.emissiveIntensity = 0.95 + clampedNight * 0.6 + globalPulse * 0.14;
    this.groundHaloMat.opacity = 0.34 + clampedNight * 0.22 + globalPulse * 0.08;

    this.refreshMatrices();
  }

  private refreshMatrices(): void {
    const t = this.animTime;
    const dummy = this.dummy;

    for (let i = 0; i < this.count; i++) {
      const token = VICE_TOKENS[i];
      const groundY = this.groundHeights[i];
      const phase = this.phaseOffsets[i];
      const isCollected = this.collectedFlags[i] === 1;
      const popTimer = this.pickupAnimTimer[i];

      if (isCollected && popTimer <= 0) {
        // Hidden collected instance
        dummy.position.set(token.x, -50, token.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(0, 0, 0);
        dummy.updateMatrix();
        this.outerStarInst.setMatrixAt(i, dummy.matrix);
        this.innerCoreInst.setMatrixAt(i, dummy.matrix);
        this.emblemInst.setMatrixAt(i, dummy.matrix);
        this.groundHaloInst.setMatrixAt(i, dummy.matrix);
        continue;
      }

      let scale = 1.0 + Math.sin(t * 3.4 + phase) * 0.055;
      let floatY = groundY + token.hoverOffsetY + Math.sin(t * 2.5 + phase) * 0.15;
      let rotY = t * 1.85 + phase;
      let haloScale = 0.94 + Math.sin(t * 2.5 + phase) * 0.09;

      if (isCollected && popTimer > 0) {
        const progress = 1 - popTimer / this.pickupAnimDuration; // 0 -> 1
        const shrink = Math.max(0, 1 - progress * progress);
        scale = shrink * 1.15;
        floatY += progress * 0.9;
        rotY += progress * 7.5;
        haloScale = shrink * (1 + progress * 0.55);
      }

      // Main star & inner star share centered medallion transform
      dummy.position.set(token.x, floatY, token.z);
      dummy.rotation.set(0, rotY, 0);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      this.outerStarInst.setMatrixAt(i, dummy.matrix);
      this.innerCoreInst.setMatrixAt(i, dummy.matrix);

      // Central crest counter-spins slightly slower/faster for subtle jewel sparkle
      dummy.rotation.set(0, rotY + Math.sin(t * 2.2 + phase) * 0.18, 0);
      dummy.updateMatrix();
      this.emblemInst.setMatrixAt(i, dummy.matrix);

      // Ground contact halo ring hovers 0.032m above evaluated surface (zero Z-fighting)
      dummy.position.set(token.x, groundY + 0.032, token.z);
      dummy.rotation.set(0, -rotY * 0.4, 0);
      dummy.scale.set(haloScale, 1, haloScale);
      dummy.updateMatrix();
      this.groundHaloInst.setMatrixAt(i, dummy.matrix);
    }

    this.outerStarInst.instanceMatrix.needsUpdate = true;
    this.innerCoreInst.instanceMatrix.needsUpdate = true;
    this.emblemInst.instanceMatrix.needsUpdate = true;
    this.groundHaloInst.instanceMatrix.needsUpdate = true;
  }

  public getVisibleUncollectedCount(): number {
    let n = 0;
    for (let i = 0; i < this.count; i++) {
      if (this.collectedFlags[i] === 0) n += 1;
    }
    return n;
  }

  public dispose(): void {
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}
