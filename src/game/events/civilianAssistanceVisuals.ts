import * as THREE from 'three';
import {
  PedestrianRig,
  PedestrianSharedResources,
  createPedestrianRig,
  createPedestrianSharedResources,
} from '../pedestrians/pedestrianModel';
import { evaluateWorldGroundY } from '../world/worldCollision';
import { CivilianAssistanceStyle } from './eventTypes';

interface SharedCivilianVisualAssets {
  pedResources: PedestrianSharedResources;
  ownedShadowTex: THREE.Texture | null;
  ringGeo: THREE.RingGeometry;
  innerDiscGeo: THREE.CircleGeometry;
  beaconColGeo: THREE.CylinderGeometry;
  pedestalGeo: THREE.CylinderGeometry;
  parcelBoxGeo: THREE.BoxGeometry;
  parcelBandXGeo: THREE.BoxGeometry;
  parcelBandZGeo: THREE.BoxGeometry;
  parcelLabelGeo: THREE.BoxGeometry;
  cardboardMat: THREE.MeshStandardMaterial;
  tapeMat: THREE.MeshStandardMaterial;
  labelMat: THREE.MeshStandardMaterial;
  pedestalMat: THREE.MeshStandardMaterial;
}

let cachedSharedAssets: SharedCivilianVisualAssets | null = null;

function createFallbackShadowTexture(): THREE.Texture {
  const data = new Uint8Array([0, 0, 0, 128]);
  const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
  tex.needsUpdate = true;
  return tex;
}

function getSharedAssets(contactShadowMap: THREE.Texture | null): SharedCivilianVisualAssets {
  if (cachedSharedAssets) return cachedSharedAssets;

  const ownedShadowTex = contactShadowMap ? null : createFallbackShadowTexture();
  const shadowMap = contactShadowMap ?? ownedShadowTex!;

  const pedResources = createPedestrianSharedResources(shadowMap);

  const ringGeo = new THREE.RingGeometry(1.15, 1.48, 32);
  ringGeo.rotateX(-Math.PI / 2);

  const innerDiscGeo = new THREE.CircleGeometry(1.15, 32);
  innerDiscGeo.rotateX(-Math.PI / 2);

  const beaconColGeo = new THREE.CylinderGeometry(0.45, 0.95, 5.2, 16, 1, true);
  beaconColGeo.translate(0, 2.6, 0);

  const pedestalGeo = new THREE.CylinderGeometry(0.48, 0.56, 0.24, 16);
  pedestalGeo.translate(0, 0.12, 0);

  const parcelBoxGeo = new THREE.BoxGeometry(0.42, 0.30, 0.34);
  const parcelBandXGeo = new THREE.BoxGeometry(0.43, 0.312, 0.065);
  const parcelBandZGeo = new THREE.BoxGeometry(0.065, 0.312, 0.35);
  const parcelLabelGeo = new THREE.BoxGeometry(0.14, 0.008, 0.11);

  const cardboardMat = new THREE.MeshStandardMaterial({
    color: 0xc89b62,
    roughness: 0.84,
    metalness: 0.04,
  });
  const tapeMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xd97706,
    emissiveIntensity: 0.25,
    roughness: 0.42,
    metalness: 0.08,
  });
  const labelMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    emissive: 0xe2e8f0,
    emissiveIntensity: 0.18,
    roughness: 0.55,
    metalness: 0.02,
  });
  const pedestalMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.65,
    metalness: 0.35,
  });

  cachedSharedAssets = {
    pedResources,
    ownedShadowTex,
    ringGeo,
    innerDiscGeo,
    beaconColGeo,
    pedestalGeo,
    parcelBoxGeo,
    parcelBandXGeo,
    parcelBandZGeo,
    parcelLabelGeo,
    cardboardMat,
    tapeMat,
    labelMat,
    pedestalMat,
  };
  return cachedSharedAssets;
}

export function disposeSharedCivilianAssistanceAssets(): void {
  if (!cachedSharedAssets) return;
  const s = cachedSharedAssets;
  s.pedResources.dispose();
  if (s.ownedShadowTex) s.ownedShadowTex.dispose();
  s.ringGeo.dispose();
  s.innerDiscGeo.dispose();
  s.beaconColGeo.dispose();
  s.pedestalGeo.dispose();
  s.parcelBoxGeo.dispose();
  s.parcelBandXGeo.dispose();
  s.parcelBandZGeo.dispose();
  s.parcelLabelGeo.dispose();
  s.cardboardMat.dispose();
  s.tapeMat.dispose();
  s.labelMat.dispose();
  s.pedestalMat.dispose();
  cachedSharedAssets = null;
}

export function getAssistanceAccentHex(style: CivilianAssistanceStyle): number {
  switch (style) {
    case 'rescue':
      return 0x34d399;
    case 'delivery':
      return 0x2dd4bf;
    case 'escort':
    default:
      return 0x38bdf8;
  }
}

export interface ZoneBeaconGroup {
  root: THREE.Group;
  ringMesh: THREE.Mesh;
  discMesh: THREE.Mesh;
  columnMesh: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  discMat: THREE.MeshBasicMaterial;
  columnMat: THREE.MeshBasicMaterial;
  dispose: () => void;
}

export function createAssistanceZoneBeacon(
  contactShadowMap: THREE.Texture | null,
  accentHex: number,
  scale = 1,
): ZoneBeaconGroup {
  const shared = getSharedAssets(contactShadowMap);
  const root = new THREE.Group();
  root.scale.set(scale, 1, scale);

  const ringMat = new THREE.MeshBasicMaterial({
    color: accentHex,
    transparent: true,
    opacity: 0.88,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const discMat = new THREE.MeshBasicMaterial({
    color: accentHex,
    transparent: true,
    opacity: 0.18,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const columnMat = new THREE.MeshBasicMaterial({
    color: accentHex,
    transparent: true,
    opacity: 0.22,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  const ringMesh = new THREE.Mesh(shared.ringGeo, ringMat);
  ringMesh.position.y = 0.08;
  const discMesh = new THREE.Mesh(shared.innerDiscGeo, discMat);
  discMesh.position.y = 0.06;
  const columnMesh = new THREE.Mesh(shared.beaconColGeo, columnMat);

  root.add(discMesh, ringMesh, columnMesh);

  return {
    root,
    ringMesh,
    discMesh,
    columnMesh,
    ringMat,
    discMat,
    columnMat,
    dispose: () => {
      ringMat.dispose();
      discMat.dispose();
      columnMat.dispose();
    },
  };
}

export function createExpressParcelGroup(
  contactShadowMap: THREE.Texture | null,
  scale = 1,
): THREE.Group {
  const shared = getSharedAssets(contactShadowMap);
  const group = new THREE.Group();
  group.scale.setScalar(scale);

  const box = new THREE.Mesh(shared.parcelBoxGeo, shared.cardboardMat);
  box.castShadow = true;
  box.receiveShadow = true;

  const bandX = new THREE.Mesh(shared.parcelBandXGeo, shared.tapeMat);
  const bandZ = new THREE.Mesh(shared.parcelBandZGeo, shared.tapeMat);
  const label = new THREE.Mesh(shared.parcelLabelGeo, shared.labelMat);
  label.position.set(0.08, 0.155, 0.06);

  group.add(box, bandX, bandZ, label);
  return group;
}

export interface BuiltCivilianNpcVisual {
  pedRig: PedestrianRig;
  startBeacon: ZoneBeaconGroup;
  destBeacon: ZoneBeaconGroup;
  pickupPedestal: THREE.Mesh | null;
  pickupParcel: THREE.Group | null;
  root: THREE.Group;
  dispose: () => void;
}

export function buildCivilianNpcEncounterVisuals(params: {
  style: CivilianAssistanceStyle;
  variantIndex: number;
  startX: number;
  startZ: number;
  startHeading: number;
  destX: number;
  destZ: number;
  contactShadowMap: THREE.Texture | null;
}): BuiltCivilianNpcVisual {
  const shared = getSharedAssets(params.contactShadowMap);
  const accent = getAssistanceAccentHex(params.style);
  const root = new THREE.Group();

  const pedRig = createPedestrianRig(shared.pedResources, params.variantIndex);
  const startY = evaluateWorldGroundY(params.startX, params.startZ);
  pedRig.root.position.set(params.startX, startY, params.startZ);
  pedRig.bodyRig.rotation.y = params.startHeading;
  root.add(pedRig.root);

  const startBeacon = createAssistanceZoneBeacon(params.contactShadowMap, accent, 1.0);
  startBeacon.root.position.set(params.startX, startY, params.startZ);
  root.add(startBeacon.root);

  const destBeacon = createAssistanceZoneBeacon(
    params.contactShadowMap,
    params.style === 'rescue' ? 0x10b981 : 0xfbbf24,
    params.style === 'rescue' ? 1.4 : 1.55,
  );
  const destY = evaluateWorldGroundY(params.destX, params.destZ);
  destBeacon.root.position.set(params.destX, destY, params.destZ);
  destBeacon.root.visible = false;
  root.add(destBeacon.root);

  let pickupPedestal: THREE.Mesh | null = null;
  let pickupParcel: THREE.Group | null = null;
  if (params.style === 'delivery') {
    const px = params.startX - Math.sin(params.startHeading) * 0.9;
    const pz = params.startZ - Math.cos(params.startHeading) * 0.9;
    const py = evaluateWorldGroundY(px, pz);
    pickupPedestal = new THREE.Mesh(shared.pedestalGeo, shared.pedestalMat);
    pickupPedestal.position.set(px, py, pz);
    pickupPedestal.castShadow = true;
    pickupPedestal.receiveShadow = true;

    pickupParcel = createExpressParcelGroup(params.contactShadowMap, 1.15);
    pickupParcel.position.set(px, py + 0.44, pz);
    root.add(pickupPedestal, pickupParcel);
  }

  return {
    pedRig,
    startBeacon,
    destBeacon,
    pickupPedestal,
    pickupParcel,
    root,
    dispose: () => {
      startBeacon.dispose();
      destBeacon.dispose();
    },
  };
}
