# Adaptive Learning Benchmarks (Synthetic Software Evaluation)

> **Non-Efficacy Disclaimer:** `runSyntheticAdaptiveBenchmark()` (`packages/adaptive/src/simulations.ts`) evaluates **deterministic software invariants** on synthetic learner profiles (`evaluationScope: 'synthetic-software-evaluation-not-learning-efficacy-or-clinical-validation'`, `medicallyValidated: false`, `clinicallyValidated: false`, `humanLearningEfficacyProven: false`). Passing 33/33 cases proves software correctness, anti-gaming invariants, and deterministic reproducibility — it does **not** prove human learning efficacy, psychometric validity, or medical exam score improvement.

## 1. Execution Command

```bash
npx tsx examples/adaptive-benchmark.ts
```

## 2. Measured Results (`algorithmVersion: 1.0.0-beta-bernoulli-sm2`)

- **Evaluated cases:** `33`
- **Passed:** `33`
- **Failed:** `0`
- **Deterministic reproducibility (`deterministicReproducibilityPassed`):** `true`

| Case ID | Profile / Invariant | Result |
| --- | --- | --- |
| `sim-01-complete-beginner` | Complete beginner: `mastery=null`, foundation-first target `cardiac-anatomy` | PASS |
| `sim-02-strong-foundations` | Strong foundational mastery satisfies prerequisite readiness | PASS |
| `sim-03-uneven-specialty` | Weak specialty (`biliary-surgery`) ranked first over strong topic | PASS |
| `sim-04-repeated-weaknesses` | Consistently weak + cross-question concept misconception detected | PASS |
| `sim-05-overdue-reviews` | Overdue review detected within SM-2 `[min, max]` interval bounds | PASS |
| `sim-06-insufficient-evidence` | Single correct answer never establishes strong observed performance | PASS |
| `sim-07-awaiting-manual-grades` | Pending manual SEQ/OSCE excluded from mastery (`mastery=null`) | PASS |
| `sim-08-revised-assessment-results` | Examiner revision supersedes without double-counting | PASS |
| `sim-09-repeated-same-question` | Duplicate rejected & repeated exposure capped (`effectiveWeight=0` after cap) | PASS |
| `sim-10-limited-study-time` | Limited daily budget respected with explicit `unscheduledTasks` | PASS |
| `sim-11-forged-score-and-cancelled-resistance` | Recomputes scores from responses & rejects cancelled attempts | PASS |
| `sim-12-deterministic-replay-and-reassessment-isolation` | Exact replay, answer-key isolation, passive view leaves mastery `null` | PASS |
| `sim-13-unanswered-item-exclusion` | Unanswered MCQ excluded from mastery (`unansweredCount=1`, `mastery=null`, `incorrect=0`) | PASS |
| `sim-14-cross-learner-attempt-reuse` | Exclusive attempt-to-learner ownership prevents cross-learner reuse | PASS |
| `sim-15-out-of-order-revisions` | Revision sequences `0, 1, 2` and `2, 0, 1` converge to identical active rev 2 & mastery | PASS |
| `sim-16-stale-pending-grade-events` | Stale pending-grade event never restores resolved pending state | PASS |
| `sim-17-item-content-version-conflicts` | `itemContentVersion` tracks answer-key changes, `exposureGroupKey` resists ID rename, conflicts rejected | PASS |
| `sim-18-zero-weight-observation-effects` | Zero-weight repeated exposures excluded from `effectiveObservationCount` and sufficiency | PASS |
| `sim-19-policy-tampering` | Single heavily weighted item cannot bypass `minDistinctItemsForSufficient` | PASS |
| `sim-20-complete-review-history-round-trip` | Full export/replay reconstructs `reviewCards` and `reviewStates` identically | PASS |
| `sim-21-missing-review-card-definitions` | Replay rejects missing review card definitions instead of silently discarding | PASS |
| `sim-22-forged-imported-evidence` | Imported evidence quarantined (`isImportedUnverified=true`); inconsistent marks rejected | PASS |
| `sim-23-oversized-history-imports` | `evidenceRecords` bounded independently of `events` length | PASS |
| `sim-24-fabricated-review-provenance` | Imported reviews downgraded to `self-reported-recall` with attempt IDs stripped | PASS |
| `sim-25-future-dated-review-events` | Future-dated review timestamps rejected | PASS |
| `sim-26-cross-card-duplicate-event-ids` | Reusing review `eventId` across different cards rejected | PASS |
| `sim-27-unrelated-distractor-id-collisions` | Two unrelated MCQs both selecting `opt-b` produce `0` false misconceptions | PASS |
| `sim-28-shared-prerequisite-blocking` | Advanced topics remain blocked even after missing prerequisite is emitted | PASS |
| `sim-29-unavailable-educational-resources` | Empty resource/assessment inventory emits `request-additional-sources` (`unavailable`) | PASS |
| `sim-30-overlapping-study-windows` | Overlapping preferred study windows merged cleanly with trade-off note | PASS |
| `sim-31-invalid-locked-sessions` | Overlapping locked sessions rejected | PASS |
| `sim-32-insufficient-schedule-capacity` | Over-budget locked sessions return `feasible: false` with `feasibilityIssues` | PASS |
| `sim-33-end-to-end-adaptive-loop` | Study completion (`mastery=null`) -> assessment (`0.5652`) -> SM-2 review (`1d`) | PASS |
