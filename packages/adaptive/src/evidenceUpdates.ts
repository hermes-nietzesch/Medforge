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
  pendingManualItemIds: string[];
  masteryUpdates: MasteryUpdate[];
}

function buildEvidenceId(attemptId: string, itemId: string, revisionNumber: number): string {
  return revisionNumber === 0
    ? `ev-${attemptId}-${itemId}`
    : `ev-${attemptId}-${itemId}-rev-${revisionNumber}`;
}

/**
 * Recomputes all TopicMasteryState and ConceptMasteryState records deterministically
 * from active (non-superseded) MasteryEvidence records, pending manual evaluations,
 * and introduction events. Enables exact deterministic replay after revisions or out-of-order events.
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

  // Sort evidence deterministically by observedAt then evidenceId
  const sortedEvidence = [...next.evidenceRecords].sort((a, b) =>
    a.observedAt === b.observedAt
      ? a.evidenceId.localeCompare(b.evidenceId)
      : a.observedAt.localeCompare(b.observedAt),
  );

  // Recompute repeated-item exposure weights across active (non-superseded) records in chronological order
  const activeExposureByItem = new Map<string, number>();
  const normalizedEvidence: MasteryEvidence[] = sortedEvidence.map((ev) => {
    if (ev.supersededByEvidenceId) {
      return ev;
    }
    const exposure = (activeExposureByItem.get(ev.itemId) ?? 0) + 1;
    activeExposureByItem.set(ev.itemId, exposure);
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
    if (!ev.supersededByEvidenceId) {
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

  // Count pending manual evaluations per topic (from pendingManualEvaluationKeys format: attemptId::itemId::topicId)
  const pendingByTopic = new Map<string, number>();
  for (const key of next.pendingManualEvaluationKeys) {
    const parts = key.split('::');
    const topicId = parts[2];
    if (topicId) {
      pendingByTopic.set(topicId, (pendingByTopic.get(topicId) ?? 0) + 1);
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
      if (!prevT || rev.lastReviewedAt > prevT) {
        lastReviewByTopic.set(rev.topicId, rev.lastReviewedAt);
      }
      if (rev.conceptId) {
        const prevC = lastReviewByConcept.get(rev.conceptId);
        if (!prevC || rev.lastReviewedAt > prevC) {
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
      status: calc.observationCount === 0 && prev?.status === 'not-introduced' && !introducedTopics.has(topicId)
        ? 'not-introduced'
        : calc.status,
      estimatedMastery: calc.estimatedMastery,
      uncertainty: calc.uncertainty,
      alpha: calc.alpha,
      beta: calc.beta,
      observationCount: calc.observationCount,
      effectiveObservationWeight: calc.effectiveObservationWeight,
      correctCount: calc.correctCount,
      incorrectCount: calc.incorrectCount,
      partialCreditCount: calc.partialCreditCount,
      pendingEvaluationCount: pendingByTopic.get(topicId) ?? 0,
      administeredObservationCount: evList.filter((e) => e.assessmentMode === 'administered').length,
      practiceObservationCount: evList.filter((e) => e.assessmentMode === 'practice').length,
      evidenceSufficiency: calc.evidenceSufficiency,
      lastAssessedAt: calc.lastAssessedAt,
      lastReviewedAt: lastReviewByTopic.get(topicId) ?? prev?.lastReviewedAt,
      conceptIds: Array.from(topicConcepts.get(topicId) ?? prev?.conceptIds ?? []),
      evidenceIds: evList.map((e) => e.evidenceId),
    };
  }

  // Rebuild ConceptMasteryStates (ONLY from direct concept-tagged evidence; never inferred from broad specialty scores)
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
      effectiveObservationWeight: calc.effectiveObservationWeight,
      correctCount: calc.correctCount,
      incorrectCount: calc.incorrectCount,
      partialCreditCount: calc.partialCreditCount,
      pendingEvaluationCount: 0,
      evidenceSufficiency: calc.evidenceSufficiency,
      lastAssessedAt: calc.lastAssessedAt,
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
 * - ALWAYS recomputes scores via `@medforge/assessment` `scoreAssessmentAttempt`
 *   (never trusts client-supplied or cached `attempt.score`).
 * - Excludes pending manual evaluations from mastery updates (tracking them separately).
 * - Deduplicates idempotently by evidenceId (attemptId + itemId + revision count).
 * - Supersedes prior evidence when an authorized manual evaluation revision updates marks,
 *   recomputing mastery deterministically so revised items never double-count.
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
  const revisionsByItem = new Map<string, number>();
  for (const rev of attempt.evaluationRevisions) {
    revisionsByItem.set(rev.itemId, (revisionsByItem.get(rev.itemId) ?? 0) + 1);
  }

  const next = structuredClone(state);
  const existingById = new Map(next.evidenceRecords.map((e) => [e.evidenceId, e]));
  const prevTopicSnapshot = new Map(
    Object.entries(next.topicStates).map(([k, v]) => [k, structuredClone(v)]),
  );

  const acceptedEvidenceIds: string[] = [];
  const supersededEvidenceIds: string[] = [];
  const skippedDuplicateIds: string[] = [];
  const pendingManualItemIds: string[] = [];

  for (const itemScore of recomputedScore.itemScores) {
    const item = itemById.get(itemScore.itemId);
    if (!item) continue;

    const pendingKey = `${attempt.id}::${item.id}::${item.topicId}`;

    // Pending manual grading NEVER counts as incorrect or updates mastery
    if (itemScore.gradingStatus === 'pending-manual-grading' || itemScore.marksAwarded === null) {
      pendingManualItemIds.push(item.id);
      if (!next.pendingManualEvaluationKeys.includes(pendingKey)) {
        next.pendingManualEvaluationKeys.push(pendingKey);
      }
      continue;
    }

    // Remove pending key once manually evaluated
    next.pendingManualEvaluationKeys = next.pendingManualEvaluationKeys.filter(
      (k) => k !== pendingKey,
    );

    const revNum = revisionsByItem.get(item.id) ?? 0;
    const evidenceId = buildEvidenceId(attempt.id, item.id, revNum);
    if (existingById.has(evidenceId)) {
      skippedDuplicateIds.push(evidenceId);
      continue;
    }

    // Check if an earlier active evidence record exists for the same (attemptId, itemId)
    const priorActive = next.evidenceRecords.find(
      (e) =>
        e.attemptId === attempt.id &&
        e.itemId === item.id &&
        !e.supersededByEvidenceId &&
        e.evidenceId !== evidenceId,
    );

    if (priorActive) {
      // Only supersede if this is a newer revision (or marks genuinely changed via revision)
      if (revNum === 0) {
        skippedDuplicateIds.push(priorActive.evidenceId);
        continue;
      }
      priorActive.supersededByEvidenceId = evidenceId;
      supersededEvidenceIds.push(priorActive.evidenceId);
    }

    const normalizedScore = round4(
      Math.min(1, Math.max(0, itemScore.marksAwarded / itemScore.marksAvailable)),
    );
    const isPartialCredit =
      normalizedScore > 1e-6 && normalizedScore < 1 - 1e-6;
    const observedAt =
      revNum > 0
        ? (attempt.evaluatedAt ?? nowIso)
        : (attempt.evaluatedAt ?? attempt.submittedAt ?? nowIso);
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

    const record = MasteryEvidenceSchema.parse({
      evidenceId,
      attemptId: attempt.id,
      itemId: item.id,
      itemVersion: item.schemaVersion,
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
      revisionId: revNum > 0 ? `rev-${revNum}` : undefined,
      supersedesEvidenceId: priorActive?.evidenceId,
      itemExposureCount: 1,
      baseWeight,
      effectiveWeight,
      selectedDistractorId:
        item.itemType === 'mcq' && itemScore.isCorrect === false && itemScore.selectedOptionId
          ? itemScore.selectedOptionId
          : undefined,
      sourceDocumentIds: sourceDocIds,
      observedAt,
      algorithmVersion: ADAPTIVE_ALGORITHM_VERSION,
      medicallyReviewed: false,
      clinicallyValidated: false,
    });

    next.evidenceRecords.push(record);
    existingById.set(evidenceId, record);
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
          occurredAt: observedAt,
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
        ? `Superseded prior evidence "${ev.supersedesEvidenceId}" after authorized manual evaluation revision.`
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
    pendingManualItemIds,
    masteryUpdates,
  };
}
