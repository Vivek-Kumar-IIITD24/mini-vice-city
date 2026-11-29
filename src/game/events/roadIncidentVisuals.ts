import * as THREE from 'three';
import { createVehicleMesh, VehicleRig } from '../vehicles/vehicleModels';
import { evaluateWorldGroundY } from '../world/worldCollision';
import { RoadIncidentSceneLayout } from './roadIncidentData';

interface RoadIncidentSharedAssets {
  coneBaseGeo: THREE.BufferGeometry;
  coneBodyGeo: THREE.BufferGeometry;
  coneCollarGeo: THREE.BufferGeometry;
  coneBaseMat: THREE.MeshStandardMaterial;
  coneOrangeMat: THREE.MeshStandardMaterial;
  coneReflectiveMat: THREE.MeshStandardMaterial;

  triBaseGeo: THREE.BufferGeometry;
  triBarGeo: THREE.BufferGeometry;
  triBaseMat: THREE.MeshStandardMaterial;
  triReflectiveMat: THREE.MeshStandardMaterial;

  barrierLegGeo: THREE.BufferGeometry;
  barrierBoardGeo: THREE.BufferGeometry;
  barrierBeaconGeo: THREE.BufferGeometry;
  barrierLegMat: THREE.MeshStandardMaterial;
  barrierBoardMat: THREE.MeshStandardMaterial;
  barrierStripeTex: THREE.Texture | null;

  hoodGeo: THREE.BufferGeometry;
  engineBayGeo: THREE.BufferGeometry;
  hoodPropRodGeo: THREE.BufferGeometry;
  engineBayMat: THREE.MeshStandardMaterial;

  debrisGeo: THREE.BufferGeometry;
  debrisMat: THREE.MeshStandardMaterial;

  blinkerBulbGeo: THREE.BufferGeometry;
}

let sharedAssets: RoadIncidentSharedAssets | null = null;

function createBarrierStripeTexture(): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = '#ea580c';
  const stripeWidth = 36;
  for (let x = -64; x < canvas.width + 64; x += stripeWidth * 2) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + stripeWidth, 0);
    ctx.lineTo(x + stripeWidth - 40, canvas.height);
    ctx.lineTo(x - 40, canvas.height);
    ctx.closePath();
    ctx.fill();
  }

  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, canvas.width - 4, canvas.height - 4);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function getSharedAssets(): RoadIncidentSharedAssets {
  if (sharedAssets) return sharedAssets;

  const coneBaseGeo = new THREE.BoxGeometry(0.46, 0.055, 0.46);
  const coneBodyGeo = new THREE.ConeGeometry(0.17, 0.64, 12);
  const coneCollarGeo = new THREE.CylinderGeometry(0.088, 0.125, 0.15, 12);

  const coneBaseMat = new THREE.MeshStandardMaterial({
    color: 0x181c24,
    roughness: 0.9,
    metalness: 0.05,
  });
  const coneOrangeMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    roughness: 0.48,
    metalness: 0.04,
  });
  const coneReflectiveMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    emissive: 0xe2e8f0,
    emissiveIntensity: 0.25,
    roughness: 0.25,
    metalness: 0.1,
  });

  const triBaseGeo = new THREE.BoxGeometry(0.62, 0.04, 0.12);
  const triBarGeo = new THREE.BoxGeometry(0.055, 0.54, 0.045);
  const triBaseMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.78,
    metalness: 0.3,
  });
  const triReflectiveMat = new THREE.MeshStandardMaterial({
    color: 0xf43f5e,
    emissive: 0xe11d48,
    emissiveIntensity: 0.45,
    roughness: 0.28,
    metalness: 0.12,
  });

  const barrierLegGeo = new THREE.BoxGeometry(0.08, 0.92, 0.08);
  const barrierBoardGeo = new THREE.BoxGeometry(2.65, 0.42, 0.1);
  const barrierBeaconGeo = new THREE.CylinderGeometry(0.08, 0.09, 0.12, 10);
  const barrierLegMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    roughness: 0.45,
    metalness: 0.7,
  });
  const barrierStripeTex = createBarrierStripeTexture();
  const barrierBoardMat = new THREE.MeshStandardMaterial({
    color: barrierStripeTex ? 0xffffff : 0xf97316,
    map: barrierStripeTex ?? null,
    roughness: 0.42,
    metalness: 0.08,
  });

  const hoodGeo = new THREE.BoxGeometry(1.38, 0.055, 1.12);
  const engineBayGeo = new THREE.BoxGeometry(1.22, 0.18, 0.92);
  const hoodPropRodGeo = new THREE.CylinderGeometry(0.014, 0.014, 0.56, 6);
  const engineBayMat = new THREE.MeshStandardMaterial({
    color: 0x171b24,
    roughness: 0.85,
    metalness: 0.35,
  });

  const debrisGeo = new THREE.DodecahedronGeometry(0.16, 0);
  debrisGeo.scale(1.4, 0.35, 1.1);
  const debrisMat = new THREE.MeshStandardMaterial({
    color: 0x262d3a,
    roughness: 0.85,
    metalness: 0.2,
  });

  const blinkerBulbGeo = new THREE.BoxGeometry(0.16, 0.09, 0.08);

  sharedAssets = {
    coneBaseGeo,
    coneBodyGeo,
    coneCollarGeo,
    coneBaseMat,
    coneOrangeMat,
    coneReflectiveMat,
    triBaseGeo,
    triBarGeo,
    triBaseMat,
    triReflectiveMat,
    barrierLegGeo,
    barrierBoardGeo,
    barrierBeaconGeo,
    barrierLegMat,
    barrierBoardMat,
    barrierStripeTex,
    hoodGeo,
    engineBayGeo,
    hoodPropRodGeo,
    engineBayMat,
    debrisGeo,
    debrisMat,
    blinkerBulbGeo,
  };

  return sharedAssets;
}

export function disposeSharedRoadIncidentAssets(): void {
  if (!sharedAssets) return;
  const a = sharedAssets;
  a.coneBaseGeo.dispose();
  a.coneBodyGeo.dispose();
  a.coneCollarGeo.dispose();
  a.coneBaseMat.dispose();
  a.coneOrangeMat.dispose();
  a.coneReflectiveMat.dispose();
  a.triBaseGeo.dispose();
  a.triBarGeo.dispose();
  a.triBaseMat.dispose();
  a.triReflectiveMat.dispose();
  a.barrierLegGeo.dispose();
  a.barrierBoardGeo.dispose();
  a.barrierBeaconGeo.dispose();
  a.barrierLegMat.dispose();
  a.barrierBoardMat.dispose();
  a.barrierStripeTex?.dispose();
  a.hoodGeo.dispose();
  a.engineBayGeo.dispose();
  a.hoodPropRodGeo.dispose();
  a.engineBayMat.dispose();
  a.debrisGeo.dispose();
  a.debrisMat.dispose();
  a.blinkerBulbGeo.dispose();
  sharedAssets = null;
}

export interface BuiltRoadIncidentScene {
  readonly root: THREE.Group;
  readonly hazardMaterials: readonly THREE.MeshStandardMaterial[];
  readonly headlightMaterials: readonly THREE.MeshStandardMaterial[];
  dispose: () => void;
}

function buildConeMesh(assets: RoadIncidentSharedAssets): THREE.Group {
  const g = new THREE.Group();
  const base = new THREE.Mesh(assets.coneBaseGeo, assets.coneBaseMat);
  base.position.y = 0.028;
  base.castShadow = true;

  const body = new THREE.Mesh(assets.coneBodyGeo, assets.coneOrangeMat);
  body.position.y = 0.35;
  body.castShadow = true;

  const collar = new THREE.Mesh(assets.coneCollarGeo, assets.coneReflectiveMat);
  collar.position.y = 0.38;

  g.add(base, body, collar);
  return g;
}

function buildWarningTriangleMesh(assets: RoadIncidentSharedAssets): THREE.Group {
  const g = new THREE.Group();
  const base = new THREE.Mesh(assets.triBaseGeo, assets.triBaseMat);
  base.position.y = 0.02;

  const leftBar = new THREE.Mesh(assets.triBarGeo, assets.triReflectiveMat);
  leftBar.position.set(-0.125, 0.27, 0);
  leftBar.rotation.z = -0.49;

  const rightBar = new THREE.Mesh(assets.triBarGeo, assets.triReflectiveMat);
  rightBar.position.set(0.125, 0.27, 0);
  rightBar.rotation.z = 0.49;

  const bottomBar = new THREE.Mesh(assets.triBarGeo, assets.triReflectiveMat);
  bottomBar.position.set(0, 0.065, 0);
  bottomBar.rotation.z = Math.PI / 2;

  g.add(base, leftBar, rightBar, bottomBar);
  return g;
}

function buildRoadBarrierMesh(
  assets: RoadIncidentSharedAssets,
  hazardMat: THREE.MeshStandardMaterial,
): THREE.Group {
  const g = new THREE.Group();

  // Four angled A-frame galvanized legs
  for (const lx of [-1.05, 1.05]) {
    for (const lz of [-0.18, 0.18]) {
      const leg = new THREE.Mesh(assets.barrierLegGeo, assets.barrierLegMat);
      leg.position.set(lx, 0.44, lz);
      leg.rotation.x = lz < 0 ? 0.22 : -0.22;
      leg.castShadow = true;
      g.add(leg);
    }
  }

  // Striped high-visibility top board + lower cross brace
  const topBoard = new THREE.Mesh(assets.barrierBoardGeo, assets.barrierBoardMat);
  topBoard.position.y = 0.72;
  topBoard.castShadow = true;
  topBoard.receiveShadow = true;

  const lowBoard = new THREE.Mesh(assets.barrierBoardGeo, assets.barrierBoardMat);
  lowBoard.position.y = 0.34;
  lowBoard.scale.set(0.96, 0.55, 0.85);
  lowBoard.castShadow = true;

  // Dual amber top warning beacons
  for (const bx of [-0.92, 0.92]) {
    const beacon = new THREE.Mesh(assets.barrierBeaconGeo, hazardMat);
    beacon.position.set(bx, 0.99, 0);
    g.add(beacon);
  }

  g.add(topBoard, lowBoard);
  return g;
}

export function buildRoadIncidentScene(
  layout: RoadIncidentSceneLayout,
  contactShadowMap: THREE.Texture | null,
): BuiltRoadIncidentScene {
  const assets = getSharedAssets();
  const root = new THREE.Group();
  const vehicleRigs: VehicleRig[] = [];
  const instanceMaterials: THREE.Material[] = [];
  const hazardMaterials: THREE.MeshStandardMaterial[] = [];
  const headlightMaterials: THREE.MeshStandardMaterial[] = [];

  const hazardMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xff8c00,
    emissiveIntensity: 1.6,
    roughness: 0.2,
    metalness: 0.08,
  });
  instanceMaterials.push(hazardMat);
  hazardMaterials.push(hazardMat);

  // 1. Vehicles
  if (contactShadowMap) {
    for (const v of layout.vehicles) {
      const rig = createVehicleMesh(v.spec, contactShadowMap, v.color);
      rig.root.position.set(v.x, evaluateWorldGroundY(v.x, v.z), v.z);
      rig.root.rotation.y = v.heading;
      rig.bodyGroup.rotation.z = v.roll;
      rig.bodyGroup.rotation.x = v.pitch;

      rig.headlightMat.emissiveIntensity = 0.22;
      (rig.headlightBeam.material as THREE.MeshBasicMaterial).opacity = 0;
      rig.brakeLightMat.emissiveIntensity = 0.45;
      headlightMaterials.push(rig.headlightMat);

      if (v.hasPoppedHood) {
        const hoodSurfaceY =
          v.spec.id === 'solstice_royale'
            ? 0.96
            : v.spec.id === 'bayside_titan'
              ? 1.1
              : v.spec.id === 'veloce_gt'
                ? 0.74
                : 0.85;
        const frontZ = -v.spec.length * 0.33;

        const bay = new THREE.Mesh(assets.engineBayGeo, assets.engineBayMat);
        bay.position.set(0, hoodSurfaceY - 0.01, frontZ);

        const hoodPivot = new THREE.Group();
        hoodPivot.position.set(0, hoodSurfaceY + 0.035, frontZ + 0.52);
        hoodPivot.rotation.x = 0.56; // Tilts front edge upward cleanly above bonnet

        const hoodPanel = new THREE.Mesh(assets.hoodGeo, rig.paintMat);
        hoodPanel.position.set(0, 0.02, -0.52);
        hoodPanel.castShadow = true;
        hoodPivot.add(hoodPanel);

        const propRod = new THREE.Mesh(assets.hoodPropRodGeo, assets.barrierLegMat);
        propRod.position.set(0.32, hoodSurfaceY + 0.26, frontZ - 0.18);
        propRod.rotation.x = -0.18;

        rig.bodyGroup.add(bay, hoodPivot, propRod);
      }

      if (v.hasHazardBlinkers) {
        const halfW = v.spec.width * 0.42;
        const frontZ = -v.spec.length * 0.47;
        const rearZ = v.spec.length * 0.47;
        const lightY = v.spec.height * 0.48;
        const corners: Array<[number, number]> = [
          [-halfW, frontZ],
          [halfW, frontZ],
          [-halfW, rearZ],
          [halfW, rearZ],
        ];
        for (const [cx, cz] of corners) {
          const bulb = new THREE.Mesh(assets.blinkerBulbGeo, hazardMat);
          bulb.position.set(cx, lightY, cz);
          rig.bodyGroup.add(bulb);
        }
      }

      root.add(rig.root);
      vehicleRigs.push(rig);
    }
  }

  // 2. Temporary Striped Barriers
  for (const b of layout.barriers) {
    const barrier = buildRoadBarrierMesh(assets, hazardMat);
    barrier.position.set(b.x, evaluateWorldGroundY(b.x, b.z), b.z);
    barrier.rotation.y = b.heading;
    root.add(barrier);
  }

  // 3. Safety Cones
  for (const c of layout.cones) {
    const cone = buildConeMesh(assets);
    cone.position.set(c.x, evaluateWorldGroundY(c.x, c.z), c.z);
    root.add(cone);
  }

  // 4. Reflective Warning Triangles
  for (const t of layout.triangles) {
    const tri = buildWarningTriangleMesh(assets);
    tri.position.set(t.x, evaluateWorldGroundY(t.x, t.z), t.z);
    tri.rotation.y = t.heading;
    root.add(tri);
  }

  // 5. Asphalt Debris Fragments
  for (const d of layout.debris) {
    const chunk = new THREE.Mesh(assets.debrisGeo, assets.debrisMat);
    chunk.position.set(d.x, evaluateWorldGroundY(d.x, d.z) + 0.035, d.z);
    chunk.rotation.y = d.rotY;
    chunk.scale.setScalar(d.scale);
    root.add(chunk);
  }

  return {
    root,
    hazardMaterials,
    headlightMaterials,
    dispose: () => {
      for (const rig of vehicleRigs) {
        rig.dispose();
      }
      for (const mat of instanceMaterials) {
        mat.dispose();
      }
    },
  };
}
