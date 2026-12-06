# Assessment Scoring, Feedback & Synthetic Analytics

Deterministic scoring, centralized result release projection, and educational analytics live in [`@medforge/assessment`](../packages/assessment/src/scoring.ts).

## Scoring Semantics

### Auto-Graded Items (MCQ)
- Matching `correctOptionId` awards `item.maxMarks`.
- Incorrect selections award `0` unless `negativeMarking: { enabled: true, incorrectPenaltyRatio, floorItemScoreAtZero }` is configured.
- Invalid or unknown `selectedOptionId` values and duplicate response/item mappings throw explicit errors rather than miscalculating scores.

### Pending Manual Grading (SEQ & OSCE)
- Until an examiner submits a validated `ManualEvaluationInput`, SEQ and OSCE items retain `gradingStatus: 'pending-manual-grading'` and `marksAwarded: null`.
- `AssessmentScore.finalScorePercent` stays **`null`** while `pendingManualGradingCount > 0`, preventing partial completion from being misreported as failure on ungraded stations. `gradedItemsPercent` reports accuracy across completed items only.

### Examiner Manual Evaluation & OSCE Consistency
- `evaluateAssessmentAttempt` rejects duplicate `itemId` entries in a single request and validates every evaluation upfront before mutating attempt state (atomic failure leaves prior state untouched).
- Overwriting an already-evaluated item (or modifying an `evaluated` attempt) is rejected unless explicit `revision: { reason, revisedAt? }` metadata is supplied, which is recorded in `attempt.evaluationRevisions`.
- `ManualEvaluationInput` validates criterion IDs against the item rubric and rejects awarded points outside `[0, criterion.maxPoints]` (and invalid `partialCreditAllowed: false` fractional points).
- OSCE scoring enforces strict outcome-to-score consistency:
  - `not-performed` MUST award `0` (contradictory positive `awardedPoints` is rejected).
  - `performed-adequately` MUST award `maxMarks` (contradictory lower `awardedPoints` is rejected).
  - `partially-performed` defaults to `partialCreditMarks ?? maxMarks / 2`, or accepts explicit `awardedPoints` strictly within `(0, maxMarks)`.
- OSCE evaluations must cover **all** checklist items AND **all** `globalRatingCriteria`. Colliding criterion IDs across `checklist` and `globalRatingCriteria` are rejected at both schema and scoring layers.
- Weighted global ratings (`weightMarks > 0`) are validated against the linear formula `((rating - scaleMin) / (scaleMax - scaleMin)) * weightMarks`. Overriding the formula requires authoritative permission from either the OSCE rubric (`globalRatingCriteria[*].allowScoreOverride: true`) or server-controlled attempt policy (`allowOsceGlobalRatingOverride: true`) **plus** an explicit `overrideReason` (`>= 5` chars) — never a self-authorizing flag in the evaluation payload. Permitted overrides still respect `[0, weightMarks]` bounds and are recorded with server-generated timestamps in `attempt.scoreOverrides`.
- Internal `examinerNote` is separated from `learnerFeedbackNote` so internal examiner notes are never exposed to learners.

## Centralized Result Release Policy & Feedback

[`projectAttemptResults`](../packages/assessment/src/feedback.ts) is the single centralized policy gate for both learner and examiner views:
- Learners are denied results while an attempt is `created`, `in-progress`, or `cancelled`.
- Contradictory policies (`releaseExplanationsOnSubmit: true` while `releaseCorrectnessOnSubmit: false`) are rejected across schemas, attempt creation, and result projection.
- When `releaseCorrectnessOnSubmit: false`:
  - Per-item `marksAwarded` and `isCorrect` are `null`, and `missedObjectiveIds` are withheld.
  - By default (`releaseAggregateScoreWhenCorrectnessWithheld: false`), aggregate `marksAwarded`, `autoGradedCorrectCount`, `autoGradedIncorrectCount`, `gradedItemsPercent`, `finalScorePercent`, and `specialtySummaries[*].marksAwarded` are **also redacted (`null`)** so single-item or extreme-scoring assessments cannot indirectly leak correctness.
  - When `releaseAggregateScoreWhenCorrectnessWithheld: true` is explicitly opted into, `policy.aggregateScoreReleased` is `true` and `policy.indirectInferenceRiskNote` explicitly warns that aggregate totals on small, single-item, or all-correct/all-incorrect assessments unavoidably allow indirect inference of per-item correctness.
- [`generateAssessmentFeedback`](../packages/assessment/src/feedback.ts) separates **factual scored results** (`factualResults`) from non-binding **heuristic study recommendations** (`heuristicStudyRecommendations`), strips `examinerNote` and `examinerInstructions` from learner views, and never claims a single incorrect answer implies incompetence or clinical unfitness.

## Cohort Analytics & Non-Claims

- [`computeAssessmentPerformanceSummary`](../packages/assessment/src/analytics.ts) defaults to `aggregationPolicy: 'submitted-and-evaluated-only'` (excluding `created`, `in-progress`, and `cancelled` attempts, reported in `excludedAttemptCount`) and `duplicatePolicy: 'reject'` (rejecting duplicate attempt IDs).
- Analytics **always recompute** scores deterministically from `itemSnapshots`, `responses`, and `manualEvaluations` rather than trusting external precomputed score objects.
- Rubric criterion performance is namespaced by `${itemId}::${criterionId}` so identical local criterion IDs across different items never collide, and weighted OSCE `globalRatingCriteria.weightMarks` are included in `marksAvailable` denominators.
- [`computeCohortItemAnalysis`](../packages/assessment/src/analytics.ts) enforces duplicate attempt ID rejection, score recomputation, and consistent MCQ item versions across cohort attempts, computing facility index, upper/lower discrimination index, and distractor frequencies only once `attempts.length >= minimumSampleSize` (otherwise returns `status: 'insufficient-data'`).
