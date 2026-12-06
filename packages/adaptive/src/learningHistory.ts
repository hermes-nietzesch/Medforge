/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  AdaptiveLearningPolicy,
  LearnerKnowledgeState,
  LearnerKnowledgeStateSchema,
  LearnerProfile,
  LearningEvent,
  LearningEventSchema,
  LearningHistory,
  LearningHistorySchema,
  MasteryEvidenceSchema,
} from '@medforge/schemas';
import {recomputeLearnerMasteryStates} from './evidenceUpdates.js';
import {createLearnerKnowledgeState} from './learnerModel.js';
import {recordReviewEvent} from './spacedRepetition.js';

/**
 * Appends a validated LearningEvent to LearnerKnowledgeState deterministically.
 * - Rejects duplicate `eventId` (or ignores if `onDuplicate: 'ignore'`).
 * - Passive learner actions (e.g., `material-viewed`) NEVER increase mastery.
 * - `learning-objective-introduced` / `study-session-completed` can transition an
 *   unassessed topic to `'introduced'` while preserving `estimatedMastery: null`.
 */
export function appendLearningEvent(
  state: LearnerKnowledgeState,
  rawEvent: LearningEvent,
  options: {onDuplicate?: 'reject' | 'ignore'; now?: () => Date} = {},
): {state: LearnerKnowledgeState; duplicate: boolean} {
  const event = LearningEventSchema.parse(rawEvent);
  if (event.learnerId !== state.learnerId) {
    throw new Error(
      `LearningEvent "${event.eventId}" targets learner "${event.learnerId}", expected "${state.learnerId}".`,
    );
  }

  if (state.events.some((e) => e.eventId === event.eventId)) {
    if ((options.onDuplicate ?? 'reject') === 'reject') {
      throw new Error(`Duplicate learning event identifier "${event.eventId}" rejected.`);
    }
    return {state, duplicate: true};
  }

  // Passive learner actions cannot claim assessment performance
  const assessmentEventTypes = new Set([
    'assessment-submitted',
    'assessment-evaluated',
    'assessment-score-revised',
  ]);
  const sanitizedEvent: LearningEvent = {
    ...event,
    demonstratesAssessmentPerformance: assessmentEventTypes.has(event.eventType)
      ? event.demonstratesAssessmentPerformance
      : false,
  };

  const next = structuredClone(state);
  next.events.push(sanitizedEvent);
  next.events.sort((a, b) =>
    a.occurredAt === b.occurredAt
      ? a.eventId.localeCompare(b.eventId)
      : a.occurredAt.localeCompare(b.occurredAt),
  );

  // Ensure topic exists if introduced via study/objective event (mastery remains null!)
  if (
    sanitizedEvent.topicId &&
    (sanitizedEvent.eventType === 'learning-objective-introduced' ||
      sanitizedEvent.eventType === 'study-session-completed') &&
    !next.topicStates[sanitizedEvent.topicId]
  ) {
    next.topicStates[sanitizedEvent.topicId] = {
      topicId: sanitizedEvent.topicId,
      specialty: sanitizedEvent.specialty ?? 'General Medicine',
      status: 'introduced',
      estimatedMastery: null,
      uncertainty: next.policy.priorAlpha > 0 ? 0.2887 : 1,
      alpha: next.policy.priorAlpha,
      beta: next.policy.priorBeta,
      observationCount: 0,
      effectiveObservationWeight: 0,
      correctCount: 0,
      incorrectCount: 0,
      partialCreditCount: 0,
      pendingEvaluationCount: 0,
      administeredObservationCount: 0,
      practiceObservationCount: 0,
      evidenceSufficiency: 'none',
      reviewPriority: 0,
      conceptIds: [],
      evidenceIds: [],
      medicallyValidated: false,
      clinicallyValidated: false,
    };
  }

  const nowIso = (options.now ?? (() => new Date()))().toISOString();
  const recomputed = recomputeLearnerMasteryStates(next, nowIso);
  return {state: recomputed, duplicate: false};
}

export function exportLearningHistory(
  state: LearnerKnowledgeState,
  options: {
    provenanceClass?: LearningHistory['provenanceClass'];
    now?: () => Date;
  } = {},
): LearningHistory {
  const reviewEvents = Object.values(state.reviewStates).flatMap((r) => r.history);
  return LearningHistorySchema.parse({
    learnerId: state.learnerId,
    events: structuredClone(state.events),
    evidenceRecords: structuredClone(state.evidenceRecords),
    masteryUpdates: structuredClone(state.masteryUpdates),
    reviewEvents: structuredClone(reviewEvents),
    exportedAt: (options.now ?? (() => new Date()))().toISOString(),
    provenanceClass: options.provenanceClass ?? 'local-prototype',
  });
}

/**
 * Replays a validated LearningHistory deterministically from scratch (handling
 * out-of-order events and deduplicating repeated IDs), recomputing all topic/concept
 * mastery states rather than trusting externally cached mastery numbers.
 *
 * When `treatImportedAsPracticeOnly` is true (default for untrusted external imports),
 * imported evidence records are explicitly tagged `assessmentMode: 'practice'` and
 * `evidenceOrigin: 'imported-practice-record'` so external imports cannot forge
 * authoritative administered evidence.
 */
export function replayLearningHistory(
  profile: LearnerProfile,
  policy: Partial<AdaptiveLearningPolicy>,
  rawHistory: LearningHistory,
  options: {
    treatImportedAsPracticeOnly?: boolean;
    now?: () => Date;
  } = {},
): LearnerKnowledgeState {
  const history = LearningHistorySchema.parse(rawHistory);
  if (history.learnerId !== profile.id) {
    throw new Error(
      `LearningHistory learnerId "${history.learnerId}" does not match profile "${profile.id}".`,
    );
  }

  const nowFn = options.now ?? (() => new Date());
  let state = createLearnerKnowledgeState({
    learnerId: profile.id,
    displayLabel: profile.displayLabel,
    trainingStage: profile.trainingStage,
    targetSpecialties: profile.targetSpecialties,
    preferences: profile.preferences,
    policy,
    now: nowFn,
  });

  // Sort & deduplicate events chronologically
  const seenEvents = new Set<string>();
  const sortedEvents = [...history.events].sort((a, b) =>
    a.occurredAt === b.occurredAt
      ? a.eventId.localeCompare(b.eventId)
      : a.occurredAt.localeCompare(b.occurredAt),
  );
  for (const ev of sortedEvents) {
    if (seenEvents.has(ev.eventId)) continue;
    seenEvents.add(ev.eventId);
    state = appendLearningEvent(state, ev, {onDuplicate: 'ignore', now: nowFn}).state;
  }

  // Sort & deduplicate evidence records chronologically
  const seenEvidence = new Set<string>();
  const sortedEvidence = [...history.evidenceRecords].sort((a, b) =>
    a.observedAt === b.observedAt
      ? a.evidenceId.localeCompare(b.evidenceId)
      : a.observedAt.localeCompare(b.observedAt),
  );
  const sanitizeToPractice = options.treatImportedAsPracticeOnly === true;
  for (const ev of sortedEvidence) {
    if (seenEvidence.has(ev.evidenceId)) continue;
    seenEvidence.add(ev.evidenceId);
    const normalized = MasteryEvidenceSchema.parse(
      sanitizeToPractice
        ? {
            ...ev,
            assessmentMode: 'practice',
            evidenceOrigin: 'imported-practice-record',
          }
        : ev,
    );
    state.evidenceRecords.push(normalized);
  }

  // Replay review events chronologically if present
  const sortedReviews = [...history.reviewEvents].sort((a, b) =>
    a.reviewedAt === b.reviewedAt
      ? a.eventId.localeCompare(b.eventId)
      : a.reviewedAt.localeCompare(b.reviewedAt),
  );
  for (const revEv of sortedReviews) {
    const existing = state.reviewStates[revEv.cardId];
    if (existing) {
      state.reviewStates[revEv.cardId] = recordReviewEvent(existing, revEv, {
        policy: state.policy,
        onDuplicate: 'ignore',
      }).state;
    }
  }

  return LearnerKnowledgeStateSchema.parse(
    recomputeLearnerMasteryStates(state, nowFn().toISOString()),
  );
}
