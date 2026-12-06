export type MedalTargets = {
  goldSec: number;
  silverSec: number;
  bronzeSec: number;
};

export type VehiclePreviewInfo = {
  id: string;
  name: string;
  classLabel: string;
  colorName: string;
  accentHex: string;
  topSpeedKmh: number;
};

export type RedditPostContextInfo = {
  hasPostContext: boolean;
  postId: string | null;
  subredditName: string | null;
};

export type HealthResponse = {
  type: 'health';
  status: 'ok';
  app: string;
  phase: string;
  serverTimeUtc: string;
};

export type ChallengeResponse = {
  type: 'challenge';
  dayKey: string;
  seed: string;
  routeLabel: string;
  districtTheme: string;
  weatherLabel: string;
  lengthLabel: string;
  maxDailyAttempts: number;
  vehicle: VehiclePreviewInfo;
  medals: MedalTargets;
  isPlaceholder: true;
  dataNotice: string;
  serverTimeUtc: string;
  redditContext: RedditPostContextInfo;
};

export type ErrorResponse = {
  status: 'error';
  message: string;
};
