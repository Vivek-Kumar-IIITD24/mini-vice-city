import * as THREE from 'three';
import { DynamicEventDefinition } from './eventTypes';
import { VEHICLE_CATALOG } from '../world/cityData';
import { createVehicleMesh, VehicleRig } from '../vehicles/vehicleModels';
import { evaluateWorldGroundY } from '../world/worldCollision';
import {
  buildPoliceCheckpointLayout,
  PoliceCheckpointLayout,
} from './policeEncounterData';

export interface BuiltPoliceCheckpointScene {
  readonly root: THREE.Group;
  readonly cruiserRig: VehicleRig;
  readonly layout: PoliceCheckpointLayout;
  readonly ringMat: THREE.MeshBasicMaterial;
  readonly padMat: THREE.MeshBasicMaterial;
  readonly progressRingMesh: THREE.Mesh;
  readonly progressRingMat: THREE.MeshBasicMaterial;
  readonly chevronGroup: THREE.Group;
  phaseTime: number;
  dispose: () => void;
}

interface SharedPoliceCheckpointAssets {
  coneGeo: THREE.ConeGeometry;
  coneBaseGeo: THREE.BoxGeometry;
  coneMat: THREE.MeshStandardMaterial;
  coneBaseMat: THREE.MeshStandardMaterial;
  padGeo: THREE.RingGeometry;
  outerRingGeo: THREE.RingGeometry;
  progressRingGeo: THREE.RingGeometry;
  chevronGeo: THREE.OctahedronGeometry;
}

let sharedAssets: SharedPoliceCheckpointAssets | null = null;

function getSharedAssets(): SharedPoliceCheckpointAssets {
  if (sharedAssets) return sharedAssets;

  const coneGeo = new THREE.ConeGeometry(0.18, 0.56, 8);
  const coneBaseGeo = new THREE.BoxGeometry(0.42, 0.06, 0.42);
  const coneMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0x991b1b,
    emissiveIntensity: 0.25,
    roughness: 0.52,
    metalness: 0.08,
  });
  const coneBaseMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    roughness: 0.85,
    metalness: 0.1,
  });

  const padGeo = new THREE.RingGeometry(1.5, 3.05, 28);
  padGeo.rotateX(-Math.PI / 2);

  const outerRingGeo = new THREE.RingGeometry(3.05, 3.38, 28);
  outerRingGeo.rotateX(-Math.PI / 2);

  const progressRingGeo = new THREE.RingGeometry(2.55, 2.95, 28);
  progressRingGeo.rotateX(-Math.PI / 2);

  const chevronGeo = new THREE.OctahedronGeometry(0.42, 0);

  sharedAssets = {
    coneGeo,
    coneBaseGeo,
    coneMat,
    coneBaseMat,
    padGeo,
    outerRingGeo,
    progressRingGeo,
    chevronGeo,
  };
  return sharedAssets;
}

export function disposeSharedPoliceEncounterAssets(): void {
  if (!sharedAssets) return;
  sharedAssets.coneGeo.dispose();
  sharedAssets.coneBaseGeo.dispose();
  sharedAssets.coneMat.dispose();
  sharedAssets.coneBaseMat.dispose();
  sharedAssets.padGeo.dispose();
  sharedAssets.outerRingGeo.dispose();
  sharedAssets.progressRingGeo.dispose();
  sharedAssets.chevronGeo.dispose();
  sharedAssets = null;
}

/**
 * Builds a complete, day/night readable VCPD routine checkpoint scene using the actual
 * VCPD Interceptor model (`createVehicleMesh(VEHICLE_CATALOG.vcpd_interceptor)`),
 * roadside safety cones, and a pull-over stopping zone beacon (zero extra PointLights).
 */
export function buildPoliceCheckpointScene(
  def: DynamicEventDefinition,
  contactShadowMap: THREE.Texture,
): BuiltPoliceCheckpointScene {
  const assets = getSharedAssets();
  const layout = buildPoliceCheckpointLayout(def);
  const root = new THREE.Group();

  // 1. Parked VCPD Interceptor cruiser
  const cruiserRig = createVehicleMesh(VEHICLE_CATALOG.vcpd_interceptor, contactShadowMap);
  const cruiserY = evaluateWorldGroundY(layout.cruiserPos.x, layout.cruiserPos.z);
  cruiserRig.root.position.set(layout.cruiserPos.x, cruiserY, layout.cruiserPos.z);
  cruiserRig.root.rotation.y = layout.cruiserHeading;
  root.add(cruiserRig.root);

  // 2. Small roadside traffic cones guiding traffic safely past the shoulder
  for (let i = 0; i < layout.cones.length; i++) {
    const c = layout.cones[i];
    const cy = evaluateWorldGroundY(c.x, c.z);
    const coneGroup = new THREE.Group();
    coneGroup.position.set(c.x, cy, c.z);

    const base = new THREE.Mesh(assets.coneBaseGeo, assets.coneBaseMat);
    base.position.y = 0.03;
    coneGroup.add(base);

    const body = new THREE.Mesh(assets.coneGeo, assets.coneMat);
    body.position.y = 0.31;
    coneGroup.add(body);

    root.add(coneGroup);
  }

  // 3. Marked pull-over stopping zone beacon (subtle alternating red/blue ground halo + floating diamond)
  const stopY = evaluateWorldGroundY(layout.stopPos.x, layout.stopPos.z);
  const zoneGroup = new THREE.Group();
  zoneGroup.position.set(layout.stopPos.x, stopY + 0.06, layout.stopPos.z);

  const padMat = new THREE.MeshBasicMaterial({
    color: 0x3b82f6,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const padMesh = new THREE.Mesh(assets.padGeo, padMat);
  zoneGroup.add(padMesh);

  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x60a5fa,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const ringMesh = new THREE.Mesh(assets.outerRingGeo, ringMat);
  ringMesh.position.y = 0.02;
  zoneGroup.add(ringMesh);

  const progressRingMat = new THREE.MeshBasicMaterial({
    color: 0x34d399,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const progressRingMesh = new THREE.Mesh(assets.progressRingGeo, progressRingMat);
  progressRingMesh.position.y = 0.035;
  progressRingMesh.visible = false;
  zoneGroup.add(progressRingMesh);

  const chevronGroup = new THREE.Group();
  chevronGroup.position.y = 2.05;
  const chevronMesh = new THREE.Mesh(assets.chevronGeo, ringMat);
  chevronMesh.scale.set(0.85, 1.35, 0.85);
  chevronGroup.add(chevronMesh);
  zoneGroup.add(chevronGroup);

  root.add(zoneGroup);

  return {
    root,
    cruiserRig,
    layout,
    ringMat,
    padMat,
    progressRingMesh,
    progressRingMat,
    chevronGroup,
    phaseTime: 0,
    dispose: () => {
      cruiserRig.dispose();
      ringMat.dispose();
      padMat.dispose();
      progressRingMat.dispose();
      root.clear();
    },
  };
}

/**
 * Animates restrained alternating red/blue cruiser lightbars and the pull-over stopping zone beacon
 * without allocating materials or geometry per frame.
 */
export function updatePoliceCheckpointVisuals(
  scene: BuiltPoliceCheckpointScene,
  dt: number,
  nightFactor: number,
  isInspecting: boolean,
  inspectionProgress01: number,
): void {
  scene.phaseTime += dt;
  const pulse = Math.sin(scene.phaseTime * 5.6);
  const redPhase = pulse >= 0;

  // Restrained patrol lightbar flash (calmer than high-speed chase)
  const peak = 2.6 + nightFactor * 1.9;
  const idle = 0.14 + nightFactor * 0.12;
  if (scene.cruiserRig.policeRedMat && scene.cruiserRig.policeBlueMat) {
    scene.cruiserRig.policeRedMat.emissiveIntensity = redPhase ? peak : idle;
    scene.cruiserRig.policeBlueMat.emissiveIntensity = redPhase ? idle : peak;
  }

  scene.cruiserRig.headlightMat.emissiveIntensity = 0.9 + nightFactor * 2.1;
  scene.cruiserRig.brakeLightMat.emissiveIntensity = 1.65 + nightFactor * 0.9;
  (scene.cruiserRig.headlightBeam.material as THREE.MeshBasicMaterial).opacity =
    0.04 + nightFactor * 0.22;

  // Pull-over zone beacon styling
  if (isInspecting) {
    scene.ringMat.color.setHex(0x38bdf8);
    scene.ringMat.opacity = 0.78 + 0.14 * Math.sin(scene.phaseTime * 6.5);
    scene.padMat.color.setHex(0x0ea5e9);
    scene.padMat.opacity = 0.28;
    scene.progressRingMesh.visible = true;
    const scale = 0.45 + 0.55 * Math.max(0, Math.min(1, inspectionProgress01));
    scene.progressRingMesh.scale.set(scale, 1, scale);
    scene.progressRingMat.opacity = 0.82;
  } else {
    scene.ringMat.color.setHex(redPhase ? 0x60a5fa : 0xf43f5e);
    scene.ringMat.opacity = 0.56 + 0.24 * Math.abs(pulse);
    scene.padMat.color.setHex(redPhase ? 0x2563eb : 0xe11d48);
    scene.padMat.opacity = 0.18 + 0.08 * nightFactor;
    scene.progressRingMesh.visible = false;
    scene.progressRingMat.opacity = 0;
  }

  scene.chevronGroup.position.y = 2.0 + Math.sin(scene.phaseTime * 2.6) * 0.22;
  scene.chevronGroup.rotation.y += dt * 1.5;
}
