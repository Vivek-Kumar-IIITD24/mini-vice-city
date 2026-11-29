import * as THREE from 'three';
import {
  ActiveStreetActivityHud,
  StreetActivityRecord,
} from '../types';
import { clamp, wrapAngle } from '../core/math';
import { evaluateWorldGroundY } from '../world/worldCollision';
import {
  DRIFT_MAX_VALID_SCORE,
  DRIFT_ZONE_ACTIVITIES,
  SPEED_TRAP_ACTIVITIES,
  SPEED_TRAP_REARM_COOLDOWN_SEC,
  SPEED_TRAP_REARM_EXIT_DIST,
  StreetActivityDefinition,
  detectSpeedTrapCrossing,
  evaluateActivityMedal,
  evaluateDriftSample,
  getNextMedalTarget,
  isPointInsideDriftZone,
} from './streetActivityData';

export interface StreetActivityCompletedEvent {
  activity: StreetActivityDefinition;
  score: number;
}

export interface StreetActivityStepInput {
  dt: number;
  inVehicle: boolean;
  prevX: number;
  prevZ: number;
  currX: number;
  currZ: number;
  heading: number;
  vx: number;
  vz: number;
  forwardSpeedMs: number;
}

export interface StreetActivityStepOutput {
  driftZoneStarted: StreetActivityDefinition | null;
  completed: StreetActivityCompletedEvent[];
}

interface SpeedTrapRuntimeState {
  cooldownSec: number;
  needsRearm: boolean;
  flashTimer: number;
}

interface ActiveDriftRuntimeState {
  activity: StreetActivityDefinition;
  score: number;
  elapsedSec: number;
  isDriftingNow: boolean;
  lastHeading: number;
  anchorX: number;
  anchorZ: number;
  cumulativeAbsYaw: number;
}

/**
 * Generates a crisp procedural neon signage CanvasTexture with safe headless Node fallback.
 */
function createActivitySignTexture(
  text: string,
  accentHex: string,
  bgHex: string,
): THREE.Texture {
  if (typeof document === 'undefined') {
    return new THREE.Texture();
  }
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Sleek neon border
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 8;
    ctx.strokeRect(8, 8, canvas.width - 16, canvas.height - 16);

    // Subtle scanline bars
    ctx.fillStyle = accentHex;
    ctx.globalAlpha = 0.2;
    ctx.fillRect(20, 20, 44, canvas.height - 40);
    ctx.fillRect(canvas.width - 64, 20, 44, canvas.height - 40);
    ctx.globalAlpha = 1.0;

    ctx.fillStyle = '#f8fafc';
    ctx.font = '900 54px "Orbitron", "Arial Black", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds a flat directional chevron Shape in XY pointing along +Y (rotated to -Z on ground).
 */
function createGroundChevronGeometry(width: number, depth: number, thickness: number): THREE.BufferGeometry {
  const halfW = width * 0.5;
  const halfD = depth * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(0, halfD);
  shape.lineTo(halfW, -halfD);
  shape.lineTo(halfW - thickness, -halfD);
  shape.lineTo(0, halfD - thickness * 1.35);
  shape.lineTo(-(halfW - thickness), -halfD);
  shape.lineTo(-halfW, -halfD);
  shape.closePath();

  const geo = new THREE.ShapeGeometry(shape);
  geo.rotateX(-Math.PI / 2);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Manages all 10 procedural 3D Street Activities (5 Speed Trap neon gates + 5 Drift Zone road markings),
 * subtle animations, swept-segment Speed Trap detection, genuine inertial Drift Zone scoring,
 * anti-exploit guards, and clean GPU resource disposal.
 *
 * Strictly decorative visuals: zero collision shapes, zero dynamic lights.
 */
export class StreetActivitySystem {
  public readonly root = new THREE.Group();

  private readonly disposables: Array<{ dispose: () => void }> = [];
  private readonly speedTrapState = new Map<string, SpeedTrapRuntimeState>();
  private readonly speedTrapPulseMats = new Map<string, THREE.MeshStandardMaterial>();
  private readonly driftZoneGlowMats = new Map<string, THREE.MeshBasicMaterial>();
  private readonly driftPylonAccentMats = new Map<string, THREE.MeshStandardMaterial>();

  private activeDrift: ActiveDriftRuntimeState | null = null;
  private animTime = 0;

  constructor() {
    for (const st of SPEED_TRAP_ACTIVITIES) {
      this.speedTrapState.set(st.id, {
        cooldownSec: 0,
        needsRearm: false,
        flashTimer: 0,
      });
    }

    this.buildSpeedTrapVisuals();
    this.buildDriftZoneVisuals();
  }

  private buildSpeedTrapVisuals(): void {
    // Shared structural & sign geometries
    const postGeo = new THREE.BoxGeometry(0.36, 5.9, 0.36);
    const postFootGeo = new THREE.BoxGeometry(0.62, 0.24, 0.62);
    const postStripGeo = new THREE.BoxGeometry(0.1, 5.1, 0.4);
    const crossbarGeo = new THREE.BoxGeometry(15.46, 0.38, 0.42);
    const crossbarLightGeo = new THREE.BoxGeometry(14.6, 0.12, 0.46);
    const beaconCapGeo = new THREE.BoxGeometry(0.46, 0.26, 0.46);
    const signBoardGeo = new THREE.PlaneGeometry(4.1, 0.92);
    const roadLineGeo = new THREE.PlaneGeometry(13.6, 0.32);
    roadLineGeo.rotateX(-Math.PI / 2);
    const chevronGeo = createGroundChevronGeometry(2.8, 1.4, 0.42);

    const frameMat = new THREE.MeshStandardMaterial({
      color: 0x161f30,
      metalness: 0.72,
      roughness: 0.34,
    });
    const amberBeaconMat = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.15,
      metalness: 0.3,
      roughness: 0.25,
    });
    const signTex = createActivitySignTexture('SPEED TRAP', '#22d3ee', '#09111f');
    const signMat = new THREE.MeshBasicMaterial({
      map: signTex,
      toneMapped: false,
    });
    const roadLineMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });

    this.disposables.push(
      postGeo,
      postFootGeo,
      postStripGeo,
      crossbarGeo,
      crossbarLightGeo,
      beaconCapGeo,
      signBoardGeo,
      roadLineGeo,
      chevronGeo,
      frameMat,
      amberBeaconMat,
      signTex,
      signMat,
      roadLineMat,
    );

    const postOffset = 7.55; // Outer curb clearance (verified obstacle-free for all 5 gates)

    for (const act of SPEED_TRAP_ACTIVITIES) {
      const group = new THREE.Group();
      const gy = evaluateWorldGroundY(act.x, act.z);
      group.position.set(act.x, gy, act.z);
      group.rotation.y = act.yaw;

      const pulseMat = new THREE.MeshStandardMaterial({
        color: 0x22d3ee,
        emissive: 0x06b6d4,
        emissiveIntensity: 1.35,
        metalness: 0.22,
        roughness: 0.2,
      });
      this.disposables.push(pulseMat);
      this.speedTrapPulseMats.set(act.id, pulseMat);

      // Left & Right decorative gantry posts seated flush on raised sidewalk curb (y = 0.095)
      for (const side of [-1, 1]) {
        const px = side * postOffset;
        const post = new THREE.Mesh(postGeo, frameMat);
        post.position.set(px, 3.045, 0);
        group.add(post);

        const foot = new THREE.Mesh(postFootGeo, frameMat);
        foot.position.set(px, 0.215, 0);
        group.add(foot);

        const strip = new THREE.Mesh(postStripGeo, pulseMat);
        strip.position.set(px - side * 0.16, 2.945, 0);
        group.add(strip);

        const cap = new THREE.Mesh(beaconCapGeo, amberBeaconMat);
        cap.position.set(px, 6.115, 0);
        group.add(cap);
      }

      // Horizontal illuminated overhead crossbar
      const crossbar = new THREE.Mesh(crossbarGeo, frameMat);
      crossbar.position.set(0, 5.645, 0);
      group.add(crossbar);

      const crossbarGlow = new THREE.Mesh(crossbarLightGeo, pulseMat);
      crossbarGlow.position.set(0, 5.435, 0);
      group.add(crossbarGlow);

      // Dual-sided SPEED TRAP illuminated overhead signage
      const signFront = new THREE.Mesh(signBoardGeo, signMat);
      signFront.position.set(0, 5.655, 0.24);
      group.add(signFront);

      const signBack = new THREE.Mesh(signBoardGeo, signMat);
      signBack.position.set(0, 5.655, -0.24);
      signBack.rotation.y = Math.PI;
      group.add(signBack);

      // Road-level laser measurement line cleanly above NS (0.03) and EW (0.04) road planes
      const lineMesh = new THREE.Mesh(roadLineGeo, roadLineMat);
      lineMesh.position.set(0, 0.068, 0);
      group.add(lineMesh);

      // Two subtle approach chevrons on approach side (+Z) pointing toward travel direction (-Z)
      for (const cz of [3.2, 6.0]) {
        const chev = new THREE.Mesh(chevronGeo, roadLineMat);
        chev.position.set(0, 0.064, cz);
        group.add(chev);
      }

      this.root.add(group);
    }
  }

  private buildDriftZoneVisuals(): void {
    const endBarGeo = new THREE.PlaneGeometry(13.0, 0.36);
    endBarGeo.rotateX(-Math.PI / 2);
    const sideDashGeo = new THREE.PlaneGeometry(0.28, 3.2);
    sideDashGeo.rotateX(-Math.PI / 2);
    const chevronGeo = createGroundChevronGeometry(3.4, 1.65, 0.45);
    const pylonBodyGeo = new THREE.BoxGeometry(0.26, 1.55, 0.26);
    const pylonCapGeo = new THREE.BoxGeometry(0.32, 0.14, 0.32);
    const pylonSignGeo = new THREE.PlaneGeometry(1.42, 0.38);

    const pylonMat = new THREE.MeshStandardMaterial({
      color: 0x1b172b,
      metalness: 0.62,
      roughness: 0.38,
    });
    const signTex = createActivitySignTexture('DRIFT ZONE', '#e879f9', '#160a24');
    const signMat = new THREE.MeshBasicMaterial({
      map: signTex,
      toneMapped: false,
    });
    const cyanAccentMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.46,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });

    this.disposables.push(
      endBarGeo,
      sideDashGeo,
      chevronGeo,
      pylonBodyGeo,
      pylonCapGeo,
      pylonSignGeo,
      pylonMat,
      signTex,
      signMat,
      cyanAccentMat,
    );

    for (const act of DRIFT_ZONE_ACTIVITIES) {
      const group = new THREE.Group();
      const gy = evaluateWorldGroundY(act.x, act.z);
      group.position.set(act.x, gy, act.z);
      group.rotation.y = act.yaw;

      const glowMat = new THREE.MeshBasicMaterial({
        color: 0xe879f9,
        transparent: true,
        opacity: 0.44,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      });
      const pylonAccentMat = new THREE.MeshStandardMaterial({
        color: 0xe879f9,
        emissive: 0xd946ef,
        emissiveIntensity: 1.15,
        metalness: 0.25,
        roughness: 0.22,
      });
      this.disposables.push(glowMat, pylonAccentMat);
      this.driftZoneGlowMats.set(act.id, glowMat);
      this.driftPylonAccentMats.set(act.id, pylonAccentMat);

      const halfLen = act.length * 0.5; // 20m
      const sideX = act.width * 0.5 - 0.35; // ±6.35m along road edge

      // Start & End transverse bars cleanly above NS (0.03) and EW (0.04) road surfaces
      for (const endZ of [-halfLen + 0.18, halfLen - 0.18]) {
        const bar = new THREE.Mesh(endBarGeo, cyanAccentMat);
        bar.position.set(0, 0.068, endZ);
        group.add(bar);
      }

      // Dashed magenta boundary indicators along both outer road edges (preserves center yellow road lines)
      for (let z = -halfLen + 2.6; z <= halfLen - 2.6; z += 5.4) {
        for (const side of [-1, 1]) {
          const dash = new THREE.Mesh(sideDashGeo, glowMat);
          dash.position.set(side * sideX, 0.064, z);
          group.add(dash);
        }
      }

      // Subtle directional drift chevrons inside the zone (alternating slight lateral offset to evoke drifting arc)
      const chevronSpots: Array<{ x: number; z: number; yaw: number }> = [
        { x: -1.8, z: 11, yaw: 0.22 },
        { x: 1.8, z: 0, yaw: -0.22 },
        { x: -1.8, z: -11, yaw: 0.22 },
      ];
      for (const cs of chevronSpots) {
        const chev = new THREE.Mesh(chevronGeo, glowMat);
        chev.position.set(cs.x, 0.064, cs.z);
        chev.rotation.y = cs.yaw;
        group.add(chev);
      }

      // Decorative low-profile DRIFT ZONE illuminated curb markers seated flush on sidewalk slab (y = 0.095)
      const pylonPositions: Array<{ x: number; z: number; faceSign: number }> = [
        { x: -7.55, z: halfLen - 0.8, faceSign: 1 },
        { x: 7.55, z: -halfLen + 0.8, faceSign: -1 },
      ];
      for (const pp of pylonPositions) {
        const body = new THREE.Mesh(pylonBodyGeo, pylonMat);
        body.position.set(pp.x, 0.87, pp.z);
        group.add(body);

        const cap = new THREE.Mesh(pylonCapGeo, pylonAccentMat);
        cap.position.set(pp.x, 1.715, pp.z);
        group.add(cap);

        const frontSign = new THREE.Mesh(pylonSignGeo, signMat);
        frontSign.position.set(pp.x, 1.335, pp.z + pp.faceSign * 0.14);
        if (pp.faceSign < 0) frontSign.rotation.y = Math.PI;
        group.add(frontSign);

        const backSign = new THREE.Mesh(pylonSignGeo, signMat);
        backSign.position.set(pp.x, 1.335, pp.z - pp.faceSign * 0.14);
        if (pp.faceSign > 0) backSign.rotation.y = Math.PI;
        group.add(backSign);
      }

      this.root.add(group);
    }
  }

  /**
   * Advances subtle neon light pulses and gate trigger flash feedback.
   * Safe to call in Title, Playing, and GameOver (do not call while Paused).
   */
  public updateVisuals(dt: number, nightFactor: number): void {
    const safeDt = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.05);
    this.animTime += safeDt;
    const night = clamp(Number.isFinite(nightFactor) ? nightFactor : 0, 0, 1);

    let idx = 0;
    for (const st of SPEED_TRAP_ACTIVITIES) {
      const state = this.speedTrapState.get(st.id);
      if (state && state.flashTimer > 0) {
        state.flashTimer = Math.max(0, state.flashTimer - safeDt);
      }
      const mat = this.speedTrapPulseMats.get(st.id);
      if (mat) {
        const pulse = 0.5 + 0.5 * Math.sin(this.animTime * 3.1 + idx * 1.1);
        const flashBoost = state && state.flashTimer > 0 ? (state.flashTimer / 0.9) * 1.6 : 0;
        mat.emissiveIntensity = 0.95 + night * 0.85 + pulse * 0.25 + flashBoost;
      }
      idx += 1;
    }

    let dIdx = 0;
    for (const dz of DRIFT_ZONE_ACTIVITIES) {
      const isActive = this.activeDrift?.activity.id === dz.id;
      const isDriftingNow = isActive && Boolean(this.activeDrift?.isDriftingNow);
      const pulse = 0.5 + 0.5 * Math.sin(this.animTime * (isActive ? 6.5 : 2.6) + dIdx * 1.3);

      const glowMat = this.driftZoneGlowMats.get(dz.id);
      if (glowMat) {
        glowMat.opacity = isDriftingNow
          ? 0.72 + pulse * 0.16
          : isActive
            ? 0.56 + pulse * 0.12
            : 0.34 + night * 0.16 + pulse * 0.08;
      }
      const pylonMat = this.driftPylonAccentMats.get(dz.id);
      if (pylonMat) {
        pylonMat.emissiveIntensity = isActive
          ? 1.55 + night * 0.65 + pulse * 0.35
          : 0.85 + night * 0.7 + pulse * 0.2;
      }
      dIdx += 1;
    }
  }

  /**
   * Steps Speed Trap swept-segment crossing detection and Drift Zone active scoring.
   * Only active player-controlled vehicles can trigger or score activities.
   */
  public stepPlayerVehicle(input: StreetActivityStepInput): StreetActivityStepOutput {
    const safeDt = clamp(Number.isFinite(input.dt) ? input.dt : 0, 0, 0.05);
    const completed: StreetActivityCompletedEvent[] = [];
    let driftZoneStarted: StreetActivityDefinition | null = null;

    // Tick Speed Trap cooldowns & re-arm checks regardless of vehicle state
    for (const st of SPEED_TRAP_ACTIVITIES) {
      const rt = this.speedTrapState.get(st.id);
      if (!rt) continue;
      if (rt.cooldownSec > 0) {
        rt.cooldownSec = Math.max(0, rt.cooldownSec - safeDt);
      }
      if (rt.needsRearm && rt.cooldownSec <= 0) {
        if (Number.isFinite(input.currX) && Number.isFinite(input.currZ)) {
          const dx = input.currX - st.x;
          const dz = input.currZ - st.z;
          const signedDist = dx * st.dirX + dz * st.dirZ;
          const dist = Math.hypot(dx, dz);
          if (signedDist < -SPEED_TRAP_REARM_EXIT_DIST || dist >= SPEED_TRAP_REARM_EXIT_DIST) {
            rt.needsRearm = false;
          }
        }
      }
    }

    // Walking / exiting vehicle must never trigger Speed Traps or score Drift Zones
    if (!input.inVehicle) {
      if (this.activeDrift) {
        this.activeDrift = null;
      }
      return { driftZoneStarted: null, completed };
    }

    // 1. Speed Trap swept-segment crossing detection
    for (const st of SPEED_TRAP_ACTIVITIES) {
      const rt = this.speedTrapState.get(st.id);
      if (!rt || rt.needsRearm || rt.cooldownSec > 0) continue;

      const crossing = detectSpeedTrapCrossing({
        activity: st,
        prevX: input.prevX,
        prevZ: input.prevZ,
        currX: input.currX,
        currZ: input.currZ,
        vx: input.vx,
        vz: input.vz,
        forwardSpeedMs: input.forwardSpeedMs,
        dt: safeDt,
      });

      if (crossing.crossed) {
        rt.needsRearm = true;
        rt.cooldownSec = SPEED_TRAP_REARM_COOLDOWN_SEC;
        rt.flashTimer = 0.9;
        completed.push({
          activity: st,
          score: Math.round(crossing.speedKmh),
        });
      }
    }

    // 2. Drift Zone activation, genuine slip scoring, anti-donut guard, and exit finalization
    if (this.activeDrift) {
      const cur = this.activeDrift;
      const stillInside = isPointInsideDriftZone(input.currX, input.currZ, cur.activity);

      if (stillInside) {
        cur.elapsedSec += safeDt;

        // Anti-donut / tight-circle spin-farming guard:
        // Legitimate drifts advance through the 40m corridor; spinning repeatedly inside an 8.5m spot stops scoring.
        const dYaw = Number.isFinite(input.heading)
          ? Math.abs(wrapAngle(input.heading - cur.lastHeading))
          : 0;
        cur.cumulativeAbsYaw += dYaw;
        if (Number.isFinite(input.heading)) {
          cur.lastHeading = input.heading;
        }

        const anchorDist = Math.hypot(input.currX - cur.anchorX, input.currZ - cur.anchorZ);
        if (anchorDist >= 9.0) {
          cur.anchorX = input.currX;
          cur.anchorZ = input.currZ;
          cur.cumulativeAbsYaw *= 0.25;
        }

        const spinOver = Math.max(0, cur.cumulativeAbsYaw - 2.6);
        const spinScale = clamp(1 - spinOver / 1.4, 0, 1);
        const timeScale = cur.elapsedSec > 16 ? 0 : 1;
        const antiSpinScale = spinScale * timeScale;

        const sample = evaluateDriftSample({
          heading: input.heading,
          vx: input.vx,
          vz: input.vz,
          dt: safeDt,
          antiSpinScale,
        });

        cur.isDriftingNow = sample.isDrifting;
        if (sample.pointsDelta > 0) {
          cur.score = Math.min(DRIFT_MAX_VALID_SCORE, cur.score + sample.pointsDelta);
        }
      } else {
        // Exited zone -> finalize exactly once and immediately clear active state
        const finalized = cur;
        this.activeDrift = null;
        completed.push({
          activity: finalized.activity,
          score: Math.round(finalized.score),
        });
      }
    } else {
      // Only one Drift Zone may be active at a time
      for (const dz of DRIFT_ZONE_ACTIVITIES) {
        if (isPointInsideDriftZone(input.currX, input.currZ, dz)) {
          this.activeDrift = {
            activity: dz,
            score: 0,
            elapsedSec: 0,
            isDriftingNow: false,
            lastHeading: Number.isFinite(input.heading) ? input.heading : 0,
            anchorX: input.currX,
            anchorZ: input.currZ,
            cumulativeAbsYaw: 0,
          };
          driftZoneStarted = dz;
          break;
        }
      }
    }

    return { driftZoneStarted, completed };
  }

  /**
   * Safely aborts any in-progress activity with zero reward (used on vehicle exit,
   * vehicle switch, mission restart, title screen return, busted/wasted, or New Game).
   */
  public cancelActiveActivities(resetGateRearm = false): void {
    this.activeDrift = null;
    if (resetGateRearm) {
      for (const rt of this.speedTrapState.values()) {
        rt.cooldownSec = 0;
        rt.needsRearm = false;
        rt.flashTimer = 0;
      }
    }
  }

  public getActiveDriftZoneId(): string | null {
    return this.activeDrift ? this.activeDrift.activity.id : null;
  }

  public getActiveHudSnapshot(
    records: Record<string, StreetActivityRecord>,
  ): ActiveStreetActivityHud | null {
    if (!this.activeDrift) return null;
    const act = this.activeDrift.activity;
    const currentScore = Math.round(this.activeDrift.score);
    const currentMedal = evaluateActivityMedal(act, currentScore);
    const rec = records[act.id];
    const next = getNextMedalTarget(act, currentScore);

    return {
      activityId: act.id,
      name: act.name,
      type: act.type,
      district: act.district,
      currentScore,
      currentMedal,
      bestScore: rec ? rec.bestScore : 0,
      bestMedal: rec ? rec.bestMedal : 'none',
      nextThreshold: next.threshold,
      nextMedalLabel: next.label,
      isDriftingNow: this.activeDrift.isDriftingNow,
    };
  }

  public dispose(): void {
    this.activeDrift = null;
    for (const d of this.disposables) {
      d.dispose();
    }
    this.disposables.length = 0;
  }
}
