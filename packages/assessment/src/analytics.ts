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
          : Math.max(0, roundToPrecision((acc.marksAwarded / acc.gradedMarksAvailable) * 100, 2)),
    }));
}

/**
 * Aggregates deterministic educational performance summaries across submitted/evaluated
 * AssessmentAttempts, cleanly separating pending manual grading from graded marks.
 */
export function computeAssessmentPerformanceSummary(
  attempts: readonly AssessmentAttempt[],
): AssessmentPerformanceSummary {
  const bySpecialty = new Map<string, BucketAccumulator>();
  const byTopic = new Map<string, BucketAccumulator>();
  const byQuestionType = new Map<string, BucketAccumulator>();
  const byIntendedDifficulty = new Map<string, BucketAccumulator>();
  const byCognitiveLevel = new Map<string, BucketAccumulator>();
  const rubricStats = new Map<
    string,
    {evaluatedCount: number; marksAwarded: number; marksAvailable: number}
  >();

  let totalAttemptedItems = 0;
  let autoGradedCorrectCount = 0;
  let autoGradedIncorrectCount = 0;
  let unansweredCount = 0;
  let pendingManualGradingCount = 0;
  let marksAchieved = 0;
  let gradedMarksAvailable = 0;
  let totalMarksAvailable = 0;

  for (const attempt of attempts) {
    const score =
      attempt.score ??
      scoreAssessmentAttempt({
        items: attempt.itemSnapshots,
        responses: attempt.responses,
        manualEvaluations: attempt.manualEvaluations,
        negativeMarking: attempt.negativeMarking,
      });

    totalAttemptedItems += score.totalItems;
    autoGradedCorrectCount += score.autoGradedCorrectCount;
    autoGradedIncorrectCount += score.autoGradedIncorrectCount;
    unansweredCount += score.unansweredCount;
    pendingManualGradingCount += score.pendingManualGradingCount;
    marksAchieved += score.marksAwarded;
    gradedMarksAvailable += score.gradedMarksAvailable;
    totalMarksAvailable += score.totalMarksAvailable;

    const itemById = new Map(attempt.itemSnapshots.map((i) => [i.id, i]));
    for (const s of score.itemScores) {
      const item = itemById.get(s.itemId);
      if (!item) continue;
      const graded = s.gradingStatus !== 'pending-manual-grading';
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
        const rubricMaxById = new Map(
          item.itemType === 'seq'
            ? item.markingRubric.criteria.map((c) => [c.id, c.maxPoints])
            : item.checklist.map((c) => [c.id, c.maxMarks]),
        );
        for (const cScore of s.criterionBreakdown) {
          const prev = rubricStats.get(cScore.criterionId) ?? {
            evaluatedCount: 0,
            marksAwarded: 0,
            marksAvailable: 0,
          };
          prev.evaluatedCount += 1;
          prev.marksAwarded += cScore.awardedPoints;
          prev.marksAvailable += rubricMaxById.get(cScore.criterionId) ?? 0;
          rubricStats.set(cScore.criterionId, prev);
        }
      }
    }
  }

  return AssessmentPerformanceSummarySchema.parse({
    scope: 'synthetic-or-prototype-educational-summary-not-clinical-validation',
    attemptCount: attempts.length,
    totalAttemptedItems,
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
        : Math.max(0, roundToPrecision((marksAchieved / gradedMarksAvailable) * 100, 2)),
    bySpecialty: serializeBuckets(bySpecialty),
    byTopic: serializeBuckets(byTopic),
    byQuestionType: serializeBuckets(byQuestionType),
    byIntendedDifficulty: serializeBuckets(byIntendedDifficulty),
    byCognitiveLevel: serializeBuckets(byCognitiveLevel),
    rubricCriterionPerformance: Array.from(rubricStats.entries()).map(([criterionId, st]) => ({
      criterionId,
      evaluatedCount: st.evaluatedCount,
      marksAwarded: roundToPrecision(st.marksAwarded, 2),
      marksAvailable: roundToPrecision(st.marksAvailable, 2),
    })),
    medicallyReviewed: false,
    clinicallyValidated: false,
  });
}

/**
 * Computes classic educational MCQ item analysis (facility index p, distractor counts,
 * and 27% upper-lower discrimination index D) strictly when cohort sampleSize >= minSampleSize.
 * Returns explicit `insufficient-data` when sampleSize is below threshold.
 */
export function computeCohortItemAnalysis(
  items: readonly AssessmentItem[],
  attempts: readonly AssessmentAttempt[],
  options: {minimumSampleSize?: number} = {},
): CohortItemAnalysisResult {
  const minimumSampleSize = Math.max(5, options.minimumSampleSize ?? 10);
  const completedAttempts = attempts.filter(
    (a) => a.status === 'submitted' || a.status === 'evaluated',
  );

  const assumptions = [
    'Classical test theory upper-lower 27% discrimination assumes unidimensional total attempt score ordering and comparable test conditions.',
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

  // Compute total score rank per attempt for upper/lower 27% split
  const rankedAttempts = completedAttempts
    .map((attempt) => {
      const score =
        attempt.score ??
        scoreAssessmentAttempt({
          items: attempt.itemSnapshots,
          responses: attempt.responses,
          manualEvaluations: attempt.manualEvaluations,
        });
      return {
        attempt,
        totalPercent: score.gradedItemsPercent,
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
    for (const u of upperGroup) {
      const r = u.responseByItemId.get(mcq.id);
      if (r?.itemType === 'mcq' && r.selectedOptionId === mcq.correctOptionId) upperCorrect += 1;
    }
    let lowerCorrect = 0;
    for (const l of lowerGroup) {
      const r = l.responseByItemId.get(mcq.id);
      if (r?.itemType === 'mcq' && r.selectedOptionId === mcq.correctOptionId) lowerCorrect += 1;
    }

    const discriminationIndex =
      seen < minimumSampleSize
        ? null
        : roundToPrecision(upperCorrect / groupSize - lowerCorrect / groupSize, 4);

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
