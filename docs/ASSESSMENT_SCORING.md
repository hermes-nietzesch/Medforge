# Assessment Scoring, Feedback & Synthetic Analytics

Deterministic scoring and educational analytics live in [`@medforge/assessment`](../packages/assessment/src/scoring.ts).

## Scoring Semantics

### Auto-Graded Items (MCQ)
- Matching `correctOptionId` awards `item.maxMarks`.
- Incorrect selections award `0` unless `negativeMarking: { enabled: true, incorrectPenaltyRatio, floorItemScoreAtZero }` is configured.
- Invalid or unknown `selectedOptionId` values and duplicate response/item mappings throw explicit errors rather than miscalculating scores.

### Pending Manual Grading (SEQ & OSCE)
- Until an examiner submits a validated `ManualEvaluationInput`, SEQ and OSCE items retain `gradingStatus: 'pending-manual-grading'` and `marksAwarded: null`.
- `AssessmentScore.finalScorePercent` stays **`null`** while `pendingManualGradingCount > 0`, preventing partial completion from being misreported as failure on ungraded stations. `gradedItemsPercent` reports accuracy across completed items only.

### Examiner Manual Evaluation
- `ManualEvaluationInput` validates criterion IDs against the item rubric and rejects awarded points outside `[0, criterion.maxPoints]` (and invalid `partialCreditAllowed: false` fractional points).
- OSCE scoring computes checklist points (`performed-adequately` -> `maxMarks`, `partially-performed` -> `partialCreditMarks ?? maxMarks / 2`, `not-performed` -> `0`) plus linearly scaled `globalRatings` weighted by `weightMarks`, recording `criticalActionOmissions`.

## Educational Feedback

[`generateAssessmentFeedback`](../packages/assessment/src/feedback.ts) separates **factual scored results** (`factualResults`) from non-binding **heuristic study recommendations** (`heuristicStudyRecommendations`):
- Pre-submission snapshots never release `correctAnswerId`, `correctExplanation`, or `expectedAnswerOutline`.
- When `releaseExplanationsOnSubmit: true`, verified `EvidenceReference` excerpts accompany post-submission explanations.
- Feedback never claims a single incorrect answer implies incompetence or clinical unfitness.

## Cohort Analytics & Non-Claims

- [`computeAssessmentPerformanceSummary`](../packages/assessment/src/analytics.ts) aggregates completed/graded attempts across specialty, topic, item type, **intended difficulty**, cognitive level, and rubric criteria under `scope: 'synthetic-or-prototype-educational-summary-not-clinical-validation'`.
- [`computeCohortItemAnalysis`](../packages/assessment/src/analytics.ts) computes facility index, upper/lower discrimination index, and distractor frequencies once `attempts.length >= minimumSampleSize` (otherwise returns `status: 'insufficient-data'`).
