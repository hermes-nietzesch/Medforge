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

export const SPACED_REPETITION_LIMITATIONS = [
  'SM-2-style interval scheduling is a deterministic heuristic baseline and does not compute validated individualized memory-retention probabilities.',
  'Self-reported recall quality is explicitly separated from objectively assessed or manually evaluated outcomes and must not be equated with demonstrated mastery.',
];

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

/**
 * Applies a single ReviewEvent deterministically using a bounded SM-2-style algorithm:
 * - Rejects duplicate `eventId` (throws explicit error or returns idempotent state when configured).
 * - Clamps easeFactor to [1.3, 3.5] and intervalDays to [minReviewIntervalDays, maxReviewIntervalDays].
 * - Preserves `outcomeOrigin` (`self-reported-recall` vs `assessment-derived` vs `manually-evaluated`).
 */
export function recordReviewEvent(
  rawState: ReviewState,
  rawEvent: ReviewEvent,
  options: {
    policy?: Partial<AdaptiveLearningPolicy>;
    onDuplicate?: 'reject' | 'ignore';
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

  if (state.processedEventIds.includes(event.eventId)) {
    if ((options.onDuplicate ?? 'reject') === 'reject') {
      throw new Error(`Duplicate review event identifier "${event.eventId}" rejected.`);
    }
    return {state, duplicate: true};
  }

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

  const updated = ReviewStateSchema.parse({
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

  return {state: updated, duplicate: false};
}

/**
 * Replays a sequence of ReviewEvents deterministically in chronological order
 * (handling out-of-order delivery and deduplicating repeated eventIds).
 */
export function replayReviewHistory(
  card: ReviewCard,
  events: readonly ReviewEvent[],
  options: {
    policy?: Partial<AdaptiveLearningPolicy>;
    initialNow?: () => Date;
  } = {},
): ReviewState {
  const sorted = [...events]
    .map((e) => ReviewEventSchema.parse(e))
    .sort((a, b) =>
      a.reviewedAt === b.reviewedAt
        ? a.eventId.localeCompare(b.eventId)
        : a.reviewedAt.localeCompare(b.reviewedAt),
    );

  let state = createInitialReviewState(card, options.initialNow ?? (() => new Date(card.createdAt)));
  for (const ev of sorted) {
    const res = recordReviewEvent(state, ev, {
      policy: options.policy,
      onDuplicate: 'ignore',
    });
    state = res.state;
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
  upcomingCards.sort((a, b) =>
    a.nextReviewAt === b.nextReviewAt
      ? a.cardId.localeCompare(b.cardId)
      : a.nextReviewAt.localeCompare(b.nextReviewAt),
  );

  return ReviewScheduleSchema.parse({
    asOf: asOfDate.toISOString(),
    algorithmVersion: SPACED_REPETITION_ALGORITHM_VERSION,
    dueCardIds,
    overdueCardIds,
    upcomingCards,
    limitations: SPACED_REPETITION_LIMITATIONS,
  });
}
