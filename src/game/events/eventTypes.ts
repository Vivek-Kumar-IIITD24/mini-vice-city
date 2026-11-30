import {
  DistrictId,
  DynamicEventOutcome,
  DynamicEventsSaveData,
  GameState,
  HudNotification,
  Vec2,
  WeatherType,
} from '../types';

/**
 * Supported dynamic world event categories for Phase 2G-3A and future encounter phases.
 */
export enum DynamicEventCategory {
  RoadIncident = 'road_incident',
  StreetRace = 'street_race',
  CivilianAssistance = 'civilian_assistance',
  PoliceEncounter = 'police_encounter',
}

/**
 * Strict lifecycle states for every dynamic world event instance.
 */
export enum DynamicEventState {
  Inactive = 'inactive',
  Available = 'available',
  Active = 'active',
  Completed = 'completed',
  Failed = 'failed',
  Expired = 'expired',
  Cooldown = 'cooldown',
}

export type DynamicEventFailureReason =
  | 'timeout'
  | 'abandoned'
  | 'player_ineligible'
  | 'objective_failed'
  | 'cancelled';

export type DynamicEventAudioCue =
  | 'event_available'
  | 'event_start'
  | 'event_progress'
  | 'event_complete'
  | 'event_fail'
  | 'race_countdown'
  | 'race_go'
  | 'race_checkpoint'
  | 'race_win'
  | 'race_loss'
  | 'assistance_accept'
  | 'assistance_pickup'
  | 'assistance_deliver'
  | 'assistance_escort_start'
  | 'police_checkpoint_discover'
  | 'police_checkpoint_accept'
  | 'police_checkpoint_clear'
  | 'police_checkpoint_refused'
  | 'police_dispatch'
  | 'police_pursuit_escalate'
  | 'police_evaded';

export interface DynamicEventRewardConfig {
  readonly money: number;
  readonly bonusMoney?: number;
  readonly wantedHeatDelta?: number;
  readonly label?: string;
}

export interface DynamicEventSpawnConditions {
  readonly minDistanceFromPlayer?: number;
  readonly maxDistanceFromPlayer?: number;
  readonly requireInVehicle?: boolean;
  readonly forbidInVehicle?: boolean;
  readonly minWantedStars?: number;
  readonly maxWantedStars?: number;
  readonly forbidDuringMission?: boolean;
  readonly forbidDuringStreetActivity?: boolean;
  readonly allowedWeather?: readonly WeatherType[];
  readonly timeRangeHours?: { readonly start: number; readonly end: number };
  readonly weight?: number;
}

export type RoadIncidentStyle = 'accident' | 'stranded_vehicle' | 'blocked_lane';

export interface RoadIncidentCategoryConfig {
  readonly kind: DynamicEventCategory.RoadIncident;
  readonly incidentStyle: RoadIncidentStyle;
  readonly roadAxis?: 'ns' | 'ew';
  readonly laneOffset?: number;
  readonly requiresOnFoot?: boolean;
  readonly interactionDistance?: number;
  readonly interactionOffset?: Vec2;
  readonly clearanceRadius?: number;
}

export interface StreetRaceCheckpointSpec {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  readonly label?: string;
}

export interface StreetRaceCategoryConfig {
  readonly kind: DynamicEventCategory.StreetRace;
  readonly opponentCount: number;
  readonly startHeading: number;
  readonly checkpointPositions: readonly StreetRaceCheckpointSpec[];
  readonly finishPosition: StreetRaceCheckpointSpec;
  readonly aiWaypoints?: readonly Vec2[];
  readonly countdownDurationSec?: number;
  readonly routeCorridorRadius?: number;
  readonly entryFee?: number;
}

export type CivilianAssistanceStyle = 'escort' | 'delivery' | 'rescue';

export interface CivilianAssistanceCategoryConfig {
  readonly kind: DynamicEventCategory.CivilianAssistance;
  readonly assistanceStyle: CivilianAssistanceStyle;
  readonly destination?: Vec2;
  readonly interactionDistance?: number;
  readonly requiresOnFootForAccept?: boolean;
  readonly requiresVehicle?: boolean;
  readonly followMaxDistance?: number;
  readonly gracePeriodSec?: number;
  readonly npcVariantIndex?: number;
  readonly safeWaypoints?: readonly Vec2[];
  readonly escortWaypoints?: readonly Vec2[];
  readonly pickupLabel?: string;
  readonly destinationLabel?: string;
  readonly escortColor?: number;
}

export type PoliceEncounterStyle =
  | 'suspicious_activity'
  | 'patrol_response'
  | 'pursuit';

export interface PoliceEncounterCategoryConfig {
  readonly kind: DynamicEventCategory.PoliceEncounter;
  readonly encounterStyle: PoliceEncounterStyle;
  readonly triggerWantedStars?: number;
  readonly maxWantedStars?: number;
  readonly roadAxis?: 'ns' | 'ew';
  readonly shoulderSign?: 1 | -1;
  readonly cruiserHeading?: number;
  readonly stopOffset?: Vec2;
  readonly interactionDistance?: number;
  readonly acceptMaxSpeedMs?: number;
  readonly inspectionDurationSec?: number;
  readonly gracePeriodSec?: number;
  readonly refusalHeatDelta?: number;
  readonly refusalMinStars?: number;
  readonly checkpointLabel?: string;
}

export type DynamicEventCategoryConfig =
  | RoadIncidentCategoryConfig
  | StreetRaceCategoryConfig
  | CivilianAssistanceCategoryConfig
  | PoliceEncounterCategoryConfig;

/**
 * Static definition for a dynamic world encounter.
 * Future event phases register definitions matching this contract without modifying the manager.
 */
export interface DynamicEventDefinition {
  readonly id: string;
  readonly category: DynamicEventCategory;
  readonly name: string;
  readonly description: string;
  readonly district: DistrictId;
  readonly position: Vec2;
  readonly direction?: Vec2;
  readonly activationRadius: number;
  readonly abandonRadius?: number;
  readonly availableDurationSec: number;
  readonly activeDurationSec: number | null;
  readonly cooldownSec: number;
  readonly reward: DynamicEventRewardConfig;
  readonly repeatable: boolean;
  readonly requiresVehicle: boolean;
  readonly canAbandon: boolean;
  readonly spawnConditions?: DynamicEventSpawnConditions;
  readonly categoryConfig?: DynamicEventCategoryConfig;
}

/**
 * Per-frame gameplay snapshot supplied to the DynamicEventManager from GameEngine.
 * Designed to be mutated in-place by GameEngine to avoid per-frame allocations.
 */
export interface DynamicEventWorldSnapshot {
  dt: number;
  gameState: GameState;
  playerX: number;
  playerZ: number;
  playerHeading: number;
  playerHealth: number;
  inVehicle: boolean;
  vehicleSpecId: string | null;
  vehicleSpeedMs: number;
  vehicleCondition: number;
  district: DistrictId;
  wantedStars: number;
  timeHours: number;
  weather: WeatherType;
  hasActiveMission: boolean;
  hasActiveStreetActivity: boolean;
  actionJustPressed: boolean;
}

/**
 * Live runtime instance managed by DynamicEventManager. Never persisted directly.
 */
export interface DynamicEventRuntimeInstance {
  readonly id: string;
  readonly definition: DynamicEventDefinition;
  state: DynamicEventState;
  stateElapsedSec: number;
  cooldownRemainingSec: number;
  progress: number;
  objectiveText: string | null;
  rewardIssued: boolean;
  completionCount: number;
  failureCount: number;
  lastOutcome: DynamicEventOutcome | null;
  lastCompletedAt: number | null;
}

/**
 * Safe action surface exposed to registered event handlers during callbacks.
 */
export interface DynamicEventActionContext {
  setProgress(progress01: number, objectiveText?: string | null): void;
  complete(bonusMoney?: number): boolean;
  fail(reason: DynamicEventFailureReason): boolean;
  notify(
    title: string,
    subtitle: string | undefined,
    accent: HudNotification['accent'],
  ): void;
  playAudio(cue: DynamicEventAudioCue): void;
}

/**
 * Extension hook implemented by future event modules (Phase 2G-3B+).
 */
export interface DynamicEventHandler {
  canSpawn?(
    definition: DynamicEventDefinition,
    world: Readonly<DynamicEventWorldSnapshot>,
    occupiedInstances?: readonly DynamicEventRuntimeInstance[],
  ): boolean;
  canActivate?(
    instance: Readonly<DynamicEventRuntimeInstance>,
    world: Readonly<DynamicEventWorldSnapshot>,
  ): boolean;
  onMakeAvailable?(
    instance: Readonly<DynamicEventRuntimeInstance>,
    ctx: DynamicEventActionContext,
  ): void;
  onActivate?(
    instance: Readonly<DynamicEventRuntimeInstance>,
    world: Readonly<DynamicEventWorldSnapshot>,
    ctx: DynamicEventActionContext,
  ): void;
  onUpdateActive?(
    instance: Readonly<DynamicEventRuntimeInstance>,
    world: Readonly<DynamicEventWorldSnapshot>,
    ctx: DynamicEventActionContext,
  ): void;
  onCleanup?(
    instance: Readonly<DynamicEventRuntimeInstance>,
    terminalState: DynamicEventState,
    ctx: DynamicEventActionContext,
  ): void;
}

/**
 * Host integration bridge connecting DynamicEventManager to GameEngine systems
 * (economy, HUD notifications, audio, and save persistence).
 */
export interface DynamicEventHostBridge {
  grantReward(
    amount: number,
    eventId: string,
    category: DynamicEventCategory,
  ): boolean;
  pushNotification(
    title: string,
    subtitle: string | undefined,
    accent: HudNotification['accent'],
  ): void;
  playAudio(cue: DynamicEventAudioCue): void;
  onPersistenceChanged?(data: DynamicEventsSaveData): void;
}

/**
 * Clean minimap marker projection exposed for future minimap integration.
 */
export type DynamicEventMarkerRole =
  | 'event'
  | 'race_start'
  | 'race_checkpoint'
  | 'race_finish'
  | 'race_rival'
  | 'assistance_start'
  | 'assistance_npc'
  | 'assistance_pickup'
  | 'assistance_dropoff'
  | 'assistance_escort_veh'
  | 'assistance_escort_dest'
  | 'police_checkpoint';

export interface DynamicEventMinimapMarker {
  readonly eventId: string;
  readonly category: DynamicEventCategory;
  readonly state: DynamicEventState;
  readonly x: number;
  readonly z: number;
  readonly label: string;
  readonly color: string;
  readonly markerRole?: DynamicEventMarkerRole;
}

export interface StreetRaceHudMeta {
  readonly phase: 'countdown' | 'racing';
  readonly countdownValue: number | null; // 3 | 2 | 1 | 0 (0 = GO!)
  readonly placement: number; // 1..totalRacers
  readonly totalRacers: number;
  readonly checkpointIndex: number; // 0..totalCheckpoints (== totalCheckpoints when heading to finish)
  readonly totalCheckpoints: number;
  readonly raceElapsedSec: number;
}

export interface CivilianAssistanceHudMeta {
  readonly style: CivilianAssistanceStyle;
  readonly stage: 'guiding' | 'pickup' | 'carrying' | 'escorting';
  readonly destinationLabel: string;
  readonly distanceToTargetM: number;
  readonly distanceToPartnerM: number | null;
  readonly maxPartnerDistanceM: number | null;
  readonly graceRemainingSec: number | null;
  readonly packageCollected: boolean;
  readonly escortWaypointIndex: number;
  readonly escortWaypointTotal: number;
  readonly accompaniedRatio: number;
}

export interface PoliceEncounterHudMeta {
  readonly style: PoliceEncounterStyle;
  readonly stage: 'inspecting' | 'patrol_response' | 'high_intensity';
  readonly wantedStars: number;
  readonly activePoliceUnits: number;
  readonly maxPoliceUnits: number;
  readonly escaping: boolean;
  readonly escapeRatio: number;
  readonly inspectionProgress01: number | null;
  readonly inspectionRemainingSec: number | null;
  readonly graceRemainingSec: number | null;
  readonly checkpointLabel: string | null;
  readonly upgradedToPursuit: boolean;
}

/**
 * Clean HUD summary projection exposed for active-event UI integration.
 */
export interface DynamicEventHudSummary {
  readonly eventId: string;
  readonly category: DynamicEventCategory;
  readonly name: string;
  readonly district: DistrictId;
  readonly state: DynamicEventState;
  readonly progress: number;
  readonly objectiveText: string | null;
  readonly remainingSec: number | null;
  readonly streetRace?: StreetRaceHudMeta;
  readonly civilianAssistance?: CivilianAssistanceHudMeta;
  readonly policeEncounter?: PoliceEncounterHudMeta;
}

export type DynamicEventPositionValidator = (
  x: number,
  z: number,
  clearanceRadius: number,
  requiresVehicle: boolean,
) => boolean;

export type DynamicEventRng = () => number;

export const EVENT_CATEGORY_MARKER_COLORS: Readonly<Record<DynamicEventCategory, string>> = {
  [DynamicEventCategory.RoadIncident]: '#f97316',
  [DynamicEventCategory.StreetRace]: '#22d3ee',
  [DynamicEventCategory.CivilianAssistance]: '#34d399',
  [DynamicEventCategory.PoliceEncounter]: '#f43f5e',
};
