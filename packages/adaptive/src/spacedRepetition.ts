/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  AdaptiveLearningPolicy,
  AdaptiveLearningPolicySchema,
  ReviewCard,
  ReviewCardSchema,
  ReviewEvent,
  ReviewEventSchema,
  ReviewSchedule,
  ReviewScheduleSchema,
  ReviewState,
  ReviewStateSchema,
  SPACED_REPETITION_ALGORITHM_VERSION,
} from '@medforge/schemas';
import {round4} from './mastery.js';

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const MS_PER_HOUR = 60 * 60 * 1000;
const DEFAULT_MAX_FUTURE_SKEW_MS = 5 * 60 * 1000;

export const SPACED_REPETITION_LIMITATIONS = [
  'SM-2-style interval scheduling is a deterministic heuristic baseline and does not compute validated individualized memory-retention probabilities.',
  'Self-reported recall quality is explicitly separated from objectively assessed or manually evaluated outcomes and must not be equated with demonstrated mastery.',
];

function compareReviewEvents(a: ReviewEvent, b: ReviewEvent): number {
  const diff = Date.parse(a.reviewedAt) - Date.parse(b.reviewedAt);
  if (diff !== 0) return diff;
  return a.eventId.localeCompare(b.eventId);
}

function eventsConflict(a: ReviewEvent, b: ReviewEvent): boolean {
  return (
    a.cardId !== b.cardId ||
    a.quality !== b.quality ||
    a.outcomeOrigin !== b.outcomeOrigin ||
    Date.parse(a.reviewedAt) !== Date.parse(b.reviewedAt) ||
    a.assessmentAttemptId !== b.assessmentAttemptId ||
    a.assessmentItemId !== b.assessmentItemId
  );
}

export function createInitialReviewState(
  rawCard: ReviewCard,
  now: () => Date = () => new Date(),
): ReviewState {
  const card = ReviewCardSchema.parse(rawCard);
  return ReviewStateSchema.parse({
    cardId: card.id,
    topicId: card.topicId,
    conceptId: card.conceptId,
    algorithmVersion: SPACED_REPETITION_ALGORITHM_VERSION,
    repetitions: 0,
    easeFactor: 2.5,
    intervalDays: 0,
    nextReviewAt: now().toISOString(),
    processedEventIds: [],
    history: [],
  });
}

function applySingleReviewStep(
  state: ReviewState,
  event: ReviewEvent,
  policy: AdaptiveLearningPolicy,
): ReviewState {
  const q = event.quality;
  let repetitions = state.repetitions;
  let intervalDays: number;
  let easeFactor = state.easeFactor;

  if (q < 3) {
    repetitions = 0;
    intervalDays = policy.minReviewIntervalDays;
  } else {
    repetitions += 1;
    if (repetitions === 1) {
      intervalDays = Math.max(1, policy.minReviewIntervalDays);
    } else if (repetitions === 2) {
      intervalDays = 6;
    } else {
      intervalDays = Math.round(state.intervalDays * easeFactor);
    }
  }

  // Standard SM-2 ease factor update bounded to [1.3, 3.5]
  const deltaEf = 0.1 - (5 - q) * (0.08 + (5 - q) * 0.02);
  easeFactor = round4(Math.min(3.5, Math.max(1.3, easeFactor + deltaEf)));

  // Clamp interval strictly within configured [min, max] bounds
  intervalDays = Math.min(
    policy.maxReviewIntervalDays,
    Math.max(policy.minReviewIntervalDays, intervalDays),
  );

  const reviewedMs = Date.parse(event.reviewedAt);
  const nextReviewAt = new Date(reviewedMs + intervalDays * MS_PER_DAY).toISOString();

  return ReviewStateSchema.parse({
    ...state,
    algorithmVersion: SPACED_REPETITION_ALGORITHM_VERSION,
    repetitions,
    easeFactor,
    intervalDays,
    lastReviewedAt: event.reviewedAt,
    nextReviewAt,
    lastOutcomeOrigin: event.outcomeOrigin,
    processedEventIds: [...state.processedEventIds, event.eventId],
    history: [...state.history, event],
  });
}

/**
 * Applies a single ReviewEvent deterministically using a bounded SM-2-style algorithm:
 * - Rejects mismatched `cardId`.
 * - Rejects future-dated `reviewedAt` timestamps beyond `maxFutureSkewMs` when `now` is provided.
 * - Rejects duplicate `eventId` across the card or `globalProcessedEventIds` (or ignores identical duplicates when configured).
 * - Handles out-of-order `reviewedAt` delivery deterministically by chronological replay (or rejects if `outOfOrderPolicy: 'reject'`).
 */
export function recordReviewEvent(
  rawState: ReviewState,
  rawEvent: ReviewEvent,
  options: {
    policy?: Partial<AdaptiveLearningPolicy>;
    onDuplicate?: 'reject' | 'ignore';
    outOfOrderPolicy?: 'replay' | 'reject';
    now?: () => Date;
    maxFutureSkewMs?: number;
    globalProcessedEventIds?: ReadonlySet<string>;
  } = {},
): {state: ReviewState; duplicate: boolean} {
  const state = ReviewStateSchema.parse(rawState);
  const event = ReviewEventSchema.parse(rawEvent);
  const policy = AdaptiveLearningPolicySchema.parse(options.policy ?? {});

  if (event.cardId !== state.cardId) {
    throw new Error(
      `ReviewEvent "${event.eventId}" targets card "${event.cardId}", expected "${state.cardId}".`,
    );
  }

  if (options.now) {
    const nowMs = options.now().getTime();
    const maxSkew = Math.max(0, options.maxFutureSkewMs ?? DEFAULT_MAX_FUTURE_SKEW_MS);
    if (Date.parse(event.reviewedAt) > nowMs + maxSkew) {
      throw new Error(
        `Future-dated review event "${event.eventId}" (${event.reviewedAt}) exceeds allowed clock skew and is rejected to prevent postponing review obligations.`,
      );
    }
  }

  const existingSameId = state.history.find((h) => h.eventId === event.eventId);
  if (existingSameId) {
    if (eventsConflict(existingSameId, event)) {
      throw new Error(
        `Conflicting duplicate review event identifier "${event.eventId}" rejected.`,
      );
    }
    if ((options.onDuplicate ?? 'reject') === 'reject') {
      throw new Error(`Duplicate review event identifier "${event.eventId}" rejected.`);
    }
    return {state, duplicate: true};
  }

  if (
    state.processedEventIds.includes(event.eventId) ||
    options.globalProcessedEventIds?.has(event.eventId)
  ) {
    throw new Error(
      `Duplicate review event identifier "${event.eventId}" already used on another card or state.`,
    );
  }

  // Handle out-of-order delivery deterministically
  if (state.lastReviewedAt && Date.parse(event.reviewedAt) < Date.parse(state.lastReviewedAt)) {
    if (options.outOfOrderPolicy === 'reject') {
      throw new Error(
        `Out-of-order review event "${event.eventId}" (${event.reviewedAt} < ${state.lastReviewedAt}) rejected.`,
      );
    }
    const combined = [...state.history, event].sort(compareReviewEvents);
    let rebuilt = ReviewStateSchema.parse({
      cardId: state.cardId,
      topicId: state.topicId,
      conceptId: state.conceptId,
      algorithmVersion: SPACED_REPETITION_ALGORITHM_VERSION,
      repetitions: 0,
      easeFactor: 2.5,
      intervalDays: 0,
      nextReviewAt: combined[0]!.reviewedAt,
      processedEventIds: [],
      history: [],
    });
    for (const ev of combined) {
      rebuilt = applySingleReviewStep(rebuilt, ev, policy);
    }
    return {state: rebuilt, duplicate: false};
  }

  const updated = applySingleReviewStep(state, event, policy);
  return {state: updated, duplicate: false};
}

/**
 * Replays a sequence of ReviewEvents deterministically in normalized chronological order.
 * Rejects conflicting duplicate eventIds and ignores exact identical duplicates.
 */
export function replayReviewHistory(
  card: ReviewCard,
  events: readonly ReviewEvent[],
  options: {
    policy?: Partial<AdaptiveLearningPolicy>;
    initialNow?: () => Date;
  } = {},
): ReviewState {
  const parsedCard = ReviewCardSchema.parse(card);
  const byId = new Map<string, ReviewEvent>();
  const uniqueEvents: ReviewEvent[] = [];

  for (const raw of events) {
    const ev = ReviewEventSchema.parse(raw);
    if (ev.cardId !== parsedCard.id) {
      throw new Error(
        `ReviewEvent "${ev.eventId}" targets card "${ev.cardId}", expected "${parsedCard.id}".`,
      );
    }
    const existing = byId.get(ev.eventId);
    if (existing) {
      if (eventsConflict(existing, ev)) {
        throw new Error(
          `Conflicting duplicate review event identifier "${ev.eventId}" during replay.`,
        );
      }
      continue;
    }
    byId.set(ev.eventId, ev);
    uniqueEvents.push(ev);
  }

  const sorted = uniqueEvents.sort(compareReviewEvents);
  let state = createInitialReviewState(
    parsedCard,
    options.initialNow ?? (() => new Date(parsedCard.createdAt)),
  );
  for (const ev of sorted) {
    state = recordReviewEvent(state, ev, {
      policy: options.policy,
      onDuplicate: 'ignore',
    }).state;
  }
  return state;
}

/**
 * Builds a deterministic ReviewSchedule using an injected clock.
 */
export function buildReviewSchedule(
  reviewStates: readonly ReviewState[] | Record<string, ReviewState>,
  now: () => Date = () => new Date(),
): ReviewSchedule {
  const list = Array.isArray(reviewStates) ? reviewStates : Object.values(reviewStates);
  const asOfDate = now();
  const asOfMs = asOfDate.getTime();

  const dueCardIds: string[] = [];
  const overdueCardIds: string[] = [];
  const upcomingCards: Array<{
    cardId: string;
    topicId: string;
    nextReviewAt: string;
    overdueByHours: number;
  }> = [];

  for (const st of list) {
    const dueMs = Date.parse(st.nextReviewAt);
    const diffHours = round4((asOfMs - dueMs) / MS_PER_HOUR);
    if (dueMs <= asOfMs) {
      dueCardIds.push(st.cardId);
      if (asOfMs - dueMs > MS_PER_DAY) {
        overdueCardIds.push(st.cardId);
      }
    }
    upcomingCards.push({
      cardId: st.cardId,
      topicId: st.topicId,
      nextReviewAt: st.nextReviewAt,
      overdueByHours: diffHours,
    });
  }

  dueCardIds.sort();
  overdueCardIds.sort();
  upcomingCards.sort((a, b) => {
    const diff = Date.parse(a.nextReviewAt) - Date.parse(b.nextReviewAt);
    return diff !== 0 ? diff : a.cardId.localeCompare(b.cardId);
  });

  return ReviewScheduleSchema.parse({
    asOf: asOfDate.toISOString(),
    algorithmVersion: SPACED_REPETITION_ALGORITHM_VERSION,
    dueCardIds,
    overdueCardIds,
    upcomingCards,
    limitations: SPACED_REPETITION_LIMITATIONS,
  });
}
