# Assessment Quality Benchmarks

`runSyntheticAssessmentQualityBenchmark()` in [`@medforge/assessment`](../packages/assessment/src/benchmark.ts) runs a reproducible 14-case synthetic software verification suite evaluating validation, blueprint assembly, scoring, answer-key isolation, and surface-cue heuristics.

> [!WARNING]
> **Evaluation Scope:** `synthetic-software-evaluation-not-clinical-validation`. All benchmark fixtures are synthetic educational test cases authored alongside the engine (`medicallyValidated: false`, `clinicallyValidated: false`). Passing these cases verifies software invariants—it does **not** establish clinical accuracy, psychometric reliability, or real-world educational efficacy.

## Measured Results

Reproduced via `npx tsx examples/assessment-quality-benchmark.ts` (offline, zero network or AI provider calls):

| Metric | Measured Value |
| --- | --- |
| Evaluation Scope | `synthetic-software-evaluation-not-clinical-validation` |
| Total Evaluated Cases | `14` |
| Passed / Failed Cases | `14` passed / `0` failed |
| Expected Valid Acceptance Rate (`3/3`) | `1` (`100%`) |
| Expected Invalid Rejection Rate (`8/8`) | `1` (`100%`) |
| Evidence Verification Accuracy | `1` (`100%`) |
| Scoring Correctness Rate | `1` (`100%`) |
| Answer-Key Isolation Passed | `true` |
| Medically / Clinically Validated | `false` / `false` |

## Synthetic Case Matrix

| Case ID | Category | Expected Outcome | Matched | Details |
| --- | --- | --- | --- | --- |
| `case-valid-mcq` | `valid-mcq` | `valid` | Yes | `valid=true, evidenceVerified=true` |
| `case-valid-seq` | `valid-seq` | `valid` | Yes | `valid=true, evidenceVerified=true` |
| `case-valid-osce` | `valid-osce` | `valid` | Yes | `valid=true, evidenceVerified=true` |
| `case-duplicate-distractors` | `duplicate-distractors` | `invalid` | Yes | `codes=DUPLICATE_OPTION_TEXT` |
| `case-invalid-answer-key` | `invalid-answer-key` | `invalid` | Yes | `valid=false` |
| `case-unsupported-explanation` | `unsupported-explanation` | `invalid` | Yes | `codes=MISSING_EVIDENCE_REFERENCE` |
| `case-fabricated-evidence` | `fabricated-evidence` | `invalid` | Yes | `codes=EXCERPT_MISMATCH` |
| `case-malformed-seq-rubric` | `malformed-seq-rubric` | `invalid` | Yes | `valid=false` |
| `case-inconsistent-subquestion-marks` | `inconsistent-marks` | `invalid` | Yes | `valid=false` |
| `case-invalid-osce-score` | `invalid-osce-checklist-score` | `invalid` | Yes | `rejectedOutOfBounds=true` |
| `case-impossible-blueprint` | `impossible-blueprint` | `invalid` | Yes | `satisfied=false, unmet=Specialty "Cardiology": need 2, bank has 0.` |
| `case-answer-leak-warning` | `answer-key-leakage-heuristic` | `warning-detected` | Yes | `warnings=1` |
| `case-answer-key-isolation` | `answer-key-isolation` | `isolation-clean` | Yes | `serializedLearnerSafe=true` |
| `case-scoring-correctness` | `scoring-against-independent-expected` | `score-match` | Yes | `marksAwarded=1, pending=1, final=null` |

## Known Heuristic Limitations

- Heuristic quality warnings detect surface cues (`"all of the above"`, option length disparity, stem token repetition) only; they cannot detect subtle medical falsehoods.
- Automated validation never establishes single-best-answer clinical consensus or psychometric item discrimination.
- Formative SEQ keyword overlap checks exact substring presence only and never substitutes for human rubric grading.
