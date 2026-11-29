import * as THREE from 'three';
import { evaluateWorldGroundY } from '../world/worldCollision';
import {
  DynamicEventDefinition,
  StreetRaceCheckpointSpec,
} from './eventTypes';
import {
  computeHeadingToward,
  getStreetRaceConfig,
} from './streetRaceData';

interface StreetRaceSharedAssets {
  startStripGeo: THREE.PlaneGeometry;
  finishStripGeo: THREE.PlaneGeometry;
  gridTickGeo: THREE.PlaneGeometry;
  postGeo: THREE.BoxGeometry;
  postFootGeo: THREE.BoxGeometry;
  trussGeo: THREE.BoxGeometry;
  signBoardGeo: THREE.PlaneGeometry;
  signalHousingGeo: THREE.BoxGeometry;
  signalLampGeo: THREE.CylinderGeometry;
  cpPylonGeo: THREE.CylinderGeometry;
  cpRingGeo: THREE.RingGeometry;
  cpChevronGeo: THREE.OctahedronGeometry;
  nextPreviewRingGeo: THREE.RingGeometry;
  frameMat: THREE.MeshStandardMaterial;
  checkerTex: THREE.Texture | null;
  startBannerTex: THREE.Texture | null;
  finishBannerTex: THREE.Texture | null;
}

let sharedRaceAssets: StreetRaceSharedAssets | null = null;

function createCheckerStripTexture(accentColor: string): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const cols = 16;
  const rows = 2;
  const cellW = canvas.width / cols;
  const cellH = canvas.height / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#f8fafc' : '#0b0f19';
      ctx.fillRect(c * cellW, r * cellH, cellW + 0.5, cellH + 0.5);
    }
  }
  ctx.fillStyle = accentColor;
  ctx.fillRect(0, 0, canvas.width, 5);
  ctx.fillRect(0, canvas.height - 5, canvas.width, 5);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createRaceBannerTexture(
  title: string,
  accentHex: string,
  bgHex: string,
): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, canvas.width - 16, canvas.height - 16);

  // Checkered end tabs
  const tabW = 48;
  const cell = 16;
  for (let y = 16; y < canvas.height - 16; y += cell) {
    for (let x = 16; x < 16 + tabW; x += cell) {
      const dark = ((x + y) / cell) % 2 === 0;
      ctx.fillStyle = dark ? '#0f172a' : accentHex;
      ctx.fillRect(x, y, cell, cell);
      ctx.fillRect(canvas.width - 16 - tabW + (x - 16), y, cell, cell);
    }
  }

  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 50px "Orbitron", "Arial Black", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, canvas.width / 2, canvas.height / 2 + 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function getSharedRaceAssets(): StreetRaceSharedAssets {
  if (sharedRaceAssets) return sharedRaceAssets;

  const startStripGeo = new THREE.PlaneGeometry(13.2, 2.1);
  startStripGeo.rotateX(-Math.PI / 2);

  const finishStripGeo = new THREE.PlaneGeometry(13.2, 2.4);
  finishStripGeo.rotateX(-Math.PI / 2);

  const gridTickGeo = new THREE.PlaneGeometry(2.1, 0.28);
  gridTickGeo.rotateX(-Math.PI / 2);

  const postGeo = new THREE.BoxGeometry(0.36, 5.9, 0.36);
  const postFootGeo = new THREE.BoxGeometry(0.68, 0.24, 0.68);
  const trussGeo = new THREE.BoxGeometry(15.2, 0.36, 0.42);
  const signBoardGeo = new THREE.PlaneGeometry(5.6, 1.08);
  const signalHousingGeo = new THREE.BoxGeometry(2.4, 0.56, 0.34);
  const signalLampGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.4, 14);
  signalLampGeo.rotateX(Math.PI / 2);

  const cpPylonGeo = new THREE.CylinderGeometry(0.24, 0.34, 4.4, 10);
  const cpRingGeo = new THREE.RingGeometry(4.2, 5.2, 32);
  cpRingGeo.rotateX(-Math.PI / 2);
  const cpChevronGeo = new THREE.OctahedronGeometry(0.72, 0);
  const nextPreviewRingGeo = new THREE.RingGeometry(2.6, 3.25, 24);
  nextPreviewRingGeo.rotateX(-Math.PI / 2);

  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    metalness: 0.72,
    roughness: 0.32,
  });

  const checkerTex = createCheckerStripTexture('#22d3ee');
  const startBannerTex = createRaceBannerTexture('STREET RACE', '#22d3ee', '#090d16');
  const finishBannerTex = createRaceBannerTexture('FINISH LINE', '#10b981', '#090d16');

  sharedRaceAssets = {
    startStripGeo,
    finishStripGeo,
    gridTickGeo,
    postGeo,
    postFootGeo,
    trussGeo,
    signBoardGeo,
    signalHousingGeo,
    signalLampGeo,
    cpPylonGeo,
    cpRingGeo,
    cpChevronGeo,
    nextPreviewRingGeo,
    frameMat,
    checkerTex,
    startBannerTex,
    finishBannerTex,
  };
  return sharedRaceAssets;
}

export function disposeSharedStreetRaceAssets(): void {
  if (!sharedRaceAssets) return;
  const a = sharedRaceAssets;
  a.startStripGeo.dispose();
  a.finishStripGeo.dispose();
  a.gridTickGeo.dispose();
  a.postGeo.dispose();
  a.postFootGeo.dispose();
  a.trussGeo.dispose();
  a.signBoardGeo.dispose();
  a.signalHousingGeo.dispose();
  a.signalLampGeo.dispose();
  a.cpPylonGeo.dispose();
  a.cpRingGeo.dispose();
  a.cpChevronGeo.dispose();
  a.nextPreviewRingGeo.dispose();
  a.frameMat.dispose();
  a.checkerTex?.dispose();
  a.startBannerTex?.dispose();
  a.finishBannerTex?.dispose();
  sharedRaceAssets = null;
}

export interface BuiltStreetRaceScene {
  readonly root: THREE.Group;
  updateVisuals(params: {
    animTime: number;
    nightFactor: number;
    phase: 'available' | 'countdown' | 'racing';
    countdownValue: number | null;
    checkpointIndex: number;
  }): void;
  dispose(): void;
}

export function buildStreetRaceScene(def: DynamicEventDefinition): BuiltStreetRaceScene {
  const a = getSharedRaceAssets();
  const cfg = getStreetRaceConfig(def);
  const root = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const cyanStripMat = new THREE.MeshBasicMaterial({
    color: a.checkerTex ? 0xffffff : 0x22d3ee,
    map: a.checkerTex ?? null,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const finishStripMat = new THREE.MeshBasicMaterial({
    color: a.checkerTex ? 0xd1fae5 : 0x10b981,
    map: a.checkerTex ?? null,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const startAccentMat = new THREE.MeshStandardMaterial({
    color: 0x22d3ee,
    emissive: 0x06b6d4,
    emissiveIntensity: 1.25,
    roughness: 0.25,
    metalness: 0.2,
  });
  const finishAccentMat = new THREE.MeshStandardMaterial({
    color: 0x34d399,
    emissive: 0x10b981,
    emissiveIntensity: 1.25,
    roughness: 0.25,
    metalness: 0.2,
  });
  const startBannerMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    map: a.startBannerTex ?? null,
    side: THREE.DoubleSide,
  });
  const finishBannerMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    map: a.finishBannerTex ?? null,
    side: THREE.DoubleSide,
  });
  const cpRingMat = new THREE.MeshBasicMaterial({
    color: 0x22d3ee,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const cpBeaconMat = new THREE.MeshStandardMaterial({
    color: 0x67e8f9,
    emissive: 0x22d3ee,
    emissiveIntensity: 1.5,
    roughness: 0.2,
    metalness: 0.15,
  });
  const previewMat = new THREE.MeshBasicMaterial({
    color: 0x2dd4bf,
    transparent: true,
    opacity: 0.36,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  const signalLampMats: THREE.MeshStandardMaterial[] = [];
  for (let i = 0; i < 3; i++) {
    const m = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      emissive: 0x000000,
      emissiveIntensity: 0,
      roughness: 0.22,
      metalness: 0.1,
    });
    signalLampMats.push(m);
    disposables.push(m);
  }

  disposables.push(
    cyanStripMat,
    finishStripMat,
    startAccentMat,
    finishAccentMat,
    startBannerMat,
    finishBannerMat,
    cpRingMat,
    cpBeaconMat,
    previewMat,
  );

  // -------------------------------------------------------------------------
  // 1. START LINE & COUNTDOWN GANTRY
  // -------------------------------------------------------------------------
  const startGroup = new THREE.Group();
  const startGroundY = evaluateWorldGroundY(def.position.x, def.position.z);
  startGroup.position.set(def.position.x, startGroundY, def.position.z);
  startGroup.rotation.y = cfg.startHeading;

  const startStrip = new THREE.Mesh(a.startStripGeo, cyanStripMat);
  startStrip.position.y = 0.036;
  startGroup.add(startStrip);

  for (const side of [-1, 1]) {
    const postX = side * 7.35;
    const foot = new THREE.Mesh(a.postFootGeo, a.frameMat);
    foot.position.set(postX, 0.12, 0);
    startGroup.add(foot);

    const post = new THREE.Mesh(a.postGeo, a.frameMat);
    post.position.set(postX, 2.95, 0);
    startGroup.add(post);

    const beacon = new THREE.Mesh(a.postFootGeo, startAccentMat);
    beacon.position.set(postX, 5.95, 0);
    startGroup.add(beacon);
  }

  const startTruss = new THREE.Mesh(a.trussGeo, a.frameMat);
  startTruss.position.set(0, 5.75, 0);
  startGroup.add(startTruss);

  const startSign = new THREE.Mesh(a.signBoardGeo, startBannerMat);
  startSign.position.set(0, 5.75, 0.24);
  startGroup.add(startSign);

  const startSignBack = new THREE.Mesh(a.signBoardGeo, startBannerMat);
  startSignBack.position.set(0, 5.75, -0.24);
  startSignBack.rotation.y = Math.PI;
  startGroup.add(startSignBack);

  const signalHousing = new THREE.Mesh(a.signalHousingGeo, a.frameMat);
  signalHousing.position.set(0, 4.92, 0);
  startGroup.add(signalHousing);

  for (let i = 0; i < 3; i++) {
    const lamp = new THREE.Mesh(a.signalLampGeo, signalLampMats[i]);
    lamp.position.set((i - 1) * 0.7, 4.92, 0);
    startGroup.add(lamp);
  }

  // Subtle grid box paint markings behind the start line
  const gridBacks = [2.6, 8.4];
  const gridLats = cfg.opponentCount <= 2 ? [-2.6, 2.6, 0] : [-2.6, 2.6];
  for (const backZ of gridBacks) {
    for (const latX of gridLats) {
      const tick = new THREE.Mesh(a.gridTickGeo, cpRingMat);
      tick.position.set(latX, 0.032, backZ - 2.15);
      startGroup.add(tick);
    }
  }

  root.add(startGroup);

  // -------------------------------------------------------------------------
  // 2. ACTIVE CHECKPOINT GATE + NEXT PREVIEW GATE
  // -------------------------------------------------------------------------
  const checkpointGroup = new THREE.Group();
  checkpointGroup.visible = false;

  const cpRing = new THREE.Mesh(a.cpRingGeo, cpRingMat);
  cpRing.position.y = 0.04;
  checkpointGroup.add(cpRing);

  for (const side of [-1, 1]) {
    const px = side * 6.2;
    const pylon = new THREE.Mesh(a.cpPylonGeo, startAccentMat);
    pylon.position.set(px, 2.2, 0);
    checkpointGroup.add(pylon);

    const foot = new THREE.Mesh(a.postFootGeo, a.frameMat);
    foot.position.set(px, 0.12, 0);
    checkpointGroup.add(foot);
  }

  const cpChevron = new THREE.Mesh(a.cpChevronGeo, cpBeaconMat);
  cpChevron.position.set(0, 4.9, 0);
  checkpointGroup.add(cpChevron);

  root.add(checkpointGroup);

  const nextPreviewGroup = new THREE.Group();
  nextPreviewGroup.visible = false;
  const nextRing = new THREE.Mesh(a.nextPreviewRingGeo, previewMat);
  nextRing.position.y = 0.035;
  nextPreviewGroup.add(nextRing);
  root.add(nextPreviewGroup);

  // -------------------------------------------------------------------------
  // 3. FINISH GATE
  // -------------------------------------------------------------------------
  const finishGroup = new THREE.Group();
  const fin = cfg.finishPosition;
  const lastApproach: { x: number; z: number } =
    cfg.checkpointPositions.length > 0
      ? cfg.checkpointPositions[cfg.checkpointPositions.length - 1]
      : def.position;
  const finHeading = computeHeadingToward(lastApproach.x, lastApproach.z, fin.x, fin.z);
  const finGroundY = evaluateWorldGroundY(fin.x, fin.z);
  finishGroup.position.set(fin.x, finGroundY, fin.z);
  finishGroup.rotation.y = finHeading;
  finishGroup.visible = false;

  const finishStrip = new THREE.Mesh(a.finishStripGeo, finishStripMat);
  finishStrip.position.y = 0.038;
  finishGroup.add(finishStrip);

  for (const side of [-1, 1]) {
    const postX = side * 7.25;
    const foot = new THREE.Mesh(a.postFootGeo, a.frameMat);
    foot.position.set(postX, 0.12, 0);
    finishGroup.add(foot);

    const post = new THREE.Mesh(a.postGeo, a.frameMat);
    post.position.set(postX, 2.95, 0);
    finishGroup.add(post);

    const beacon = new THREE.Mesh(a.postFootGeo, finishAccentMat);
    beacon.position.set(postX, 5.95, 0);
    finishGroup.add(beacon);
  }

  const finTruss = new THREE.Mesh(a.trussGeo, a.frameMat);
  finTruss.position.set(0, 5.75, 0);
  finishGroup.add(finTruss);

  const finSign = new THREE.Mesh(a.signBoardGeo, finishBannerMat);
  finSign.position.set(0, 5.75, 0.24);
  finishGroup.add(finSign);

  const finSignBack = new THREE.Mesh(a.signBoardGeo, finishBannerMat);
  finSignBack.position.set(0, 5.75, -0.24);
  finSignBack.rotation.y = Math.PI;
  finishGroup.add(finSignBack);

  root.add(finishGroup);

  const placeGateAt = (
    group: THREE.Group,
    cp: StreetRaceCheckpointSpec,
    fromPt: { x: number; z: number },
  ): void => {
    const gy = evaluateWorldGroundY(cp.x, cp.z);
    group.position.set(cp.x, gy, cp.z);
    group.rotation.y = computeHeadingToward(fromPt.x, fromPt.z, cp.x, cp.z);
  };

  return {
    root,
    updateVisuals: ({ animTime, nightFactor, phase, countdownValue, checkpointIndex }) => {
      const glowBoost = 1.0 + nightFactor * 0.95;
      const pulse = 0.78 + 0.22 * Math.sin(animTime * 4.5);
      startAccentMat.emissiveIntensity = (phase === 'available' ? 1.15 : 1.35) * glowBoost * pulse;
      finishAccentMat.emissiveIntensity = 1.45 * glowBoost * pulse;
      cpBeaconMat.emissiveIntensity = 1.65 * glowBoost;
      cpRingMat.opacity = 0.52 + 0.28 * Math.sin(animTime * 5.2);

      // Update 3-lamp countdown gantry lights
      if (phase === 'available') {
        for (let i = 0; i < 3; i++) {
          const on = Math.floor(animTime * 2.5 + i) % 3 === 0;
          signalLampMats[i].color.setHex(on ? 0x22d3ee : 0x164e63);
          signalLampMats[i].emissive.setHex(0x06b6d4);
          signalLampMats[i].emissiveIntensity = on ? 1.4 + nightFactor * 0.8 : 0.2;
        }
      } else if (phase === 'countdown') {
        // 3 -> lamp 0 amber/red; 2 -> lamps 0,1; 1 -> all 3 red; 0 (GO) -> all 3 emerald
        const litCount =
          countdownValue === 3 ? 1 : countdownValue === 2 ? 2 : 3;
        const isGo = countdownValue === 0;
        for (let i = 0; i < 3; i++) {
          const lit = isGo || i < litCount;
          if (isGo) {
            signalLampMats[i].color.setHex(0x34d399);
            signalLampMats[i].emissive.setHex(0x10b981);
            signalLampMats[i].emissiveIntensity = 2.4 + nightFactor;
          } else {
            signalLampMats[i].color.setHex(lit ? 0xf43f5e : 0x1e293b);
            signalLampMats[i].emissive.setHex(lit ? 0xe11d48 : 0x000000);
            signalLampMats[i].emissiveIntensity = lit ? 2.1 + nightFactor : 0;
          }
        }
      } else {
        for (let i = 0; i < 3; i++) {
          signalLampMats[i].color.setHex(0x10b981);
          signalLampMats[i].emissive.setHex(0x059669);
          signalLampMats[i].emissiveIntensity = 0.85 + nightFactor * 0.5;
        }
      }

      // Show/position active checkpoint & finish gate when race is active
      if (phase === 'available') {
        checkpointGroup.visible = false;
        nextPreviewGroup.visible = false;
        finishGroup.visible = false;
        return;
      }

      const cps = cfg.checkpointPositions;
      finishGroup.visible = true;

      if (checkpointIndex < cps.length) {
        checkpointGroup.visible = true;
        const currCp = cps[checkpointIndex];
        const prevPt = checkpointIndex === 0 ? def.position : cps[checkpointIndex - 1];
        placeGateAt(checkpointGroup, currCp, prevPt);
        cpChevron.position.y = 4.9 + Math.sin(animTime * 4.2) * 0.38;
        cpChevron.rotation.y = animTime * 2.1;

        const nextTarget =
          checkpointIndex + 1 < cps.length ? cps[checkpointIndex + 1] : cfg.finishPosition;
        nextPreviewGroup.visible = true;
        placeGateAt(nextPreviewGroup, nextTarget, currCp);
      } else {
        checkpointGroup.visible = false;
        nextPreviewGroup.visible = false;
      }
    },
    dispose: () => {
      for (const d of disposables) {
        d.dispose();
      }
    },
  };
}
