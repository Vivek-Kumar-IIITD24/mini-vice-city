import { DistrictId, Vec2 } from '../types';
import { clamp, dist2D, distSq2D, wrapAngle } from '../core/math';
import {
  COLLISION_MASK,
  ExternalVehicleFootprint,
  WorldCollisionRegistry,
  clampWorldPlayablePosition,
} from '../world/worldCollision';
import {
  CivilianAssistanceCategoryConfig,
  CivilianAssistanceStyle,
  DynamicEventCategory,
  DynamicEventDefinition,
} from './eventTypes';

export interface ResolvedCivilianAssistanceConfig {
  readonly assistanceStyle: CivilianAssistanceStyle;
  readonly destination: Vec2;
  readonly interactionDistance: number;
  readonly requiresOnFootForAccept: boolean;
  readonly requiresVehicle: boolean;
  readonly followMaxDistance: number;
  readonly gracePeriodSec: number;
  readonly npcVariantIndex: number;
  readonly safeWaypoints: readonly Vec2[];
  readonly escortWaypoints: readonly Vec2[];
  readonly pickupLabel: string;
  readonly destinationLabel: string;
  readonly escortColor: number;
}

export const CIVILIAN_ASSISTANCE_REWARDS: Readonly<Record<CivilianAssistanceStyle, number>> = {
  rescue: 250,
  delivery: 200,
  escort: 300,
};

export const CIVILIAN_ESCORT_CLEAN_BONUS = 50;
export const CIVILIAN_ASSISTANCE_PROMPT_RADIUS_M = 8.5;
export const CIVILIAN_RESCUE_ACCEPT_RADIUS_M = 5.2;
export const CIVILIAN_DELIVERY_ACCEPT_RADIUS_M = 5.0;
export const CIVILIAN_DELIVERY_DROPOFF_RADIUS_M = 5.4;
export const CIVILIAN_ESCORT_ACCEPT_RADIUS_M = 8.5;
export const CIVILIAN_ESCORT_ACCEPT_MAX_SPEED_MS = 5.5;
export const CIVILIAN_DELIVERY_DROPOFF_MAX_SPEED_MS = 3.8;
export const CIVILIAN_RESCUE_ARRIVAL_RADIUS_M = 3.6;
export const CIVILIAN_RESCUE_PLAYER_NEARBY_RADIUS_M = 9.0;
export const CIVILIAN_ESCORT_ARRIVAL_RADIUS_M = 8.5;

/**
 * 15 curated deterministic Civilian Assistance events evenly distributed across all 5 districts
 * (3 per district: 1 rescue, 1 delivery, 1 escort).
 * Every start point, pickup, drop-off, safe waypoint, and escort road waypoint sits on clear
 * accessible ground verified away from building footprints, Vice Tokens, Street Activities,
 * Road Incidents, Street Race start lines, and starter vehicle spawns.
 */
export const CIVILIAN_ASSISTANCE_EVENTS: readonly DynamicEventDefinition[] = [
  // =========================================================================
  // OCEAN DRIVE (3)
  // =========================================================================
  {
    id: 'civilian_rescue_ocean',
    category: DynamicEventCategory.CivilianAssistance,
    name: 'Boardwalk Stranded Tourist',
    description: 'A lost visitor on the north boardwalk needs a safe escort back to the mid-beach station.',
    district: DistrictId.OceanDrive,
    position: { x: 112.5, z: -42 },
    direction: { x: 0, z: 1 },
    activationRadius: 12,
    abandonRadius: 120,
    availableDurationSec: 90,
    activeDurationSec: 150,
    cooldownSec: 230,
    reward: { money: CIVILIAN_ASSISTANCE_REWARDS.rescue, label: 'Rescue Bonus' },
    repeatable: true,
    requiresVehicle: false,
    canAbandon: true,
    spawnConditions: {
      minDistanceFromPlayer: 22,
      maxDistanceFromPlayer: 145,
      forbidDuringMission: true,
      forbidDuringStreetActivity: true,
      maxWantedStars: 2,
      weight: 1.15,
    },
    categoryConfig: {
      kind: DynamicEventCategory.CivilianAssistance,
      assistanceStyle: 'rescue',
      destination: { x: 112.5, z: 10 },
      interactionDistance: CIVILIAN_RESCUE_ACCEPT_RADIUS_M,
      requiresOnFootForAccept: true,
      requiresVehicle: false,
      followMaxDistance: 14.0,
      gracePeriodSec: 12,
      npcVariantIndex: 2,
      safeWaypoints: [{ x: 112.5, z: -16 }, { x: 112.5, z: 10 }],
      destinationLabel: 'Mid-Beach Lifeguard Plaza',
    },
  },
  {
    id: 'civilian_delivery_ocean',
    category: DynamicEventCategory.CivilianAssistance,
    name: 'Ocean Hotel Express Parcel',
    description: 'A resort concierge has a priority satchel bound for the South Boardwalk kiosk.',
    district: DistrictId.OceanDrive,
    position: { x: 87.2, z: -56 },
    direction: { x: 1, z: 0 },
    activationRadius: 12,
    abandonRadius: 240,
    availableDurationSec: 90,
    activeDurationSec: 165,
    cooldownSec: 225,
    reward: { money: CIVILIAN_ASSISTANCE_REWARDS.delivery, label: 'Courier Payout' },
    repeatable: true,
    requiresVehicle: false,
    canAbandon: true,
    spawnConditions: {
      minDistanceFromPlayer: 22,
      maxDistanceFromPlayer: 145,
      forbidDuringMission: true,
      forbidDuringStreetActivity: true,
      maxWantedStars: 2,
      weight: 1.1,
    },
    categoryConfig: {
      kind: DynamicEventCategory.CivilianAssistance,
      assistanceStyle: 'delivery',
      destination: { x: 112.5, z: 72 },
      interactionDistance: CIVILIAN_DELIVERY_ACCEPT_RADIUS_M,
      requiresOnFootForAccept: true,
      requiresVehicle: false,
      npcVariantIndex: 5,
      pickupLabel: 'Azure Hotel Curb',
      destinationLabel: 'South Boardwalk Pavilion',
    },
  },
  {
    id: 'civilian_escort_ocean',
    category: DynamicEventCategory.CivilianAssistance,
    name: 'Marina VIP Convoy Escort',
    description: 'Stay close in your vehicle as a nervous resort motorist navigates Ocean Drive.',
    district: DistrictId.OceanDrive,
    position: { x: 80, z: 96 },
    direction: { x: 1, z: 0 },
    activationRadius: 14,
    abandonRadius: 240,
    availableDurationSec: 95,
    activeDurationSec: 170,
    cooldownSec: 240,
    reward: { money: CIVILIAN_ASSISTANCE_REWARDS.escort, label: 'Escort Contract' },
    repeatable: true,
    requiresVehicle: true,
    canAbandon: true,
    spawnConditions: {
      minDistanceFromPlayer: 24,
      maxDistanceFromPlayer: 150,
      forbidDuringMission: true,
      forbidDuringStreetActivity: true,
      maxWantedStars: 2,
      weight: 1.1,
    },
    categoryConfig: {
      kind: DynamicEventCategory.CivilianAssistance,
      assistanceStyle: 'escort',
      destination: { x: 74, z: 32 },
      interactionDistance: CIVILIAN_ESCORT_ACCEPT_RADIUS_M,
      requiresOnFootForAccept: false,
      requiresVehicle: true,
      followMaxDistance: 38,
      gracePeriodSec: 12,
      escortColor: 0x0f766e,
      escortWaypoints: [
        { x: 96, z: 96 },
        { x: 96, z: 64 },
        { x: 96, z: 32 },
        { x: 74, z: 32 },
      ],
      destinationLabel: 'Coral St & Ocean Turnoff',
    },
  },

  // =========================================================================
  // DOWNTOWN VICE (3)
  // =========================================================================
  {
    id: 'civilian_rescue_downtown',
    category: DynamicEventCategory.CivilianAssistance,
    name: 'Vice Core Pedestrian Escort',
    description: 'An office worker caught outside the parking deck needs guidance to Downtown Plaza.',
    district: DistrictId.Downtown,
    position: { x: -23.0, z: -12.0 },
    direction: { x: 0, z: -1 },
    activationRadius: 12,
    abandonRadius: 120,
    availableDurationSec: 90,
    activeDurationSec: 150,
    cooldownSec: 230,
    reward: { money: CIVILIAN_ASSISTANCE_REWARDS.rescue, label: 'Rescue Bonus' },
    repeatable: true,
    requiresVehicle: false,
    canAbandon: true,
    spawnConditions: {
      minDistanceFromPlayer: 22,
      maxDistanceFromPlayer: 145,
      forbidDuringMission: true,
      forbidDuringStreetActivity: true,
      maxWantedStars: 2,
      weight: 1.1,
    },
    categoryConfig: {
      kind: DynamicEventCategory.CivilianAssistance,
      assistanceStyle: 'rescue',
      destination: { x: 14.0, z: -20.5 },
      interactionDistance: CIVILIAN_RESCUE_ACCEPT_RADIUS_M,
      requiresOnFootForAccept: true,
      requiresVehicle: false,
      followMaxDistance: 14.0,
      gracePeriodSec: 12,
      npcVariantIndex: 1,
      safeWaypoints: [{ x: -20.0, z: -22.0 }, { x: -4.0, z: -20.5 }, { x: 14.0, z: -20.5 }],
      destinationLabel: 'Downtown Plaza Steps',
    },
  },
  {
    id: 'civilian_delivery_downtown',
    category: DynamicEventCategory.CivilianAssistance,
    name: 'Vice Tower Legal Dispatch',
    description: 'Pick up an urgent contract briefcase near Vice Tower and drop it off at Bayfront.',
    district: DistrictId.Downtown,
    position: { x: 23.8, z: -60.0 },
    direction: { x: 0, z: 1 },
    activationRadius: 12,
    abandonRadius: 240,
    availableDurationSec: 90,
    activeDurationSec: 165,
    cooldownSec: 225,
    reward: { money: CIVILIAN_ASSISTANCE_REWARDS.delivery, label: 'Courier Payout' },
    repeatable: true,
    requiresVehicle: false,
    canAbandon: true,
    spawnConditions: {
      minDistanceFromPlayer: 22,
      maxDistanceFromPlayer: 145,
      forbidDuringMission: true,
      forbidDuringStreetActivity: true,
      maxWantedStars: 2,
      weight: 1.1,
    },
    categoryConfig: {
      kind: DynamicEventCategory.CivilianAssistance,
      assistanceStyle: 'delivery',
      destination: { x: 41.0, z: -14.0 },
      interactionDistance: CIVILIAN_DELIVERY_ACCEPT_RADIUS_M,
      requiresOnFootForAccept: true,
      requiresVehicle: false,
      npcVariantIndex: 4,
      pickupLabel: 'Corporate North Walk',
      destinationLabel: 'Bayfront Resort Terrace',
    },
  },
  {
    id: 'civilian_escort_downtown',
    category: DynamicEventCategory.CivilianAssistance,
    name: 'Financial District Armored Sedan',
    description: 'Accompany a downtown courier sedan along North Causeway to Midtown.',
    district: DistrictId.Downtown,
    position: { x: -18, z: -96 },
    direction: { x: 1, z: 0 },
    activationRadius: 14,
    abandonRadius: 240,
    availableDurationSec: 95,
    activeDurationSec: 175,
    cooldownSec: 240,
    reward: { money: CIVILIAN_ASSISTANCE_REWARDS.escort, label: 'Escort Contract' },
    repeatable: true,
    requiresVehicle: true,
    canAbandon: true,
    spawnConditions: {
      minDistanceFromPlayer: 24,
      maxDistanceFromPlayer: 150,
      forbidDuringMission: true,
      forbidDuringStreetActivity: true,
      maxWantedStars: 2,
      weight: 1.1,
    },
    categoryConfig: {
      kind: DynamicEventCategory.CivilianAssistance,
      assistanceStyle: 'escort',
      destination: { x: -14, z: -32 },
      interactionDistance: CIVILIAN_ESCORT_ACCEPT_RADIUS_M,
      requiresOnFootForAccept: false,
      requiresVehicle: true,
      followMaxDistance: 38,
      gracePeriodSec: 12,
      escortColor: 0xe2e8f0,
      escortWaypoints: [
        { x: 14, z: -96 },
        { x: 32, z: -96 },
        { x: 32, z: -64 },
        { x: 32, z: -32 },
        { x: 0, z: -32 },
        { x: -14, z: -32 },
      ],
      destinationLabel: 'Midtown Financial Plaza',
    },
  },

  // =========================================================================
  // CORAL HEIGHTS / RESIDENTIAL (3)
  // =========================================================================
  {
    id: 'civilian_rescue_coral',
    category: DynamicEventCategory.CivilianAssistance,
    name: 'Bayside Park Lost Resident',
    description: 'Guide an elderly resident safely across Bayside Palm Park to Coral Villa Gate.',
    district: DistrictId.Residential,
    position: { x: -87.4, z: -64.0 },
    direction: { x: 1, z: 0 },
    activationRadius: 12,
    abandonRadius: 120,
    availableDurationSec: 90,
    activeDurationSec: 150,
    cooldownSec: 230,
    reward: { money: CIVILIAN_ASSISTANCE_REWARDS.rescue, label: 'Rescue Bonus' },
    repeatable: true,
    requiresVehicle: false,
    canAbandon: true,
    spawnConditions: {
      minDistanceFromPlayer: 22,
      maxDistanceFromPlayer: 145,
      forbidDuringMission: true,
      forbidDuringStreetActivity: true,
      maxWantedStars: 2,
      weight: 1.1,
    },
    categoryConfig: {
      kind: DynamicEventCategory.CivilianAssistance,
      assistanceStyle: 'rescue',
      destination: { x: -45.5, z: -46.0 },
      interactionDistance: CIVILIAN_RESCUE_ACCEPT_RADIUS_M,
      requiresOnFootForAccept: true,
      requiresVehicle: false,
      followMaxDistance: 14.0,
      gracePeriodSec: 12,
      npcVariantIndex: 6,
      safeWaypoints: [{ x: -84.0, z: -48.0 }, { x: -64.0, z: -44.2 }, { x: -45.5, z: -46.0 }],
      destinationLabel: 'Coral Heights East Gate',
    },
  },
  {
    id: 'civilian_delivery_coral',
    category: DynamicEventCategory.CivilianAssistance,
    name: 'Coral Villas Pharmacy Run',
    description: 'Collect a medical care parcel from the Coral shop and deliver it across the block.',
    district: DistrictId.Residential,
    position: { x: -41.0, z: -14.0 },
    direction: { x: -1, z: 0 },
    activationRadius: 12,
    abandonRadius: 240,
    availableDurationSec: 90,
    activeDurationSec: 165,
    cooldownSec: 225,
    reward: { money: CIVILIAN_ASSISTANCE_REWARDS.delivery, label: 'Courier Payout' },
    repeatable: true,
    requiresVehicle: false,
    canAbandon: true,
    spawnConditions: {
      minDistanceFromPlayer: 22,
      maxDistanceFromPlayer: 145,
      forbidDuringMission: true,
      forbidDuringStreetActivity: true,
      maxWantedStars: 2,
      weight: 1.1,
    },
    categoryConfig: {
      kind: DynamicEventCategory.CivilianAssistance,
      assistanceStyle: 'delivery',
      destination: { x: -86.0, z: -4.0 },
      interactionDistance: CIVILIAN_DELIVERY_ACCEPT_RADIUS_M,
      requiresOnFootForAccept: true,
      requiresVehicle: false,
      npcVariantIndex: 3,
      pickupLabel: 'Coral Market Corner',
      destinationLabel: 'West Apartments Lobby',
    },
  },
  {
    id: 'civilian_escort_coral',
    category: DynamicEventCategory.CivilianAssistance,
    name: 'Coral Heights Safe Ride',
    description: 'Escort a resident sedan down Westside Avenue back to Coral Street.',
    district: DistrictId.Residential,
    position: { x: -54, z: -96 },
    direction: { x: -1, z: 0 },
    activationRadius: 14,
    abandonRadius: 240,
    availableDurationSec: 95,
    activeDurationSec: 175,
    cooldownSec: 240,
    reward: { money: CIVILIAN_ASSISTANCE_REWARDS.escort, label: 'Escort Contract' },
    repeatable: true,
    requiresVehicle: true,
    canAbandon: true,
    spawnConditions: {
      minDistanceFromPlayer: 24,
      maxDistanceFromPlayer: 150,
      forbidDuringMission: true,
      forbidDuringStreetActivity: true,
      maxWantedStars: 2,
      weight: 1.1,
    },
    categoryConfig: {
      kind: DynamicEventCategory.CivilianAssistance,
      assistanceStyle: 'escort',
      destination: { x: -52, z: -32 },
      interactionDistance: CIVILIAN_ESCORT_ACCEPT_RADIUS_M,
      requiresOnFootForAccept: false,
      requiresVehicle: true,
      followMaxDistance: 38,
      gracePeriodSec: 12,
      escortColor: 0x2b6cb0,
      escortWaypoints: [
        { x: -96, z: -96 },
        { x: -96, z: -64 },
        { x: -96, z: -32 },
        { x: -52, z: -32 },
      ],
      destinationLabel: 'Coral Parkway South',
    },
  },

  // =========================================================================
  // INDUSTRIAL HARBOUR (3)
  // =========================================================================
  {
    id: 'civilian_rescue_harbour',
    category: DynamicEventCategory.CivilianAssistance,
    name: 'Harbour Dockworker Relief',
    description: 'Guide an injured dockworker clear of the container yard to the East Gatehouse.',
    district: DistrictId.Harbour,
    position: { x: -87.0, z: 46.0 },
    direction: { x: 0, z: 1 },
    activationRadius: 12,
    abandonRadius: 125,
    availableDurationSec: 90,
    activeDurationSec: 155,
    cooldownSec: 230,
    reward: { money: CIVILIAN_ASSISTANCE_REWARDS.rescue, label: 'Rescue Bonus' },
    repeatable: true,
    requiresVehicle: false,
    canAbandon: true,
    spawnConditions: {
      minDistanceFromPlayer: 22,
      maxDistanceFromPlayer: 145,
      forbidDuringMission: true,
      forbidDuringStreetActivity: true,
      maxWantedStars: 2,
      weight: 1.05,
    },
    categoryConfig: {
      kind: DynamicEventCategory.CivilianAssistance,
      assistanceStyle: 'rescue',
      destination: { x: -46.0, z: 87.0 },
      interactionDistance: CIVILIAN_RESCUE_ACCEPT_RADIUS_M,
      requiresOnFootForAccept: true,
      requiresVehicle: false,
      followMaxDistance: 14.0,
      gracePeriodSec: 12,
      npcVariantIndex: 7,
      safeWaypoints: [{ x: -86.0, z: 68.0 }, { x: -72.0, z: 86.0 }, { x: -46.0, z: 87.0 }],
      destinationLabel: 'Harbour East Gatehouse',
    },
  },
  {
    id: 'civilian_delivery_harbour',
    category: DynamicEventCategory.CivilianAssistance,
    name: 'Quay Freight Manifest Delivery',
    description: 'Carry priority customs paperwork from the east yard to West Pier Apron.',
    district: DistrictId.Harbour,
    position: { x: -41.0, z: 44.0 },
    direction: { x: -1, z: 0 },
    activationRadius: 12,
    abandonRadius: 240,
    availableDurationSec: 90,
    activeDurationSec: 165,
    cooldownSec: 225,
    reward: { money: CIVILIAN_ASSISTANCE_REWARDS.delivery, label: 'Courier Payout' },
    repeatable: true,
    requiresVehicle: false,
    canAbandon: true,
    spawnConditions: {
      minDistanceFromPlayer: 22,
      maxDistanceFromPlayer: 145,
      forbidDuringMission: true,
      forbidDuringStreetActivity: true,
      maxWantedStars: 2,
      weight: 1.05,
    },
    categoryConfig: {
      kind: DynamicEventCategory.CivilianAssistance,
      assistanceStyle: 'delivery',
      destination: { x: -107.0, z: 76.0 },
      interactionDistance: CIVILIAN_DELIVERY_ACCEPT_RADIUS_M,
      requiresOnFootForAccept: true,
      requiresVehicle: false,
      npcVariantIndex: 0,
      pickupLabel: 'Harbour East Office',
      destinationLabel: 'West Pier Container Bay',
    },
  },
  {
    id: 'civilian_escort_harbour',
    category: DynamicEventCategory.CivilianAssistance,
    name: 'Harbour Inspector Escort',
    description: 'Escort a port inspector vehicle around the dockside perimeter to South Quay.',
    district: DistrictId.Harbour,
    position: { x: -76, z: 32 },
    direction: { x: -1, z: 0 },
    activationRadius: 14,
    abandonRadius: 240,
    availableDurationSec: 95,
    activeDurationSec: 175,
    cooldownSec: 240,
    reward: { money: CIVILIAN_ASSISTANCE_REWARDS.escort, label: 'Escort Contract' },
    repeatable: true,
    requiresVehicle: true,
    canAbandon: true,
    spawnConditions: {
      minDistanceFromPlayer: 24,
      maxDistanceFromPlayer: 150,
      forbidDuringMission: true,
      forbidDuringStreetActivity: true,
      maxWantedStars: 2,
      weight: 1.05,
    },
    categoryConfig: {
      kind: DynamicEventCategory.CivilianAssistance,
      assistanceStyle: 'escort',
      destination: { x: -68, z: 96 },
      interactionDistance: CIVILIAN_ESCORT_ACCEPT_RADIUS_M,
      requiresOnFootForAccept: false,
      requiresVehicle: true,
      followMaxDistance: 38,
      gracePeriodSec: 12,
      escortColor: 0xd97706,
      escortWaypoints: [
        { x: -96, z: 32 },
        { x: -96, z: 64 },
        { x: -96, z: 96 },
        { x: -68, z: 96 },
      ],
      destinationLabel: 'South Quay Checkpoint',
    },
  },

  // =========================================================================
  // NEON MILE / ENTERTAINMENT (3)
  // =========================================================================
  {
    id: 'civilian_rescue_neon',
    category: DynamicEventCategory.CivilianAssistance,
    name: 'Neon Mile Promoter Escort',
    description: 'Walk a stranded show promoter past the clubs safely to Vice Theatre Plaza.',
    district: DistrictId.Entertainment,
    position: { x: -23.0, z: 44.0 },
    direction: { x: 0, z: 1 },
    activationRadius: 12,
    abandonRadius: 125,
    availableDurationSec: 90,
    activeDurationSec: 155,
    cooldownSec: 230,
    reward: { money: CIVILIAN_ASSISTANCE_REWARDS.rescue, label: 'Rescue Bonus' },
    repeatable: true,
    requiresVehicle: false,
    canAbandon: true,
    spawnConditions: {
      minDistanceFromPlayer: 22,
      maxDistanceFromPlayer: 145,
      forbidDuringMission: true,
      forbidDuringStreetActivity: true,
      maxWantedStars: 2,
      weight: 1.15,
    },
    categoryConfig: {
      kind: DynamicEventCategory.CivilianAssistance,
      assistanceStyle: 'rescue',
      destination: { x: 22.5, z: 86.5 },
      interactionDistance: CIVILIAN_RESCUE_ACCEPT_RADIUS_M,
      requiresOnFootForAccept: true,
      requiresVehicle: false,
      followMaxDistance: 14.0,
      gracePeriodSec: 12,
      npcVariantIndex: 4,
      safeWaypoints: [{ x: -23.0, z: 76.0 }, { x: -4.0, z: 86.5 }, { x: 22.5, z: 86.5 }],
      destinationLabel: 'Vice Theatre South Plaza',
    },
  },
  {
    id: 'civilian_delivery_neon',
    category: DynamicEventCategory.CivilianAssistance,
    name: 'Solaris VIP Backstage Crate',
    description: 'Pick up stage gear on Bayfront East and deliver it to Amber Lounge.',
    district: DistrictId.Entertainment,
    position: { x: 41.0, z: 46.0 },
    direction: { x: -1, z: 0 },
    activationRadius: 12,
    abandonRadius: 240,
    availableDurationSec: 90,
    activeDurationSec: 165,
    cooldownSec: 225,
    reward: { money: CIVILIAN_ASSISTANCE_REWARDS.delivery, label: 'Courier Payout' },
    repeatable: true,
    requiresVehicle: false,
    canAbandon: true,
    spawnConditions: {
      minDistanceFromPlayer: 22,
      maxDistanceFromPlayer: 145,
      forbidDuringMission: true,
      forbidDuringStreetActivity: true,
      maxWantedStars: 2,
      weight: 1.1,
    },
    categoryConfig: {
      kind: DynamicEventCategory.CivilianAssistance,
      assistanceStyle: 'delivery',
      destination: { x: -21.8, z: 84.0 },
      interactionDistance: CIVILIAN_DELIVERY_ACCEPT_RADIUS_M,
      requiresOnFootForAccept: true,
      requiresVehicle: false,
      npcVariantIndex: 2,
      pickupLabel: 'Bayfront Neon Curb',
      destinationLabel: 'Amber Lounge Back Door',
    },
  },
  {
    id: 'civilian_escort_neon',
    category: DynamicEventCategory.CivilianAssistance,
    name: 'Neon Mile Midnight Escort',
    description: 'Stay close in your car while escorting a VIP sedan around Neon Mile.',
    district: DistrictId.Entertainment,
    position: { x: 20, z: 32 },
    direction: { x: -1, z: 0 },
    activationRadius: 14,
    abandonRadius: 240,
    availableDurationSec: 95,
    activeDurationSec: 175,
    cooldownSec: 240,
    reward: { money: CIVILIAN_ASSISTANCE_REWARDS.escort, label: 'Escort Contract' },
    repeatable: true,
    requiresVehicle: true,
    canAbandon: true,
    spawnConditions: {
      minDistanceFromPlayer: 24,
      maxDistanceFromPlayer: 150,
      forbidDuringMission: true,
      forbidDuringStreetActivity: true,
      maxWantedStars: 2,
      weight: 1.15,
    },
    categoryConfig: {
      kind: DynamicEventCategory.CivilianAssistance,
      assistanceStyle: 'escort',
      destination: { x: 18, z: 96 },
      interactionDistance: CIVILIAN_ESCORT_ACCEPT_RADIUS_M,
      requiresOnFootForAccept: false,
      requiresVehicle: true,
      followMaxDistance: 38,
      gracePeriodSec: 12,
      escortColor: 0xf5e6ca,
      escortWaypoints: [
        { x: -14, z: 32 },
        { x: -32, z: 32 },
        { x: -32, z: 64 },
        { x: -32, z: 96 },
        { x: 0, z: 96 },
        { x: 18, z: 96 },
      ],
      destinationLabel: 'Marina Strip South',
    },
  },
] as const;

export function getCivilianAssistanceConfig(
  def: DynamicEventDefinition,
): ResolvedCivilianAssistanceConfig {
  const raw = def.categoryConfig as CivilianAssistanceCategoryConfig | undefined;
  const style: CivilianAssistanceStyle =
    raw && raw.kind === DynamicEventCategory.CivilianAssistance
      ? raw.assistanceStyle
      : 'rescue';

  const destination: Vec2 =
    raw?.destination ?? {
      x: def.position.x + 42,
      z: def.position.z,
    };

  const interactionDistance =
    raw?.interactionDistance ??
    (style === 'escort'
      ? CIVILIAN_ESCORT_ACCEPT_RADIUS_M
      : style === 'delivery'
        ? CIVILIAN_DELIVERY_ACCEPT_RADIUS_M
        : CIVILIAN_RESCUE_ACCEPT_RADIUS_M);

  const requiresOnFootForAccept =
    raw?.requiresOnFootForAccept ?? (style === 'rescue' || style === 'delivery');

  const requiresVehicle = raw?.requiresVehicle ?? (style === 'escort' || def.requiresVehicle);
  const followMaxDistance =
    raw?.followMaxDistance ?? (style === 'escort' ? 38 : style === 'rescue' ? 14 : 240);
  const gracePeriodSec = raw?.gracePeriodSec ?? 12;

  const safeWaypoints =
    raw?.safeWaypoints && raw.safeWaypoints.length > 0 ? raw.safeWaypoints : [destination];
  const escortWaypoints =
    raw?.escortWaypoints && raw.escortWaypoints.length > 0 ? raw.escortWaypoints : [destination];

  return {
    assistanceStyle: style,
    destination,
    interactionDistance,
    requiresOnFootForAccept,
    requiresVehicle,
    followMaxDistance,
    gracePeriodSec,
    npcVariantIndex: raw?.npcVariantIndex ?? 0,
    safeWaypoints,
    escortWaypoints,
    pickupLabel: raw?.pickupLabel ?? 'Pickup Zone',
    destinationLabel: raw?.destinationLabel ?? 'Safe Destination',
    escortColor: raw?.escortColor ?? 0xe2e8f0,
  };
}

export interface AssistancePromptEvaluation {
  readonly prompt: string | null;
  readonly canAccept: boolean;
}

export function evaluateCivilianAssistanceAcceptPrompt(params: {
  style: CivilianAssistanceStyle;
  distance: number;
  interactionDistance: number;
  requiresOnFootForAccept: boolean;
  requiresVehicle: boolean;
  inVehicle: boolean;
  vehicleSpeedMs: number;
  hasLineOfSight: boolean;
  hasActiveMission: boolean;
  hasActiveStreetActivity: boolean;
}): AssistancePromptEvaluation {
  if (params.hasActiveMission || params.hasActiveStreetActivity) {
    return { prompt: null, canAccept: false };
  }
  if (!params.hasLineOfSight) {
    return { prompt: null, canAccept: false };
  }

  const maxShowDist = Math.max(CIVILIAN_ASSISTANCE_PROMPT_RADIUS_M, params.interactionDistance + 3.0);
  if (params.distance > maxShowDist) {
    return { prompt: null, canAccept: false };
  }

  if (params.requiresOnFootForAccept) {
    if (params.inVehicle) {
      return {
        prompt:
          params.style === 'delivery'
            ? 'Press [F] to Exit Vehicle & Collect Parcel'
            : 'Press [F] to Exit Vehicle & Help Civilian',
        canAccept: false,
      };
    }
    if (params.distance > params.interactionDistance) {
      return {
        prompt:
          params.style === 'delivery'
            ? 'Move closer to Courier Parcel [E]'
            : 'Move closer to Civilian [E]',
        canAccept: false,
      };
    }
    return {
      prompt:
        params.style === 'delivery'
          ? 'Press [E] to Accept Delivery & Pick Up Parcel'
          : 'Press [E] to Guide Civilian to Safety',
      canAccept: true,
    };
  }

  // Vehicle Escort mode
  if (!params.inVehicle) {
    return {
      prompt: 'Enter a vehicle to accept Civilian Escort',
      canAccept: false,
    };
  }
  if (params.distance > params.interactionDistance) {
    return {
      prompt: 'Pull up beside Escort Vehicle [E]',
      canAccept: false,
    };
  }
  if (params.vehicleSpeedMs > CIVILIAN_ESCORT_ACCEPT_MAX_SPEED_MS) {
    return {
      prompt: 'Slow down to accept Escort [E]',
      canAccept: false,
    };
  }
  return {
    prompt: 'Press [E] to Escort Civilian Motorist',
    canAccept: true,
  };
}

export function evaluateCivilianAssistanceDropoffPrompt(params: {
  distanceToDropoff: number;
  inVehicle: boolean;
  vehicleSpeedMs: number;
  hasLineOfSight: boolean;
  destinationLabel: string;
}): { prompt: string | null; canDeliver: boolean } {
  if (!params.hasLineOfSight) {
    return { prompt: null, canDeliver: false };
  }
  if (params.distanceToDropoff > CIVILIAN_DELIVERY_DROPOFF_RADIUS_M + 2.5) {
    return { prompt: null, canDeliver: false };
  }
  if (params.distanceToDropoff > CIVILIAN_DELIVERY_DROPOFF_RADIUS_M) {
    return {
      prompt: `Move closer to ${params.destinationLabel} to deliver`,
      canDeliver: false,
    };
  }
  if (params.inVehicle && params.vehicleSpeedMs > CIVILIAN_DELIVERY_DROPOFF_MAX_SPEED_MS) {
    return {
      prompt: 'Slow down to drop off parcel [E]',
      canDeliver: false,
    };
  }
  return {
    prompt: `Press [E] to Deliver Parcel at ${params.destinationLabel}`,
    canDeliver: true,
  };
}

export interface RescueNpcStepInput {
  npcX: number;
  npcZ: number;
  npcHeading: number;
  waypointIndex: number;
  waypoints: readonly Vec2[];
  destination: Vec2;
  playerX: number;
  playerZ: number;
  followMaxDistance: number;
  graceRemainingSec: number;
  gracePeriodSec: number;
  dt: number;
  worldCollision?: WorldCollisionRegistry;
  externalVehicles?: readonly ExternalVehicleFootprint[];
}

export interface RescueNpcStepResult {
  x: number;
  z: number;
  heading: number;
  waypointIndex: number;
  moveSpeed: number;
  distToPlayer: number;
  distToDestination: number;
  graceRemainingSec: number;
  separated: boolean;
  reachedDestination: boolean;
  abandoned: boolean;
}

/**
 * Pure collision-aware navigation step for a rescued civilian NPC following the player
 * toward safe waypoints and a destination without teleportation or instant wall-clipping.
 */
export function stepRescueNpcNavigation(input: RescueNpcStepInput): RescueNpcStepResult {
  const safeDt = clamp(Number.isFinite(input.dt) ? input.dt : 0, 0, 0.05);
  let x = input.npcX;
  let z = input.npcZ;
  let heading = input.npcHeading;
  let waypointIndex = clamp(
    input.waypointIndex,
    0,
    Math.max(0, input.waypoints.length - 1),
  );

  const distToPlayer = dist2D(x, z, input.playerX, input.playerZ);
  let distToDest = dist2D(x, z, input.destination.x, input.destination.z);
  const playerDistToDest = dist2D(
    input.playerX,
    input.playerZ,
    input.destination.x,
    input.destination.z,
  );

  // Advance intermediate safe waypoints as either NPC or player passes them
  while (waypointIndex < input.waypoints.length - 1) {
    const wp = input.waypoints[waypointIndex];
    if (dist2D(x, z, wp.x, wp.z) <= 3.2) {
      waypointIndex += 1;
    } else {
      break;
    }
  }

  let separated = false;
  let graceRemainingSec = input.graceRemainingSec;

  if (distToPlayer > input.followMaxDistance) {
    separated = true;
    graceRemainingSec = Math.max(0, graceRemainingSec - safeDt);
  } else {
    graceRemainingSec = input.gracePeriodSec;
  }

  const abandoned = separated && graceRemainingSec <= 0;

  let moveSpeed = 0;
  if (!abandoned && safeDt > 0) {
    const activeWp = input.waypoints[waypointIndex] ?? input.destination;
    // Choose target:
    // - If separated: stop and beckon player back
    // - If near destination & player is nearby: walk onto destination pad
    // - Otherwise blend toward player while favoring route progression toward destination
    let targetX = input.playerX;
    let targetZ = input.playerZ;
    let desiredSpeed = 0;

    if (separated) {
      // Turn calmly toward player while waiting
      targetX = input.playerX;
      targetZ = input.playerZ;
      desiredSpeed = 0;
    } else if (distToDest <= 7.5 && playerDistToDest <= CIVILIAN_RESCUE_PLAYER_NEARBY_RADIUS_M) {
      targetX = input.destination.x;
      targetZ = input.destination.z;
      desiredSpeed = distToDest > 1.0 ? 2.5 : 0;
    } else if (distToPlayer > 1.75) {
      // Follow player smoothly; bias slightly toward next safe waypoint if player is ahead on route
      const npcToWpDist = dist2D(x, z, activeWp.x, activeWp.z);
      const playerToWpDist = dist2D(input.playerX, input.playerZ, activeWp.x, activeWp.z);
      if (playerToWpDist < npcToWpDist && npcToWpDist > 1.5) {
        targetX = input.playerX * 0.68 + activeWp.x * 0.32;
        targetZ = input.playerZ * 0.68 + activeWp.z * 0.32;
      } else {
        targetX = input.playerX;
        targetZ = input.playerZ;
      }
      desiredSpeed = distToPlayer > 6.5 ? 3.5 : 2.55;
    } else {
      // Right beside player: wait calmly unless player is at destination
      desiredSpeed = 0;
    }

    const dx = targetX - x;
    const dz = targetZ - z;
    const dTarget = Math.hypot(dx, dz);

    if (dTarget > 0.15) {
      let dirX = dx / dTarget;
      let dirZ = dz / dTarget;

      // Subtle tangent steering around static obstacles ahead
      if (input.worldCollision && desiredSpeed > 0.1) {
        const ahead = input.worldCollision.findClosestObstacleAhead(
          x,
          z,
          dirX,
          dirZ,
          2.2,
          0.42,
          COLLISION_MASK.PEDESTRIAN,
        );
        if (ahead.hit && ahead.dist < 1.8) {
          const turnSign = ahead.sideOffset >= 0 ? -1 : 1;
          const perpX = -dirZ * turnSign;
          const perpZ = dirX * turnSign;
          const weight = 0.72 * (1 - ahead.dist / 1.8);
          const bx = dirX + perpX * weight;
          const bz = dirZ + perpZ * weight;
          const bLen = Math.hypot(bx, bz);
          if (bLen > 1e-4) {
            dirX = bx / bLen;
            dirZ = bz / bLen;
          }
        }
      }

      const targetHeading = Math.atan2(-dirX, -dirZ);
      const hDiff = wrapAngle(targetHeading - heading);
      heading = wrapAngle(heading + hDiff * Math.min(1, 9 * safeDt));

      if (desiredSpeed > 0) {
        const stepDist = Math.min(desiredSpeed * safeDt, dTarget);
        let nx = x + dirX * stepDist;
        let nz = z + dirZ * stepDist;

        const pedRadius = 0.36;
        if (input.worldCollision) {
          const res = input.worldCollision.resolveCircle(
            nx,
            nz,
            pedRadius,
            COLLISION_MASK.PEDESTRIAN,
          );
          nx = res.x;
          nz = res.z;
        }
        if (input.externalVehicles && input.externalVehicles.length > 0) {
          for (let i = 0; i < input.externalVehicles.length; i++) {
            const vf = input.externalVehicles[i];
            const vdx = nx - vf.x;
            const vdz = nz - vf.z;
            const cos = Math.cos(vf.heading);
            const sin = Math.sin(vf.heading);
            const lx = vdx * cos - vdz * sin;
            const lz = vdx * sin + vdz * cos;
            const clx = Math.max(-vf.halfW, Math.min(lx, vf.halfW));
            const clz = Math.max(-vf.halfD, Math.min(lz, vf.halfD));
            const ox = lx - clx;
            const oz = lz - clz;
            const dSq = ox * ox + oz * oz;
            if (dSq < pedRadius * pedRadius && dSq > 1e-8) {
              const d = Math.sqrt(dSq);
              const pen = pedRadius - d;
              const nlx = ox / d;
              const nlz = oz / d;
              nx += (nlx * cos + nlz * sin) * pen;
              nz += (-nlx * sin + nlz * cos) * pen;
            }
          }
        }
        const clamped = clampWorldPlayablePosition(nx, nz, pedRadius, 'player');
        nx = clamped.x;
        nz = clamped.z;

        const actualDisp = Math.hypot(nx - x, nz - z);
        moveSpeed = safeDt > 1e-5 ? actualDisp / safeDt : 0;
        x = nx;
        z = nz;
      }
    }
  }

  distToDest = dist2D(x, z, input.destination.x, input.destination.z);
  const reachedDestination =
    !abandoned &&
    distToDest <= CIVILIAN_RESCUE_ARRIVAL_RADIUS_M &&
    playerDistToDest <= CIVILIAN_RESCUE_PLAYER_NEARBY_RADIUS_M;

  return {
    x,
    z,
    heading,
    waypointIndex,
    moveSpeed,
    distToPlayer: dist2D(x, z, input.playerX, input.playerZ),
    distToDestination: distToDest,
    graceRemainingSec,
    separated,
    reachedDestination,
    abandoned,
  };
}

export interface EscortControlOutput {
  throttle: number;
  brake: number;
  steer: number;
  handbrake: boolean;
  waypointIndex: number;
}

/**
 * Computes road-following steering, corner speed moderation, and obstacle/player yielding
 * for a Civilian Escort vehicle simulated with real stepVehiclePhysics().
 */
export function buildEscortSteeringControl(params: {
  x: number;
  z: number;
  heading: number;
  speedMs: number;
  waypointIndex: number;
  waypoints: readonly Vec2[];
  destination: Vec2;
  playerX: number;
  playerZ: number;
  followMaxDistance: number;
  reverseTimer: number;
  externalVehicles?: readonly ExternalVehicleFootprint[];
  selfVehicleId: string;
}): EscortControlOutput {
  let wpIdx = clamp(params.waypointIndex, 0, Math.max(0, params.waypoints.length - 1));
  while (wpIdx < params.waypoints.length - 1) {
    const wp = params.waypoints[wpIdx];
    if (dist2D(params.x, params.z, wp.x, wp.z) <= 8.0) {
      wpIdx += 1;
    } else {
      break;
    }
  }

  const target = params.waypoints[wpIdx] ?? params.destination;
  const distToTarget = dist2D(params.x, params.z, target.x, target.z);
  const distToDest = dist2D(params.x, params.z, params.destination.x, params.destination.z);
  const distToPlayer = dist2D(params.x, params.z, params.playerX, params.playerZ);

  const targetHeading = Math.atan2(-(target.x - params.x), -(target.z - params.z));
  const angleErr = wrapAngle(targetHeading - params.heading);

  if (params.reverseTimer > 0) {
    return {
      throttle: 0,
      brake: 1,
      steer: angleErr >= 0 ? -0.75 : 0.75,
      handbrake: false,
      waypointIndex: wpIdx,
    };
  }

  // Smooth proportional steer (+steer turns left in vehiclePhysics)
  let steer = clamp(angleErr / 0.65, -1, 1);

  // Target speed: cruise comfortably (~12.5 m/s), slow for corners, final approach, or distant player
  const cornerSeverity = Math.min(1, Math.abs(angleErr) / 1.1);
  let targetSpeed = 12.8 - cornerSeverity * 6.5;

  // Look ahead for sharp upcoming corner
  if (wpIdx < params.waypoints.length - 1 && distToTarget < 18) {
    const nextWp = params.waypoints[wpIdx + 1];
    const nextHeading = Math.atan2(-(nextWp.x - target.x), -(nextWp.z - target.z));
    const turnDelta = Math.abs(wrapAngle(nextHeading - targetHeading));
    if (turnDelta > 0.45) {
      targetSpeed = Math.min(targetSpeed, 7.6);
    }
  }

  // Slow down smoothly on final approach to destination
  if (distToDest < 16) {
    targetSpeed = Math.min(targetSpeed, Math.max(2.2, distToDest * 0.55));
  }

  // If player lags beyond ~75% of followMaxDistance, pace down so player can catch up
  if (distToPlayer > params.followMaxDistance * 0.75) {
    targetSpeed = Math.min(targetSpeed, 5.2);
  }
  if (distToPlayer > params.followMaxDistance) {
    targetSpeed = Math.min(targetSpeed, 2.5);
  }

  // Check forward vehicle clearance (avoid rear-ending traffic or player in front)
  const fx = -Math.sin(params.heading);
  const fz = -Math.cos(params.heading);
  const rx = Math.cos(params.heading);
  const rz = -Math.sin(params.heading);

  if (params.externalVehicles) {
    for (let i = 0; i < params.externalVehicles.length; i++) {
      const ev = params.externalVehicles[i];
      if (ev.id === params.selfVehicleId) continue;
      const dx = ev.x - params.x;
      const dz = ev.z - params.z;
      const along = dx * fx + dz * fz;
      if (along <= 1.2 || along > 14.5) continue;
      const side = dx * rx + dz * rz;
      if (Math.abs(side) < 2.35) {
        if (along < 6.0) {
          targetSpeed = 0;
          break;
        }
        targetSpeed = Math.min(targetSpeed, ((along - 5.5) / 9.0) * 10.0);
        // Gentle lane bias around obstacle
        steer = clamp(steer + (side >= 0 ? 0.35 : -0.35), -1, 1);
      }
    }
  }

  if (distToDest <= 3.5) {
    return {
      throttle: 0,
      brake: 0,
      steer: 0,
      handbrake: true,
      waypointIndex: wpIdx,
    };
  }

  if (targetSpeed <= 0.25) {
    return {
      throttle: 0,
      brake: 0.9,
      steer,
      handbrake: params.speedMs < 1.2,
      waypointIndex: wpIdx,
    };
  }

  const speedDiff = targetSpeed - params.speedMs;
  const throttle = speedDiff > 0.2 ? clamp(speedDiff / 4.2, 0.22, 1.0) : 0;
  const brake = speedDiff < -1.8 ? clamp((-speedDiff - 1.5) / 5.0, 0.15, 0.85) : 0;

  return {
    throttle,
    brake,
    steer,
    handbrake: false,
    waypointIndex: wpIdx,
  };
}

export function doesCivilianAssistanceOverlapPoint(
  def: DynamicEventDefinition,
  x: number,
  z: number,
  clearanceRadius = 24,
): boolean {
  const rSq = clearanceRadius * clearanceRadius;
  if (distSq2D(x, z, def.position.x, def.position.z) <= rSq) return true;
  const cfg = getCivilianAssistanceConfig(def);
  if (distSq2D(x, z, cfg.destination.x, cfg.destination.z) <= rSq) return true;
  for (let i = 0; i < cfg.escortWaypoints.length; i++) {
    const wp = cfg.escortWaypoints[i];
    if (distSq2D(x, z, wp.x, wp.z) <= rSq) return true;
  }
  return false;
}

export function getCivilianAssistanceObjectiveText(params: {
  style: CivilianAssistanceStyle;
  stage: 'guiding' | 'pickup' | 'carrying' | 'escorting';
  destinationLabel: string;
  distToTargetM: number;
  separated: boolean;
  graceRemainingSec: number | null;
}): string {
  const distRounded = Math.max(0, Math.round(params.distToTargetM));
  if (params.style === 'rescue') {
    if (params.separated && params.graceRemainingSec !== null) {
      return `Return to stranded civilian (${Math.ceil(params.graceRemainingSec)}s)`;
    }
    return `Lead civilian to ${params.destinationLabel} (${distRounded}m)`;
  }
  if (params.style === 'delivery') {
    if (distRounded <= Math.ceil(CIVILIAN_DELIVERY_DROPOFF_RADIUS_M)) {
      return `Press [E] to deliver parcel at ${params.destinationLabel}`;
    }
    return `Deliver parcel to ${params.destinationLabel} (${distRounded}m)`;
  }
  // Escort
  if (params.separated && params.graceRemainingSec !== null) {
    return `Stay within 38m of escort vehicle! (${Math.ceil(params.graceRemainingSec)}s)`;
  }
  return `Escort civilian motorist to ${params.destinationLabel} (${distRounded}m)`;
}
