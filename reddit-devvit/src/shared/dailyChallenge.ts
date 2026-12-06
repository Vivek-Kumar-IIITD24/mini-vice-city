import type {
  ChallengeResponse,
  MedalTargets,
  RedditPostContextInfo,
  VehiclePreviewInfo,
} from './api.ts';

type DailyRouteTemplate = {
  routeLabel: string;
  districtTheme: string;
  weatherLabel: string;
  lengthLabel: string;
  medals: MedalTargets;
};

const DAILY_VEHICLE: VehiclePreviewInfo = {
  id: 'veloce_gt',
  name: 'Veloce GT',
  classLabel: 'Coastal Sports Coupe',
  colorName: 'Sunset Crimson',
  accentHex: '#dc2626',
  topSpeedKmh: 142,
};

const ROUTE_TEMPLATES: readonly DailyRouteTemplate[] = [
  {
    routeLabel: 'Palm Promenade Sprint',
    districtTheme: 'Oceanfront Boulevard',
    weatherLabel: 'Golden Hour · Clear',
    lengthLabel: '1.8 km Coastal Run',
    medals: { goldSec: 52, silverSec: 59, bronzeSec: 68 },
  },
  {
    routeLabel: 'Bayfront Overpass Dash',
    districtTheme: 'Bayfront District',
    weatherLabel: 'Late Afternoon · Sea Breeze',
    lengthLabel: '1.9 km Coastal Run',
    medals: { goldSec: 54, silverSec: 61, bronzeSec: 70 },
  },
  {
    routeLabel: 'Coral Terraces Sweep',
    districtTheme: 'Coral Terraces',
    weatherLabel: 'Morning Sun · Clear',
    lengthLabel: '1.7 km Coastal Run',
    medals: { goldSec: 50, silverSec: 57, bronzeSec: 66 },
  },
  {
    routeLabel: 'Harbour Causeway Run',
    districtTheme: 'South Quay',
    weatherLabel: 'Dusk Horizon · Dry',
    lengthLabel: '2.0 km Coastal Run',
    medals: { goldSec: 56, silverSec: 64, bronzeSec: 73 },
  },
  {
    routeLabel: 'Boardwalk Mile Time Trial',
    districtTheme: 'Lantern Strip',
    weatherLabel: 'Twilight Glow · Clear',
    lengthLabel: '1.8 km Coastal Run',
    medals: { goldSec: 53, silverSec: 60, bronzeSec: 69 },
  },
];

export function getUtcDayKey(now: Date = new Date()): string {
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  const day = String(now.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getUtcDayIndex(dayKey: string): number {
  const parsed = Date.parse(`${dayKey}T00:00:00.000Z`);
  if (!Number.isFinite(parsed)) {
    return 0;
  }
  return Math.floor(parsed / 86_400_000);
}

export function formatMedalTime(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const paddedSecs = String(secs).padStart(2, '0');
  return `${mins}:${paddedSecs}.0`;
}

export function buildDailyChallengePreview(
  now: Date = new Date(),
  redditContext: RedditPostContextInfo = {
    hasPostContext: false,
    postId: null,
    subredditName: null,
  }
): ChallengeResponse {
  const dayKey = getUtcDayKey(now);
  const dayIndex = Math.abs(getUtcDayIndex(dayKey));
  const template =
    ROUTE_TEMPLATES[dayIndex % ROUTE_TEMPLATES.length] ?? ROUTE_TEMPLATES[0]!;

  return {
    type: 'challenge',
    dayKey,
    seed: `coastal-circuit-${dayKey}`,
    routeLabel: template.routeLabel,
    districtTheme: template.districtTheme,
    weatherLabel: template.weatherLabel,
    lengthLabel: template.lengthLabel,
    maxDailyAttempts: 3,
    vehicle: { ...DAILY_VEHICLE },
    medals: { ...template.medals },
    isPlaceholder: true,
    dataNotice:
      'Phase 1 preview data — route, medal targets, and persistence will be finalized in later milestones.',
    serverTimeUtc: now.toISOString(),
    redditContext,
  };
}
