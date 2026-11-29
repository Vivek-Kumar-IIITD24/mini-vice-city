import {
  DynamicEventDefinition,
  DynamicEventRuntimeInstance,
  DynamicEventState,
} from './eventTypes';

/**
 * Exhaustive transition table enforcing valid lifecycle state changes.
 * Prevents double completions, skipping Available -> Active, or activating from Cooldown.
 */
export const VALID_EVENT_TRANSITIONS: Readonly<
  Record<DynamicEventState, readonly DynamicEventState[]>
> = {
  [DynamicEventState.Inactive]: [
    DynamicEventState.Available,
    DynamicEventState.Cooldown,
  ],
  [DynamicEventState.Available]: [
    DynamicEventState.Active,
    DynamicEventState.Expired,
    DynamicEventState.Inactive,
  ],
  [DynamicEventState.Active]: [
    DynamicEventState.Completed,
    DynamicEventState.Failed,
    DynamicEventState.Expired,
    DynamicEventState.Inactive,
  ],
  [DynamicEventState.Completed]: [
    DynamicEventState.Cooldown,
    DynamicEventState.Inactive,
  ],
  [DynamicEventState.Failed]: [
    DynamicEventState.Cooldown,
    DynamicEventState.Inactive,
  ],
  [DynamicEventState.Expired]: [
    DynamicEventState.Cooldown,
    DynamicEventState.Inactive,
  ],
  [DynamicEventState.Cooldown]: [DynamicEventState.Inactive],
};

export function createEventRuntimeInstance(
  definition: DynamicEventDefinition,
): DynamicEventRuntimeInstance {
  return {
    id: definition.id,
    definition,
    state: DynamicEventState.Inactive,
    stateElapsedSec: 0,
    cooldownRemainingSec: 0,
    progress: 0,
    objectiveText: null,
    rewardIssued: false,
    completionCount: 0,
    failureCount: 0,
    lastOutcome: null,
    lastCompletedAt: null,
  };
}

export function canTransitionEventState(
  from: DynamicEventState,
  to: DynamicEventState,
): boolean {
  if (from === to) return false;
  return VALID_EVENT_TRANSITIONS[from].includes(to);
}

export interface EventTransitionResult {
  readonly transitioned: boolean;
  readonly previousState: DynamicEventState;
  readonly currentState: DynamicEventState;
}

/**
 * Safely executes a lifecycle transition on a runtime instance.
 * Rejects invalid transitions without throwing or mutating state.
 */
export function transitionEventInstance(
  instance: DynamicEventRuntimeInstance,
  nextState: DynamicEventState,
): EventTransitionResult {
  const previousState = instance.state;
  if (!canTransitionEventState(previousState, nextState)) {
    return {
      transitioned: false,
      previousState,
      currentState: previousState,
    };
  }

  instance.state = nextState;
  instance.stateElapsedSec = 0;

  if (nextState === DynamicEventState.Available) {
    instance.progress = 0;
    instance.objectiveText = null;
    instance.rewardIssued = false;
  } else if (nextState === DynamicEventState.Active) {
    instance.progress = 0;
    instance.rewardIssued = false;
  } else if (nextState === DynamicEventState.Inactive) {
    instance.progress = 0;
    instance.objectiveText = null;
    instance.cooldownRemainingSec = 0;
    instance.rewardIssued = false;
  }

  return {
    transitioned: true,
    previousState,
    currentState: nextState,
  };
}

/**
 * Guards against issuing rewards more than once for the same active event attempt
 * or for non-completed / invalid states.
 */
export function canIssueEventReward(
  instance: Readonly<DynamicEventRuntimeInstance>,
): boolean {
  if (instance.rewardIssued) return false;
  if (instance.state !== DynamicEventState.Completed) return false;
  return true;
}

/**
 * Returns whether an event instance is eligible to become Available again
 * once inactive (respecting repeatability and remaining cooldown).
 */
export function isEventEligibleByHistory(
  instance: Readonly<DynamicEventRuntimeInstance>,
): boolean {
  if (instance.state !== DynamicEventState.Inactive) return false;
  if (instance.cooldownRemainingSec > 0) return false;
  if (!instance.definition.repeatable && instance.completionCount > 0) {
    return false;
  }
  return true;
}
