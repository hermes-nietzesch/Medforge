/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  AssessmentAttempt,
  AssessmentItem,
  AssessmentPerformanceSummary,
  AssessmentPerformanceSummarySchema,
  CohortItemAnalysisResult,
  CohortItemAnalysisResultSchema,
  MCQItem,
} from '@medforge/schemas';
import {scoreAssessmentAttempt} from './scoring.js';
import {roundToPrecision} from './utils.js';

export interface PerformanceSummaryOptions {
  /**
   * Default `'submitted-and-evaluated-only'` excludes `created`, `in-progress`, and `cancelled` attempts.
   * `'include-in-progress-practice'` is an explicit opt-in for formative practice dashboards only.
   */
  aggregationPolicy?: 'submitted-and-evaluated-only' | 'include-in-progress-practice';
  /**
   * Default `'reject'` throws on duplicate `attempt.id` entries; `'deduplicate-keep-first'` keeps the first occurrence.
   */
  duplicatePolicy?: 'reject' | 'deduplicate-keep-first';
}

interface BucketAccumulator {
  itemCount: number;
  gradedItemCount: number;
  pendingManualCount: number;
  marksAwarded: number;
  gradedMarksAvailable: number;
}

function addToBucket(
  map: Map<string, BucketAccumulator>,
  key: string,
  graded: boolean,
  marksAwarded: number | null,
  marksAvailable: number,
): void {
  const existing = map.get(key) ?? {
    itemCount: 0,
    gradedItemCount: 0,
    pendingManualCount: 0,
    marksAwarded: 0,
    gradedMarksAvailable: 0,
  };
  existing.itemCount += 1;
  if (graded && marksAwarded !== null) {
    existing.gradedItemCount += 1;
    existing.marksAwarded += marksAwarded;
    existing.gradedMarksAvailable += marksAvailable;
  } else {
    existing.pendingManualCount += 1;
  }
  map.set(key, existing);
}

function serializeBuckets(map: Map<string, BucketAccumulator>) {
  return Array.from(map.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, acc]) => ({
      key,
      itemCount: acc.itemCount,
      gradedItemCount: acc.gradedItemCount,
      pendingManualCount: acc.pendingManualCount,
      marksAwarded: roundToPrecision(acc.marksAwarded, 2),
      gradedMarksAvailable: roundToPrecision(acc.gradedMarksAvailable, 2),
      scorePercent:
        acc.gradedMarksAvailable === 0
          ? null
          : Math.min(
              100,
              Math.max(0, roundToPrecision((acc.marksAwarded / acc.gradedMarksAvailable) * 100, 2)),
            ),
    }));
}

function normalizeAndFilterAttempts(
  attempts: readonly AssessmentAttempt[],
  aggregationPolicy: 'submitted-and-evaluated-only' | 'include-in-progress-practice',
  duplicatePolicy: 'reject' | 'deduplicate-keep-first',
): {eligible: AssessmentAttempt[]; excludedCount: number} {
  const seenIds = new Set<string>();
  const deduped: AssessmentAttempt[] = [];
  for (const attempt of attempts) {
    if (seenIds.has(attempt.id)) {
      if (duplicatePolicy === 'reject') {
        throw new Error(
          `Duplicate attempt identifier "${attempt.id}" supplied to assessment analytics.`,
        );
      }
      continue;
    }
    seenIds.add(attempt.id);
    deduped.push(attempt);
  }

  const eligible: AssessmentAttempt[] = [];
  let excludedCount = 0;
  for (const attempt of deduped) {
    const isEligible =
      aggregationPolicy === 'submitted-and-evaluated-only'
        ? attempt.status === 'submitted' || attempt.status === 'evaluated'
        : attempt.status === 'submitted' ||
          attempt.status === 'evaluated' ||
          attempt.status === 'in-progress';
    if (isEligible) {
      eligible.push(attempt);
    } else {
      excludedCount += 1;
    }
  }
  return {eligible, excludedCount};
}

/**
 * Aggregates deterministic educational performance summaries across eligible
 * AssessmentAttempts, excluding cancelled/unsubmitted attempts by default, rejecting
 * duplicate attempt IDs, recomputing scores rather than trusting external score fields,
 * namespacing rubric criteria by `${itemId}::${criterionId}`, and including OSCE global
 * rating weights in available-mark denominators.
 */
export function computeAssessmentPerformanceSummary(
  attempts: readonly AssessmentAttempt[],
  options: PerformanceSummaryOptions = {},
): AssessmentPerformanceSummary {
  const aggregationPolicy = options.aggregationPolicy ?? 'submitted-and-evaluated-only';
  const duplicatePolicy = options.duplicatePolicy ?? 'reject';
  const {eligible, excludedCount} = normalizeAndFilterAttempts(
    attempts,
    aggregationPolicy,
    duplicatePolicy,
  );

  const bySpecialty = new Map<string, BucketAccumulator>();
  const byTopic = new Map<string, BucketAccumulator>();
  const byQuestionType = new Map<string, BucketAccumulator>();
  const byIntendedDifficulty = new Map<string, BucketAccumulator>();
  const byCognitiveLevel = new Map<string, BucketAccumulator>();
  const rubricStats = new Map<
    string,
    {
      itemId: string;
      criterionId: string;
      evaluatedCount: number;
      marksAwarded: number;
      marksAvailable: number;
    }
  >();

  let totalAttemptedItems = 0;
  let presentedItemCount = 0;
  let answeredItemCount = 0;
  let manuallyGradedItemCount = 0;
  let autoGradedCorrectCount = 0;
  let autoGradedIncorrectCount = 0;
  let unansweredCount = 0;
  let pendingManualGradingCount = 0;
  let marksAchieved = 0;
  let gradedMarksAvailable = 0;
  let totalMarksAvailable = 0;

  for (const attempt of eligible) {
    // Always recompute score deterministically instead of trusting externally supplied score objects
    const score = scoreAssessmentAttempt({
      items: attempt.itemSnapshots,
      responses: attempt.responses,
      manualEvaluations: attempt.manualEvaluations,
      negativeMarking: attempt.negativeMarking,
      allowOsceGlobalRatingOverride: attempt.allowOsceGlobalRatingOverride,
    });

    totalAttemptedItems += score.totalItems;
    presentedItemCount += score.totalItems;
    answeredItemCount += score.answeredCount;
    autoGradedCorrectCount += score.autoGradedCorrectCount ?? 0;
    autoGradedIncorrectCount += score.autoGradedIncorrectCount ?? 0;
    unansweredCount += score.unansweredCount;
    pendingManualGradingCount += score.pendingManualGradingCount;
    marksAchieved += score.marksAwarded ?? 0;
    gradedMarksAvailable += score.gradedMarksAvailable;
    totalMarksAvailable += score.totalMarksAvailable;

    const itemById = new Map(attempt.itemSnapshots.map((i) => [i.id, i]));
    for (const s of score.itemScores) {
      const item = itemById.get(s.itemId);
      if (!item) continue;
      const graded = s.gradingStatus !== 'pending-manual-grading';
      if (s.gradingStatus === 'manually-evaluated') {
        manuallyGradedItemCount += 1;
      }

      addToBucket(bySpecialty, item.specialty, graded, s.marksAwarded, s.marksAvailable);
      addToBucket(byTopic, item.topicId, graded, s.marksAwarded, s.marksAvailable);
      addToBucket(byQuestionType, item.itemType, graded, s.marksAwarded, s.marksAvailable);
      addToBucket(
        byIntendedDifficulty,
        item.intendedDifficulty,
        graded,
        s.marksAwarded,
        s.marksAvailable,
      );
      addToBucket(
        byCognitiveLevel,
        item.cognitiveLevel,
        graded,
        s.marksAwarded,
        s.marksAvailable,
      );

      if ((item.itemType === 'seq' || item.itemType === 'osce') && graded) {
        const rubricMaxById = new Map<string, number>();
        if (item.itemType === 'seq') {
          for (const c of item.markingRubric.criteria) {
            rubricMaxById.set(c.id, c.maxPoints);
          }
        } else {
          for (const c of item.checklist) {
            rubricMaxById.set(c.id, c.maxMarks);
          }
          for (const g of item.globalRatingCriteria) {
            rubricMaxById.set(g.id, g.weightMarks);
          }
        }

        for (const cScore of s.criterionBreakdown) {
          const namespacedKey = `${item.id}::${cScore.criterionId}`;
          const prev = rubricStats.get(namespacedKey) ?? {
            itemId: item.id,
            criterionId: cScore.criterionId,
            evaluatedCount: 0,
            marksAwarded: 0,
            marksAvailable: 0,
          };
          prev.evaluatedCount += 1;
          prev.marksAwarded += cScore.awardedPoints;
          prev.marksAvailable += rubricMaxById.get(cScore.criterionId) ?? 0;
          rubricStats.set(namespacedKey, prev);
        }
      }
    }
  }

  return AssessmentPerformanceSummarySchema.parse({
    scope: 'synthetic-or-prototype-educational-summary-not-clinical-validation',
    aggregationPolicy,
    attemptCount: eligible.length,
    excludedAttemptCount: excludedCount,
    totalAttemptedItems,
    presentedItemCount,
    answeredItemCount,
    manuallyGradedItemCount,
    autoGradedCorrectCount,
    autoGradedIncorrectCount,
    unansweredCount,
    pendingManualGradingCount,
    marksAchieved: roundToPrecision(marksAchieved, 2),
    gradedMarksAvailable: roundToPrecision(gradedMarksAvailable, 2),
    totalMarksAvailable: roundToPrecision(totalMarksAvailable, 2),
    overallGradedPercent:
      gradedMarksAvailable === 0
        ? null
        : Math.min(
            100,
            Math.max(0, roundToPrecision((marksAchieved / gradedMarksAvailable) * 100, 2)),
          ),
    bySpecialty: serializeBuckets(bySpecialty),
    byTopic: serializeBuckets(byTopic),
    byQuestionType: serializeBuckets(byQuestionType),
    byIntendedDifficulty: serializeBuckets(byIntendedDifficulty),
    byCognitiveLevel: serializeBuckets(byCognitiveLevel),
    rubricCriterionPerformance: Array.from(rubricStats.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([namespacedKey, st]) => ({
        itemId: st.itemId,
        criterionId: st.criterionId,
        namespacedKey,
        evaluatedCount: st.evaluatedCount,
        marksAwarded: roundToPrecision(st.marksAwarded, 2),
        marksAvailable: roundToPrecision(st.marksAvailable, 2),
      })),
    medicallyReviewed: false,
    clinicallyValidated: false,
  });
}

function isConsistentMcqVersion(canonical: MCQItem, snapshot: AssessmentItem | undefined): boolean {
  if (!snapshot || snapshot.itemType !== 'mcq') return false;
  if (snapshot.schemaVersion !== canonical.schemaVersion) return false;
  if (snapshot.correctOptionId !== canonical.correctOptionId) return false;
  if (snapshot.options.length !== canonical.options.length) return false;
  const canonicalIds = new Set(canonical.options.map((o) => o.id));
  return snapshot.options.every((o) => canonicalIds.has(o.id));
}

/**
 * Computes classic educational MCQ item analysis (facility index p, distractor counts,
 * and 27% upper-lower discrimination index D) strictly across distinct eligible attempts
 * with consistent item versions when cohort sampleSize >= minSampleSize.
 */
export function computeCohortItemAnalysis(
  items: readonly AssessmentItem[],
  attempts: readonly AssessmentAttempt[],
  options: {minimumSampleSize?: number; duplicatePolicy?: 'reject' | 'deduplicate-keep-first'} = {},
): CohortItemAnalysisResult {
  const minimumSampleSize = Math.max(5, options.minimumSampleSize ?? 10);
  const {eligible: completedAttempts} = normalizeAndFilterAttempts(
    attempts,
    'submitted-and-evaluated-only',
    options.duplicatePolicy ?? 'reject',
  );

  const assumptions = [
    'Classical test theory upper-lower 27% discrimination assumes unidimensional total attempt score ordering, consistent item versions across attempts, and comparable test conditions.',
    'Synthetic or prototype cohort statistics must never be presented as calibrated psychometric norms or actual learner outcomes.',
  ];

  if (completedAttempts.length < minimumSampleSize) {
    return CohortItemAnalysisResultSchema.parse({
      status: 'insufficient-data',
      minimumSampleSize,
      sampleSize: completedAttempts.length,
      assumptions,
      items: [],
    });
  }

  // Recompute total score rank per eligible attempt for upper/lower 27% split
  const rankedAttempts = completedAttempts
    .map((attempt) => {
      const score = scoreAssessmentAttempt({
        items: attempt.itemSnapshots,
        responses: attempt.responses,
        manualEvaluations: attempt.manualEvaluations,
        negativeMarking: attempt.negativeMarking,
        allowOsceGlobalRatingOverride: attempt.allowOsceGlobalRatingOverride,
      });
      return {
        attempt,
        totalPercent: score.gradedItemsPercent ?? 0,
        snapshotById: new Map(attempt.itemSnapshots.map((i) => [i.id, i])),
        responseByItemId: new Map(attempt.responses.map((r) => [r.itemId, r])),
      };
    })
    .sort((a, b) => b.totalPercent - a.totalPercent);

  const groupSize = Math.max(1, Math.round(rankedAttempts.length * 0.27));
  const upperGroup = rankedAttempts.slice(0, groupSize);
  const lowerGroup = rankedAttempts.slice(rankedAttempts.length - groupSize);

  const mcqItems = items.filter((i): i is MCQItem => i.itemType === 'mcq');
  const analyzedItems = mcqItems.map((mcq) => {
    let seen = 0;
    let correct = 0;
    const distractorFrequencies: Record<string, number> = {};
    for (const opt of mcq.options) {
      distractorFrequencies[opt.id] = 0;
    }

    for (const entry of rankedAttempts) {
      if (!isConsistentMcqVersion(mcq, entry.snapshotById.get(mcq.id))) continue;
      const resp = entry.responseByItemId.get(mcq.id);
      if (!resp || resp.itemType !== 'mcq') continue;
      seen += 1;
      distractorFrequencies[resp.selectedOptionId] =
        (distractorFrequencies[resp.selectedOptionId] ?? 0) + 1;
      if (resp.selectedOptionId === mcq.correctOptionId) {
        correct += 1;
      }
    }

    const facilityIndex = seen === 0 ? null : roundToPrecision(correct / seen, 4);

    let upperCorrect = 0;
    let upperSeen = 0;
    for (const entry of upperGroup) {
      if (!isConsistentMcqVersion(mcq, entry.snapshotById.get(mcq.id))) continue;
      const resp = entry.responseByItemId.get(mcq.id);
      if (resp && resp.itemType === 'mcq') {
        upperSeen += 1;
        if (resp.selectedOptionId === mcq.correctOptionId) upperCorrect += 1;
      }
    }

    let lowerCorrect = 0;
    let lowerSeen = 0;
    for (const entry of lowerGroup) {
      if (!isConsistentMcqVersion(mcq, entry.snapshotById.get(mcq.id))) continue;
      const resp = entry.responseByItemId.get(mcq.id);
      if (resp && resp.itemType === 'mcq') {
        lowerSeen += 1;
        if (resp.selectedOptionId === mcq.correctOptionId) lowerCorrect += 1;
      }
    }

    const discriminationIndex =
      upperSeen === 0 || lowerSeen === 0
        ? null
        : roundToPrecision(upperCorrect / upperSeen - lowerCorrect / lowerSeen, 4);

    return {
      itemId: mcq.id,
      sampleSize: seen,
      facilityIndex,
      discriminationIndex,
      distractorFrequencies,
    };
  });

  return CohortItemAnalysisResultSchema.parse({
    status: 'computed',
    minimumSampleSize,
    sampleSize: completedAttempts.length,
    assumptions,
    items: analyzedItems,
  });
}
