import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export type CoastalSceneMode = 'preview' | 'playable';

export type DrivingInputState = {
  throttle: boolean;
  brake: boolean;
  left: boolean;
  right: boolean;
  handbrake: boolean;
};

export type DrivingTelemetry = {
  speedKmh: number;
  distanceM: number;
  steeringNorm: number;
  isBraking: boolean;
  isSoftwareGl: boolean;
};

export type CoastalSceneOptions = {
  canvas: HTMLCanvasElement;
  mode: CoastalSceneMode;
  accentHex?: string;
  onTelemetry?: (telemetry: DrivingTelemetry) => void;
  onWebGlError?: (message: string) => void;
};

export type CoastalSceneController = {
  setInput: (partial: Partial<DrivingInputState>) => void;
  resetVehicle: () => void;
  getTelemetry: () => DrivingTelemetry;
  dispose: () => void;
};

type SportsCarRig = {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  frontWheelPivots: THREE.Group[];
  wheelMeshes: THREE.Object3D[];
  tailLightMaterial: THREE.MeshStandardMaterial;
};

const ROAD_WIDTH = 14;
const ROAD_HALF_DRIVE_LIMIT = 5.85;
const SEGMENT_LENGTH = 26;
const SEGMENT_COUNT = 16;
const LOOP_SPAN = SEGMENT_LENGTH * SEGMENT_COUNT;

const MAX_FORWARD_SPEED = 39.44; // ~142 km/h
const MAX_REVERSE_SPEED = 10.0; // ~36 km/h

function detectSoftwareGl(renderer: THREE.WebGLRenderer): boolean {
  try {
    const gl = renderer.getContext();
    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererString = String(
      debugInfo
        ? gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL)
        : gl.getParameter(gl.RENDERER)
    );
    return /SwiftShader|llvmpipe|Software|Mesa OffScreen/i.test(rendererString);
  } catch {
    return false;
  }
}

function createSkyBackdropTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const gradient = ctx.createLinearGradient(0, 0, 0, canvas.height);
    gradient.addColorStop(0.0, '#12365d');
    gradient.addColorStop(0.32, '#2d6ea3');
    gradient.addColorStop(0.58, '#7ab0cc');
    gradient.addColorStop(0.76, '#f2b885');
    gradient.addColorStop(0.88, '#f6cda2');
    gradient.addColorStop(1.0, '#e3be9c');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function createRoadAsphaltTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Base warm-charcoal coastal asphalt
    ctx.fillStyle = '#2b303a';
    ctx.fillRect(0, 0, 512, 512);

    // Subtle aggregate grain (deterministic pattern)
    for (let i = 0; i < 2400; i += 1) {
      const x = (i * 73) % 512;
      const y = (i * 197 + Math.floor(i / 7) * 13) % 512;
      const shade = i % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.08)';
      ctx.fillStyle = shade;
      ctx.fillRect(x, y, 2, 2);
    }

    // Subtle tire wear tracks in the 4 lanes
    ctx.fillStyle = 'rgba(14, 18, 24, 0.22)';
    const trackXs = [72, 174, 338, 440];
    for (const tx of trackXs) {
      ctx.fillRect(tx - 16, 0, 32, 512);
    }

    // Solid white shoulder lines
    ctx.fillStyle = '#e7edf5';
    ctx.fillRect(18, 0, 7, 512);
    ctx.fillRect(487, 0, 7, 512);

    // Double yellow center line
    ctx.fillStyle = '#f5b83d';
    ctx.fillRect(248, 0, 6, 512);
    ctx.fillRect(258, 0, 6, 512);

    // Dashed white lane dividers
    ctx.fillStyle = '#e2e8f0';
    for (let y = 18; y < 512; y += 128) {
      ctx.fillRect(132, y, 6, 66);
      ctx.fillRect(374, y, 6, 66);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(1, 2);
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

function createOceanTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 256, 0);
    grad.addColorStop(0, '#29b6c7');
    grad.addColorStop(0.28, '#1795b4');
    grad.addColorStop(0.7, '#0f6f99');
    grad.addColorStop(1, '#0c527a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);

    // Subtle sunlit wave crests
    ctx.fillStyle = 'rgba(255, 246, 224, 0.14)';
    for (let row = 0; row < 28; row += 1) {
      const y = (row * 19) % 256;
      const x = (row * 53) % 210;
      ctx.fillRect(x, y, 36 + (row % 3) * 14, 2);
    }
    // Shoreline foam band along left edge
    ctx.fillStyle = 'rgba(241, 250, 255, 0.45)';
    ctx.fillRect(0, 0, 10, 256);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(1, 22);
  texture.needsUpdate = true;
  return texture;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(64, 128, 12, 64, 128, 64);
    grad.addColorStop(0, 'rgba(6, 10, 18, 0.68)');
    grad.addColorStop(0.65, 'rgba(6, 10, 18, 0.34)');
    grad.addColorStop(1, 'rgba(6, 10, 18, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 256);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

function buildVeloceGtCar(accentHex: string): SportsCarRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const paintMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color(accentHex),
    metalness: 0.62,
    roughness: 0.24,
  });
  const stripeMaterial = new THREE.MeshStandardMaterial({
    color: 0xf8f3e8,
    metalness: 0.2,
    roughness: 0.35,
  });
  const trimMaterial = new THREE.MeshStandardMaterial({
    color: 0x161b24,
    metalness: 0.35,
    roughness: 0.6,
  });
  const glassMaterial = new THREE.MeshStandardMaterial({
    color: 0x111a26,
    metalness: 0.85,
    roughness: 0.08,
  });
  const headlightMaterial = new THREE.MeshStandardMaterial({
    color: 0xfff8e6,
    emissive: 0xffe8b5,
    emissiveIntensity: 1.5,
    roughness: 0.15,
  });
  const tailLightMaterial = new THREE.MeshStandardMaterial({
    color: 0xff2c2c,
    emissive: 0xd91818,
    emissiveIntensity: 1.1,
    roughness: 0.2,
  });
  const tireMaterial = new THREE.MeshStandardMaterial({
    color: 0x14171c,
    roughness: 0.85,
    metalness: 0.08,
  });
  const rimMaterial = new THREE.MeshStandardMaterial({
    color: 0xd6dde8,
    metalness: 0.82,
    roughness: 0.22,
  });

  // Main sculpted lower chassis (car faces -Z so driving forward moves along -Z)
  const lowerBody = new THREE.Mesh(
    new THREE.BoxGeometry(1.94, 0.52, 4.34),
    paintMaterial
  );
  lowerBody.position.set(0, 0.54, 0);
  lowerBody.castShadow = true;
  lowerBody.receiveShadow = true;
  bodyGroup.add(lowerBody);

  // Sloped front nose hood
  const frontHood = new THREE.Mesh(
    new THREE.BoxGeometry(1.82, 0.22, 1.48),
    paintMaterial
  );
  frontHood.position.set(0, 0.82, -1.24);
  frontHood.rotation.x = 0.08;
  frontHood.castShadow = true;
  bodyGroup.add(frontHood);

  // Rear deck & engine cover
  const rearDeck = new THREE.Mesh(
    new THREE.BoxGeometry(1.86, 0.24, 1.24),
    paintMaterial
  );
  rearDeck.position.set(0, 0.84, 1.38);
  rearDeck.rotation.x = -0.04;
  rearDeck.castShadow = true;
  bodyGroup.add(rearDeck);

  // Twin coastal racing stripes along hood & roof
  const stripePositions = [-0.22, 0.22];
  for (const sx of stripePositions) {
    const hoodStripe = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.02, 1.44),
      stripeMaterial
    );
    hoodStripe.position.set(sx, 0.94, -1.24);
    hoodStripe.rotation.x = 0.08;
    bodyGroup.add(hoodStripe);

    const roofStripe = new THREE.Mesh(
      new THREE.BoxGeometry(0.13, 0.02, 1.28),
      stripeMaterial
    );
    roofStripe.position.set(sx, 1.282, 0.08);
    bodyGroup.add(roofStripe);
  }

  // Cabin greenhouse
  const cabin = new THREE.Mesh(
    new THREE.BoxGeometry(1.56, 0.46, 1.84),
    glassMaterial
  );
  cabin.position.set(0, 1.02, 0.08);
  cabin.castShadow = true;
  bodyGroup.add(cabin);

  // Roof cap
  const roofCap = new THREE.Mesh(
    new THREE.BoxGeometry(1.48, 0.08, 1.36),
    paintMaterial
  );
  roofCap.position.set(0, 1.23, 0.08);
  roofCap.castShadow = true;
  bodyGroup.add(roofCap);

  // Front splitter, side skirts, rear diffuser
  const splitter = new THREE.Mesh(
    new THREE.BoxGeometry(1.98, 0.1, 0.42),
    trimMaterial
  );
  splitter.position.set(0, 0.26, -2.06);
  bodyGroup.add(splitter);

  const diffuser = new THREE.Mesh(
    new THREE.BoxGeometry(1.88, 0.16, 0.3),
    trimMaterial
  );
  diffuser.position.set(0, 0.28, 2.08);
  bodyGroup.add(diffuser);

  const sideSkirtGeo = new THREE.BoxGeometry(0.12, 0.12, 2.5);
  for (const side of [-1, 1]) {
    const skirt = new THREE.Mesh(sideSkirtGeo, trimMaterial);
    skirt.position.set(side * 0.96, 0.28, 0);
    bodyGroup.add(skirt);

    // Side mirror
    const mirror = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 0.1, 0.14),
      paintMaterial
    );
    mirror.position.set(side * 0.92, 0.94, -0.52);
    bodyGroup.add(mirror);
  }

  // Low GT rear spoiler + twin struts
  const wing = new THREE.Mesh(
    new THREE.BoxGeometry(1.88, 0.07, 0.34),
    trimMaterial
  );
  wing.position.set(0, 1.13, 1.98);
  wing.rotation.x = 0.1;
  wing.castShadow = true;
  bodyGroup.add(wing);

  const strutGeo = new THREE.BoxGeometry(0.07, 0.24, 0.16);
  for (const sx of [-0.56, 0.56]) {
    const strut = new THREE.Mesh(strutGeo, trimMaterial);
    strut.position.set(sx, 1.0, 1.96);
    bodyGroup.add(strut);
  }

  // Headlights & full-width taillight bar
  const headlightGeo = new THREE.BoxGeometry(0.42, 0.11, 0.1);
  for (const hx of [-0.64, 0.64]) {
    const lamp = new THREE.Mesh(headlightGeo, headlightMaterial);
    lamp.position.set(hx, 0.66, -2.16);
    bodyGroup.add(lamp);
  }

  const tailBar = new THREE.Mesh(
    new THREE.BoxGeometry(1.66, 0.11, 0.08),
    tailLightMaterial
  );
  tailBar.position.set(0, 0.72, 2.16);
  bodyGroup.add(tailBar);

  // Soft contact shadow directly underneath
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(2.5, 4.9),
    new THREE.MeshBasicMaterial({
      map: createContactShadowTexture(),
      transparent: true,
      depthWrite: false,
    })
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.025;
  root.add(shadowPlane);

  // Four wheels
  const wheelGeo = new THREE.CylinderGeometry(0.35, 0.35, 0.28, 20);
  wheelGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.295, 12);
  rimGeo.rotateZ(Math.PI / 2);
  const spokeGeo = new THREE.BoxGeometry(0.305, 0.36, 0.055);

  const wheelCoords: Array<{ x: number; z: number; isFront: boolean }> = [
    { x: -0.94, z: -1.36, isFront: true },
    { x: 0.94, z: -1.36, isFront: true },
    { x: -0.94, z: 1.32, isFront: false },
    { x: 0.94, z: 1.32, isFront: false },
  ];

  const frontWheelPivots: THREE.Group[] = [];
  const wheelMeshes: THREE.Object3D[] = [];

  for (const coord of wheelCoords) {
    const pivot = new THREE.Group();
    pivot.position.set(coord.x, 0.35, coord.z);
    root.add(pivot);

    const spinGroup = new THREE.Group();
    pivot.add(spinGroup);

    const tire = new THREE.Mesh(wheelGeo, tireMaterial);
    tire.castShadow = true;
    spinGroup.add(tire);

    const rim = new THREE.Mesh(rimGeo, rimMaterial);
    spinGroup.add(rim);

    const spokeA = new THREE.Mesh(spokeGeo, trimMaterial);
    spinGroup.add(spokeA);

    const spokeB = new THREE.Mesh(spokeGeo, trimMaterial);
    spokeB.rotation.x = Math.PI / 2;
    spinGroup.add(spokeB);

    if (coord.isFront) {
      frontWheelPivots.push(pivot);
    }
    wheelMeshes.push(spinGroup);
  }

  return {
    root,
    bodyGroup,
    frontWheelPivots,
    wheelMeshes,
    tailLightMaterial,
  };
}

function createPalmTree(
  trunkMat: THREE.Material,
  frondMat: THREE.Material,
  leanSign: number,
  heightScale: number
): THREE.Group {
  const palm = new THREE.Group();

  // 4-segment gently curving trunk anchored at y = 0
  const segCount = 4;
  const segHeight = 1.65 * heightScale;
  let cursorY = 0;
  let cursorX = 0;

  for (let i = 0; i < segCount; i += 1) {
    const rBottom = 0.22 - i * 0.03;
    const rTop = 0.19 - i * 0.03;
    const seg = new THREE.Mesh(
      new THREE.CylinderGeometry(rTop, rBottom, segHeight, 7),
      trunkMat
    );
    const tilt = leanSign * (0.04 + i * 0.045);
    seg.position.set(cursorX + Math.sin(tilt) * (segHeight * 0.5), cursorY + segHeight * 0.5, 0);
    seg.rotation.z = -tilt;
    seg.castShadow = true;
    palm.add(seg);

    cursorX += Math.sin(tilt) * segHeight * 0.92;
    cursorY += Math.cos(tilt) * segHeight * 0.94;
  }

  // Crown of 7 radiating palm fronds
  const crown = new THREE.Group();
  crown.position.set(cursorX, cursorY, 0);
  palm.add(crown);

  const frondGeo = new THREE.ConeGeometry(0.52, 3.2 * heightScale, 5);
  frondGeo.scale(1, 1, 0.14);
  frondGeo.translate(0, 1.48 * heightScale, 0);

  for (let f = 0; f < 8; f += 1) {
    const frondPivot = new THREE.Group();
    frondPivot.rotation.y = (f / 8) * Math.PI * 2;
    const frond = new THREE.Mesh(frondGeo, frondMat);
    frond.rotation.z = 1.62 + (f % 2) * 0.22;
    frondPivot.add(frond);
    crown.add(frondPivot);
  }

  return palm;
}

export function createCoastalScene(
  options: CoastalSceneOptions
): CoastalSceneController {
  const { canvas, mode, accentHex = '#dc2626', onTelemetry, onWebGlError } =
    options;

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'WebGL initialization failed.';
    onWebGlError?.(message);
    return {
      setInput: () => undefined,
      resetVehicle: () => undefined,
      getTelemetry: () => ({
        speedKmh: 0,
        distanceM: 0,
        steeringNorm: 0,
        isBraking: false,
        isSoftwareGl: true,
      }),
      dispose: () => undefined,
    };
  }

  const isSoftwareGl = detectSoftwareGl(renderer);
  const reducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const skyTexture = createSkyBackdropTexture();
  scene.background = skyTexture;
  scene.fog = new THREE.FogExp2(0xebbca0, 0.0044);

  // Subtle metallic/glass environment reflections via RoomEnvironment
  const pmrem = new THREE.PMREMGenerator(renderer);
  const roomEnv = new RoomEnvironment();
  const envTarget = pmrem.fromScene(roomEnv, 0.04);
  scene.environment = envTarget.texture;
  scene.environmentIntensity = 0.65;
  roomEnv.dispose();
  pmrem.dispose();

  const camera = new THREE.PerspectiveCamera(
    mode === 'preview' ? 46 : 56,
    16 / 9,
    0.2,
    460
  );

  // Golden-hour coastal lighting rig
  const hemiLight = new THREE.HemisphereLight(0xa3d8ff, 0xd8a675, 0.92);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xffe0b2, 2.25);
  sunLight.position.set(42, 34, -28);
  sunLight.castShadow = !isSoftwareGl;
  sunLight.shadow.mapSize.set(1024, 1024);
  sunLight.shadow.camera.near = 5;
  sunLight.shadow.camera.far = 140;
  const shadowExtent = 34;
  sunLight.shadow.camera.left = -shadowExtent;
  sunLight.shadow.camera.right = shadowExtent;
  sunLight.shadow.camera.top = shadowExtent;
  sunLight.shadow.camera.bottom = -shadowExtent;
  sunLight.shadow.bias = -0.0005;
  scene.add(sunLight);
  scene.add(sunLight.target);

  const oceanRimLight = new THREE.DirectionalLight(0x4fd1f2, 0.45);
  oceanRimLight.position.set(-28, 12, 18);
  scene.add(oceanRimLight);

  // Warm sun disc low over the ocean horizon
  const sunDisc = new THREE.Mesh(
    new THREE.CircleGeometry(15, 24),
    new THREE.MeshBasicMaterial({
      color: 0xffe8c2,
      fog: false,
      transparent: true,
      opacity: 0.9,
    })
  );
  scene.add(sunDisc);

  // Ocean & beach follow the vehicle's Z so the horizon never ends
  const oceanTexture = createOceanTexture();
  const oceanMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(340, LOOP_SPAN * 1.45),
    new THREE.MeshStandardMaterial({
      map: oceanTexture,
      roughness: 0.24,
      metalness: 0.28,
    })
  );
  oceanMesh.rotation.x = -Math.PI / 2;
  oceanMesh.position.set(186, -0.45, 0);
  scene.add(oceanMesh);

  const beachMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(26, LOOP_SPAN * 1.45),
    new THREE.MeshStandardMaterial({
      color: 0xe6c89c,
      roughness: 0.92,
      metalness: 0.0,
    })
  );
  beachMesh.rotation.x = -Math.PI / 2;
  beachMesh.position.set(20.5, -0.18, 0);
  beachMesh.receiveShadow = true;
  scene.add(beachMesh);

  const inlandGround = new THREE.Mesh(
    new THREE.PlaneGeometry(140, LOOP_SPAN * 1.45),
    new THREE.MeshStandardMaterial({
      color: 0xcab394,
      roughness: 0.95,
      metalness: 0.0,
    })
  );
  inlandGround.rotation.x = -Math.PI / 2;
  inlandGround.position.set(-79, -0.12, 0);
  inlandGround.receiveShadow = true;
  scene.add(inlandGround);

  // Shared materials for recyclable coastal road segments
  const asphaltTexture = createRoadAsphaltTexture();
  const roadMat = new THREE.MeshStandardMaterial({
    map: asphaltTexture,
    roughness: 0.84,
    metalness: 0.06,
  });
  const curbMat = new THREE.MeshStandardMaterial({
    color: 0xd8dde5,
    roughness: 0.82,
  });
  const seawallMat = new THREE.MeshStandardMaterial({
    color: 0xebe3d5,
    roughness: 0.86,
  });
  const trunkMat = new THREE.MeshStandardMaterial({
    color: 0x7c5b41,
    roughness: 0.92,
  });
  const frondMat = new THREE.MeshStandardMaterial({
    color: 0x2f7d4c,
    roughness: 0.72,
    side: THREE.DoubleSide,
  });
  const poleMat = new THREE.MeshStandardMaterial({
    color: 0x3b4859,
    metalness: 0.55,
    roughness: 0.4,
  });
  const lampGlowMat = new THREE.MeshStandardMaterial({
    color: 0xffefd2,
    emissive: 0xffd089,
    emissiveIntensity: 1.15,
  });
  const archAccentMat = new THREE.MeshStandardMaterial({
    color: 0x0f766e,
    roughness: 0.42,
    metalness: 0.25,
  });
  const resortColors = [0xf4e3cf, 0xf2d1be, 0xd8ebe9, 0xede2d4];
  const resortMats = resortColors.map(
    (hex) =>
      new THREE.MeshStandardMaterial({
        color: hex,
        roughness: 0.85,
      })
  );

  const roadGeo = new THREE.PlaneGeometry(ROAD_WIDTH, SEGMENT_LENGTH);
  roadGeo.rotateX(-Math.PI / 2);
  const sidewalkGeo = new THREE.BoxGeometry(2.6, 0.26, SEGMENT_LENGTH);
  const seawallGeo = new THREE.BoxGeometry(0.65, 0.78, SEGMENT_LENGTH);
  const poleGeo = new THREE.CylinderGeometry(0.08, 0.11, 5.4, 6);
  const armGeo = new THREE.BoxGeometry(1.5, 0.09, 0.09);
  const lampGeo = new THREE.BoxGeometry(0.45, 0.12, 0.24);

  const segments: THREE.Group[] = [];
  for (let i = 0; i < SEGMENT_COUNT; i += 1) {
    const seg = new THREE.Group();
    const zPos = -i * SEGMENT_LENGTH + SEGMENT_LENGTH * 3;
    seg.position.set(0, 0, zPos);

    const road = new THREE.Mesh(roadGeo, roadMat);
    road.receiveShadow = true;
    seg.add(road);

    // Left & right raised curbs/promenade
    const leftWalk = new THREE.Mesh(sidewalkGeo, curbMat);
    leftWalk.position.set(-ROAD_WIDTH / 2 - 1.3, 0.12, 0);
    leftWalk.receiveShadow = true;
    seg.add(leftWalk);

    const rightWalk = new THREE.Mesh(sidewalkGeo, curbMat);
    rightWalk.position.set(ROAD_WIDTH / 2 + 1.3, 0.12, 0);
    rightWalk.receiveShadow = true;
    seg.add(rightWalk);

    // Low oceanfront seawall along beach promenade
    const seawall = new THREE.Mesh(seawallGeo, seawallMat);
    seawall.position.set(ROAD_WIDTH / 2 + 2.85, 0.36, 0);
    seawall.castShadow = true;
    seawall.receiveShadow = true;
    seg.add(seawall);

    // Palm trees flanking both sides (grounded at y = 0)
    const oceanPalm = createPalmTree(
      trunkMat,
      frondMat,
      1,
      0.92 + (i % 3) * 0.12
    );
    oceanPalm.position.set(ROAD_WIDTH / 2 + 4.4, 0, -4 + (i % 2) * 8);
    seg.add(oceanPalm);

    const inlandPalm = createPalmTree(
      trunkMat,
      frondMat,
      -1,
      0.96 + ((i + 1) % 3) * 0.1
    );
    inlandPalm.position.set(-ROAD_WIDTH / 2 - 3.6, 0, 5 - (i % 2) * 9);
    seg.add(inlandPalm);

    // Coastal streetlamp on alternating segments
    if (i % 2 === 0) {
      const pole = new THREE.Mesh(poleGeo, poleMat);
      pole.position.set(-ROAD_WIDTH / 2 - 0.75, 2.7, 0);
      seg.add(pole);

      const arm = new THREE.Mesh(armGeo, poleMat);
      arm.position.set(-ROAD_WIDTH / 2 + 0.0, 5.28, 0);
      seg.add(arm);

      const lamp = new THREE.Mesh(lampGeo, lampGlowMat);
      lamp.position.set(-ROAD_WIDTH / 2 + 0.65, 5.2, 0);
      seg.add(lamp);
    }

    // Pastel coastal promenade buildings set back on the inland side
    const buildingHeight = 6.5 + (i % 4) * 3.4;
    const buildingWidth = 8.5 + (i % 3) * 2.5;
    const buildingDepth = 15 + (i % 2) * 4;
    const building = new THREE.Mesh(
      new THREE.BoxGeometry(buildingWidth, buildingHeight, buildingDepth),
      resortMats[i % resortMats.length]!
    );
    building.position.set(
      -ROAD_WIDTH / 2 - 11.5 - buildingWidth * 0.5,
      buildingHeight * 0.5 - 0.1,
      0
    );
    building.castShadow = false;
    building.receiveShadow = true;
    seg.add(building);

    // Minimal clean coastal timing gantry every 6 segments for speed sensation
    if (i % 6 === 2) {
      const pillarGeo = new THREE.BoxGeometry(0.45, 5.8, 0.45);
      const leftPillar = new THREE.Mesh(pillarGeo, poleMat);
      leftPillar.position.set(-ROAD_WIDTH / 2 - 0.55, 2.9, 0);
      seg.add(leftPillar);

      const rightPillar = new THREE.Mesh(pillarGeo, poleMat);
      rightPillar.position.set(ROAD_WIDTH / 2 + 0.55, 2.9, 0);
      seg.add(rightPillar);

      const crossbar = new THREE.Mesh(
        new THREE.BoxGeometry(ROAD_WIDTH + 1.8, 0.72, 0.55),
        archAccentMat
      );
      crossbar.position.set(0, 5.45, 0);
      seg.add(crossbar);
    }

    scene.add(seg);
    segments.push(seg);
  }

  // Sports car
  const carRig = buildVeloceGtCar(accentHex);
  carRig.root.position.set(mode === 'preview' ? 2.4 : 2.5, 0, 0);
  scene.add(carRig.root);

  // Runtime state
  const input: DrivingInputState = {
    throttle: false,
    brake: false,
    left: false,
    right: false,
    handbrake: false,
  };

  let speed = mode === 'preview' ? 22.0 : 0; // m/s forward along -Z
  let steerAngle = 0; // radians
  let headingYaw = 0; // radians
  let distanceM = 0;
  let elapsed = 0;

  const camPos = new THREE.Vector3(
    carRig.root.position.x + (mode === 'preview' ? 4.8 : 0),
    mode === 'preview' ? 2.6 : 3.2,
    carRig.root.position.z + (mode === 'preview' ? 6.6 : 7.8)
  );
  const camTarget = new THREE.Vector3(
    carRig.root.position.x,
    1.1,
    carRig.root.position.z - 5
  );

  function getTelemetry(): DrivingTelemetry {
    return {
      speedKmh: Math.round(Math.abs(speed) * 3.6),
      distanceM: Math.round(distanceM),
      steeringNorm: steerAngle / 0.42,
      isBraking: input.brake || input.handbrake,
      isSoftwareGl,
    };
  }

  function resetVehicle(): void {
    carRig.root.position.set(2.5, 0, 0);
    carRig.root.rotation.set(0, 0, 0);
    carRig.bodyGroup.rotation.set(0, 0, 0);
    speed = 0;
    steerAngle = 0;
    headingYaw = 0;
    distanceM = 0;
    camPos.set(2.5, 3.2, 7.8);
    camTarget.set(2.5, 1.1, -6);

    for (let i = 0; i < segments.length; i += 1) {
      segments[i]!.position.z = -i * SEGMENT_LENGTH + SEGMENT_LENGTH * 3;
    }
    onTelemetry?.(getTelemetry());
  }

  // Sizing helper
  function updateRendererSize(): void {
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(1, Math.floor(rect.width || window.innerWidth));
    const height = Math.max(1, Math.floor(rect.height || window.innerHeight));
    const maxDpr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(maxDpr);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  updateRendererSize();
  const resizeObserver = new ResizeObserver(() => {
    updateRendererSize();
  });
  resizeObserver.observe(canvas);

  // Animation loop with software GL pacing
  let disposed = false;
  let contextLost = false;
  let rafId = 0;
  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  let lastTime = performance.now();
  let lastTelemetryPush = 0;

  function scheduleNext(fn: () => void): void {
    if (disposed || contextLost) return;
    if (isSoftwareGl) {
      rafId = requestAnimationFrame(() => {
        if (disposed || contextLost) return;
        timeoutId = setTimeout(fn, 16);
      });
    } else {
      rafId = requestAnimationFrame(fn);
    }
  }

  const handleContextLost = (event: Event): void => {
    event.preventDefault();
    contextLost = true;
    onWebGlError?.('WebGL context was interrupted. Waiting to restore.');
  };

  const handleContextRestored = (): void => {
    contextLost = false;
    lastTime = performance.now();
    scheduleNext(tick);
  };

  canvas.addEventListener('webglcontextlost', handleContextLost, false);
  canvas.addEventListener('webglcontextrestored', handleContextRestored, false);

  function recycleRoadSegments(carZ: number): void {
    const behindCutoff = carZ + SEGMENT_LENGTH * 4.5;
    const aheadCutoff = carZ - LOOP_SPAN + SEGMENT_LENGTH * 4.5;

    for (const seg of segments) {
      if (seg.position.z > behindCutoff) {
        seg.position.z -= LOOP_SPAN;
      } else if (seg.position.z < aheadCutoff) {
        seg.position.z += LOOP_SPAN;
      }
    }
  }

  function stepPreview(dt: number): void {
    const cruiseSpeed = reducedMotion ? 8.0 : 21.5;
    speed = THREE.MathUtils.damp(speed, cruiseSpeed, 4, dt);
    carRig.root.position.z -= speed * dt;
    const laneSway = reducedMotion ? 0 : Math.sin(elapsed * 0.42) * 0.55;
    carRig.root.position.x = 2.4 + laneSway;
    carRig.root.rotation.y = reducedMotion
      ? 0
      : -Math.cos(elapsed * 0.42) * 0.035;

    const wheelDelta = (speed * dt) / 0.35;
    for (const wheel of carRig.wheelMeshes) {
      wheel.rotation.x -= wheelDelta;
    }

    // Hero three-quarter coastal camera framing car cleanly in upper/right showcase area
    const orbit = reducedMotion ? 0.52 : 0.56 + Math.sin(elapsed * 0.25) * 0.14;
    const desiredCamX = carRig.root.position.x - Math.sin(orbit) * 6.4;
    const desiredCamY = 2.45 + (reducedMotion ? 0 : Math.sin(elapsed * 0.35) * 0.14);
    const desiredCamZ = carRig.root.position.z + Math.cos(orbit) * 7.6;
    camPos.set(desiredCamX, desiredCamY, desiredCamZ);
    camTarget.set(carRig.root.position.x - 1.35, 0.55, carRig.root.position.z - 2.4);
  }

  function stepPlayable(dt: number): void {
    const accelRate = 18.5;
    const brakeRate = 28.0;
    const dragRate = 5.4;

    if (input.throttle) {
      speed += accelRate * dt;
    } else if (input.brake) {
      if (speed > 0.6) {
        speed -= brakeRate * dt;
      } else {
        speed -= 12.0 * dt;
      }
    } else {
      // Natural coasting drag
      if (Math.abs(speed) < 0.25) {
        speed = 0;
      } else {
        speed -= Math.sign(speed) * dragRate * dt;
      }
    }

    if (input.handbrake) {
      speed -= Math.sign(speed) * 34.0 * dt;
      if (Math.abs(speed) < 0.4) speed = 0;
    }

    speed = THREE.MathUtils.clamp(speed, -MAX_REVERSE_SPEED, MAX_FORWARD_SPEED);

    const steerInput = (input.left ? 1 : 0) - (input.right ? 1 : 0);
    const speedRatio = Math.min(1, Math.abs(speed) / MAX_FORWARD_SPEED);
    const maxSteer = THREE.MathUtils.lerp(0.42, 0.23, speedRatio);
    steerAngle = THREE.MathUtils.damp(steerAngle, steerInput * maxSteer, 11, dt);

    // Steering applies yaw proportional to movement
    const moveFactor = Math.min(1, Math.abs(speed) / 4.0);
    const directionSign = speed >= 0 ? 1 : -1;
    headingYaw += steerAngle * moveFactor * directionSign * 2.15 * dt;
    // Gentle self-centering bias along road corridor when hands are off wheel
    if (steerInput === 0) {
      headingYaw = THREE.MathUtils.damp(headingYaw, 0, 2.4, dt);
    }
    headingYaw = THREE.MathUtils.clamp(headingYaw, -0.58, 0.58);

    const vx = -Math.sin(headingYaw) * speed;
    const vz = -Math.cos(headingYaw) * speed;
    carRig.root.position.x += vx * dt;
    carRig.root.position.z += vz * dt;

    // Keep vehicle cleanly on the coastal boulevard
    if (carRig.root.position.x > ROAD_HALF_DRIVE_LIMIT) {
      carRig.root.position.x = ROAD_HALF_DRIVE_LIMIT;
      headingYaw = Math.max(0, headingYaw * 0.4);
      speed *= 0.94;
    } else if (carRig.root.position.x < -ROAD_HALF_DRIVE_LIMIT) {
      carRig.root.position.x = -ROAD_HALF_DRIVE_LIMIT;
      headingYaw = Math.min(0, headingYaw * 0.4);
      speed *= 0.94;
    }

    distanceM += Math.max(0, -vz * dt);

    carRig.root.rotation.y = headingYaw;

    // Subtle suspension pitch & roll for tactile driving feel
    const targetRoll = -steerAngle * speedRatio * 0.18;
    const targetPitch = input.throttle ? -0.025 : input.brake ? 0.042 : 0;
    carRig.bodyGroup.rotation.z = THREE.MathUtils.damp(
      carRig.bodyGroup.rotation.z,
      targetRoll,
      10,
      dt
    );
    carRig.bodyGroup.rotation.x = THREE.MathUtils.damp(
      carRig.bodyGroup.rotation.x,
      targetPitch,
      10,
      dt
    );

    // Brake light glow response
    const braking = input.brake || input.handbrake;
    carRig.tailLightMaterial.emissiveIntensity = braking ? 2.8 : 1.05;

    // Wheel steering & spin
    for (const pivot of carRig.frontWheelPivots) {
      pivot.rotation.y = steerAngle;
    }
    const wheelDelta = (speed * dt) / 0.35;
    for (const wheel of carRig.wheelMeshes) {
      wheel.rotation.x -= wheelDelta;
    }

    // Smooth damped third-person chase camera
    const chaseDist = 7.4 + speedRatio * 1.45;
    const chaseHeight = 2.95 + speedRatio * 0.32;
    const desiredCamX =
      carRig.root.position.x + Math.sin(headingYaw) * chaseDist * 0.72;
    const desiredCamY = chaseHeight;
    const desiredCamZ =
      carRig.root.position.z + Math.cos(headingYaw) * chaseDist;

    camPos.x = THREE.MathUtils.damp(camPos.x, desiredCamX, 8, dt);
    camPos.y = THREE.MathUtils.damp(camPos.y, desiredCamY, 8, dt);
    camPos.z = THREE.MathUtils.damp(camPos.z, desiredCamZ, 12, dt);

    const lookAheadX = carRig.root.position.x - Math.sin(headingYaw) * 9.5;
    const lookAheadZ = carRig.root.position.z - Math.cos(headingYaw) * 10.5;
    camTarget.x = THREE.MathUtils.damp(camTarget.x, lookAheadX, 10, dt);
    camTarget.y = 1.15;
    camTarget.z = THREE.MathUtils.damp(camTarget.z, lookAheadZ, 12, dt);
  }

  function tick(): void {
    if (disposed || contextLost) return;
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;
    elapsed += dt;

    if (mode === 'preview') {
      stepPreview(dt);
    } else {
      stepPlayable(dt);
    }

    const carZ = carRig.root.position.z;
    recycleRoadSegments(carZ);

    // Keep continuous horizon geometry & sun shadow camera anchored near car
    oceanMesh.position.z = carZ - 80;
    beachMesh.position.z = carZ - 80;
    inlandGround.position.z = carZ - 80;
    oceanTexture.offset.y = -elapsed * 0.045;

    sunDisc.position.set(82, 42, carZ - 320);
    sunDisc.lookAt(camera.position);

    sunLight.position.set(carRig.root.position.x + 38, 34, carZ - 26);
    sunLight.target.position.set(carRig.root.position.x, 0, carZ - 8);
    sunLight.target.updateMatrixWorld();

    camera.position.copy(camPos);
    camera.lookAt(camTarget);

    renderer.render(scene, camera);

    if (onTelemetry && now - lastTelemetryPush >= 65) {
      lastTelemetryPush = now;
      onTelemetry(getTelemetry());
    }

    scheduleNext(tick);
  }

  // Render first frame immediately so splash/game never opens blank
  tick();

  return {
    setInput(partial: Partial<DrivingInputState>): void {
      if (partial.throttle !== undefined) input.throttle = partial.throttle;
      if (partial.brake !== undefined) input.brake = partial.brake;
      if (partial.left !== undefined) input.left = partial.left;
      if (partial.right !== undefined) input.right = partial.right;
      if (partial.handbrake !== undefined) input.handbrake = partial.handbrake;
    },
    resetVehicle,
    getTelemetry,
    dispose(): void {
      disposed = true;
      cancelAnimationFrame(rafId);
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
      }
      resizeObserver.disconnect();
      canvas.removeEventListener('webglcontextlost', handleContextLost);
      canvas.removeEventListener('webglcontextrestored', handleContextRestored);

      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          const mat = obj.material;
          if (Array.isArray(mat)) {
            for (const m of mat) m.dispose();
          } else {
            mat.dispose();
          }
        }
      });

      skyTexture.dispose();
      asphaltTexture.dispose();
      oceanTexture.dispose();
      envTarget.dispose();
      renderer.dispose();
    },
  };
}
