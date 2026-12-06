import type { ChallengeResponse, HealthResponse } from '../shared/api';

export type ApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isChallengeResponse(value: unknown): value is ChallengeResponse {
  if (!isObjectRecord(value)) return false;
  if (value.type !== 'challenge') return false;
  if (typeof value.dayKey !== 'string' || typeof value.routeLabel !== 'string') {
    return false;
  }
  if (!isObjectRecord(value.vehicle) || !isObjectRecord(value.medals)) {
    return false;
  }
  return (
    typeof value.vehicle.name === 'string' &&
    typeof value.medals.goldSec === 'number' &&
    typeof value.medals.silverSec === 'number' &&
    typeof value.medals.bronzeSec === 'number'
  );
}

function isHealthResponse(value: unknown): value is HealthResponse {
  if (!isObjectRecord(value)) return false;
  return (
    value.type === 'health' &&
    value.status === 'ok' &&
    typeof value.app === 'string'
  );
}

export async function fetchDailyChallenge(
  signal?: AbortSignal
): Promise<ApiResult<ChallengeResponse>> {
  try {
    const requestInit: RequestInit = {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    };
    if (signal !== undefined) {
      requestInit.signal = signal;
    }

    const response = await fetch('/api/challenge', requestInit);
    if (!response.ok) {
      return {
        ok: false,
        error: `Challenge service responded with HTTP ${response.status}.`,
      };
    }

    const payload: unknown = await response.json();
    if (!isChallengeResponse(payload)) {
      return {
        ok: false,
        error: 'Received an unexpected challenge payload from the server.',
      };
    }

    return { ok: true, data: payload };
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      return { ok: false, error: 'Request cancelled.' };
    }
    const detail =
      error instanceof Error ? error.message : 'Unable to reach Devvit server.';
    return { ok: false, error: detail };
  }
}

export async function fetchServerHealth(
  signal?: AbortSignal
): Promise<ApiResult<HealthResponse>> {
  try {
    const requestInit: RequestInit = {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    };
    if (signal !== undefined) {
      requestInit.signal = signal;
    }

    const response = await fetch('/api/health', requestInit);
    if (!response.ok) {
      return {
        ok: false,
        error: `Health check failed with HTTP ${response.status}.`,
      };
    }

    const payload: unknown = await response.json();
    if (!isHealthResponse(payload)) {
      return {
        ok: false,
        error: 'Received an unexpected health payload from the server.',
      };
    }

    return { ok: true, data: payload };
  } catch (error) {
    const detail =
      error instanceof Error ? error.message : 'Health check unreachable.';
    return { ok: false, error: detail };
  }
}
