import {
  DynamicEventHistoryRecord,
  DynamicEventOutcome,
  DynamicEventsSaveData,
} from '../types';
import { DynamicEventRuntimeInstance, DynamicEventState } from './eventTypes';

export const MAX_PERSISTED_EVENT_RECORDS = 64;
export const MAX_PERSISTED_COOLDOWN_SEC = 3600;
export const MAX_PERSISTED_ATTEMPT_COUNT = 10000;

const VALID_OUTCOMES = new Set<DynamicEventOutcome>(['completed', 'failed', 'expired']);

export function createEmptyEventHistoryRecord(): DynamicEventHistoryRecord {
  return {
    completions: 0,
    failures: 0,
    cooldownRemainingSec: 0,
    lastOutcome: null,
    lastCompletedAt: null,
  };
}

export function createDefaultDynamicEventsSaveData(): DynamicEventsSaveData {
  return {
    records: {},
    totalCompleted: 0,
  };
}

export function cloneDynamicEventsSaveData(
  data: DynamicEventsSaveData,
): DynamicEventsSaveData {
  const records: Record<string, DynamicEventHistoryRecord> = {};
  for (const [id, rec] of Object.entries(data.records)) {
    records[id] = {
      completions: rec.completions,
      failures: rec.failures,
      cooldownRemainingSec: rec.cooldownRemainingSec,
      lastOutcome: rec.lastOutcome,
      lastCompletedAt: rec.lastCompletedAt,
    };
  }
  return {
    records,
    totalCompleted: data.totalCompleted,
  };
}

function isValidEventIdKey(key: string): boolean {
  return key.length > 0 && key.length <= 96 && /^[a-z0-9_:-]+$/i.test(key);
}

/**
 * Sanitizes persisted dynamic-event data for backward compatibility and corruption resilience.
 * - Handles undefined/null/malformed input with safe empty defaults.
 * - Strips invalid keys and repairs non-finite/negative values.
 * - Caps stored record count to prevent unbounded save growth.
 */
export function sanitizeDynamicEventsSaveData(raw: unknown): DynamicEventsSaveData {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return createDefaultDynamicEventsSaveData();
  }

  const obj = raw as Record<string, unknown>;
  const rawRecords =
    obj.records && typeof obj.records === 'object' && !Array.isArray(obj.records)
      ? (obj.records as Record<string, unknown>)
      : {};

  const records: Record<string, DynamicEventHistoryRecord> = {};
  let sumCompletions = 0;
  let kept = 0;

  for (const [key, value] of Object.entries(rawRecords)) {
    if (kept >= MAX_PERSISTED_EVENT_RECORDS) break;
    if (!isValidEventIdKey(key)) continue;
    if (!value || typeof value !== 'object' || Array.isArray(value)) continue;

    const rec = value as Record<string, unknown>;
    const completions =
      typeof rec.completions === 'number' &&
      Number.isFinite(rec.completions) &&
      rec.completions >= 0
        ? Math.min(MAX_PERSISTED_ATTEMPT_COUNT, Math.floor(rec.completions))
        : 0;
    const failures =
      typeof rec.failures === 'number' &&
      Number.isFinite(rec.failures) &&
      rec.failures >= 0
        ? Math.min(MAX_PERSISTED_ATTEMPT_COUNT, Math.floor(rec.failures))
        : 0;
    const cooldownRemainingSec =
      typeof rec.cooldownRemainingSec === 'number' &&
      Number.isFinite(rec.cooldownRemainingSec) &&
      rec.cooldownRemainingSec > 0
        ? Math.min(MAX_PERSISTED_COOLDOWN_SEC, Math.round(rec.cooldownRemainingSec * 10) / 10)
        : 0;
    const lastOutcome: DynamicEventOutcome | null =
      typeof rec.lastOutcome === 'string' &&
      VALID_OUTCOMES.has(rec.lastOutcome as DynamicEventOutcome)
        ? (rec.lastOutcome as DynamicEventOutcome)
        : null;
    const lastCompletedAt =
      typeof rec.lastCompletedAt === 'number' &&
      Number.isFinite(rec.lastCompletedAt) &&
      rec.lastCompletedAt > 0
        ? Math.floor(rec.lastCompletedAt)
        : null;

    if (
      completions === 0 &&
      failures === 0 &&
      cooldownRemainingSec === 0 &&
      lastOutcome === null &&
      lastCompletedAt === null
    ) {
      continue;
    }

    records[key] = {
      completions,
      failures,
      cooldownRemainingSec,
      lastOutcome,
      lastCompletedAt,
    };
    sumCompletions += completions;
    kept += 1;
  }

  const rawTotal =
    typeof obj.totalCompleted === 'number' &&
    Number.isFinite(obj.totalCompleted) &&
    obj.totalCompleted >= 0
      ? Math.floor(obj.totalCompleted)
      : sumCompletions;

  return {
    records,
    totalCompleted: Math.max(sumCompletions, Math.min(MAX_PERSISTED_ATTEMPT_COUNT * 10, rawTotal)),
  };
}

/**
 * Hydrates a runtime event instance from a sanitized persisted history record.
 * Restores completion/failure counts and puts the instance into Cooldown if cooldown remains.
 */
export function applyPersistedRecordToInstance(
  instance: DynamicEventRuntimeInstance,
  record: DynamicEventHistoryRecord,
): void {
  instance.completionCount = record.completions;
  instance.failureCount = record.failures;
  instance.lastOutcome = record.lastOutcome;
  instance.lastCompletedAt = record.lastCompletedAt;

  const cappedCooldown = Math.min(
    Math.max(0, record.cooldownRemainingSec),
    Math.max(0, instance.definition.cooldownSec),
  );

  if (cappedCooldown > 0) {
    instance.state = DynamicEventState.Cooldown;
    instance.cooldownRemainingSec = cappedCooldown;
    instance.stateElapsedSec = 0;
  } else {
    instance.state = DynamicEventState.Inactive;
    instance.cooldownRemainingSec = 0;
    instance.stateElapsedSec = 0;
  }
}

/**
 * Extracts only the minimal serializable persistence record from a runtime instance.
 */
export function extractPersistedRecordFromInstance(
  instance: Readonly<DynamicEventRuntimeInstance>,
): DynamicEventHistoryRecord | null {
  const cooldown =
    instance.state === DynamicEventState.Cooldown && instance.cooldownRemainingSec > 0
      ? Math.round(instance.cooldownRemainingSec * 10) / 10
      : 0;

  if (
    instance.completionCount === 0 &&
    instance.failureCount === 0 &&
    cooldown === 0 &&
    instance.lastOutcome === null &&
    instance.lastCompletedAt === null
  ) {
    return null;
  }

  return {
    completions: instance.completionCount,
    failures: instance.failureCount,
    cooldownRemainingSec: cooldown,
    lastOutcome: instance.lastOutcome,
    lastCompletedAt: instance.lastCompletedAt,
  };
}
