import * as THREE from 'three';
import {
  CameraViewMode,
  DistrictId,
  GameOverSummary,
  GameSettings,
  GameState,
  GraphicsQuality,
  HudNotification,
  HudSnapshot,
  MinimapBlip,
  SaveData,
  TimePreset,
  VehicleSpec,
  VehicleUpgradeCategory,
  VehicleUpgradeLevels,
  WeatherType,
} from '../types';
import {
  DISTRICT_NAMES,
  createSeededRng,
  dist2D,
  formatTimeHours,
  getDistrictAt,
  getTimePhaseName,
} from './math';
import {
  COLLISION_MASK,
  ExternalVehicleFootprint,
  clampWorldPlayablePosition,
  evaluateWorldGroundY,
  getVehicleCollisionExtents,
} from '../world/worldCollision';
import { InputManager } from './input';
import {
  clearSaveData,
  createDefaultSaveData,
  loadSaveData,
  persistSaveData,
} from './saveSystem';
import {
  CityLayout,
  VEHICLE_CATALOG,
  generateCityLayout,
} from '../world/cityData';
import { createProceduralTextures, ProceduralTextureSet } from '../world/textures';
import { buildCityWorld, BuiltCityWorld } from '../world/cityBuilder';
import {
  createVehicleMesh,
  disposeSharedVehicleResources,
  VehicleRig,
} from '../vehicles/vehicleModels';
import {
  VehicleBodyState,
  computeGearLabel,
  createInitialVehicleState,
  stepVehiclePhysics,
} from '../vehicles/vehiclePhysics';
import {
  MAX_VEHICLE_CONDITION,
  applyVehicleCrashDamage,
  describeVehicleCondition,
  normalizeVehicleCondition,
  repairOwnedVehicle,
} from '../vehicles/vehicleCondition';
import {
  cloneVehicleUpgradesMap,
  createStockUpgrades,
  getVehicleUpgradeModifiers,
  normalizeVehicleUpgrades,
  purchaseVehicleUpgrade as applyVehicleUpgradePurchase,
} from '../vehicles/vehicleUpgrades';
import { PlayerController } from '../player/playerController';
import { CameraRig } from '../camera/cameraRig';
import { TrafficSystem } from '../traffic/trafficSystem';
import { PedestrianSystem } from '../pedestrians/pedestrianSystem';
import { PoliceSystem } from '../police/policeSystem';
import { TimeAndWeatherSystem } from '../time/timeAndWeather';
import { SoundEngine } from '../audio/soundEngine';
import {
  MISSIONS,
  MissionProgressState,
  createMissionProgress,
  getMissionById,
  stepMissionProgress,
} from '../missions/missionData';
import { WorldEffectsAndMarkers } from '../missions/missionMarkers';
import {
  COLLECTIBLE_DISTRICT_LABELS,
  VICE_TOKENS,
  collectViceToken,
  getViceTokenWorldY,
} from '../collectibles/collectibleData';
import { CollectibleSystem } from '../collectibles/collectibleSystem';
import {
  STREET_ACTIVITIES,
  cloneStreetActivityRecords,
  formatActivityMedalLabel,
  submitStreetActivityResult,
} from '../activities/streetActivityData';
import { StreetActivitySystem } from '../activities/streetActivitySystem';
import {
  CIVILIAN_ASSISTANCE_EVENTS,
  CivilianAssistanceSystem,
  DynamicEventCategory,
  DynamicEventManager,
  DynamicEventState,
  DynamicEventWorldSnapshot,
  POLICE_ENCOUNTERS,
  PoliceEncounterSystem,
  ROAD_INCIDENTS,
  RoadIncidentSystem,
  STREET_RACES,
  StreetRaceSystem,
  createExpressParcelGroup,
  disposeCivilianAssistanceSharedResources,
  disposePoliceEncounterSharedResources,
  disposeRoadIncidentSharedResources,
  disposeStreetRaceSharedResources,
} from '../events';
import { CinematicPostPipeline } from '../rendering/postProcessing';
import { DynamicEnvironmentSystem } from '../rendering/environmentReflections';

interface DrivableVehicleEntity {
  instanceId: string;
  spec: VehicleSpec;
  rig: VehicleRig;
  body: VehicleBodyState;
  damageCooldown: number;
}

export function isWebGL2Supported(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function isRenderDebugEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return new URLSearchParams(window.location.search).get('renderdebug') === '1';
  } catch {
    return false;
  }
}

export interface ViceRenderDebugSnapshot {
  frameCount: number;
  gameState: GameState;
  graphicsQuality: GraphicsQuality;
  isSoftwareGl: boolean;
  timeHours: number;
  weather: string;
  contextLost: boolean;
  contextLostCount: number;
  contextRestoredCount: number;
  pmrem: ReturnType<DynamicEnvironmentSystem['getStats']>;
  post: ReturnType<CinematicPostPipeline['getDiagnostics']>;
  fps: number;
  money: number;
  activeMissionId: string | null;
  playerPos: { x: number; z: number; heading: number; inVehicle: boolean; speedMs: number };
  vehicles: Array<{
    id: string;
    specId: string;
    x: number;
    z: number;
    heading: number;
    speedMs: number;
  }>;
  dynamicEvents: {
    markers: ReturnType<DynamicEventManager['getMinimapMarkers']>;
    active: ReturnType<DynamicEventManager['getActiveEvent']>;
    totalCompleted: number;
    totalFailed: number;
    policeRecords: Record<
      string,
      {
        state: DynamicEventState;
        completions: number;
        failures: number;
        lastOutcome: string | null;
      }
    >;
  };
  police: ReturnType<PoliceSystem['getPursuitTelemetry']>;
  policeBlips: MinimapBlip[];
  policeEncounters: ReturnType<PoliceEncounterSystem['getDebugState']>;
}

declare global {
  interface Window {
    __VICE_RENDER_DEBUG__?: {
      getSnapshot: () => ViceRenderDebugSnapshot;
      dispatchDynamicEvent: (eventId: string) => boolean;
      placePlayerForDebug: (x: number, z: number, heading?: number) => void;
      reportInfractionForDebug: (heatDelta: number, minStars?: number) => number;
      setTimePresetForDebug: (preset: TimePreset) => void;
    };
  }
}

export class GameEngine {
  private readonly mountEl: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly isSoftwareGl: boolean;
  private readonly envReflections: DynamicEnvironmentSystem;
  private pendingEnvForceRefresh = false;

  private readonly layout: CityLayout;
  private readonly textures: ProceduralTextureSet;
  private readonly world: BuiltCityWorld;
  private readonly player: PlayerController;
  private readonly cameraRig: CameraRig;
  private readonly traffic: TrafficSystem;
  private readonly pedestrians: PedestrianSystem;
  private readonly police: PoliceSystem;
  private readonly timeWeather: TimeAndWeatherSystem;
  private readonly postPipeline: CinematicPostPipeline;
  private readonly sound: SoundEngine;
  private readonly markers: WorldEffectsAndMarkers;
  private readonly collectibles: CollectibleSystem;
  private readonly streetActivities: StreetActivitySystem;
  private readonly roadIncidents: RoadIncidentSystem;
  private readonly streetRaces: StreetRaceSystem;
  private readonly civilianAssistance: CivilianAssistanceSystem;
  private readonly policeEncounters: PoliceEncounterSystem;
  private readonly dynamicEvents: DynamicEventManager;
  private readonly dynamicEventSnapshot: DynamicEventWorldSnapshot;
  private readonly input: InputManager;

  private vehicles: DrivableVehicleEntity[] = [];
  private activeVehicle: DrivableVehicleEntity | null = null;
  private nearbyVehicle: DrivableVehicleEntity | null = null;
  private vehicleParcelMesh: THREE.Group | null = null;
  private vehicleParcelParent: THREE.Group | null = null;
  private readonly pooledVehicleFootprints: ExternalVehicleFootprint[] = [];

  private gameState: GameState = GameState.Title;
  private saveData: SaveData;
  private hasExistingSave: boolean;
  private missionProgress: MissionProgressState;
  private gameOverSummary: GameOverSummary | null = null;
  private notification: HudNotification | null = null;
  private notificationTimer = 0;
  private notificationCounter = 1;

  private frameId = 0;
  private lastTimestamp = 0;
  private hudEmitAccum = 0;
  private hitstopTimer = 0;
  private brakeScreechCooldown = 0;
  private infractionCooldown = 0;
  private smokeEmitAccum = 0;
  private saveAccum = 0;
  private fpsSmooth = 60;
  private disposed = false;
  private isWebGLContextLost = false;
  private contextLostCount = 0;
  private contextRestoredCount = 0;
  private renderedFrameCount = 0;
  private readonly renderDebugEnabled: boolean;

  private readonly onHudUpdate: (snapshot: HudSnapshot) => void;
  private readonly boundResize: () => void;
  private readonly boundContextLost: (e: Event) => void;
  private readonly boundContextRestored: () => void;

  constructor(mountEl: HTMLElement, onHudUpdate: (snapshot: HudSnapshot) => void) {
    this.mountEl = mountEl;
    this.onHudUpdate = onHudUpdate;
    this.renderDebugEnabled = isRenderDebugEnabled();

    // Load or initialize local save
    const loaded = loadSaveData();
    this.hasExistingSave = loaded !== null;
    this.saveData = loaded ?? createDefaultSaveData();

    // Detect software WebGL (SwiftShader / headless) strictly for rendering cost pacing
    this.isSoftwareGl = detectSoftwareWebGL();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setPixelRatio(this.computeTargetPixelRatio(this.saveData.settings));
    this.renderer.setSize(mountEl.clientWidth || window.innerWidth, mountEl.clientHeight || window.innerHeight);

    mountEl.innerHTML = '';
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.setAttribute('data-testid', 'vice-canvas');
    mountEl.appendChild(this.renderer.domElement);

    // WebGL context-loss lifecycle handling (prevents black-canvas stalls on GPU resets)
    this.boundContextLost = (e: Event) => {
      e.preventDefault();
      this.isWebGLContextLost = true;
      this.contextLostCount += 1;
      if (this.renderDebugEnabled) {
        console.warn('[RenderDebug] webglcontextlost', {
          frameCount: this.renderedFrameCount,
          contextLostCount: this.contextLostCount,
        });
      }
    };
    this.boundContextRestored = () => {
      this.isWebGLContextLost = false;
      this.contextRestoredCount += 1;
      this.postPipeline.handleContextRestored();
      this.pendingEnvForceRefresh = true;
      if (this.renderDebugEnabled) {
        console.info('[RenderDebug] webglcontextrestored', {
          frameCount: this.renderedFrameCount,
          contextRestoredCount: this.contextRestoredCount,
        });
      }
    };
    this.renderer.domElement.addEventListener('webglcontextlost', this.boundContextLost, false);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.boundContextRestored, false);

    // Scene + Dynamic Tropical Coastal PMREM Environment Reflections (replaces static RoomEnvironment)
    this.scene = new THREE.Scene();
    this.envReflections = new DynamicEnvironmentSystem(
      this.renderer,
      this.scene,
      this.saveData.settings.graphics,
      this.isSoftwareGl,
    );

    // Build city layout & 3D world
    this.layout = generateCityLayout();
    this.textures = createProceduralTextures(this.renderer.capabilities.getMaxAnisotropy());
    this.world = buildCityWorld(this.layout, this.textures);
    this.scene.add(this.world.root);

    // Camera
    const aspect = (mountEl.clientWidth || window.innerWidth) / Math.max(1, mountEl.clientHeight || window.innerHeight);
    this.cameraRig = new CameraRig(aspect);
    this.cameraRig.viewMode = this.saveData.settings.cameraMode;

    // Time & Weather
    this.timeWeather = new TimeAndWeatherSystem(this.scene, this.isSoftwareGl);
    this.timeWeather.setTimePreset(this.saveData.settings.timePreset);
    this.timeWeather.setWeather(
      this.saveData.settings.weather,
      this.saveData.settings.dynamicWeather,
    );

    // Modular Cinematic Post-Processing (Selective HDR Bloom + Time/Weather Colour Grading + OutputPass)
    this.postPipeline = new CinematicPostPipeline(
      this.renderer,
      this.scene,
      this.cameraRig.camera,
      this.isSoftwareGl,
      this.saveData.settings.graphics,
    );

    // Sync renderer, post-processing composer, and directional shadow quality
    this.applyGraphicsSettings(this.saveData.settings);

    // Audio
    this.sound = new SoundEngine(this.saveData.settings);

    // Player
    this.player = new PlayerController(this.textures.contactShadowMap);
    this.player.setPosition(
      this.layout.playerSpawn.x,
      this.layout.playerSpawn.z,
      this.layout.playerSpawn.yaw,
    );
    this.scene.add(this.player.root);

    // Drivable Fleet (Sports Car, Luxury Sedan, SUV placed naturally in districts)
    this.spawnInitialVehicles();

    // Living Traffic, Pedestrians, Police & World Markers
    this.traffic = new TrafficSystem(this.textures.contactShadowMap, 14);
    this.scene.add(this.traffic.root);

    this.pedestrians = new PedestrianSystem(
      this.layout.sidewalkLoops,
      this.textures.contactShadowMap,
      22,
    );
    this.scene.add(this.pedestrians.root);

    this.police = new PoliceSystem(this.textures.contactShadowMap, 4);
    this.scene.add(this.police.root);

    this.markers = new WorldEffectsAndMarkers();
    this.scene.add(this.markers.root);

    this.collectibles = new CollectibleSystem(this.saveData.collectedCollectibleIds);
    this.scene.add(this.collectibles.root);

    this.streetActivities = new StreetActivitySystem();
    this.scene.add(this.streetActivities.root);

    this.roadIncidents = new RoadIncidentSystem({
      contactShadowMap: this.textures.contactShadowMap,
      worldCollision: this.world.collision,
    });
    this.scene.add(this.roadIncidents.root);

    this.streetRaces = new StreetRaceSystem({
      contactShadowMap: this.textures.contactShadowMap,
      worldCollision: this.world.collision,
      onStagePlayerVehicle: (x, z, heading) => {
        if (!this.activeVehicle) return;
        const gy = evaluateWorldGroundY(x, z);
        this.activeVehicle.body = createInitialVehicleState(x, z, heading);
        this.activeVehicle.rig.root.position.set(x, gy, z);
        this.activeVehicle.rig.root.rotation.y = heading;
        this.player.x = x;
        this.player.z = z;
        this.player.heading = heading;
        this.cameraRig.snapToGameplay(x, gy, z, heading);
        this.emitHudSnapshot();
      },
      getPlayerUpgrades: (specId) =>
        specId ? this.getVehicleUpgrades(specId) : undefined,
      onCheckpointBurst: (x, y, z, isFinish) => {
        this.markers.spawnBurst(
          x,
          y,
          z,
          isFinish ? 26 : 16,
          isFinish ? 0x10b981 : 0x22d3ee,
          isFinish ? 8.5 : 6.2,
        );
      },
    });
    this.scene.add(this.streetRaces.root);

    this.civilianAssistance = new CivilianAssistanceSystem({
      contactShadowMap: this.textures.contactShadowMap,
      worldCollision: this.world.collision,
      onParcelCarryChanged: (carrying) => {
        this.syncCarriedParcelVisual(carrying);
        this.emitHudSnapshot();
      },
      onAssistanceBurst: (x, y, z, colorHex) => {
        this.markers.spawnBurst(x, y, z, 22, colorHex, 7.2);
      },
    });
    this.scene.add(this.civilianAssistance.root);

    this.policeEncounters = new PoliceEncounterSystem({
      contactShadowMap: this.textures.contactShadowMap,
      worldCollision: this.world.collision,
      onReportInfraction: (heatDelta, minStars) =>
        this.police.reportInfraction(heatDelta, minStars),
      onSetResponseMode: (mode) => {
        this.police.setDynamicResponseMode(mode);
      },
      onResetResponseMode: () => {
        this.police.resetDynamicResponseMode();
      },
      onEncounterBurst: (x, y, z, colorHex) => {
        this.markers.spawnBurst(x, y, z, 20, colorHex, 7.0);
      },
    });
    this.scene.add(this.policeEncounters.root);

    this.dynamicEventSnapshot = {
      dt: 0,
      gameState: GameState.Title,
      playerX: 0,
      playerZ: 0,
      playerHeading: 0,
      playerHealth: 100,
      inVehicle: false,
      vehicleSpecId: null,
      vehicleSpeedMs: 0,
      vehicleCondition: MAX_VEHICLE_CONDITION,
      district: DistrictId.OceanDrive,
      wantedStars: 0,
      timeHours: this.timeWeather.timeHours,
      weather: this.timeWeather.weather,
      hasActiveMission: false,
      hasActiveStreetActivity: false,
      actionJustPressed: false,
    };

    this.dynamicEvents = new DynamicEventManager({
      rng: createSeededRng((Date.now() ^ 0x5f3759df) >>> 0),
      positionValidator: (x, z, clearanceRadius, requiresVehicle) => {
        const mask = requiresVehicle
          ? COLLISION_MASK.DRIVABLE_VEHICLE
          : COLLISION_MASK.PLAYER;
        const col = this.world.collision.resolveCircle(x, z, clearanceRadius, mask);
        return !col.hit;
      },
      hostBridge: {
        grantReward: (amount) => {
          const safeAmount = Number.isFinite(amount) && amount > 0 ? Math.round(amount) : 0;
          if (safeAmount <= 0) return false;
          this.saveData.money = Math.max(0, this.saveData.money + safeAmount);
          this.emitHudSnapshot();
          return true;
        },
        pushNotification: (title, subtitle, accent) => {
          this.pushNotification(title, subtitle, accent);
        },
        playAudio: (cue) => {
          this.sound.playDynamicEventCue(cue);
        },
        onPersistenceChanged: (data) => {
          this.saveData.dynamicEvents = data;
          this.persistNow();
        },
      },
    });
    this.dynamicEvents.registerCategoryHandler(
      DynamicEventCategory.RoadIncident,
      this.roadIncidents.createHandler(),
    );
    this.dynamicEvents.registerCategoryHandler(
      DynamicEventCategory.StreetRace,
      this.streetRaces.createHandler(),
    );
    this.dynamicEvents.registerCategoryHandler(
      DynamicEventCategory.CivilianAssistance,
      this.civilianAssistance.createHandler(),
    );
    this.dynamicEvents.registerCategoryHandler(
      DynamicEventCategory.PoliceEncounter,
      this.policeEncounters.createHandler(),
    );
    this.dynamicEvents.registerEvents(ROAD_INCIDENTS);
    this.dynamicEvents.registerEvents(STREET_RACES);
    this.dynamicEvents.registerEvents(CIVILIAN_ASSISTANCE_EVENTS);
    this.dynamicEvents.registerEvents(POLICE_ENCOUNTERS);
    this.dynamicEvents.loadPersistence(this.saveData.dynamicEvents);

    // Mission state
    this.missionProgress = createMissionProgress(
      this.saveData.activeMissionId,
      false,
      this.saveData.activeCheckpointIndex,
    );

    // Input
    this.input = new InputManager();
    this.input.attach(this.renderer.domElement);

    // Pre-warm shaders on real GPUs
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.cameraRig.camera);
    }

    // Resize listener
    this.boundResize = this.handleResize.bind(this);
    window.addEventListener('resize', this.boundResize);

    // Initial state mirror + immediate synchronous first frame so Title Screen paints the live 3D city right away
    this.setGameState(GameState.Title);
    this.cameraRig.updateTitleTour(0.016);
    this.timeWeather.update(0.016, 60, 0, this.world);
    this.envReflections.update(0.016, this.timeWeather.getEnvironmentSnapshot(), true);
    this.renderFrame(0.016);
    this.emitHudSnapshot();

    // Opt-in lightweight rendering diagnostic handle (?renderdebug=1)
    if (this.renderDebugEnabled && typeof window !== 'undefined') {
      window.__VICE_RENDER_DEBUG__ = {
        getSnapshot: () => this.getRenderDebugSnapshot(),
        dispatchDynamicEvent: (eventId: string) => {
          const ok = this.dynamicEvents.makeEventAvailable(eventId);
          this.emitHudSnapshot();
          return ok;
        },
        placePlayerForDebug: (x: number, z: number, heading = 0) => {
          if (this.activeVehicle) {
            this.activeVehicle.body.x = x;
            this.activeVehicle.body.z = z;
            this.activeVehicle.body.heading = heading;
            this.activeVehicle.body.speed = 0;
            this.activeVehicle.body.vx = 0;
            this.activeVehicle.body.vz = 0;
          } else {
            this.player.setPosition(x, z, heading);
          }
          this.cameraRig.snapToGameplay(x, evaluateWorldGroundY(x, z), z, heading);
          this.emitHudSnapshot();
        },
        reportInfractionForDebug: (heatDelta: number, minStars = 0) => {
          const stars = this.police.reportInfraction(heatDelta, minStars);
          this.emitHudSnapshot();
          return stars;
        },
        setTimePresetForDebug: (preset: TimePreset) => {
          this.updateSettings({ timePreset: preset });
        },
      };
    }

    // Start loop
    this.lastTimestamp = performance.now();
    this.scheduleNextFrame();
  }

  public getRenderDebugSnapshot(): ViceRenderDebugSnapshot {
    const gl = this.renderer.getContext();
    return {
      frameCount: this.renderedFrameCount,
      gameState: this.gameState,
      graphicsQuality: this.saveData.settings.graphics,
      isSoftwareGl: this.isSoftwareGl,
      timeHours: this.timeWeather.timeHours,
      weather: this.timeWeather.weather,
      contextLost: this.isWebGLContextLost || Boolean(gl?.isContextLost?.()),
      contextLostCount: this.contextLostCount,
      contextRestoredCount: this.contextRestoredCount,
      pmrem: this.envReflections.getStats(),
      post: this.postPipeline.getDiagnostics(),
      fps: Math.round(this.fpsSmooth),
      money: this.saveData.money,
      activeMissionId: this.missionProgress.missionId,
      playerPos: {
        x: this.activeVehicle ? this.activeVehicle.body.x : this.player.x,
        z: this.activeVehicle ? this.activeVehicle.body.z : this.player.z,
        heading: this.activeVehicle ? this.activeVehicle.body.heading : this.player.heading,
        inVehicle: this.activeVehicle !== null,
        speedMs: this.activeVehicle
          ? Math.hypot(this.activeVehicle.body.vx, this.activeVehicle.body.vz)
          : 0,
      },
      vehicles: this.vehicles.map((v) => ({
        id: v.instanceId,
        specId: v.spec.id,
        x: v.body.x,
        z: v.body.z,
        heading: v.body.heading,
        speedMs: Math.hypot(v.body.vx, v.body.vz),
      })),
      dynamicEvents: (() => {
        const all = this.dynamicEvents.getAllInstances();
        let totalFailed = 0;
        const policeRecords: Record<
          string,
          {
            state: DynamicEventState;
            completions: number;
            failures: number;
            lastOutcome: string | null;
          }
        > = {};
        for (let i = 0; i < all.length; i++) {
          const inst = all[i];
          totalFailed += inst.failureCount;
          if (inst.definition.category === DynamicEventCategory.PoliceEncounter) {
            policeRecords[inst.id] = {
              state: inst.state,
              completions: inst.completionCount,
              failures: inst.failureCount,
              lastOutcome: inst.lastOutcome,
            };
          }
        }
        return {
          markers: this.dynamicEvents.getMinimapMarkers(),
          active: this.dynamicEvents.getActiveEvent(),
          totalCompleted: this.dynamicEvents.getTotalCompletedCount(),
          totalFailed,
          policeRecords,
        };
      })(),
      police: this.police.getPursuitTelemetry(),
      policeBlips: this.police.getActiveBlips(),
      policeEncounters: this.policeEncounters.getDebugState(),
    };
  }

  public getHasExistingSave(): boolean {
    return this.hasExistingSave;
  }

  public getSettings(): GameSettings {
    return { ...this.saveData.settings };
  }

  public getSaveData(): SaveData {
    return { ...this.saveData };
  }

  public getDynamicEventManager(): DynamicEventManager {
    return this.dynamicEvents;
  }

  private spawnInitialVehicles(): void {
    const placements: Array<{ id: string; specId: string; x: number; z: number; heading: number }> = [
      // Starter Sports Car right ahead of player on Ocean Drive
      { id: 'starter_veloce', specId: 'veloce_gt', x: 90.4, z: 46.5, heading: 0 },
      // Luxury Sedan parked outside Downtown Vice Plaza
      { id: 'downtown_solstice', specId: 'solstice_royale', x: 25.5, z: -20, heading: Math.PI },
      // SUV parked near Ocean Drive South Marina
      { id: 'marina_titan', specId: 'bayside_titan', x: 91.5, z: 84, heading: 0 },
      // Second SUV at Industrial Harbour yard
      { id: 'harbour_titan', specId: 'bayside_titan', x: -88, z: 62, heading: -Math.PI / 2 },
    ];

    for (const p of placements) {
      const spec = VEHICLE_CATALOG[p.specId];
      const rig = createVehicleMesh(spec, this.textures.contactShadowMap);
      const body = createInitialVehicleState(p.x, p.z, p.heading);
      rig.root.position.set(body.x, evaluateWorldGroundY(body.x, body.z), body.z);
      rig.root.rotation.y = body.heading;
      this.scene.add(rig.root);
      this.vehicles.push({
        instanceId: p.id,
        spec,
        rig,
        body,
        damageCooldown: 0,
      });
    }
  }

  private getVehicleCondition(specId: string): number {
    return normalizeVehicleCondition(
      this.saveData.vehicleConditions[specId],
      MAX_VEHICLE_CONDITION,
    );
  }

  private setVehicleCondition(specId: string, condition: number): void {
    this.saveData.vehicleConditions[specId] = normalizeVehicleCondition(
      condition,
      MAX_VEHICLE_CONDITION,
    );
  }

  private getVehicleUpgrades(specId: string): VehicleUpgradeLevels {
    return normalizeVehicleUpgrades(this.saveData.vehicleUpgrades[specId]);
  }

  private applyImpactDamageToVehicle(veh: DrivableVehicleEntity, impactSpeed: number): void {
    const currentCondition = this.getVehicleCondition(veh.spec.id);
    const dmgRes = applyVehicleCrashDamage({
      currentCondition,
      impactSpeed,
      cooldownRemainingSec: veh.damageCooldown,
    });
    veh.damageCooldown = dmgRes.nextCooldownSec;
    if (dmgRes.damageApplied <= 0) return;

    this.setVehicleCondition(veh.spec.id, dmgRes.nextCondition);
    if (dmgRes.enteredCritical) {
      this.pushNotification(
        'CRITICAL VEHICLE DAMAGE',
        `${veh.spec.name} at ${dmgRes.nextCondition}% — Visit Garage to repair`,
        'rose',
      );
    } else if (dmgRes.notifyDamage) {
      this.pushNotification(
        `VEHICLE DAMAGE — CONDITION ${dmgRes.nextCondition}%`,
        `${veh.spec.name} took impact damage`,
        dmgRes.nextCondition < 50 ? 'rose' : 'gold',
      );
    }
    this.emitHudSnapshot();
  }

  private collectVehicleFootprints(): ExternalVehicleFootprint[] {
    const out = this.pooledVehicleFootprints;
    out.length = 0;
    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];
      const ext = getVehicleCollisionExtents(v.spec);
      out.push({
        id: v.instanceId,
        x: v.body.x,
        z: v.body.z,
        heading: v.body.heading,
        halfW: ext.halfW,
        halfD: ext.halfD,
        speed: v.body.speed,
      });
    }
    const trafficFps = this.traffic.getVehicleFootprints();
    for (let i = 0; i < trafficFps.length; i++) {
      out.push(trafficFps[i]);
    }
    const policeFps = this.police.getVehicleFootprints();
    for (let i = 0; i < policeFps.length; i++) {
      out.push(policeFps[i]);
    }
    const incidentFps = this.roadIncidents.getVehicleFootprints();
    for (let i = 0; i < incidentFps.length; i++) {
      out.push(incidentFps[i]);
    }
    const raceFps = this.streetRaces.getVehicleFootprints();
    for (let i = 0; i < raceFps.length; i++) {
      out.push(raceFps[i]);
    }
    const assistanceFps = this.civilianAssistance.getVehicleFootprints();
    for (let i = 0; i < assistanceFps.length; i++) {
      out.push(assistanceFps[i]);
    }
    const policeCheckFps = this.policeEncounters.getVehicleFootprints();
    for (let i = 0; i < policeCheckFps.length; i++) {
      out.push(policeCheckFps[i]);
    }
    return out;
  }

  // -------------------------------------------------------
  // PUBLIC UI ACTIONS
  // -------------------------------------------------------

  public startNewGame(): void {
    this.sound.unlock();
    this.sound.playUiClick();
    const preservedSettings = { ...this.saveData.settings };
    clearSaveData();
    this.saveData = createDefaultSaveData();
    this.saveData.settings = preservedSettings;
    this.hasExistingSave = true;
    for (const v of this.vehicles) {
      v.damageCooldown = 0;
    }
    this.smokeEmitAccum = 0;
    this.markers.clearParticles();
    this.collectibles.syncCollectedIds(this.saveData.collectedCollectibleIds, true);
    this.streetActivities.cancelActiveActivities(true);
    this.dynamicEvents.resetForNewGame();
    this.police.resetDynamicResponseMode();
    this.saveData.dynamicEvents = this.dynamicEvents.exportPersistence();
    this.resetWorldPositionsForMission('the_first_ride', true);
    this.persistNow();
    this.setGameState(GameState.Playing);
    this.pushNotification('WELCOME TO MINI VICE CITY', 'Step into the Veloce GT and cruise Ocean Drive', 'gold');
  }

  public continueGame(): void {
    this.sound.unlock();
    this.sound.playUiClick();
    this.collectibles.syncCollectedIds(this.saveData.collectedCollectibleIds, true);
    this.streetActivities.cancelActiveActivities(true);
    this.dynamicEvents.cancelActiveEvents(true);
    this.police.resetDynamicResponseMode();
    this.dynamicEvents.loadPersistence(this.saveData.dynamicEvents);
    const activeId = this.saveData.activeMissionId ?? 'the_first_ride';
    this.resetWorldPositionsForMission(activeId, false);
    this.setGameState(GameState.Playing);
    const m = getMissionById(activeId);
    if (m) {
      this.pushNotification(m.title, 'Welcome back to Mini Vice City', 'cyan');
    } else {
      this.pushNotification('FREE ROAM', 'Explore Mini Vice City at your own pace', 'cyan');
    }
  }

  public pauseGame(): void {
    if (this.gameState !== GameState.Playing) return;
    this.sound.playUiClick();
    this.setGameState(GameState.Paused);
  }

  public resumeGame(): void {
    if (this.gameState !== GameState.Paused) return;
    this.sound.unlock();
    this.sound.playUiClick();
    this.setGameState(GameState.Playing);
  }

  public returnToTitle(): void {
    this.sound.playUiClick();
    this.streetActivities.cancelActiveActivities(true);
    this.dynamicEvents.cancelActiveEvents(true);
    this.police.resetDynamicResponseMode();
    this.persistNow();
    this.police.clearWanted();
    this.gameOverSummary = null;
    this.setGameState(GameState.Title);
  }

  public startMission(missionId: string): void {
    this.sound.unlock();
    this.sound.playUiClick();
    const def = getMissionById(missionId);
    if (!def) return;
    this.streetActivities.cancelActiveActivities(true);
    this.dynamicEvents.cancelActiveEvents(true);
    this.police.resetDynamicResponseMode();
    this.saveData.activeMissionId = def.id;
    this.saveData.activeCheckpointIndex = 0;
    this.gameOverSummary = null;
    this.resetWorldPositionsForMission(def.id, true);
    if (def.triggerWantedStars && def.triggerWantedStars > 0) {
      this.police.reportInfraction(30, def.triggerWantedStars);
    }
    this.persistNow();
    this.setGameState(GameState.Playing);
    this.pushNotification(def.title, def.brief.slice(0, 72), 'gold');
  }

  public restartCurrentMission(): void {
    const id = this.missionProgress.missionId ?? this.saveData.activeMissionId ?? 'the_first_ride';
    this.startMission(id);
  }

  public clearActiveMissionToFreeRoam(): void {
    this.sound.playUiClick();
    this.streetActivities.cancelActiveActivities(true);
    this.dynamicEvents.cancelActiveEvents(true);
    this.police.resetDynamicResponseMode();
    this.missionProgress = createMissionProgress(null, this.activeVehicle !== null, 0);
    this.saveData.activeMissionId = null;
    this.saveData.activeCheckpointIndex = 0;
    this.gameOverSummary = null;
    this.police.clearWanted();
    this.persistNow();
    this.setGameState(GameState.Playing);
    this.pushNotification('FREE ROAM', 'Explore all 5 coastal districts freely', 'cyan');
  }

  public purchaseOrSummonVehicle(specId: string): { ok: boolean; message: string } {
    const spec = VEHICLE_CATALOG[specId];
    if (!spec) return { ok: false, message: 'Vehicle not found' };
    this.sound.unlock();

    const unlocked = this.saveData.unlockedVehicleIds.includes(specId);
    if (!unlocked) {
      if (this.saveData.money < spec.price) {
        return { ok: false, message: `Need $${spec.price.toLocaleString()}` };
      }
      this.saveData.money -= spec.price;
      this.saveData.unlockedVehicleIds.push(specId);
      this.setVehicleCondition(specId, MAX_VEHICLE_CONDITION);
      this.saveData.vehicleUpgrades[specId] = createStockUpgrades();
      this.sound.playCheckpoint();
    } else {
      this.sound.playUiClick();
    }

    // Place or move a vehicle of this spec safely beside the player
    const px = this.activeVehicle ? this.activeVehicle.body.x : this.player.x;
    const pz = this.activeVehicle ? this.activeVehicle.body.z : this.player.z;
    const heading = this.activeVehicle ? this.activeVehicle.body.heading : this.player.heading;

    if (this.activeVehicle) {
      this.exitVehicle();
    } else {
      this.streetActivities.cancelActiveActivities();
    }

    let targetVeh = this.vehicles.find((v) => v.spec.id === specId);
    if (!targetVeh) {
      const rig = createVehicleMesh(spec, this.textures.contactShadowMap);
      const body = createInitialVehicleState(px, pz, heading);
      this.scene.add(rig.root);
      targetVeh = { instanceId: `garage_${specId}`, spec, rig, body, damageCooldown: 0 };
      this.vehicles.push(targetVeh);
    }

    // Find clear curb offset near player (retains saved condition!)
    const spawnX = px + Math.cos(heading) * 4.2;
    const spawnZ = pz - Math.sin(heading) * 4.2;
    const resolved = this.world.collision.resolveCircle(
      spawnX,
      spawnZ,
      2.2,
      COLLISION_MASK.DRIVABLE_VEHICLE,
    );
    const clamped = clampWorldPlayablePosition(resolved.x, resolved.z, 2.2, 'vehicle');
    targetVeh.body = createInitialVehicleState(clamped.x, clamped.z, heading);
    targetVeh.rig.root.position.set(clamped.x, evaluateWorldGroundY(clamped.x, clamped.z), clamped.z);
    targetVeh.rig.root.rotation.y = heading;

    this.persistNow();
    this.setGameState(GameState.Playing);
    this.pushNotification('GARAGE DELIVERY', `${spec.name} delivered nearby`, 'emerald');
    return { ok: true, message: `${spec.name} delivered` };
  }

  public repairVehicle(specId: string): { ok: boolean; message: string } {
    if (this.gameState !== GameState.Paused) {
      return { ok: false, message: 'Open Garage while paused to repair' };
    }
    const spec = VEHICLE_CATALOG[specId];
    if (!spec) {
      return { ok: false, message: 'Vehicle not found' };
    }
    this.sound.unlock();

    const result = repairOwnedVehicle({
      specId,
      unlockedVehicleIds: this.saveData.unlockedVehicleIds,
      vehicleConditions: this.saveData.vehicleConditions,
      money: this.saveData.money,
    });

    if (!result.ok) {
      this.sound.playUiClick();
      this.emitHudSnapshot();
      return { ok: false, message: result.message };
    }

    this.saveData.money = result.nextMoney;
    this.saveData.vehicleConditions = result.nextVehicleConditions;
    for (const v of this.vehicles) {
      if (v.spec.id === specId) {
        v.damageCooldown = 0;
      }
    }
    this.smokeEmitAccum = 0;
    this.markers.clearParticles();
    this.sound.playCheckpoint();
    this.persistNow();
    this.pushNotification('VEHICLE REPAIRED', `${spec.name} restored to 100%`, 'emerald');
    return { ok: true, message: `${spec.name} ${result.message}` };
  }

  public purchaseVehicleUpgrade(
    specId: string,
    category: VehicleUpgradeCategory,
  ): { ok: boolean; message: string } {
    if (this.gameState !== GameState.Paused) {
      return { ok: false, message: 'Open Garage while paused to install upgrades' };
    }
    const spec = VEHICLE_CATALOG[specId];
    if (!spec) {
      return { ok: false, message: 'Vehicle not found' };
    }
    this.sound.unlock();

    const result = applyVehicleUpgradePurchase({
      specId,
      category,
      unlockedVehicleIds: this.saveData.unlockedVehicleIds,
      vehicleUpgrades: this.saveData.vehicleUpgrades,
      money: this.saveData.money,
      catalog: VEHICLE_CATALOG,
    });

    if (!result.ok) {
      this.sound.playUiClick();
      this.emitHudSnapshot();
      return { ok: false, message: result.message };
    }

    this.saveData.money = result.nextMoney;
    this.saveData.vehicleUpgrades = result.nextVehicleUpgrades;
    this.sound.playCheckpoint();
    this.persistNow();
    this.pushNotification('GARAGE UPGRADE', `${spec.name} — ${result.message}`, 'emerald');
    return { ok: true, message: `${spec.name}: ${result.message}` };
  }

  public triggerTestPolicePursuit(): void {
    this.sound.unlock();
    const newStars = this.police.reportInfraction(28, 2);
    if (newStars > 0) {
      this.pushNotification('VCPD PURSUIT', `Wanted Level ${newStars} — Evade the Patrols`, 'rose');
    }
    this.emitHudSnapshot();
  }

  public updateSettings(partial: Partial<GameSettings>): void {
    const atmosphereChanged =
      partial.timePreset !== undefined || partial.weather !== undefined;
    this.saveData.settings = { ...this.saveData.settings, ...partial };
    this.applyGraphicsSettings(this.saveData.settings);
    this.sound.updateSettings(this.saveData.settings);
    this.cameraRig.viewMode = this.saveData.settings.cameraMode;
    this.timeWeather.setTimePreset(this.saveData.settings.timePreset);
    this.timeWeather.setWeather(
      this.saveData.settings.weather,
      this.saveData.settings.dynamicWeather,
    );
    if (atmosphereChanged) {
      // Immediately refresh sky, fog, lighting, ocean, and environment snapshot so even while Paused
      // the next renderFrame bakes PMREM once on fresh data rather than once on stale data + once on resume.
      const focusX =
        this.gameState === GameState.Title
          ? 60
          : this.activeVehicle
            ? this.activeVehicle.body.x
            : this.player.x;
      const focusZ =
        this.gameState === GameState.Title
          ? 0
          : this.activeVehicle
            ? this.activeVehicle.body.z
            : this.player.z;
      this.timeWeather.update(0, focusX, focusZ, this.world);
      this.pendingEnvForceRefresh = true;
    }
    this.persistNow();
    this.emitHudSnapshot();
  }

  public toggleMute(): void {
    this.updateSettings({ muted: !this.saveData.settings.muted });
  }

  private computeTargetPixelRatio(settings: GameSettings): number {
    const rawDpr = typeof window !== 'undefined' && Number.isFinite(window.devicePixelRatio) && window.devicePixelRatio > 0
      ? window.devicePixelRatio
      : 1;
    const baseDpr = this.isSoftwareGl ? 1 : Math.min(rawDpr, 2);
    const qualityMult =
      settings.graphics === GraphicsQuality.Low
        ? 0.75
        : settings.graphics === GraphicsQuality.Medium
          ? 0.9
          : 1.0;
    return this.isSoftwareGl
      ? 1
      : Math.max(0.7, baseDpr * qualityMult * settings.resolutionScale);
  }

  private applyGraphicsSettings(settings: GameSettings): void {
    const targetPr = this.computeTargetPixelRatio(settings);
    this.renderer.setPixelRatio(targetPr);

    if (this.timeWeather) {
      if (this.isSoftwareGl || settings.graphics === GraphicsQuality.Low) {
        this.renderer.shadowMap.enabled = false;
        this.timeWeather.setShadowQuality(false, 512, settings.graphics);
      } else if (settings.graphics === GraphicsQuality.Medium) {
        this.renderer.shadowMap.enabled = true;
        this.timeWeather.setShadowQuality(true, 1024, settings.graphics);
      } else {
        this.renderer.shadowMap.enabled = true;
        this.timeWeather.setShadowQuality(true, 2048, settings.graphics);
      }
    }

    if (this.envReflections) {
      this.envReflections.setQuality(settings.graphics);
    }

    if (this.postPipeline) {
      const w = this.mountEl.clientWidth || window.innerWidth;
      const h = this.mountEl.clientHeight || window.innerHeight;
      this.postPipeline.setQuality(settings.graphics);
      this.postPipeline.setSize(w, h, targetPr);
    }
  }

  private resetWorldPositionsForMission(missionId: string, fullReset: boolean): void {
    this.police.resetDynamicResponseMode();
    this.police.clearWanted();
    this.player.health = this.player.maxHealth;
    this.gameOverSummary = null;

    const starterCar = this.vehicles[0];
    if (missionId === 'the_first_ride') {
      // Spawn player on Ocean Drive looking straight at the marked Veloce GT
      this.activeVehicle = null;
      this.player.setVisible(true);
      this.player.setPosition(
        this.layout.playerSpawn.x,
        this.layout.playerSpawn.z,
        this.layout.playerSpawn.yaw,
      );
      if (starterCar) {
        starterCar.body = createInitialVehicleState(90.4, 46.5, 0);
        starterCar.rig.root.position.set(90.4, evaluateWorldGroundY(90.4, 46.5), 46.5);
        starterCar.rig.root.rotation.y = 0;
      }
      this.cameraRig.snapToGameplay(
        this.player.x,
        evaluateWorldGroundY(this.player.x, this.player.z),
        this.player.z,
        this.layout.playerSpawn.yaw,
      );
    } else {
      const def = getMissionById(missionId);
      if (def && def.requiresVehicle && starterCar) {
        // Place player directly inside their sports car at mission start
        const sx = def.startPos.x;
        const sz = def.startPos.z;
        const cp0 = def.checkpoints[0];
        const startHeading = cp0
          ? Math.atan2(-(cp0.x - sx), -(cp0.z - sz))
          : 0;
        const groundY = evaluateWorldGroundY(sx, sz);
        starterCar.body = createInitialVehicleState(sx, sz, startHeading);
        starterCar.rig.root.position.set(sx, groundY, sz);
        starterCar.rig.root.rotation.y = startHeading;
        this.activeVehicle = starterCar;
        this.player.setVisible(false);
        this.player.setPosition(sx, sz, startHeading);
        this.cameraRig.snapToGameplay(sx, groundY, sz, startHeading);
      } else if (def) {
        this.activeVehicle = null;
        this.player.setVisible(true);
        this.player.setPosition(def.startPos.x, def.startPos.z, 0);
        this.cameraRig.snapToGameplay(
          def.startPos.x,
          evaluateWorldGroundY(def.startPos.x, def.startPos.z),
          def.startPos.z,
          0,
        );
      }
    }

    this.missionProgress = createMissionProgress(
      missionId,
      this.activeVehicle !== null,
      fullReset ? 0 : this.saveData.activeCheckpointIndex,
    );
  }

  private setGameState(next: GameState): void {
    this.gameState = next;
    document.body.dataset.state = next;

    const isPlaying = next === GameState.Playing;
    this.input.setGameplayActive(isPlaying);
    this.sound.setPaused(next === GameState.Paused);

    if (isPlaying) {
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
    }
    this.emitHudSnapshot();
  }

  private pushNotification(
    title: string,
    subtitle: string | undefined,
    accent: HudNotification['accent'],
  ): void {
    this.notification = {
      id: this.notificationCounter++,
      title,
      subtitle,
      accent,
    };
    this.notificationTimer = 4.2;
    this.emitHudSnapshot();
  }

  private persistNow(): void {
    this.saveData.activeMissionId = this.missionProgress.missionId;
    this.saveData.activeCheckpointIndex = this.missionProgress.checkpointIndex;
    this.saveData.dynamicEvents = this.dynamicEvents.exportPersistence();
    persistSaveData(this.saveData);
    this.hasExistingSave = true;
  }

  // -------------------------------------------------------
  // VEHICLE ENTER / EXIT INTERACTION
  // -------------------------------------------------------

  private syncCarriedParcelVisual(carrying: boolean): void {
    this.player.setCarryingParcel(carrying && this.activeVehicle === null);

    if (this.vehicleParcelParent && this.vehicleParcelMesh) {
      this.vehicleParcelParent.remove(this.vehicleParcelMesh);
      this.vehicleParcelParent = null;
    }

    if (carrying && this.activeVehicle) {
      if (!this.vehicleParcelMesh) {
        this.vehicleParcelMesh = createExpressParcelGroup(
          this.textures.contactShadowMap,
          0.85,
        );
      }
      this.vehicleParcelMesh.position.set(0.36, 0.62, 0.06);
      this.vehicleParcelMesh.rotation.set(0, 0.14, 0);
      this.activeVehicle.rig.bodyGroup.add(this.vehicleParcelMesh);
      this.vehicleParcelParent = this.activeVehicle.rig.bodyGroup;
    }
  }

  private enterVehicle(veh: DrivableVehicleEntity): void {
    this.activeVehicle = veh;
    this.player.setVisible(false);
    this.player.setPosition(veh.body.x, veh.body.z, veh.body.heading);
    this.syncCarriedParcelVisual(this.civilianAssistance.isCarryingParcel());
    this.sound.playDoorLatch(true);
    this.emitHudSnapshot();
  }

  private exitVehicle(): void {
    if (!this.activeVehicle) return;
    this.streetActivities.cancelActiveActivities();
    const v = this.activeVehicle;
    // Place character safely beside driver's left door
    const leftX = v.body.x - Math.cos(v.body.heading) * (v.spec.width * 0.5 + 1.05);
    const leftZ = v.body.z + Math.sin(v.body.heading) * (v.spec.width * 0.5 + 1.05);
    const col = this.world.collision.resolveCircle(leftX, leftZ, 0.52, COLLISION_MASK.PLAYER);
    const clamped = clampWorldPlayablePosition(col.x, col.z, 0.52, 'player');

    // Gently bring car to halt when exiting
    v.body.vx *= 0.25;
    v.body.vz *= 0.25;
    v.body.speed *= 0.25;

    this.activeVehicle = null;
    this.player.setPosition(clamped.x, clamped.z, v.body.heading);
    this.player.setVisible(true);
    this.syncCarriedParcelVisual(this.civilianAssistance.isCarryingParcel());
    this.sound.playDoorLatch(false);
    this.emitHudSnapshot();
  }

  // -------------------------------------------------------
  // SIMULATION TICK & SOFTWARE-WEBGL PACED LOOP
  // -------------------------------------------------------

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(() => this.tick());
    } else {
      this.frameId = requestAnimationFrame(() => this.tick());
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (gl && typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (status === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    } else {
      this.frameId = window.setTimeout(cb, 80);
    }
  }

  private tick(): void {
    if (this.disposed) return;

    const now = performance.now();
    const rawDt = (now - this.lastTimestamp) / 1000;
    this.lastTimestamp = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
    if (rawDt > 0.001) {
      this.fpsSmooth = this.fpsSmooth * 0.9 + Math.min(120, 1 / rawDt) * 0.1;
    }

    // Handle global hotkeys and ensure Web Audio unlocks on first user gesture (e.g. ?autostart=1 or Safari)
    if (this.gameState === GameState.Playing) {
      if (this.input.consumeUserGesture()) {
        this.sound.unlock();
      }
      if (this.input.consumeJustPressed('Escape') || this.input.consumeJustPressed('KeyP')) {
        this.pauseGame();
      } else if (this.input.consumeJustPressed('KeyM')) {
        this.toggleMute();
      }
    }

    // Always animate ocean & ambience smoothly (except frozen on pause)
    if (this.gameState !== GameState.Paused) {
      this.world.oceanUniforms.uTime.value += dt;
    }

    if (this.gameState === GameState.Title) {
      this.cameraRig.updateTitleTour(dt);
      this.timeWeather.update(dt, 60, 0, this.world);
      const titleFootprints = this.collectVehicleFootprints();
      this.traffic.update(
        dt,
        999,
        999,
        this.timeWeather.nightFactor,
        this.world.trafficSignals,
        this.world.collision,
        titleFootprints,
      );
      this.pedestrians.update(
        dt,
        999,
        999,
        false,
        0,
        this.world.collision,
        titleFootprints,
      );
      this.collectibles.update(dt, this.timeWeather.nightFactor);
      this.streetActivities.updateVisuals(dt, this.timeWeather.nightFactor);
      this.sound.updateContinuous({
        dt,
        inVehicle: false,
        speedRatio: 0,
        throttle: false,
        braking: false,
        rainAmount: this.timeWeather.rainAmount,
        sirenProximity: 0,
        playing: false,
      });
    } else if (this.gameState === GameState.Playing) {
      this.stepPlaying(dt);
    } else if (this.gameState === GameState.GameOver) {
      // Gentle slow orbit around player on outcome screen
      this.markers.update(dt);
      this.collectibles.update(dt, this.timeWeather.nightFactor);
      this.streetActivities.updateVisuals(dt, this.timeWeather.nightFactor);
      this.sound.updateContinuous({
        dt,
        inVehicle: false,
        speedRatio: 0,
        throttle: false,
        braking: false,
        rainAmount: this.timeWeather.rainAmount,
        sirenProximity: 0,
        playing: false,
      });
    }

    this.input.endFrame();
    this.renderFrame(dt);
    this.scheduleNextFrame();
  }

  private renderFrame(dt: number): void {
    const gl = this.renderer.getContext();
    if (this.isWebGLContextLost || gl?.isContextLost?.()) {
      return;
    }

    const pmremRefreshed = this.envReflections.update(
      dt,
      this.timeWeather.getEnvironmentSnapshot(),
      this.pendingEnvForceRefresh,
    );
    this.pendingEnvForceRefresh = false;

    this.postPipeline.update(dt, {
      timeHours: this.timeWeather.timeHours,
      nightFactor: this.timeWeather.nightFactor,
      rainAmount: this.timeWeather.rainAmount,
      cloudAmount: this.timeWeather.cloudAmount,
      stormDarkness: this.timeWeather.getStormDarkness(),
      wantedStars: this.police.wanted.stars,
    });
    this.postPipeline.render(dt);
    this.renderedFrameCount += 1;

    if (this.renderDebugEnabled && pmremRefreshed) {
      const pmremStats = this.envReflections.getStats();
      const postDiag = this.postPipeline.getDiagnostics();
      console.debug('[RenderDebug] PMREM refresh', {
        frame: this.renderedFrameCount,
        reason: pmremStats.lastRefreshReason,
        durationMs: Number(pmremStats.lastRefreshDurationMs.toFixed(2)),
        success: pmremStats.lastRefreshSuccess,
        count: pmremStats.refreshCount,
        composerActive: postDiag.composerActive,
        bloomEnabled: postDiag.bloomEnabled,
      });
    }
  }

  private stepPlaying(dt: number): void {
    // Hitstop freeze ticks in real dt while simulation pauses briefly on heavy crash
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      const focusX = this.activeVehicle ? this.activeVehicle.body.x : this.player.x;
      const focusZ = this.activeVehicle ? this.activeVehicle.body.z : this.player.z;
      const focusH = this.activeVehicle ? this.activeVehicle.body.heading : this.player.heading;
      this.cameraRig.updateGameplay({
        dt,
        targetX: focusX,
        targetY: this.activeVehicle ? 0 : this.player.y,
        targetZ: focusZ,
        targetHeading: focusH,
        inVehicle: this.activeVehicle !== null,
        vehicleSpeed: this.activeVehicle ? this.activeVehicle.body.speed : 0,
        mouseDx: 0,
        mouseDy: 0,
        wheelDelta: 0,
        sensitivity: this.saveData.settings.mouseSensitivity,
        environmentMeshes: this.world.environmentMeshesForCamera,
      });
      this.markers.update(dt);
      return;
    }

    this.brakeScreechCooldown = Math.max(0, this.brakeScreechCooldown - dt);
    this.infractionCooldown = Math.max(0, this.infractionCooldown - dt);
    for (let i = 0; i < this.vehicles.length; i++) {
      this.vehicles[i].damageCooldown = Math.max(0, this.vehicles[i].damageCooldown - dt);
    }

    // Notification fade timer
    if (this.notificationTimer > 0) {
      this.notificationTimer -= dt;
      if (this.notificationTimer <= 0) {
        this.notification = null;
      }
    }

    const { dx: mouseDx, dy: mouseDy } = this.input.consumeMouseDelta();
    const wheelDelta = this.input.consumeWheelDelta();

    // Camera view cycling when in vehicle
    if (this.activeVehicle && this.input.consumeJustPressed('KeyC')) {
      const nextView = this.cameraRig.cycleDriveView();
      this.saveData.settings.cameraMode = nextView;
      this.sound.playUiClick();
      this.emitHudSnapshot();
    }

    // Interact [F]: Enter or Exit vehicle
    const interactPressed = this.input.consumeJustPressed('KeyF');
    if (interactPressed) {
      if (this.activeVehicle) {
        this.exitVehicle();
      } else if (this.nearbyVehicle) {
        this.enterVehicle(this.nearbyVehicle);
      }
    }

    // Dynamic World Event Action [E]: Assist / Investigate / Clear roadside incidents
    const eventActionPressed = this.input.consumeJustPressed('KeyE');

    let throttleActive = false;
    let brakingActive = false;
    const prevCollectX = this.activeVehicle ? this.activeVehicle.body.x : this.player.x;
    const prevCollectZ = this.activeVehicle ? this.activeVehicle.body.z : this.player.z;
    const allFootprints = this.collectVehicleFootprints();

    if (this.activeVehicle) {
      // DRIVING SIMULATION
      const v = this.activeVehicle;
      const raceLaunchLocked = this.streetRaces.isPlayerLaunchLocked();
      const throttle =
        !raceLaunchLocked && (this.input.isHeld('KeyW') || this.input.isHeld('ArrowUp')) ? 1 : 0;
      const brake = raceLaunchLocked
        ? 1
        : this.input.isHeld('KeyS') || this.input.isHeld('ArrowDown')
          ? 1
          : 0;
      const steerLeft =
        !raceLaunchLocked && (this.input.isHeld('KeyA') || this.input.isHeld('ArrowLeft')) ? 1 : 0;
      const steerRight =
        !raceLaunchLocked && (this.input.isHeld('KeyD') || this.input.isHeld('ArrowRight')) ? 1 : 0;
      const handbrake = raceLaunchLocked || this.input.isHeld('Space');

      throttleActive = throttle > 0;
      brakingActive = brake > 0 || handbrake;

      const prevX = v.body.x;
      const prevZ = v.body.z;
      const prevSpeed = Math.abs(v.body.speed);
      const activeCondition = this.getVehicleCondition(v.spec.id);
      const activeUpgrades = this.getVehicleUpgrades(v.spec.id);
      v.body = stepVehiclePhysics(
        v.body,
        v.spec,
        { throttle, brake, steer: steerLeft - steerRight, handbrake },
        dt,
        this.layout.colliders,
        this.timeWeather.rainAmount,
        {
          worldCollision: this.world.collision,
          externalVehicles: allFootprints,
          selfVehicleId: v.instanceId,
          condition: activeCondition,
          upgrades: activeUpgrades,
        },
      );

      // Track distance driven stat
      this.saveData.stats.distanceDrivenKm +=
        Math.hypot(v.body.x - prevX, v.body.z - prevZ) / 1000;

      // Handle OBB traffic vehicle impact response & wanted heat
      if (v.body.hitExternalVehicleId?.startsWith('traffic_')) {
        const hitSpd = Math.max(v.body.impactSpeed, prevSpeed);
        this.traffic.resolveImpactFromPlayer(
          v.body.hitExternalVehicleId,
          -Math.sin(v.body.heading),
          -Math.cos(v.body.heading),
          hitSpd,
        );
        v.body.impactSpeed = Math.max(v.body.impactSpeed, hitSpd);

        // Hitting traffic at speed raises police heat!
        if (hitSpd > 10 && this.infractionCooldown <= 0) {
          this.infractionCooldown = 4.5;
          const escalated = this.police.reportInfraction(14);
          if (escalated > 0) {
            this.pushNotification('WANTED LEVEL', `VCPD Alert — ${escalated} Star${escalated > 1 ? 's' : ''}`, 'rose');
          }
        }
      }

      // Evaluate vehicle crash damage from collision severity (cooldown-protected)
      if (v.body.impactSpeed > 0) {
        this.applyImpactDamageToVehicle(v, v.body.impactSpeed);
      }

      // Subtle hood smoke cue for heavily or critically damaged active player vehicle
      const postCondition = this.getVehicleCondition(v.spec.id);
      if (postCondition < 50) {
        const critical = postCondition <= 24;
        const interval = critical ? 0.14 : 0.26;
        this.smokeEmitAccum += dt;
        if (this.smokeEmitAccum >= interval) {
          this.smokeEmitAccum = 0;
          const hoodDist = v.spec.length * 0.34;
          const hoodX = v.body.x - Math.sin(v.body.heading) * hoodDist;
          const hoodZ = v.body.z - Math.cos(v.body.heading) * hoodDist;
          const hoodY = evaluateWorldGroundY(hoodX, hoodZ) + v.spec.height * 0.68;
          this.markers.spawnSmokePuff(hoodX, hoodY, hoodZ, critical);
        }
      } else {
        this.smokeEmitAccum = 0;
      }

      // Impact feedback: hitstop + camera shake + sparks + impact synth + slight health loss on extreme crashes
      if (v.body.impactSpeed > 6.5) {
        const intensity = Math.min(1, v.body.impactSpeed / 24);
        this.sound.playImpact(intensity);
        this.cameraRig.addTrauma(intensity * 0.85);
        this.markers.spawnBurst(v.body.x, 0.8, v.body.z, Math.round(8 + intensity * 14), 0xfbbf24, 7.5);
        if (v.body.impactSpeed > 15) {
          this.hitstopTimer = 0.045;
          this.player.health = Math.max(15, this.player.health - Math.round(intensity * 10));
        }
      }

      // Tire screech on high-speed handbrake drift
      if (handbrake && Math.abs(v.body.speed) > 10 && this.brakeScreechCooldown <= 0) {
        this.brakeScreechCooldown = 0.28;
        this.sound.playBrakeScreech();
        this.markers.spawnBurst(v.body.x, 0.2, v.body.z, 3, 0xe2e8f0, 2.2);
      }

      // Keep hidden player synced to car position
      this.player.x = v.body.x;
      this.player.z = v.body.z;
      this.player.y = 0;
      this.player.heading = v.body.heading;
    } else {
      // ON-FOOT THIRD-PERSON PLAYER SIMULATION
      const fwd =
        (this.input.isHeld('KeyW') || this.input.isHeld('ArrowUp') ? 1 : 0) -
        (this.input.isHeld('KeyS') || this.input.isHeld('ArrowDown') ? 1 : 0);
      const right =
        (this.input.isHeld('KeyD') || this.input.isHeld('ArrowRight') ? 1 : 0) -
        (this.input.isHeld('KeyA') || this.input.isHeld('ArrowLeft') ? 1 : 0);
      const sprint = this.input.isHeld('ShiftLeft') || this.input.isHeld('ShiftRight');
      const jumpJustPressed = this.input.consumeJustPressed('Space');
      const jumpHeld = this.input.isHeld('Space');

      const vehicleCircles = [
        ...this.vehicles.map((v) => ({
          x: v.body.x,
          z: v.body.z,
          radius: Math.max(v.spec.width * 0.56, v.spec.length * 0.36),
        })),
        ...this.traffic.getObstaclePositions(),
      ];

      this.player.update({
        dt,
        moveForward: fwd,
        moveRight: right,
        sprint,
        jumpJustPressed,
        jumpHeld,
        cameraYaw: this.cameraRig.yaw,
        colliders: this.layout.colliders,
        vehicleCircles,
        worldCollision: this.world.collision,
        vehicleFootprints: allFootprints,
        onFootstep: (s) => this.sound.playFootstep(s),
        onJump: () => this.sound.playJump(),
      });
    }

    // Update all drivable vehicle 3D rigs (lights, wheels, suspension pitch/roll)
    const nightFactor = this.timeWeather.nightFactor;
    let closestVeh: DrivableVehicleEntity | null = null;
    let closestVehDist = 6.5;

    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];
      // Coasting deceleration for unoccupied cars
      if (v !== this.activeVehicle && Math.abs(v.body.speed) > 0.05) {
        v.body = stepVehiclePhysics(
          v.body,
          v.spec,
          { throttle: 0, brake: 0, steer: 0, handbrake: true },
          dt,
          this.layout.colliders,
          this.timeWeather.rainAmount,
          {
            worldCollision: this.world.collision,
            externalVehicles: allFootprints,
            selfVehicleId: v.instanceId,
            condition: this.getVehicleCondition(v.spec.id),
            upgrades: this.getVehicleUpgrades(v.spec.id),
          },
        );
      }

      v.rig.root.position.set(v.body.x, evaluateWorldGroundY(v.body.x, v.body.z), v.body.z);
      v.rig.root.rotation.y = v.body.heading;
      v.rig.bodyGroup.rotation.x = v.body.pitch;
      v.rig.bodyGroup.rotation.z = v.body.roll;
      v.rig.frontLeftPivot.rotation.y = v.body.steerAngle;
      v.rig.frontRightPivot.rotation.y = v.body.steerAngle;
      for (let w = 0; w < v.rig.wheels.length; w++) {
        v.rig.wheels[w].rotation.x = -v.body.wheelSpin;
      }

      const isDriven = v === this.activeVehicle;
      v.rig.headlightMat.emissiveIntensity = (isDriven ? 1.35 : 0.2) + nightFactor * 2.4;
      (v.rig.headlightBeam.material as THREE.MeshBasicMaterial).opacity =
        isDriven ? 0.06 + nightFactor * 0.28 : nightFactor * 0.08;
      v.rig.brakeLightMat.emissiveIntensity =
        v.body.braking || v.body.reversing ? 3.2 : (isDriven ? 0.85 : 0.25) + nightFactor * 1.15;

      if (!this.activeVehicle) {
        const d = dist2D(this.player.x, this.player.z, v.body.x, v.body.z);
        if (d < closestVehDist) {
          closestVehDist = d;
          closestVeh = v;
        }
      }
    }
    this.nearbyVehicle = closestVeh;

    // Update focus position & camera
    const focusX = this.activeVehicle ? this.activeVehicle.body.x : this.player.x;
    const focusZ = this.activeVehicle ? this.activeVehicle.body.z : this.player.z;
    const focusGroundY = evaluateWorldGroundY(focusX, focusZ);
    const focusY = this.activeVehicle ? focusGroundY : focusGroundY + this.player.y;
    const focusHeading = this.activeVehicle ? this.activeVehicle.body.heading : this.player.heading;
    const currentSpeed = this.activeVehicle ? this.activeVehicle.body.speed : 0;

    this.cameraRig.updateGameplay({
      dt,
      targetX: focusX,
      targetY: focusY,
      targetZ: focusZ,
      targetHeading: focusHeading,
      inVehicle: this.activeVehicle !== null,
      vehicleSpeed: currentSpeed,
      mouseDx,
      mouseDy,
      wheelDelta,
      sensitivity: this.saveData.settings.mouseSensitivity,
      environmentMeshes: this.world.environmentMeshesForCamera,
    });

    // Refresh vehicle footprints after player/vehicle movement for AI systems
    const updatedFootprints = this.collectVehicleFootprints();

    // Update living city systems
    this.timeWeather.update(dt, focusX, focusZ, this.world, focusHeading, currentSpeed);
    this.traffic.update(
      dt,
      focusX,
      focusZ,
      nightFactor,
      this.world.trafficSignals,
      this.world.collision,
      updatedFootprints,
    );

    const startledPed = this.pedestrians.update(
      dt,
      focusX,
      focusZ,
      this.activeVehicle !== null,
      currentSpeed,
      this.world.collision,
      updatedFootprints,
    );
    if (startledPed && this.infractionCooldown <= 0) {
      this.infractionCooldown = 4.0;
      const escalated = this.police.reportInfraction(12);
      if (escalated > 0) {
        this.pushNotification('RECKLESS DRIVING', `VCPD Notified — ${escalated} Star${escalated > 1 ? 's' : ''}`, 'rose');
      }
    }

    // Update Police Pursuit System
    const policeRes = this.police.update({
      dt,
      playerX: focusX,
      playerZ: focusZ,
      playerHeading: focusHeading,
      playerSpeed: currentSpeed,
      nightFactor,
      colliders: this.layout.colliders,
      worldCollision: this.world.collision,
    });

    if (policeRes.rammedPlayer) {
      this.sound.playImpact(0.75);
      this.cameraRig.addTrauma(0.65);
      this.markers.spawnBurst(focusX, 0.9, focusZ, 12, 0x38bdf8, 6);
      if (this.activeVehicle) {
        this.applyImpactDamageToVehicle(this.activeVehicle, 11.5);
      }
      this.player.health = Math.max(0, this.player.health - 9);
      if (this.player.health <= 0) {
        this.triggerOutcome('wasted');
        return;
      }
    }

    if (policeRes.escapedStars > 0) {
      const bonus = policeRes.escapedStars * 350;
      this.saveData.money += bonus;
      this.saveData.stats.maxWantedEscaped = Math.max(
        this.saveData.stats.maxWantedEscaped,
        policeRes.escapedStars,
      );
      this.sound.playCheckpoint();
      this.pushNotification('ESCAPED VCPD', `Wanted cleared! +$${bonus.toLocaleString()}`, 'emerald');
      this.persistNow();
    }

    if (policeRes.busted) {
      this.triggerOutcome('busted');
      return;
    }

    // Track district discovery
    const district = getDistrictAt(focusX, focusZ);
    if (!this.saveData.discoveredDistricts.includes(district)) {
      this.saveData.discoveredDistricts.push(district);
      this.saveData.money += 250;
      this.pushNotification(`DISCOVERED ${DISTRICT_NAMES[district].toUpperCase()}`, '+$250 Exploration Bonus', 'cyan');
      this.persistNow();
    }

    // Update Vice Token collectibles & swept-segment pickup detection (on foot or in vehicle)
    this.collectibles.update(dt, nightFactor);
    const hitTokens = this.collectibles.detectPickupsAlongSegment(
      prevCollectX,
      prevCollectZ,
      focusX,
      focusZ,
      this.activeVehicle !== null,
      this.saveData.collectedCollectibleIds,
    );
    if (hitTokens.length > 0) {
      for (let i = 0; i < hitTokens.length; i++) {
        const res = collectViceToken({
          tokenId: hitTokens[i].id,
          collectedIds: this.saveData.collectedCollectibleIds,
          money: this.saveData.money,
        });
        if (!res.collected || !res.token) continue;

        this.saveData.collectedCollectibleIds = res.nextCollectedIds;
        this.saveData.money = res.nextMoney;
        this.collectibles.markCollected(res.token.id);

        const burstY = getViceTokenWorldY(res.token);
        this.markers.spawnBurst(res.token.x, burstY, res.token.z, 18, 0xfbbf24, 6.4);
        this.markers.spawnBurst(res.token.x, burstY, res.token.z, 10, 0x2dd4bf, 5.2);

        const distLabel = COLLECTIBLE_DISTRICT_LABELS[res.token.district];
        if (res.completedAll) {
          this.markers.spawnBurst(res.token.x, burstY + 0.5, res.token.z, 22, 0x10b981, 8.2);
          this.sound.playDistrictCompleteFanfare();
          this.pushNotification(
            'ALL 25 VICE TOKENS COLLECTED!',
            `${distLabel} Complete · +$${res.totalReward.toLocaleString()} ($${res.tokenReward} + $${res.districtBonus} Bonus) · ${res.totalCollectedCount}/${res.totalCount}`,
            'emerald',
          );
        } else if (res.completedDistrict) {
          this.markers.spawnBurst(res.token.x, burstY + 0.4, res.token.z, 16, 0x10b981, 7.4);
          this.sound.playDistrictCompleteFanfare();
          this.pushNotification(
            `${distLabel.toUpperCase()} TOKENS COMPLETE`,
            `+$${res.totalReward.toLocaleString()} ($${res.tokenReward} + $${res.districtBonus} Bonus) · Total ${res.totalCollectedCount}/${res.totalCount}`,
            'emerald',
          );
        } else {
          this.sound.playCollectiblePickup();
          this.pushNotification(
            `VICE TOKEN COLLECTED (+$${res.tokenReward})`,
            `${distLabel} ${res.districtCollectedCount}/${res.districtTotalCount} · Total ${res.totalCollectedCount}/${res.totalCount}`,
            'cyan',
          );
        }
      }
      this.persistNow();
      this.emitHudSnapshot();
    }

    // Update Street Activities (5 Speed Traps + 5 Drift Zones)
    this.streetActivities.updateVisuals(dt, nightFactor);
    const activeVeh = this.activeVehicle;
    const actStep = this.streetActivities.stepPlayerVehicle({
      dt,
      inVehicle: activeVeh !== null,
      prevX: prevCollectX,
      prevZ: prevCollectZ,
      currX: focusX,
      currZ: focusZ,
      heading: activeVeh ? activeVeh.body.heading : this.player.heading,
      vx: activeVeh ? activeVeh.body.vx : 0,
      vz: activeVeh ? activeVeh.body.vz : 0,
      forwardSpeedMs: activeVeh ? activeVeh.body.speed : 0,
    });

    if (actStep.driftZoneStarted) {
      this.sound.playDriftZoneStart();
      this.emitHudSnapshot();
    }

    if (actStep.completed.length > 0) {
      for (let i = 0; i < actStep.completed.length; i++) {
        const ev = actStep.completed[i];
        const res = submitStreetActivityResult({
          activityId: ev.activity.id,
          score: ev.score,
          records: this.saveData.streetActivityRecords,
          money: this.saveData.money,
        });
        if (!res.accepted || !res.activity) continue;

        this.saveData.streetActivityRecords = res.nextRecords;
        this.saveData.money = res.nextMoney;

        if (res.activity.type === 'speed_trap') {
          this.sound.playSpeedTrapTrigger();
        }
        this.sound.playActivityResult(
          res.achievedMedal,
          res.isNewPersonalBest,
          res.rewardEarned,
        );

        if (res.achievedMedal !== 'none') {
          const burstColor =
            res.achievedMedal === 'gold'
              ? 0xfbbf24
              : res.achievedMedal === 'silver'
                ? 0xe2e8f0
                : 0xf59e0b;
          this.markers.spawnBurst(focusX, focusGroundY + 1.6, focusZ, 18, burstColor, 7.2);
          if (res.rewardEarned > 0) {
            this.markers.spawnBurst(focusX, focusGroundY + 1.9, focusZ, 12, 0x2dd4bf, 6.0);
          }
        }

        const unit = res.activity.type === 'speed_trap' ? 'KM/H' : 'PTS';
        const medalLabel = formatActivityMedalLabel(res.achievedMedal);
        let subtitle: string;
        if (res.achievedMedal !== 'none') {
          if (res.rewardEarned > 0 && res.isNewPersonalBest) {
            subtitle = `${res.score} ${unit} · NEW PERSONAL BEST — ${medalLabel} (+$${res.rewardEarned})`;
          } else if (res.rewardEarned > 0) {
            subtitle = `${res.score} ${unit} · ${medalLabel} (+$${res.rewardEarned})`;
          } else if (res.isNewPersonalBest) {
            subtitle = `${res.score} ${unit} · NEW PERSONAL BEST — ${medalLabel} · NO REWARD`;
          } else {
            subtitle = `${res.score} ${unit} · ${medalLabel} — NO REWARD`;
          }
        } else if (res.activity.type === 'drift_zone' && res.score === 0) {
          subtitle = `0 PTS · SLIDE SIDEWAYS TO SCORE (BRONZE: ${res.activity.thresholds.bronze})`;
        } else {
          subtitle = `${res.score} ${unit} · NEED ${res.activity.thresholds.bronze} ${unit} FOR BRONZE`;
        }

        const accent: HudNotification['accent'] =
          res.rewardEarned > 0
            ? 'emerald'
            : res.achievedMedal === 'gold' || res.isNewPersonalBest
              ? 'gold'
              : 'cyan';

        this.pushNotification(res.activity.name.toUpperCase(), subtitle, accent);
      }
      this.persistNow();
      this.emitHudSnapshot();
    }

    // Update Dynamic World Events through the single existing game loop (pauses cleanly when not Playing)
    const evSnap = this.dynamicEventSnapshot;
    evSnap.dt = dt;
    evSnap.gameState = this.gameState;
    evSnap.playerX = focusX;
    evSnap.playerZ = focusZ;
    evSnap.playerHeading = activeVeh ? activeVeh.body.heading : this.player.heading;
    evSnap.playerHealth = this.player.health;
    evSnap.inVehicle = activeVeh !== null;
    evSnap.vehicleSpecId = activeVeh ? activeVeh.spec.id : null;
    evSnap.vehicleSpeedMs = activeVeh ? Math.hypot(activeVeh.body.vx, activeVeh.body.vz) : 0;
    evSnap.vehicleCondition = activeVeh
      ? this.getVehicleCondition(activeVeh.spec.id)
      : MAX_VEHICLE_CONDITION;
    evSnap.district = getDistrictAt(focusX, focusZ);
    evSnap.wantedStars = this.police.wanted.stars;
    evSnap.timeHours = this.timeWeather.timeHours;
    evSnap.weather = this.timeWeather.weather;
    evSnap.hasActiveMission =
      this.missionProgress.stage !== 'idle' && this.missionProgress.stage !== 'completed';
    evSnap.hasActiveStreetActivity = this.streetActivities.getActiveDriftZoneId() !== null;
    evSnap.actionJustPressed = eventActionPressed;
    this.streetRaces.setFrameEnvironment(updatedFootprints, this.timeWeather.rainAmount);
    this.civilianAssistance.setFrameEnvironment(updatedFootprints, this.timeWeather.rainAmount);
    this.policeEncounters.setFramePoliceState(
      this.police.getPursuitTelemetry(),
      policeRes.escapedStars,
    );
    this.policeEncounters.syncWantedResponse(this.dynamicEvents, evSnap);
    this.dynamicEvents.update(evSnap);
    this.roadIncidents.updateVisuals(dt, nightFactor, (sx, sy, sz, critical) => {
      this.markers.spawnSmokePuff(sx, sy, sz, critical);
    });
    this.streetRaces.updateVisuals(dt, nightFactor);
    this.civilianAssistance.updateVisuals(dt, nightFactor);
    this.policeEncounters.updateVisuals(dt, nightFactor);

    // Update Mission Progression & 3D World Markers
    this.updateMissionStep(dt, focusX, focusZ);
    this.markers.update(dt);

    // Continuous procedural audio
    const maxSpd = this.activeVehicle
      ? this.activeVehicle.spec.maxSpeed *
        getVehicleUpgradeModifiers(this.getVehicleUpgrades(this.activeVehicle.spec.id)).maxSpeedScale
      : 35;
    this.sound.updateContinuous({
      dt,
      inVehicle: this.activeVehicle !== null,
      speedRatio: Math.min(1, Math.abs(currentSpeed) / maxSpd),
      throttle: throttleActive,
      braking: brakingActive,
      rainAmount: this.timeWeather.rainAmount,
      sirenProximity: this.police.closestSirenProximity,
      playing: true,
    });

    // Periodic autosave every 15 seconds
    this.saveAccum += dt;
    if (this.saveAccum >= 15) {
      this.saveAccum = 0;
      this.persistNow();
    }

    // Throttled HUD snapshot push (~10Hz)
    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.1) {
      this.hudEmitAccum = 0;
      this.emitHudSnapshot();
    }
  }

  private updateMissionStep(dt: number, px: number, pz: number): void {
    const def = getMissionById(this.missionProgress.missionId);
    if (!def || this.missionProgress.stage === 'idle' || this.missionProgress.stage === 'completed') {
      this.markers.setCheckpoint(0, 0, false);
      this.markers.setCarMarker(0, 0, false);
      return;
    }

    const res = stepMissionProgress(
      this.missionProgress,
      px,
      pz,
      this.activeVehicle !== null,
      dt,
    );
    this.missionProgress = res.state;

    if (res.enteredVehicleStep) {
      this.sound.playCheckpoint();
      this.pushNotification('VELOCE GT ACQUIRED', 'Follow the gold beacons along Ocean Drive', 'gold');
    }

    if (res.checkpointReached && !res.missionCompleted) {
      this.sound.playCheckpoint();
      this.markers.spawnBurst(px, 1.8, pz, 18, 0xfde047, 8);
      const cp = def.checkpoints[this.missionProgress.checkpointIndex];
      if (cp) {
        this.pushNotification(
          `CHECKPOINT ${this.missionProgress.checkpointIndex}/${def.checkpoints.length}`,
          `Next: ${cp.label}`,
          'gold',
        );
      }
      this.persistNow();
    }

    if (res.missionFailedTimeout) {
      this.pushNotification('TIME EXPIRED', `${def.title} failed — Restart from Pause menu`, 'rose');
      this.missionProgress = createMissionProgress(null, this.activeVehicle !== null, 0);
      this.persistNow();
      this.markers.setCheckpoint(0, 0, false);
      this.emitHudSnapshot();
      return;
    }

    if (res.missionCompleted) {
      this.completeMission(def);
      return;
    }

    // Position 3D world beacons
    if (this.missionProgress.stage === 'find_vehicle') {
      const starterCar = this.vehicles[0];
      if (starterCar) {
        this.markers.setCarMarker(starterCar.body.x, starterCar.body.z, true);
      }
      this.markers.setCheckpoint(0, 0, false);
    } else {
      this.markers.setCarMarker(0, 0, false);
      const cp = def.checkpoints[this.missionProgress.checkpointIndex];
      if (cp) {
        this.markers.setCheckpoint(cp.x, cp.z, true, cp.radius);
      }
    }
  }

  private completeMission(def: NonNullable<ReturnType<typeof getMissionById>>): void {
    this.dynamicEvents.cancelActiveEvents(true);
    this.sound.playMissionComplete();
    this.markers.setCheckpoint(0, 0, false);
    this.markers.setCarMarker(0, 0, false);
    this.markers.spawnBurst(this.player.x, 2.2, this.player.z, 32, 0xfbbf24, 10);

    this.saveData.money += def.reward;
    if (!this.saveData.completedMissionIds.includes(def.id)) {
      this.saveData.completedMissionIds.push(def.id);
    }
    this.saveData.stats.missionsCompleted += 1;

    const clearSec = Math.round(this.missionProgress.elapsedSec * 10) / 10;
    const prevBest = this.saveData.bestTimes[def.id];
    if (!prevBest || clearSec < prevBest) {
      this.saveData.bestTimes[def.id] = clearSec;
    }

    let unlockedName: string | undefined;
    if (def.unlockVehicleId && !this.saveData.unlockedVehicleIds.includes(def.unlockVehicleId)) {
      this.saveData.unlockedVehicleIds.push(def.unlockVehicleId);
      if (this.saveData.vehicleConditions[def.unlockVehicleId] === undefined) {
        this.saveData.vehicleConditions[def.unlockVehicleId] = MAX_VEHICLE_CONDITION;
      }
      if (!this.saveData.vehicleUpgrades[def.unlockVehicleId]) {
        this.saveData.vehicleUpgrades[def.unlockVehicleId] = createStockUpgrades();
      }
      unlockedName = VEHICLE_CATALOG[def.unlockVehicleId]?.name;
    }

    this.police.resetDynamicResponseMode();
    this.police.clearWanted();
    this.saveData.activeMissionId = null;
    this.saveData.activeCheckpointIndex = 0;
    this.persistNow();

    this.gameOverSummary = {
      outcome: 'mission_complete',
      title: `${def.title} COMPLETE`,
      subtitle: unlockedName
        ? `Unlocked ${unlockedName} in your Garage`
        : 'Reward deposited to your Vice account',
      reward: def.reward,
      timeElapsedSec: clearSec,
      unlockedVehicleName: unlockedName,
      stats: [
        { label: 'CLEAR TIME', value: `${clearSec.toFixed(1)}s` },
        { label: 'REWARD', value: `+$${def.reward.toLocaleString()}` },
        { label: 'BALANCE', value: `$${this.saveData.money.toLocaleString()}` },
      ],
    };
    this.setGameState(GameState.GameOver);
  }

  private triggerOutcome(outcome: 'busted' | 'wasted'): void {
    this.streetActivities.cancelActiveActivities(true);
    const activeEv = this.dynamicEvents.getActiveEvent();
    if (activeEv && activeEv.definition.category === DynamicEventCategory.PoliceEncounter) {
      this.dynamicEvents.failEvent(activeEv.id, 'objective_failed');
    }
    this.dynamicEvents.cancelActiveEvents(true);
    this.police.resetDynamicResponseMode();
    this.sound.playImpact(0.95);
    const fine = Math.min(this.saveData.money, outcome === 'busted' ? 400 : 300);
    this.saveData.money = Math.max(0, this.saveData.money - fine);
    this.police.clearWanted();
    this.persistNow();

    this.gameOverSummary = {
      outcome,
      title: outcome === 'busted' ? 'BUSTED BY VCPD' : 'WRECKED',
      subtitle:
        outcome === 'busted'
          ? 'Vice Coastal Police impounded your ride and issued a citation.'
          : 'You took too much impact damage. Recover at Ocean Drive.',
      reward: -fine,
      timeElapsedSec: Math.round(this.missionProgress.elapsedSec),
      stats: [
        { label: 'FINE', value: `-$${fine.toLocaleString()}` },
        { label: 'BALANCE', value: `$${this.saveData.money.toLocaleString()}` },
        { label: 'MISSIONS', value: `${this.saveData.completedMissionIds.length}/${MISSIONS.length}` },
      ],
    };
    this.setGameState(GameState.GameOver);
  }

  // -------------------------------------------------------
  // HUD SNAPSHOT BUILDER
  // -------------------------------------------------------

  private emitHudSnapshot(): void {
    const px = this.activeVehicle ? this.activeVehicle.body.x : this.player.x;
    const pz = this.activeVehicle ? this.activeVehicle.body.z : this.player.z;
    const pHeading = this.activeVehicle ? this.activeVehicle.body.heading : this.player.heading;
    const district = getDistrictAt(px, pz);

    const def = getMissionById(this.missionProgress.missionId);
    let missionTitle: string | null = null;
    let missionObjective: string | null = null;
    let missionProgressText: string | null = null;
    let missionTargetPos: { x: number; z: number } | null = null;

    if (def && this.missionProgress.stage !== 'idle' && this.missionProgress.stage !== 'completed') {
      missionTitle = def.title;
      if (this.missionProgress.stage === 'find_vehicle') {
        missionObjective = 'Find & enter the marked Veloce GT on Ocean Drive [F]';
        missionProgressText = `0/${def.checkpoints.length}`;
        const starter = this.vehicles[0];
        if (starter) missionTargetPos = { x: starter.body.x, z: starter.body.z };
      } else {
        const cp = def.checkpoints[this.missionProgress.checkpointIndex];
        if (cp) {
          missionObjective =
            def.requiresVehicle && !this.activeVehicle
              ? `Get into a vehicle and head to ${cp.label}`
              : `Drive to ${cp.label}`;
          missionProgressText = `${this.missionProgress.checkpointIndex}/${def.checkpoints.length}`;
          missionTargetPos = { x: cp.x, z: cp.z };
        }
      }
    }

    // Build minimap blips (collectibles & street activities draw beneath mission/vehicle/police markers)
    const blips: MinimapBlip[] = [];
    const collectedTokenSet = new Set(this.saveData.collectedCollectibleIds);
    for (let i = 0; i < VICE_TOKENS.length; i++) {
      const tok = VICE_TOKENS[i];
      if (collectedTokenSet.has(tok.id)) continue;
      blips.push({
        x: tok.x,
        z: tok.z,
        kind: 'collectible',
        color: '#2dd4bf',
      });
    }
    for (let i = 0; i < STREET_ACTIVITIES.length; i++) {
      const act = STREET_ACTIVITIES[i];
      const rec = this.saveData.streetActivityRecords[act.id];
      blips.push({
        x: act.x,
        z: act.z,
        kind: 'activity',
        color: act.type === 'speed_trap' ? '#22d3ee' : '#e879f9',
        activityType: act.type,
        medal: rec ? rec.bestMedal : 'none',
      });
    }
    const eventMarkers = this.dynamicEvents.getMinimapMarkers();
    for (let i = 0; i < eventMarkers.length; i++) {
      const m = eventMarkers[i];
      if (
        m.category === DynamicEventCategory.StreetRace &&
        m.state === DynamicEventState.Active
      ) {
        const raceBlips = this.streetRaces.getActiveRaceMinimapBlips(m.eventId);
        for (let j = 0; j < raceBlips.length; j++) {
          blips.push(raceBlips[j]);
        }
        continue;
      }
      if (m.category === DynamicEventCategory.CivilianAssistance) {
        const inst = this.dynamicEvents.getEventInstance(m.eventId);
        if (inst) {
          const assistBlips = this.civilianAssistance.getMinimapBlipsForEvent(inst);
          for (let j = 0; j < assistBlips.length; j++) {
            blips.push(assistBlips[j]);
          }
          continue;
        }
      }
      if (m.category === DynamicEventCategory.PoliceEncounter) {
        const inst = this.dynamicEvents.getEventInstance(m.eventId);
        if (inst) {
          const policeBlips = this.policeEncounters.getMinimapBlipsForEvent(inst);
          for (let j = 0; j < policeBlips.length; j++) {
            blips.push(policeBlips[j]);
          }
        }
        continue;
      }
      blips.push({
        x: m.x,
        z: m.z,
        kind: 'event',
        color: m.color,
        label: m.label,
        eventCategory: m.category,
        markerRole: m.markerRole,
      });
    }
    if (missionTargetPos) {
      blips.push({
        x: missionTargetPos.x,
        z: missionTargetPos.z,
        kind: 'mission',
        color: '#fbbf24',
      });
    }
    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];
      if (v === this.activeVehicle) continue;
      blips.push({
        x: v.body.x,
        z: v.body.z,
        kind: 'vehicle',
        color: '#38bdf8',
      });
    }
    blips.push(...this.police.getActiveBlips());

    let interactionPrompt: string | null = null;
    if (this.gameState === GameState.Playing) {
      const playerSpeedMs = this.activeVehicle
        ? Math.hypot(this.activeVehicle.body.vx, this.activeVehicle.body.vz)
        : 0;
      const activeEvent = this.dynamicEvents.getActiveEvent();
      const hasActiveMission =
        this.missionProgress.stage !== 'idle' && this.missionProgress.stage !== 'completed';
      const hasActiveStreetActivity = this.streetActivities.getActiveDriftZoneId() !== null;
      const incidentPrompt = this.roadIncidents.getContextualPrompt({
        activeEvent,
        playerX: px,
        playerZ: pz,
        inVehicle: this.activeVehicle !== null,
        vehicleSpeedMs: playerSpeedMs,
      });
      const racePrompt = this.streetRaces.getContextualPrompt({
        availableInstances: this.dynamicEvents.getAllInstances(),
        activeEvent,
        playerX: px,
        playerZ: pz,
        inVehicle: this.activeVehicle !== null,
        vehicleSpeedMs: playerSpeedMs,
        hasActiveMission,
        hasActiveStreetActivity,
      });
      const assistancePrompt = this.civilianAssistance.getContextualPrompt({
        availableInstances: this.dynamicEvents.getAllInstances(),
        activeEvent,
        playerX: px,
        playerZ: pz,
        inVehicle: this.activeVehicle !== null,
        vehicleSpeedMs: playerSpeedMs,
        hasActiveMission,
        hasActiveStreetActivity,
      });
      const policePrompt = this.policeEncounters.getContextualPrompt({
        availableInstances: this.dynamicEvents.getAllInstances(),
        activeEvent,
        playerX: px,
        playerZ: pz,
        inVehicle: this.activeVehicle !== null,
        vehicleSpeedMs: playerSpeedMs,
        wantedStars: this.police.wanted.stars,
        hasActiveMission,
        hasActiveStreetActivity,
      });
      const eventPrompt = incidentPrompt ?? racePrompt ?? assistancePrompt ?? policePrompt;
      if (!this.activeVehicle && this.nearbyVehicle && eventPrompt) {
        interactionPrompt = `${eventPrompt} · [F] Enter ${this.nearbyVehicle.spec.name}`;
      } else if (eventPrompt) {
        interactionPrompt = eventPrompt;
      } else if (!this.activeVehicle && this.nearbyVehicle) {
        interactionPrompt = `Press [F] to Enter ${this.nearbyVehicle.spec.name}`;
      }
    }

    const speedKmh = this.activeVehicle
      ? Math.round(Math.abs(this.activeVehicle.body.speed) * 3.6)
      : 0;
    const gear = this.activeVehicle
      ? computeGearLabel(this.activeVehicle.body.speed, this.activeVehicle.body.reversing)
      : 'N';
    const activeCond = this.activeVehicle
      ? this.getVehicleCondition(this.activeVehicle.spec.id)
      : MAX_VEHICLE_CONDITION;
    const activeCondDesc = describeVehicleCondition(activeCond);

    this.onHudUpdate({
      gameState: this.gameState,
      district,
      districtName: DISTRICT_NAMES[district],
      money: this.saveData.money,
      health: Math.round(this.player.health),
      maxHealth: this.player.maxHealth,
      wantedStars: this.police.wanted.stars,
      wantedEscaping: this.police.wanted.escaping,
      wantedCooldownRatio:
        this.police.wanted.escapeDuration > 0
          ? Math.min(1, this.police.wanted.escapeTimer / this.police.wanted.escapeDuration)
          : 0,
      inVehicle: this.activeVehicle !== null,
      vehicleName: this.activeVehicle ? this.activeVehicle.spec.name : '',
      vehicleCondition: activeCond,
      vehicleConditionLabel: activeCondDesc.shortLabel,
      speedKmh,
      gear,
      handbrake: this.activeVehicle ? this.activeVehicle.body.handbrake : false,
      cameraMode: this.cameraRig.viewMode,
      interactionPrompt,
      playerX: px,
      playerZ: pz,
      playerHeading: pHeading,
      timeHours: this.timeWeather.timeHours,
      timeLabel: `${formatTimeHours(this.timeWeather.timeHours)} · ${getTimePhaseName(this.timeWeather.timeHours)}`,
      weather: this.timeWeather.weather,
      missionTitle,
      missionObjective,
      missionProgressText,
      missionTimerSec: this.missionProgress.remainingSec,
      missionTargetPos,
      blips,
      notification: this.notification,
      completedMissionIds: [...this.saveData.completedMissionIds],
      unlockedVehicleIds: [...this.saveData.unlockedVehicleIds],
      vehicleConditions: { ...this.saveData.vehicleConditions },
      vehicleUpgrades: cloneVehicleUpgradesMap(this.saveData.vehicleUpgrades),
      collectedCollectibleIds: [...this.saveData.collectedCollectibleIds],
      streetActivityRecords: cloneStreetActivityRecords(this.saveData.streetActivityRecords),
      activeStreetActivity: this.streetActivities.getActiveHudSnapshot(
        this.saveData.streetActivityRecords,
      ),
      activeDynamicEvent: this.policeEncounters.enrichHudSummary(
        this.civilianAssistance.enrichHudSummary(
          this.streetRaces.enrichHudSummary(
            this.dynamicEvents.getActiveHudSummary(),
          ),
          px,
          pz,
        ),
      ),
      activeMissionId: this.missionProgress.missionId,
      gameOverSummary: this.gameOverSummary,
      pointerLocked: this.input.isPointerLocked(),
      fps: Math.round(this.fpsSmooth),
    });
  }

  private handleResize(): void {
    const w = this.mountEl.clientWidth || window.innerWidth;
    const h = this.mountEl.clientHeight || window.innerHeight;
    const targetPr = this.computeTargetPixelRatio(this.saveData.settings);
    this.cameraRig.resize(w / Math.max(1, h));
    this.renderer.setPixelRatio(targetPr);
    this.renderer.setSize(w, h);
    if (this.postPipeline) {
      this.postPipeline.setSize(w, h, targetPr);
    }
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('resize', this.boundResize);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.boundContextLost, false);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.boundContextRestored, false);
    if (this.renderDebugEnabled && typeof window !== 'undefined' && window.__VICE_RENDER_DEBUG__) {
      delete window.__VICE_RENDER_DEBUG__;
    }
    this.input.detach();
    this.sound.dispose();
    this.world.dispose();
    this.textures.dispose();
    this.player.dispose();
    this.traffic.dispose();
    this.pedestrians.dispose();
    this.police.dispose();
    this.timeWeather.dispose();
    this.markers.dispose();
    this.collectibles.dispose();
    this.streetActivities.dispose();
    this.dynamicEvents.dispose();
    this.roadIncidents.dispose();
    this.streetRaces.dispose();
    if (this.vehicleParcelParent && this.vehicleParcelMesh) {
      this.vehicleParcelParent.remove(this.vehicleParcelMesh);
    }
    this.vehicleParcelParent = null;
    this.vehicleParcelMesh = null;
    this.civilianAssistance.dispose();
    this.policeEncounters.dispose();
    disposeRoadIncidentSharedResources();
    disposeStreetRaceSharedResources();
    disposeCivilianAssistanceSharedResources();
    disposePoliceEncounterSharedResources();
    for (const v of this.vehicles) v.rig.dispose();
    disposeSharedVehicleResources();
    this.postPipeline.dispose();
    this.envReflections.dispose();
    this.renderer.dispose();
    this.mountEl.innerHTML = '';
  }
}
