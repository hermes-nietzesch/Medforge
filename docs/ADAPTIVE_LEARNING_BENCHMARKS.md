# Adaptive Learning Benchmarks (Synthetic Software Evaluation)

> **Non-Efficacy Disclaimer:** `runSyntheticAdaptiveBenchmark()` (`packages/adaptive/src/simulations.ts`) evaluates **deterministic software invariants** on synthetic learner profiles (`evaluationScope: 'synthetic-software-evaluation-not-learning-efficacy-or-clinical-validation'`, `medicallyValidated: false`, `clinicallyValidated: false`, `humanLearningEfficacyProven: false`). Passing 12/12 cases proves software correctness, anti-gaming invariants, and deterministic reproducibility — it does **not** prove human learning efficacy, psychometric validity, or medical exam score improvement.

## 1. Execution Command

```bash
npx tsx examples/adaptive-benchmark.ts
```

## 2. Measured Results (`algorithmVersion: 1.0.0-beta-bernoulli-sm2`)

- **Evaluated cases:** `12`
- **Passed:** `12`
- **Failed:** `0`
- **Deterministic reproducibility (`deterministicReproducibilityPassed`):** `true`

| Case ID | Profile | Invariant Tested | Result | Measured Details |
| --- | --- | --- | --- | --- |
| `sim-01-complete-beginner` | `complete-beginner` | `unknown-not-zero-and-foundation-first` | PASS | `hfMastery=null, firstTarget=cardiac-anatomy` |
| `sim-02-strong-foundations` | `strong-foundational-knowledge` | `prerequisite-readiness-satisfied` | PASS | `anatomyMastery=0.8, physReady=true` |
| `sim-03-uneven-specialty` | `uneven-specialty-performance` | `weak-topic-prioritized-over-strong` | PASS | `topPriority=biliary-surgery (0.316)` |
| `sim-04-repeated-weaknesses` | `repeated-weaknesses` | `weakness-and-repeated-misconception-detected` | PASS | `consistentlyWeak=true, repeatedMisconception=true` |
| `sim-05-overdue-reviews` | `overdue-review-sessions` | `overdue-review-detected-within-sm2-bounds` | PASS | `overdueCount=1, intervalDays=1` |
| `sim-06-insufficient-evidence` | `insufficient-assessment-evidence` | `one-correct-answer-does-not-establish-mastery` | PASS | `sufficiency=insufficient, status=developing` |
| `sim-07-awaiting-manual-grades` | `awaiting-manual-grades` | `pending-manual-excluded-from-mastery` | PASS | `pendingCount=1, mastery=null` |
| `sim-08-revised-assessment-results` | `revised-assessment-results` | `revision-supersedes-without-double-counting` | PASS | `obsCount=1, superseded=1, mastery4=0.469, mastery8=0.5931` |
| `sim-09-repeated-same-question` | `repeatedly-answering-same-question` | `duplicate-rejected-and-repeated-exposure-capped` | PASS | `skippedDups=1, effectiveWeight=0.405, zeroWeightAfterCap=true` |
| `sim-10-limited-study-time` | `limited-study-time` | `study-plan-feasible-with-explicit-unscheduled-tasks` | PASS | `scheduled=20m, unscheduled=6` |
| `sim-11-forged-score-and-cancelled-resistance` | `adversarial-integrity-check` | `recomputes-scores-and-rejects-cancelled` | PASS | `cancelledRejected=true, incorrectCount=1` |
| `sim-12-deterministic-replay-and-reassessment-isolation` | `replay-and-isolation-verification` | `exact-replay-key-isolation-and-passive-view-no-mastery` | PASS | `replayMatch=true, inventory=partial, graphValid=true` |
