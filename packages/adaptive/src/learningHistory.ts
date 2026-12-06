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
  MasteryEvidence,
  MasteryEvidenceSchema,
  ReviewCard,
  ReviewCardSchema,
  ReviewEvent,
  ReviewEventSchema,
} from '@medforge/schemas';
import {recomputeLearnerMasteryStates} from './evidenceUpdates.js';
import {createLearnerKnowledgeState} from './learnerModel.js';
import {round4} from './mastery.js';
import {createInitialReviewState, recordReviewEvent} from './spacedRepetition.js';

export interface LearnerStateCapacityBounds {
  maxEvents?: number;
  maxAuthoritativeEvidence?: number;
  maxImportedEvidence?: number;
  /** Alias for maxImportedEvidence kept for backward compatibility */
  maxEvidenceRecords?: number;
  maxReviewCards?: number;
  maxReviewEvents?: number;
  maxMasteryUpdates?: number;
  maxPendingEvaluations?: number;
}

export type ImportHistoryBounds = LearnerStateCapacityBounds;

const DEFAULT_CAPACITY_BOUNDS: Required<Omit<LearnerStateCapacityBounds, 'maxEvidenceRecords'>> = {
  maxEvents: 1_000,
  maxAuthoritativeEvidence: 1_000,
  maxImportedEvidence: 1_000,
  maxReviewCards: 500,
  maxReviewEvents: 2_000,
  maxMasteryUpdates: 2_000,
  maxPendingEvaluations: 500,
};

/**
 * Enforces independent cumulative capacity limits on a complete resulting LearnerKnowledgeState
 * across all 7 bounded collections (learning events, authoritative evidence, quarantined
 * imported evidence, review cards, review events, mastery updates, and pending evaluations).
 */
export function assertLearnerStateWithinCapacity(
  state: LearnerKnowledgeState,
  rawBounds: LearnerStateCapacityBounds = {},
): void {
  const maxEvents = rawBounds.maxEvents ?? DEFAULT_CAPACITY_BOUNDS.maxEvents;
  const maxAuthEvidence =
    rawBounds.maxAuthoritativeEvidence ?? DEFAULT_CAPACITY_BOUNDS.maxAuthoritativeEvidence;
  const maxImportedEvidence =
    rawBounds.maxImportedEvidence ??
    rawBounds.maxEvidenceRecords ??
    DEFAULT_CAPACITY_BOUNDS.maxImportedEvidence;
  const maxReviewCards = rawBounds.maxReviewCards ?? DEFAULT_CAPACITY_BOUNDS.maxReviewCards;
  const maxReviewEvents = rawBounds.maxReviewEvents ?? DEFAULT_CAPACITY_BOUNDS.maxReviewEvents;
  const maxMasteryUpdates =
    rawBounds.maxMasteryUpdates ?? DEFAULT_CAPACITY_BOUNDS.maxMasteryUpdates;
  const maxPendingEvaluations =
    rawBounds.maxPendingEvaluations ?? DEFAULT_CAPACITY_BOUNDS.maxPendingEvaluations;

  if (state.events.length > maxEvents) {
    throw new Error(
      `Cumulative learning events count (${state.events.length}) exceeds maximum capacity (${maxEvents}).`,
    );
  }
  if (state.evidenceRecords.length > maxAuthEvidence) {
    throw new Error(
      `Cumulative authoritative evidence count (${state.evidenceRecords.length}) exceeds maximum capacity (${maxAuthEvidence}).`,
    );
  }
  if (state.importedPracticeEvidenceRecords.length > maxImportedEvidence) {
    throw new Error(
      `Cumulative imported practice evidence count (${state.importedPracticeEvidenceRecords.length}) exceeds maximum capacity (${maxImportedEvidence}).`,
    );
  }
  const reviewCardCount = Object.keys(state.reviewCards).length;
  if (reviewCardCount > maxReviewCards) {
    throw new Error(
      `Cumulative review cards count (${reviewCardCount}) exceeds maximum capacity (${maxReviewCards}).`,
    );
  }
  const totalReviewEvents = Object.values(state.reviewStates).reduce(
    (sum, rs) => sum + rs.history.length,
    0,
  );
  if (totalReviewEvents > maxReviewEvents) {
    throw new Error(
      `Cumulative review events count (${totalReviewEvents}) exceeds maximum capacity (${maxReviewEvents}).`,
    );
  }
  if (state.masteryUpdates.length > maxMasteryUpdates) {
    throw new Error(
      `Cumulative mastery updates count (${state.masteryUpdates.length}) exceeds maximum capacity (${maxMasteryUpdates}).`,
    );
  }
  if (state.pendingManualEvaluationKeys.length > maxPendingEvaluations) {
    throw new Error(
      `Cumulative pending manual evaluations count (${state.pendingManualEvaluationKeys.length}) exceeds maximum capacity (${maxPendingEvaluations}).`,
    );
  }
}

function compareIso(a: string, b: string): number {
  const diff = Date.parse(a) - Date.parse(b);
  return diff !== 0 ? diff : a.localeCompare(b);
}

function stableJson(value: unknown): string {
  return JSON.stringify(value);
}

/**
 * Validates evidence identity, score/mark consistency, and supersession chains.
 * Rejects circular, missing, or conflicting supersession references and conflicting
 * duplicate evidence IDs.
 */
function validateEvidenceCollection(records: readonly MasteryEvidence[]): MasteryEvidence[] {
  const byId = new Map<string, MasteryEvidence>();
  const unique: MasteryEvidence[] = [];

  for (const raw of records) {
    const ev = MasteryEvidenceSchema.parse(raw);

    // Reject inconsistent normalizedScore vs marksAwarded/marksAvailable
    const expectedNormalized = round4(
      Math.min(1, Math.max(0, ev.marksAwarded / ev.marksAvailable)),
    );
    if (Math.abs(ev.normalizedScore - expectedNormalized) > 0.01) {
      throw new Error(
        `Evidence "${ev.evidenceId}" has inconsistent normalizedScore (${ev.normalizedScore}) vs marksAwarded/marksAvailable (${ev.marksAwarded}/${ev.marksAvailable} = ${expectedNormalized}).`,
      );
    }

    const existing = byId.get(ev.evidenceId);
    if (existing) {
      if (stableJson(existing) !== stableJson(ev)) {
        throw new Error(
          `Conflicting duplicate evidence identifier "${ev.evidenceId}" detected during validation/replay.`,
        );
      }
      continue;
    }
    byId.set(ev.evidenceId, ev);
    unique.push(ev);
  }

  // Validate supersession links: no missing targets, no self-supersession, no cycles
  for (const ev of unique) {
    if (ev.supersedesEvidenceId) {
      if (ev.supersedesEvidenceId === ev.evidenceId) {
        throw new Error(`Circular self-supersession detected on evidence "${ev.evidenceId}".`);
      }
      const target = byId.get(ev.supersedesEvidenceId);
      if (!target) {
        throw new Error(
          `Evidence "${ev.evidenceId}" references missing supersedesEvidenceId "${ev.supersedesEvidenceId}".`,
        );
      }
      if (target.attemptId !== ev.attemptId || target.itemId !== ev.itemId) {
        throw new Error(
          `Evidence "${ev.evidenceId}" cannot supersede "${target.evidenceId}" from a different attempt/item.`,
        );
      }
    }
    if (ev.supersededByEvidenceId) {
      if (ev.supersededByEvidenceId === ev.evidenceId) {
        throw new Error(`Circular self-supersession detected on evidence "${ev.evidenceId}".`);
      }
      const newer = byId.get(ev.supersededByEvidenceId);
      if (!newer) {
        throw new Error(
          `Evidence "${ev.evidenceId}" references missing supersededByEvidenceId "${ev.supersededByEvidenceId}".`,
        );
      }
      if (newer.attemptId !== ev.attemptId || newer.itemId !== ev.itemId) {
        throw new Error(
          `Evidence "${ev.evidenceId}" supersededByEvidenceId "${newer.evidenceId}" mismatches attempt/item.`,
        );
      }
    }
  }

  // Detect any cycle in supersession chains
  for (const ev of unique) {
    const visited = new Set<string>([ev.evidenceId]);
    let curr: MasteryEvidence | undefined = ev;
    while (curr?.supersededByEvidenceId) {
      if (visited.has(curr.supersededByEvidenceId)) {
        throw new Error(
          `Circular supersession chain detected involving evidence "${curr.supersededByEvidenceId}".`,
        );
      }
      visited.add(curr.supersededByEvidenceId);
      curr = byId.get(curr.supersededByEvidenceId);
    }
  }

  // Validate item content-version consistency for identical (attemptId, itemId, revisionSequence)
  const slotMap = new Map<string, MasteryEvidence>();
  for (const ev of unique) {
    const slotKey = JSON.stringify([ev.attemptId, ev.itemId, ev.revisionSequence ?? 0]);
    const prior = slotMap.get(slotKey);
    if (prior && prior.evidenceId !== ev.evidenceId) {
      throw new Error(
        `Conflicting evidence records "${prior.evidenceId}" and "${ev.evidenceId}" share the same (attemptId, itemId, revisionSequence).`,
      );
    }
    slotMap.set(slotKey, ev);
  }

  return unique;
}

/**
 * Appends a validated LearningEvent to LearnerKnowledgeState deterministically.
 * - Rejects conflicting duplicate `eventId`.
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

  const existing = state.events.find((e) => e.eventId === event.eventId);
  if (existing) {
    if (
      existing.eventType !== event.eventType ||
      Date.parse(existing.occurredAt) !== Date.parse(event.occurredAt) ||
      existing.topicId !== event.topicId
    ) {
      throw new Error(`Conflicting duplicate learning event identifier "${event.eventId}" rejected.`);
    }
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
  next.events.sort((a, b) => {
    const cmp = compareIso(a.occurredAt, b.occurredAt);
    return cmp !== 0 ? cmp : a.eventId.localeCompare(b.eventId);
  });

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
      effectiveObservationCount: 0,
      distinctItemCount: 0,
      effectiveObservationWeight: 0,
      correctCount: 0,
      incorrectCount: 0,
      partialCreditCount: 0,
      unansweredCount: 0,
      deliberateOmissionCount: 0,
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

/**
 * Exports a complete, self-contained LearningHistory including profile snapshot,
 * initial topic definitions, review card definitions, review events, pending manual
 * evaluation keys, unanswered item keys, prerequisite overrides, and evidence records
 * so full deterministic round-trip replay is possible from scratch.
 */
export function exportLearningHistory(
  state: LearnerKnowledgeState,
  options: {
    provenanceClass?: LearningHistory['provenanceClass'];
    now?: () => Date;
  } = {},
): LearningHistory {
  const reviewEvents = Object.values(state.reviewStates).flatMap((r) => r.history);
  const reviewCards: ReviewCard[] = Object.values(state.reviewCards);

  const initialTopics = Object.values(state.topicStates).map((t) => ({
    topicId: t.topicId,
    specialty: t.specialty,
    status: (t.status === 'not-introduced'
      ? 'not-introduced'
      : t.status === 'introduced'
        ? 'introduced'
        : 'unknown') as 'unknown' | 'not-introduced' | 'introduced',
  }));

  return LearningHistorySchema.parse({
    learnerId: state.learnerId,
    profileSnapshot: structuredClone(state.profile),
    initialTopics,
    reviewCards: structuredClone(reviewCards),
    events: structuredClone(state.events),
    evidenceRecords: structuredClone(state.evidenceRecords),
    masteryUpdates: structuredClone(state.masteryUpdates),
    reviewEvents: structuredClone(reviewEvents),
    pendingManualEvaluationKeys: [...state.pendingManualEvaluationKeys],
    unansweredItemKeys: [...state.unansweredItemKeys],
    prerequisiteOverrideNodeIds: [...state.prerequisiteOverrideNodeIds],
    exportedAt: (options.now ?? (() => new Date()))().toISOString(),
    provenanceClass: options.provenanceClass ?? 'local-prototype',
  });
}

/**
 * Trusted deterministic replay of a complete LearningHistory from scratch.
 * - Reconstructs profile creation metadata, initial topics, topic/concept states,
 *   pending manual evaluation states, unanswered stats, review cards, and review states.
 * - Validates evidence supersession chains and rejects circular/missing/conflicting IDs.
 * - Rejects missing review card definitions rather than silently discarding review events.
 * - Rejects duplicate review event IDs reused across different cards.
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

  const effectiveProfile = history.profileSnapshot
    ? {
        ...profile,
        createdAt: history.profileSnapshot.createdAt,
        displayLabel: history.profileSnapshot.displayLabel,
        trainingStage: history.profileSnapshot.trainingStage,
        targetSpecialties: history.profileSnapshot.targetSpecialties,
        preferences: history.profileSnapshot.preferences,
      }
    : profile;

  const nowFn = options.now ?? (() => new Date());
  const createdClock = () => new Date(effectiveProfile.createdAt);

  let state = createLearnerKnowledgeState({
    learnerId: effectiveProfile.id,
    displayLabel: effectiveProfile.displayLabel,
    trainingStage: effectiveProfile.trainingStage,
    targetSpecialties: effectiveProfile.targetSpecialties,
    preferences: effectiveProfile.preferences,
    policy,
    initialTopics: history.initialTopics.map((t) => ({
      topicId: t.topicId,
      specialty: t.specialty,
      status: t.status === 'not-introduced' ? 'not-introduced' : 'unknown',
    })),
    now: createdClock,
  });

  // Restore introduced status if explicitly recorded in initialTopics
  for (const t of history.initialTopics) {
    if (t.status === 'introduced' && state.topicStates[t.topicId]) {
      state.topicStates[t.topicId]!.status = 'introduced';
    }
  }

  // Restore pending manual evaluations, unanswered items, and prerequisite overrides
  state.pendingManualEvaluationKeys = [...history.pendingManualEvaluationKeys];
  state.unansweredItemKeys = [...history.unansweredItemKeys];
  state.prerequisiteOverrideNodeIds = [...history.prerequisiteOverrideNodeIds];

  // Validate and sort learning events chronologically (reject conflicting duplicates)
  const seenEvents = new Map<string, LearningEvent>();
  const sortedEvents = [...history.events].sort((a, b) => {
    const cmp = compareIso(a.occurredAt, b.occurredAt);
    return cmp !== 0 ? cmp : a.eventId.localeCompare(b.eventId);
  });
  for (const ev of sortedEvents) {
    const prev = seenEvents.get(ev.eventId);
    if (prev) {
      if (stableJson(prev) !== stableJson(ev)) {
        throw new Error(
          `Conflicting duplicate learning event identifier "${ev.eventId}" during replay.`,
        );
      }
      continue;
    }
    seenEvents.set(ev.eventId, ev);
    state = appendLearningEvent(state, ev, {onDuplicate: 'ignore', now: nowFn}).state;
  }

  // Validate and sort evidence records chronologically
  const validatedEvidence = validateEvidenceCollection(history.evidenceRecords);
  const sortedEvidence = [...validatedEvidence].sort((a, b) => {
    const cmp = compareIso(a.observedAt, b.observedAt);
    return cmp !== 0 ? cmp : a.evidenceId.localeCompare(b.evidenceId);
  });

  const sanitizeToPractice = options.treatImportedAsPracticeOnly === true;
  for (const ev of sortedEvidence) {
    const normalized = MasteryEvidenceSchema.parse(
      sanitizeToPractice
        ? {
            ...ev,
            assessmentMode: 'practice',
            evidenceOrigin: 'imported-practice-record',
            contentOrigin: ev.contentOrigin === 'source-extracted' ? 'synthetic' : ev.contentOrigin,
            reviewStatus: 'review-required',
            isImportedUnverified: true,
          }
        : ev,
    );
    if (sanitizeToPractice) {
      state.importedPracticeEvidenceRecords.push(normalized);
    } else {
      state.evidenceRecords.push(normalized);
    }
  }

  // Reconstruct review cards and review states from scratch
  const cardMap = new Map<string, ReviewCard>();
  for (const rawCard of history.reviewCards) {
    const card = ReviewCardSchema.parse(rawCard);
    const existing = cardMap.get(card.id);
    if (existing && stableJson(existing) !== stableJson(card)) {
      throw new Error(`Conflicting duplicate review card definition "${card.id}" during replay.`);
    }
    cardMap.set(card.id, card);
    state.reviewCards[card.id] = card;
    state.reviewStates[card.id] = createInitialReviewState(card, () => new Date(card.createdAt));
  }

  // Replay review events chronologically; NEVER silently discard events with missing cards
  const globalReviewEventById = new Map<string, ReviewEvent>();
  const sortedReviews = [...history.reviewEvents].sort((a, b) => {
    const cmp = compareIso(a.reviewedAt, b.reviewedAt);
    return cmp !== 0 ? cmp : a.eventId.localeCompare(b.eventId);
  });
  for (const rawRevEv of sortedReviews) {
    const revEv = ReviewEventSchema.parse(rawRevEv);
    const prevGlobal = globalReviewEventById.get(revEv.eventId);
    if (prevGlobal) {
      if (stableJson(prevGlobal) !== stableJson(revEv)) {
        throw new Error(
          `Conflicting or cross-card duplicate review event identifier "${revEv.eventId}" during replay.`,
        );
      }
      continue;
    }
    globalReviewEventById.set(revEv.eventId, revEv);

    const existingState = state.reviewStates[revEv.cardId];
    if (!existingState) {
      throw new Error(
        `Missing review card definition for cardId "${revEv.cardId}" referenced by review event "${revEv.eventId}". Cannot silently discard review history.`,
      );
    }
    state.reviewStates[revEv.cardId] = recordReviewEvent(existingState, revEv, {
      policy: state.policy,
      onDuplicate: 'ignore',
    }).state;
  }

  // Preserve masteryUpdates audit log when not untrusted import
  if (!sanitizeToPractice) {
    state.masteryUpdates = structuredClone(history.masteryUpdates);
  }

  return LearnerKnowledgeStateSchema.parse(
    recomputeLearnerMasteryStates(state, nowFn().toISOString()),
  );
}

/**
 * Untrusted external practice-history import (strictly separate from trusted server replay).
 * - Independently bounds events, evidenceRecords, reviewCards, reviewEvents, and masteryUpdates.
 * - Rejects inconsistent normalized scores / marks and conflicting duplicates.
 * - Prevents overwriting existing authoritative evidence unless `confirmOverwriteAuthoritative` is true.
 * - Quarantines unverified imported evidence into `importedPracticeEvidenceRecords`
 *   (`isImportedUnverified: true`, `evidenceOrigin: 'imported-practice-record'`,
 *   `reviewStatus: 'review-required'`) so it NEVER inflates authoritative mastery estimates.
 * - Downgrades imported review events to `outcomeOrigin: 'self-reported-recall'`.
 */
export function importUntrustedPracticeHistory(
  existingState: LearnerKnowledgeState,
  rawHistory: LearningHistory,
  options: {
    bounds?: ImportHistoryBounds;
    confirmOverwriteAuthoritative?: boolean;
    now?: () => Date;
  } = {},
): {
  state: LearnerKnowledgeState;
  importedPracticeEvidenceCount: number;
  importedReviewCount: number;
} {
  const maxEvents = options.bounds?.maxEvents ?? DEFAULT_CAPACITY_BOUNDS.maxEvents;
  const maxImportedEvidence =
    options.bounds?.maxImportedEvidence ??
    options.bounds?.maxEvidenceRecords ??
    DEFAULT_CAPACITY_BOUNDS.maxImportedEvidence;
  const maxReviewCards = options.bounds?.maxReviewCards ?? DEFAULT_CAPACITY_BOUNDS.maxReviewCards;
  const maxReviewEvents =
    options.bounds?.maxReviewEvents ?? DEFAULT_CAPACITY_BOUNDS.maxReviewEvents;
  const maxMasteryUpdates =
    options.bounds?.maxMasteryUpdates ?? DEFAULT_CAPACITY_BOUNDS.maxMasteryUpdates;

  const history = LearningHistorySchema.parse(rawHistory);

  if (history.learnerId !== existingState.learnerId) {
    throw new Error(
      `Imported history learnerId "${history.learnerId}" does not match target learner "${existingState.learnerId}".`,
    );
  }

  // Upfront per-payload structural bounds so oversized payloads fail immediately
  if (history.events.length > maxEvents) {
    throw new Error(
      `Imported events count (${history.events.length}) exceeds maximum allowed (${maxEvents}).`,
    );
  }
  if (history.evidenceRecords.length > maxImportedEvidence) {
    throw new Error(
      `Imported evidenceRecords count (${history.evidenceRecords.length}) exceeds maximum allowed (${maxImportedEvidence}).`,
    );
  }
  if (history.reviewCards.length > maxReviewCards) {
    throw new Error(
      `Imported reviewCards count (${history.reviewCards.length}) exceeds maximum allowed (${maxReviewCards}).`,
    );
  }
  if (history.reviewEvents.length > maxReviewEvents) {
    throw new Error(
      `Imported reviewEvents count (${history.reviewEvents.length}) exceeds maximum allowed (${maxReviewEvents}).`,
    );
  }
  if (history.masteryUpdates.length > maxMasteryUpdates) {
    throw new Error(
      `Imported masteryUpdates count (${history.masteryUpdates.length}) exceeds maximum allowed (${maxMasteryUpdates}).`,
    );
  }

  if (existingState.evidenceRecords.length > 0 && !options.confirmOverwriteAuthoritative) {
    throw new Error(
      'Importing external history into a learner profile with existing authoritative evidence requires explicit confirmOverwriteAuthoritative=true (authoritative evidence is preserved separately).',
    );
  }

  const nowFn = options.now ?? (() => new Date());
  const validatedEvidence = validateEvidenceCollection(history.evidenceRecords);

  // Work strictly on a deep clone so any conflict or cumulative capacity error is atomic
  const next = structuredClone(existingState);

  // Quarantine imported evidence into importedPracticeEvidenceRecords; reject conflicting duplicates
  const existingImportedById = new Map(
    next.importedPracticeEvidenceRecords.map((e) => [e.evidenceId, e]),
  );
  let importedPracticeEvidenceCount = 0;
  for (const ev of validatedEvidence) {
    const sanitized = MasteryEvidenceSchema.parse({
      ...ev,
      assessmentMode: 'practice',
      evidenceOrigin: 'imported-practice-record',
      contentOrigin: ev.contentOrigin === 'source-extracted' ? 'synthetic' : ev.contentOrigin,
      reviewStatus: 'review-required',
      isImportedUnverified: true,
    });
    const prior = existingImportedById.get(sanitized.evidenceId);
    if (prior) {
      const conflicts =
        prior.attemptId !== sanitized.attemptId ||
        prior.itemId !== sanitized.itemId ||
        prior.topicId !== sanitized.topicId ||
        Math.abs(prior.normalizedScore - sanitized.normalizedScore) > 1e-6 ||
        Math.abs(prior.marksAwarded - sanitized.marksAwarded) > 1e-6 ||
        Math.abs(prior.marksAvailable - sanitized.marksAvailable) > 1e-6 ||
        (prior.itemContentVersion ?? prior.itemVersion) !==
          (sanitized.itemContentVersion ?? sanitized.itemVersion);
      if (conflicts) {
        throw new Error(
          `Conflicting duplicate imported evidence record "${sanitized.evidenceId}" rejected.`,
        );
      }
      continue;
    }
    next.importedPracticeEvidenceRecords.push(sanitized);
    existingImportedById.set(sanitized.evidenceId, sanitized);
    importedPracticeEvidenceCount += 1;
  }

  // Sanitize imported learning events & reject conflicting duplicate eventIds
  const sortedEvents = [...history.events].sort((a, b) => {
    const cmp = compareIso(a.occurredAt, b.occurredAt);
    return cmp !== 0 ? cmp : a.eventId.localeCompare(b.eventId);
  });
  let workingState = next;
  for (const ev of sortedEvents) {
    const sanitizedEv = LearningEventSchema.parse({
      ...ev,
      demonstratesAssessmentPerformance: false,
    });
    // appendLearningEvent with onDuplicate: 'ignore' still throws on conflicting duplicates!
    workingState = appendLearningEvent(workingState, sanitizedEv, {
      onDuplicate: 'ignore',
      now: nowFn,
    }).state;
  }

  // Import review cards & reject conflicting duplicate card metadata
  for (const rawCard of history.reviewCards) {
    const card = ReviewCardSchema.parse(rawCard);
    const existingCard = workingState.reviewCards[card.id];
    if (existingCard) {
      if (
        existingCard.topicId !== card.topicId ||
        existingCard.specialty !== card.specialty ||
        existingCard.promptSummary !== card.promptSummary
      ) {
        throw new Error(
          `Conflicting duplicate review card definition "${card.id}" during practice history import.`,
        );
      }
    } else {
      workingState.reviewCards[card.id] = card;
    }
    if (!workingState.reviewStates[card.id]) {
      workingState.reviewStates[card.id] = createInitialReviewState(
        card,
        () => new Date(card.createdAt),
      );
    }
  }

  // Map existing review events globally across all cards to detect cross-card or conflicting duplicates
  const globalReviewEventById = new Map<string, ReviewEvent>();
  for (const st of Object.values(workingState.reviewStates)) {
    for (const h of st.history) {
      globalReviewEventById.set(h.eventId, h);
    }
  }

  let importedReviewCount = 0;
  const sortedReviews = [...history.reviewEvents].sort((a, b) => {
    const cmp = compareIso(a.reviewedAt, b.reviewedAt);
    return cmp !== 0 ? cmp : a.eventId.localeCompare(b.eventId);
  });
  for (const rawRev of sortedReviews) {
    const rev = ReviewEventSchema.parse({
      ...rawRev,
      outcomeOrigin: 'self-reported-recall',
      assessmentAttemptId: undefined,
      assessmentItemId: undefined,
    });
    const cardState = workingState.reviewStates[rev.cardId];
    if (!cardState) {
      throw new Error(
        `Imported review event "${rev.eventId}" references missing review card "${rev.cardId}".`,
      );
    }
    const existingGlobal = globalReviewEventById.get(rev.eventId);
    if (existingGlobal) {
      const conflicts =
        existingGlobal.cardId !== rev.cardId ||
        existingGlobal.quality !== rev.quality ||
        Date.parse(existingGlobal.reviewedAt) !== Date.parse(rev.reviewedAt);
      if (conflicts) {
        throw new Error(
          `Conflicting or cross-card duplicate review event "${rev.eventId}" rejected during import.`,
        );
      }
      continue;
    }
    const otherCardEventIds = new Set<string>();
    for (const [eid, e] of globalReviewEventById.entries()) {
      if (e.cardId !== rev.cardId) otherCardEventIds.add(eid);
    }
    workingState.reviewStates[rev.cardId] = recordReviewEvent(cardState, rev, {
      policy: workingState.policy,
      onDuplicate: 'ignore',
      now: nowFn,
      globalProcessedEventIds: otherCardEventIds,
    }).state;
    globalReviewEventById.set(rev.eventId, rev);
    importedReviewCount += 1;
  }

  const finalState = LearnerKnowledgeStateSchema.parse(
    recomputeLearnerMasteryStates(workingState, nowFn().toISOString()),
  );

  // Enforce cumulative capacity limits on the COMPLETE resulting learner state after deduplication
  assertLearnerStateWithinCapacity(finalState, options.bounds);

  return {
    state: finalState,
    importedPracticeEvidenceCount,
    importedReviewCount,
  };
}
