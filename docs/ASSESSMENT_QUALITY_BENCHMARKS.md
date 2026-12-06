# Assessment Quality Benchmarks

`runSyntheticAssessmentQualityBenchmark()` in [`@medforge/assessment`](../packages/assessment/src/benchmark.ts) runs a reproducible **36-case** synthetic software verification suite evaluating validation, blueprint assembly, scoring, authorization/isolation invariants, OSCE override & consistency policies, manual evaluation revisions, result disclosure consistency, analytics integrity, question-bank mutation safety, and surface-cue heuristics.

> [!WARNING]
> **Evaluation Scope:** `synthetic-software-evaluation-not-clinical-validation`. All benchmark fixtures are synthetic educational test cases authored alongside the engine (`medicallyValidated: false`, `clinicallyValidated: false`). Passing these cases verifies software invariants—it does **not** establish clinical accuracy, psychometric reliability, or real-world educational efficacy.

## Measured Results

Reproduced via `npx tsx examples/assessment-quality-benchmark.ts` (offline, zero network or AI provider calls):

| Metric | Measured Value |
| --- | --- |
| Evaluation Scope | `synthetic-software-evaluation-not-clinical-validation` |
| Total Evaluated Cases | `36` |
| Passed / Failed Cases | `36` passed / `0` failed |
| Expected Valid Acceptance Rate (`3/3`) | `1` (`100%`) |
| Expected Invalid Rejection Rate (`17/17`) | `1` (`100%`) |
| Evidence Verification Accuracy | `1` (`100%`) |
| Scoring Correctness Rate | `1` (`100%`) |
| Answer-Key Isolation Passed | `true` |
| Medically / Clinically Validated | `false` / `false` |

## Synthetic Case Matrix (36 Cases)

| Case ID | Category | Expected Outcome | Matched | Details |
| --- | --- | --- | --- | --- |
| `case-valid-mcq` | `valid-mcq` | `valid` | Yes | `valid=true, evidenceVerified=true` |
| `case-valid-seq` | `valid-seq` | `valid` | Yes | `valid=true, evidenceVerified=true` |
| `case-valid-osce` | `valid-osce` | `valid` | Yes | `valid=true, evidenceVerified=true` |
| `case-duplicate-distractors` | `duplicate-distractors` | `invalid` | Yes | `codes=SCHEMA_VALIDATION_ERROR` |
| `case-invalid-answer-key` | `invalid-answer-key` | `invalid` | Yes | `valid=false` |
| `case-unsupported-explanation` | `unsupported-explanation` | `invalid` | Yes | `codes=MISSING_EVIDENCE_REFERENCE,DECLARED_EVIDENCE_STATUS_MISMATCH` |
| `case-fabricated-evidence` | `fabricated-evidence` | `invalid` | Yes | `codes=EXCERPT_MISMATCH,DECLARED_EVIDENCE_STATUS_MISMATCH` |
| `case-malformed-seq-rubric` | `malformed-seq-rubric` | `invalid` | Yes | `valid=false` |
| `case-inconsistent-subquestion-marks` | `inconsistent-marks` | `invalid` | Yes | `valid=false` |
| `case-invalid-osce-score` | `invalid-osce-checklist-score` | `invalid` | Yes | `rejectedOutOfBounds=true` |
| `case-impossible-blueprint` | `impossible-blueprint` | `invalid` | Yes | `satisfied=false, unmet=Specialty "Cardiology": need 2, bank has 0.` |
| `case-answer-leak-warning` | `answer-key-leakage-heuristic` | `warning-detected` | Yes | `warnings=1` |
| `case-answer-key-isolation` | `answer-key-isolation` | `isolation-clean` | Yes | `serializedLearnerSafe=true` |
| `case-scoring-correctness` | `scoring-against-independent-expected` | `score-match` | Yes | `marksAwarded=1, pending=1, final=null` |
| `case-examiner-token-disclosure` | `examiner-token-disclosure` | `isolation-clean` | Yes | `noExaminerDisclosure=true` |
| `case-learner-privilege-escalation` | `learner-privilege-escalation` | `isolation-clean` | Yes | `preSubmitBlocked=true, examinerNotesVisible=false` |
| `case-e2e-presubmit-answer-leakage` | `presubmit-answer-leakage` | `isolation-clean` | Yes | `e2eNoPreSubmitLeak=true` |
| `case-hidden-osce-checklist-leakage` | `hidden-osce-checklist-leakage` | `isolation-clean` | Yes | `osceHiddenClean=true` |
| `case-result-release-policy` | `result-release-policy` | `isolation-clean` | Yes | `explanationsReleased=false, correctnessReleased=false` |
| `case-contradictory-osce-scores` | `contradictory-osce-scores` | `invalid` | Yes | `contradictoryOsceRejected=true` |
| `case-missing-global-ratings` | `missing-global-ratings` | `invalid` | Yes | `missingGlobalRejected=true` |
| `case-duplicate-manual-evaluations` | `duplicate-manual-evaluations` | `invalid` | Yes | `dupEvalRejected=true` |
| `case-finalized-score-mutation` | `finalized-score-mutation` | `invalid` | Yes | `silentOverwriteRejected=true, revisions=1` |
| `case-cancelled-attempt-exclusion` | `cancelled-attempt-exclusion` | `score-match` | Yes | `eligible=1, excluded=2` |
| `case-unsubmitted-attempt-exclusion` | `unsubmitted-attempt-exclusion` | `score-match` | Yes | `eligible=1, excluded=2` |
| `case-rubric-criterion-collision` | `rubric-criterion-collision` | `score-match` | Yes | `distinctCrit1Namespaces=2` |
| `case-osce-global-rating-denominators` | `osce-global-rating-denominators` | `score-match` | Yes | `gr1MarksAvailable=2` |
| `case-question-bank-mutation` | `question-bank-mutation` | `isolation-clean` | Yes | `storedSpecialtyPreserved=true` |
| `case-same-concept-distractors` | `same-concept-distractors` | `invalid` | Yes | `status=insufficient_source_material, code=INSUFFICIENT_SOURCE_CONCEPTS` |
| `case-conflicting-duplicate-blueprint-ids` | `conflicting-duplicate-blueprint-ids` | `invalid` | Yes | `status=invalid-input` |
| `case-blueprint-search-budget-exhaustion` | `blueprint-search-budget-exhaustion` | `invalid` | Yes | `status=search-budget-exhausted, exhausted=true` |
| `case-contradictory-release-policy` | `contradictory-release-policy` | `invalid` | Yes | `contradictoryReleaseRejected=true` |
| `case-aggregate-score-withheld-single-item` | `result-disclosure-consistency` | `isolation-clean` | Yes | `aggregateScoreReleased=false, marksAwarded=null` |
| `case-aggregate-score-inference-disclosure` | `result-disclosure-consistency` | `isolation-clean` | Yes | `aggregateScoreReleased=true, riskNotePresent=true` |
| `case-osce-override-rubric-policy-required` | `osce-override-policy` | `invalid` | Yes | `unauthOverrideRejected=true` |
| `case-osce-override-audit-timestamp` | `osce-override-policy` | `score-match` | Yes | `overrideCount=1, recordedAt=2026-12-06T10:30:00.000Z` |

## Known Heuristic Limitations

- Heuristic quality warnings detect surface cues (`"all of the above"`, option length disparity, stem token repetition) only; they cannot detect subtle medical falsehoods.
- Automated validation never establishes single-best-answer clinical consensus or psychometric item discrimination.
- Formative SEQ keyword overlap checks exact substring presence only and never substitutes for human rubric grading.
