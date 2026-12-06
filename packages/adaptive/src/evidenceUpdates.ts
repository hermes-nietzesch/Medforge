/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {scoreAssessmentAttempt} from '@medforge/assessment';
import {
  ADAPTIVE_ALGORITHM_VERSION,
  AssessmentAttempt,
  AssessmentAttemptSchema,
  ConceptMasteryState,
  LearnerKnowledgeState,
  LearnerKnowledgeStateSchema,
  LearningEventSchema,
  MasteryEvidence,
  MasteryEvidenceSchema,
  MasteryUpdate,
  MasteryUpdateSchema,
  TopicMasteryState,
} from '@medforge/schemas';
import {
  buildAttemptItemKey,
  buildDistractorIdentityKey,
  buildStructuredEvidenceId,
  computeExposureGroupKey,
  computeItemContentVersion,
  parseAttemptItemKey,
} from './itemIdentity.js';
import {
  createEmptyConceptMasteryState,
  createEmptyTopicMasteryState,
} from './learnerModel.js';
import {
  calculateMasteryFromEvidence,
  computeEvidenceWeight,
  round4,
} from './mastery.js';

export interface IngestAssessmentEvidenceInput {
  attempt: AssessmentAttempt;
  assessmentMode: 'administered' | 'practice';
  now?: () => Date;
}

export interface IngestAssessmentEvidenceResult {
  state: LearnerKnowledgeState;
  acceptedEvidenceIds: string[];
  supersededEvidenceIds: string[];
  skippedDuplicateIds: string[];
  skippedStaleRevisionIds: string[];
  unansweredItemIds: string[];
  pendingManualItemIds: string[];
  masteryUpdates: MasteryUpdate[];
}

function compareIsoTimestamps(a: string, b: string): number {
  const diff = Date.parse(a) - Date.parse(b);
  if (diff !== 0) return diff;
  return a.localeCompare(b);
}

/**
 * Recomputes all TopicMasteryState and ConceptMasteryState records deterministically
 * from active (non-superseded) MasteryEvidence records, pending manual evaluations,
 * unanswered-item records, and introduction events.
 */
export function recomputeLearnerMasteryStates(
  state: LearnerKnowledgeState,
  nowIso?: string,
): LearnerKnowledgeState {
  const next = structuredClone(state);
  const policy = next.policy;

  // Determine which topics were introduced via learning events
  const introducedTopics = new Set<string>();
  const topicSpecialtyHints = new Map<string, string>();
  for (const [topicId, tState] of Object.entries(next.topicStates)) {
    topicSpecialtyHints.set(topicId, tState.specialty);
    if (tState.status === 'introduced') {
      introducedTopics.add(topicId);
    }
  }
  for (const ev of next.events) {
    if (
      ev.topicId &&
      (ev.eventType === 'learning-objective-introduced' ||
        ev.eventType === 'study-session-completed')
    ) {
      introducedTopics.add(ev.topicId);
      if (ev.specialty) topicSpecialtyHints.set(ev.topicId, ev.specialty);
    }
  }

  // Sort evidence deterministically by normalized observedAt then evidenceId
  const sortedEvidence = [...next.evidenceRecords].sort((a, b) => {
    const cmp = compareIsoTimestamps(a.observedAt, b.observedAt);
    return cmp !== 0 ? cmp : a.evidenceId.localeCompare(b.evidenceId);
  });

  // Recompute repeated-item exposure weights across active records grouped by canonical
  // exposureGroupKey (falling back to itemId) so superficial renames cannot reset exposure counts.
  const activeExposureByGroup = new Map<string, number>();
  const normalizedEvidence: MasteryEvidence[] = sortedEvidence.map((ev) => {
    if (ev.supersededByEvidenceId || ev.isImportedUnverified || ev.responseOutcome !== 'answered') {
      return ev;
    }
    const groupKey = ev.exposureGroupKey ?? ev.itemId;
    const exposure = (activeExposureByGroup.get(groupKey) ?? 0) + 1;
    activeExposureByGroup.set(groupKey, exposure);
    const {baseWeight, effectiveWeight} = computeEvidenceWeight(
      {
        itemType: ev.itemType,
        assessmentMode: ev.assessmentMode,
        contentOrigin: ev.contentOrigin,
        reviewStatus: ev.reviewStatus,
        itemExposureCount: exposure,
      },
      policy,
    );
    return MasteryEvidenceSchema.parse({
      ...ev,
      itemExposureCount: exposure,
      baseWeight,
      effectiveWeight,
    });
  });

  next.evidenceRecords = normalizedEvidence;

  // Group active evidence by topicId and conceptId
  const byTopic = new Map<string, MasteryEvidence[]>();
  const byConcept = new Map<string, MasteryEvidence[]>();
  const conceptMeta = new Map<string, {topicId: string; specialty: string}>();
  const topicConcepts = new Map<string, Set<string>>();

  for (const ev of normalizedEvidence) {
    topicSpecialtyHints.set(ev.topicId, ev.specialty);
    if (!ev.supersededByEvidenceId && !ev.isImportedUnverified && ev.responseOutcome === 'answered') {
      const tList = byTopic.get(ev.topicId) ?? [];
      tList.push(ev);
      byTopic.set(ev.topicId, tList);

      for (const cid of ev.conceptIds) {
        const cList = byConcept.get(cid) ?? [];
        cList.push(ev);
        byConcept.set(cid, cList);
        conceptMeta.set(cid, {topicId: ev.topicId, specialty: ev.specialty});
        const cSet = topicConcepts.get(ev.topicId) ?? new Set<string>();
        cSet.add(cid);
        topicConcepts.set(ev.topicId, cSet);
      }
    }
  }

  // Count pending manual evaluations per topic
  const pendingByTopic = new Map<string, number>();
  for (const key of next.pendingManualEvaluationKeys) {
    const parsed = parseAttemptItemKey(key);
    if (parsed?.topicId) {
      pendingByTopic.set(parsed.topicId, (pendingByTopic.get(parsed.topicId) ?? 0) + 1);
    }
  }

  // Count unanswered / deliberately omitted items per topic
  const unansweredByTopic = new Map<string, number>();
  const omissionByTopic = new Map<string, number>();
  for (const key of next.unansweredItemKeys) {
    try {
      const parsed = JSON.parse(key) as unknown;
      if (Array.isArray(parsed) && typeof parsed[2] === 'string') {
        const topicId = parsed[2];
        const kind = typeof parsed[3] === 'string' ? parsed[3] : 'unanswered';
        if (kind === 'deliberate-omission') {
          omissionByTopic.set(topicId, (omissionByTopic.get(topicId) ?? 0) + 1);
        } else {
          unansweredByTopic.set(topicId, (unansweredByTopic.get(topicId) ?? 0) + 1);
        }
        continue;
      }
    } catch {
      const fallback = parseAttemptItemKey(key);
      if (fallback?.topicId) {
        unansweredByTopic.set(fallback.topicId, (unansweredByTopic.get(fallback.topicId) ?? 0) + 1);
      }
    }
  }

  const nowMs = Date.parse(nowIso ?? next.updatedAt);
  const overdueTopics = new Set<string>();
  const lastReviewByTopic = new Map<string, string>();
  const lastReviewByConcept = new Map<string, string>();
  for (const rev of Object.values(next.reviewStates)) {
    if (Date.parse(rev.nextReviewAt) < nowMs - 24 * 60 * 60 * 1000) {
      overdueTopics.add(rev.topicId);
    }
    if (rev.lastReviewedAt) {
      const prevT = lastReviewByTopic.get(rev.topicId);
      if (!prevT || compareIsoTimestamps(rev.lastReviewedAt, prevT) > 0) {
        lastReviewByTopic.set(rev.topicId, rev.lastReviewedAt);
      }
      if (rev.conceptId) {
        const prevC = lastReviewByConcept.get(rev.conceptId);
        if (!prevC || compareIsoTimestamps(rev.lastReviewedAt, prevC) > 0) {
          lastReviewByConcept.set(rev.conceptId, rev.lastReviewedAt);
        }
      }
    }
  }

  // Rebuild TopicMasteryStates (preserving tracked unassessed topics with null mastery)
  const allTopicIds = new Set<string>([
    ...Object.keys(next.topicStates),
    ...byTopic.keys(),
    ...pendingByTopic.keys(),
    ...unansweredByTopic.keys(),
    ...omissionByTopic.keys(),
  ]);
  const rebuiltTopics: Record<string, TopicMasteryState> = {};

  for (const topicId of allTopicIds) {
    const prev = next.topicStates[topicId];
    const specialty = topicSpecialtyHints.get(topicId) ?? prev?.specialty ?? 'General Medicine';
    const evList = byTopic.get(topicId) ?? [];
    const calc = calculateMasteryFromEvidence(evList, {
      policy,
      introduced: introducedTopics.has(topicId),
      hasOverdueReview: overdueTopics.has(topicId),
    });

    const base = createEmptyTopicMasteryState(
      topicId,
      specialty,
      policy,
      prev?.status === 'not-introduced' ? 'not-introduced' : 'unknown',
    );
    rebuiltTopics[topicId] = {
      ...base,
      status:
        calc.effectiveObservationCount === 0 &&
        prev?.status === 'not-introduced' &&
        !introducedTopics.has(topicId)
          ? 'not-introduced'
          : calc.status,
      estimatedMastery: calc.estimatedMastery,
      uncertainty: calc.uncertainty,
      alpha: calc.alpha,
      beta: calc.beta,
      observationCount: calc.observationCount,
      effectiveObservationCount: calc.effectiveObservationCount,
      distinctItemCount: calc.distinctItemCount,
      effectiveObservationWeight: calc.effectiveObservationWeight,
      correctCount: calc.correctCount,
      incorrectCount: calc.incorrectCount,
      partialCreditCount: calc.partialCreditCount,
      unansweredCount: unansweredByTopic.get(topicId) ?? 0,
      deliberateOmissionCount: omissionByTopic.get(topicId) ?? 0,
      pendingEvaluationCount: pendingByTopic.get(topicId) ?? 0,
      administeredObservationCount: evList.filter(
        (e) => e.assessmentMode === 'administered' && e.effectiveWeight > 0,
      ).length,
      practiceObservationCount: evList.filter(
        (e) => e.assessmentMode === 'practice' && e.effectiveWeight > 0,
      ).length,
      evidenceSufficiency: calc.evidenceSufficiency,
      lastAssessedAt: calc.lastAssessedAt,
      lastAttemptedAt: calc.lastAttemptedAt,
      lastReviewedAt: lastReviewByTopic.get(topicId) ?? prev?.lastReviewedAt,
      conceptIds: Array.from(topicConcepts.get(topicId) ?? prev?.conceptIds ?? []),
      evidenceIds: evList.map((e) => e.evidenceId),
    };
  }

  // Rebuild ConceptMasteryStates (ONLY from direct concept-tagged evidence)
  const allConceptIds = new Set<string>([
    ...Object.keys(next.conceptStates),
    ...byConcept.keys(),
  ]);
  const rebuiltConcepts: Record<string, ConceptMasteryState> = {};

  for (const conceptId of allConceptIds) {
    const prev = next.conceptStates[conceptId];
    const meta = conceptMeta.get(conceptId) ?? {
      topicId: prev?.topicId ?? 'general',
      specialty: prev?.specialty ?? 'General Medicine',
    };
    const evList = byConcept.get(conceptId) ?? [];
    const calc = calculateMasteryFromEvidence(evList, {
      policy,
      introduced: introducedTopics.has(meta.topicId),
    });
    const base = createEmptyConceptMasteryState(conceptId, meta.topicId, meta.specialty, policy);
    rebuiltConcepts[conceptId] = {
      ...base,
      status: calc.status,
      estimatedMastery: calc.estimatedMastery,
      uncertainty: calc.uncertainty,
      alpha: calc.alpha,
      beta: calc.beta,
      observationCount: calc.observationCount,
      effectiveObservationCount: calc.effectiveObservationCount,
      distinctItemCount: calc.distinctItemCount,
      effectiveObservationWeight: calc.effectiveObservationWeight,
      correctCount: calc.correctCount,
      incorrectCount: calc.incorrectCount,
      partialCreditCount: calc.partialCreditCount,
      unansweredCount: 0,
      deliberateOmissionCount: 0,
      pendingEvaluationCount: 0,
      evidenceSufficiency: calc.evidenceSufficiency,
      lastAssessedAt: calc.lastAssessedAt,
      lastAttemptedAt: calc.lastAttemptedAt,
      lastReviewedAt: lastReviewByConcept.get(conceptId) ?? prev?.lastReviewedAt,
      evidenceIds: evList.map((e) => e.evidenceId),
    };
  }

  next.topicStates = rebuiltTopics;
  next.conceptStates = rebuiltConcepts;
  if (nowIso) {
    next.updatedAt = nowIso;
  }
  return LearnerKnowledgeStateSchema.parse(next);
}

/**
 * Ingests a validated AssessmentAttempt into LearnerKnowledgeState:
 * - Rejects created, in-progress, or cancelled attempts.
 * - ALWAYS recomputes scores via `@medforge/assessment` `scoreAssessmentAttempt`.
 * - Excludes unanswered MCQ/SEQ/OSCE items from mastery estimation (tracking them separately).
 * - Excludes pending manual evaluations and prevents stale pending states from restoring resolved items.
 * - Enforces monotonic revision sequence ordering (0, 1, 2 or out-of-order 2, 0, 1 converge to identical state).
 * - Rejects conflicting records with identical revision sequence numbers.
 * - Computes canonical `itemContentVersion` and `exposureGroupKey` distinct from `schemaVersion`.
 */
export function ingestAssessmentAttemptEvidence(
  state: LearnerKnowledgeState,
  input: IngestAssessmentEvidenceInput,
): IngestAssessmentEvidenceResult {
  const attempt = AssessmentAttemptSchema.parse(input.attempt);
  if (attempt.status !== 'submitted' && attempt.status !== 'evaluated') {
    throw new Error(
      `Assessment attempt "${attempt.id}" in status "${attempt.status}" is ineligible for adaptive mastery updates (only submitted or evaluated attempts are accepted).`,
    );
  }

  const nowIso = (input.now ?? (() => new Date()))().toISOString();

  // Recompute scores deterministically — NEVER trust attempt.score
  const recomputedScore = scoreAssessmentAttempt({
    items: attempt.itemSnapshots,
    responses: attempt.responses,
    manualEvaluations: attempt.manualEvaluations,
    negativeMarking: attempt.negativeMarking,
    allowOsceGlobalRatingOverride: attempt.allowOsceGlobalRatingOverride,
  });

  const itemById = new Map(attempt.itemSnapshots.map((i) => [i.id, i]));
  const responseByItemId = new Map(attempt.responses.map((r) => [r.itemId, r]));
  const revisionsByItem = new Map<string, number>();
  for (const rev of attempt.evaluationRevisions) {
    revisionsByItem.set(rev.itemId, (revisionsByItem.get(rev.itemId) ?? 0) + 1);
  }

  const next = structuredClone(state);
  const prevTopicSnapshot = new Map(
    Object.entries(next.topicStates).map(([k, v]) => [k, structuredClone(v)]),
  );

  const acceptedEvidenceIds: string[] = [];
  const supersededEvidenceIds: string[] = [];
  const skippedDuplicateIds: string[] = [];
  const skippedStaleRevisionIds: string[] = [];
  const unansweredItemIds: string[] = [];
  const pendingManualItemIds: string[] = [];

  for (const itemScore of recomputedScore.itemScores) {
    const item = itemById.get(itemScore.itemId);
    if (!item) continue;

    // Validate score denominator strictly
    if (!Number.isFinite(itemScore.marksAvailable) || itemScore.marksAvailable <= 0) {
      throw new Error(
        `Invalid marksAvailable denominator (${itemScore.marksAvailable}) for item "${item.id}" in attempt "${attempt.id}".`,
      );
    }

    const pendingKey = buildAttemptItemKey(attempt.id, item.id, item.topicId);
    const legacyPendingKey = `${attempt.id}::${item.id}::${item.topicId}`;
    const existingForItem = next.evidenceRecords.filter(
      (e) => e.attemptId === attempt.id && e.itemId === item.id,
    );

    // Check whether the item was actually answered (distinguish unanswered from incorrect)
    const response = responseByItemId.get(item.id);
    const isUnansweredMcq =
      item.itemType === 'mcq' &&
      (!response ||
        response.itemType !== 'mcq' ||
        !response.selectedOptionId ||
        response.selectedOptionId.trim().length === 0);
    const isUnansweredSeq =
      item.itemType === 'seq' &&
      (!response || response.itemType !== 'seq' || response.responseText.trim().length === 0);
    const isUnansweredOsce =
      item.itemType === 'osce' &&
      (!response ||
        response.itemType !== 'osce' ||
        (response.candidateNotes?.trim().length ?? 0) === 0);

    // Unanswered MCQ: never reduce mastery; preserve unanswered statistics separately
    if (isUnansweredMcq) {
      unansweredItemIds.push(item.id);
      const outcomeKind = response ? 'deliberate-omission' : 'unanswered';
      const unansKey = JSON.stringify([attempt.id, item.id, item.topicId, outcomeKind]);
      if (!next.unansweredItemKeys.includes(unansKey)) {
        next.unansweredItemKeys.push(unansKey);
      }
      continue;
    }

    // Pending manual grading NEVER counts as incorrect or updates mastery;
    // furthermore, a stale pending-grade snapshot MUST NOT restore a pending state
    // once an evaluated evidence record already exists for (attempt.id, item.id).
    if (itemScore.gradingStatus === 'pending-manual-grading' || itemScore.marksAwarded === null) {
      if (existingForItem.length > 0) {
        skippedStaleRevisionIds.push(`pending:${attempt.id}:${item.id}`);
        continue;
      }
      if (isUnansweredSeq || isUnansweredOsce) {
        unansweredItemIds.push(item.id);
        const unansKey = JSON.stringify([attempt.id, item.id, item.topicId, 'unanswered']);
        if (!next.unansweredItemKeys.includes(unansKey)) {
          next.unansweredItemKeys.push(unansKey);
        }
        continue;
      }
      pendingManualItemIds.push(item.id);
      if (
        !next.pendingManualEvaluationKeys.includes(pendingKey) &&
        !next.pendingManualEvaluationKeys.includes(legacyPendingKey)
      ) {
        next.pendingManualEvaluationKeys.push(pendingKey);
      }
      continue;
    }

    // Do not silently interpret missing SEQ/OSCE response scored at 0 as demonstrated weakness
    if ((isUnansweredSeq || isUnansweredOsce) && itemScore.marksAwarded === 0) {
      unansweredItemIds.push(item.id);
      const unansKey = JSON.stringify([attempt.id, item.id, item.topicId, 'unanswered']);
      if (!next.unansweredItemKeys.includes(unansKey)) {
        next.unansweredItemKeys.push(unansKey);
      }
      next.pendingManualEvaluationKeys = next.pendingManualEvaluationKeys.filter(
        (k) => k !== pendingKey && k !== legacyPendingKey,
      );
      continue;
    }

    if (!Number.isFinite(itemScore.marksAwarded) || itemScore.marksAwarded < 0) {
      throw new Error(
        `Invalid marksAwarded (${itemScore.marksAwarded}) for item "${item.id}" in attempt "${attempt.id}".`,
      );
    }

    // Remove pending key once manually evaluated
    next.pendingManualEvaluationKeys = next.pendingManualEvaluationKeys.filter(
      (k) => k !== pendingKey && k !== legacyPendingKey,
    );

    const revNum = revisionsByItem.get(item.id) ?? 0;
    const itemContentVersion = computeItemContentVersion(item);
    const exposureGroupKey = computeExposureGroupKey(item);
    const evidenceId = buildStructuredEvidenceId(attempt.id, item.id, revNum);
    const normalizedScore = round4(
      Math.min(1, Math.max(0, itemScore.marksAwarded / itemScore.marksAvailable)),
    );

    // Check monotonic revision ordering against existing records for (attempt.id, item.id)
    const maxExistingRev = existingForItem.reduce(
      (max, e) => Math.max(max, e.revisionSequence ?? 0),
      -1,
    );

    const exactSameRev = existingForItem.find((e) => (e.revisionSequence ?? 0) === revNum);
    if (exactSameRev) {
      const sameOutcome =
        Math.abs(exactSameRev.normalizedScore - normalizedScore) < 1e-6 &&
        Math.abs(exactSameRev.marksAwarded - itemScore.marksAwarded) < 1e-6 &&
        Math.abs(exactSameRev.marksAvailable - itemScore.marksAvailable) < 1e-6 &&
        (exactSameRev.itemContentVersion ?? exactSameRev.itemVersion) === itemContentVersion;
      if (!sameOutcome) {
        throw new Error(
          `Conflicting evidence record for attempt "${attempt.id}", item "${item.id}", revision ${revNum}: existing score/content differs from incoming payload.`,
        );
      }
      skippedDuplicateIds.push(exactSameRev.evidenceId);
      continue;
    }

    // Stale revision (revNum < maxExistingRev): ignore cleanly, NEVER supersede newer revision!
    if (revNum < maxExistingRev) {
      skippedStaleRevisionIds.push(evidenceId);
      continue;
    }

    // Supersede any currently active lower-revision record for (attempt.id, item.id)
    const priorActive = existingForItem.find((e) => !e.supersededByEvidenceId);
    if (priorActive) {
      priorActive.supersededByEvidenceId = evidenceId;
      supersededEvidenceIds.push(priorActive.evidenceId);
    }

    const isPartialCredit = normalizedScore > 1e-6 && normalizedScore < 1 - 1e-6;

    // Preserve immutable original observation timestamp; record revision timestamp separately
    const originalObservedAt =
      priorActive?.observedAt ?? attempt.submittedAt ?? attempt.evaluatedAt ?? nowIso;
    const revisedAt = revNum > 0 ? (attempt.evaluatedAt ?? nowIso) : undefined;

    const evidenceOrigin =
      revNum > 0
        ? 'manual-evaluation-revision'
        : itemScore.gradingStatus === 'manually-evaluated'
          ? 'manual-evaluation'
          : input.assessmentMode === 'administered'
            ? 'administered-assessment'
            : 'practice-assessment';

    const sourceDocIds = Array.from(
      new Set(item.evidenceReferences.map((r) => r.documentId)),
    );

    const {baseWeight, effectiveWeight} = computeEvidenceWeight(
      {
        itemType: item.itemType,
        assessmentMode: input.assessmentMode,
        contentOrigin: item.contentOrigin,
        reviewStatus: item.reviewStatus,
        itemExposureCount: 1,
      },
      next.policy,
    );

    const selectedDistractorId =
      item.itemType === 'mcq' && itemScore.isCorrect === false && itemScore.selectedOptionId
        ? itemScore.selectedOptionId
        : undefined;

    const record = MasteryEvidenceSchema.parse({
      evidenceId,
      attemptId: attempt.id,
      itemId: item.id,
      itemVersion: itemContentVersion,
      itemContentVersion,
      itemSchemaVersion: item.schemaVersion,
      exposureGroupKey,
      itemType: item.itemType,
      specialty: item.specialty,
      topicId: item.topicId,
      conceptIds: item.conceptIds,
      assessmentMode: input.assessmentMode,
      evidenceOrigin,
      contentOrigin: item.contentOrigin,
      reviewStatus: item.reviewStatus,
      intendedDifficulty: item.intendedDifficulty,
      cognitiveLevel: item.cognitiveLevel,
      normalizedScore,
      marksAwarded: itemScore.marksAwarded,
      marksAvailable: itemScore.marksAvailable,
      isCorrect: itemScore.isCorrect,
      isPartialCredit,
      responseOutcome: 'answered',
      revisionSequence: revNum,
      revisionId: revNum > 0 ? `rev-${revNum}` : undefined,
      supersedesEvidenceId: priorActive?.evidenceId,
      itemExposureCount: 1,
      baseWeight,
      effectiveWeight,
      selectedDistractorId,
      distractorIdentityKey: selectedDistractorId
        ? buildDistractorIdentityKey(itemContentVersion, selectedDistractorId)
        : undefined,
      sourceDocumentIds: sourceDocIds,
      observedAt: originalObservedAt,
      revisedAt,
      isImportedUnverified: false,
      algorithmVersion: ADAPTIVE_ALGORITHM_VERSION,
      medicallyReviewed: false,
      clinicallyValidated: false,
    });

    next.evidenceRecords.push(record);
    acceptedEvidenceIds.push(evidenceId);

    // Append corresponding audit event
    const eventType =
      revNum > 0
        ? 'assessment-score-revised'
        : itemScore.gradingStatus === 'manually-evaluated'
          ? 'assessment-evaluated'
          : 'assessment-submitted';
    const eventId = `evt-${evidenceId}`;
    if (!next.events.some((e) => e.eventId === eventId)) {
      next.events.push(
        LearningEventSchema.parse({
          eventId,
          learnerId: next.learnerId,
          eventType,
          occurredAt: revisedAt ?? originalObservedAt,
          topicId: item.topicId,
          conceptIds: item.conceptIds,
          specialty: item.specialty,
          attemptId: attempt.id,
          itemId: item.id,
          revisionId: record.revisionId,
          evidenceId,
          demonstratesAssessmentPerformance: true,
          metadata: {
            assessmentMode: input.assessmentMode,
            normalizedScore,
            revisionSequence: revNum,
            itemContentVersion,
          },
        }),
      );
    }
  }

  // Recompute all mastery states deterministically from active evidence
  const recomputedState = recomputeLearnerMasteryStates(next, nowIso);

  // Record MasteryUpdate audit entries for every topic affected by accepted evidence
  const masteryUpdates: MasteryUpdate[] = [];
  const touchedTopics = new Set<string>();
  for (const evId of acceptedEvidenceIds) {
    const ev = recomputedState.evidenceRecords.find((e) => e.evidenceId === evId);
    if (!ev || touchedTopics.has(ev.topicId)) continue;
    touchedTopics.add(ev.topicId);

    const prevT = prevTopicSnapshot.get(ev.topicId);
    const currT = recomputedState.topicStates[ev.topicId]!;
    const update = MasteryUpdateSchema.parse({
      id: `upd-${ev.evidenceId}`,
      targetKind: 'topic',
      targetId: ev.topicId,
      evidenceId: ev.evidenceId,
      supersededEvidenceId: ev.supersedesEvidenceId,
      previousMasteryEstimate: prevT?.estimatedMastery ?? null,
      newMasteryEstimate: currT.estimatedMastery,
      previousUncertainty: prevT?.uncertainty ?? currT.uncertainty,
      newUncertainty: currT.uncertainty,
      previousStatus: prevT?.status ?? 'unknown',
      newStatus: currT.status,
      reason: ev.supersedesEvidenceId
        ? `Superseded prior evidence "${ev.supersedesEvidenceId}" after authorized manual evaluation revision (rev ${ev.revisionSequence}).`
        : `Updated from validated ${ev.assessmentMode} ${ev.itemType.toUpperCase()} assessment outcome.`,
      algorithmVersion: ADAPTIVE_ALGORITHM_VERSION,
      updatedAt: nowIso,
    });
    masteryUpdates.push(update);
    recomputedState.masteryUpdates.push(update);
  }

  return {
    state: LearnerKnowledgeStateSchema.parse(recomputedState),
    acceptedEvidenceIds,
    supersededEvidenceIds,
    skippedDuplicateIds,
    skippedStaleRevisionIds,
    unansweredItemIds,
    pendingManualItemIds,
    masteryUpdates,
  };
}
