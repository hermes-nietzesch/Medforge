# MedForge Reference Medical Evaluation Dataset

> **Status:** `1.0.0-provisional` — **64 original synthetic cases**, all marked `reviewStatus: "provisional-unverified"`, `medicallyReviewed: false`, `clinicallyValidated: false`. No case uses real patient records.

## 1. Dataset Composition

Implemented in `packages/evaluation/src/dataset.ts` (`createReferenceEvaluationDataset`), the reference dataset covers **6 specialties**, **5 contamination-controlled splits**, and **8 task types**:

| Specialty | Case Count |
| --- | ---: |
| Internal Medicine | 12 |
| Basic Medical Sciences | 12 |
| General Surgery | 10 |
| Pediatrics | 10 |
| Obstetrics & Gynecology | 10 |
| Clinical Reasoning & Communication | 10 |
| **Total** | **64** |

### Splits
- `development-example`
- `regression-fixture`
- `evaluation-case`
- `adversarial-case`
- `human-review-candidate`

### Task Types
- `claim-verification`
- `evidence-attribution`
- `mcq-quality`
- `seq-rubric`
- `osce-station`
- `educational-sequencing`
- `hallucination-abstention`
- `clinical-reasoning-communication`

## 2. Contamination Controls & Integrity Validation

`validateEvaluationDataset(manifest, registry, { maxCases })` enforces:
1. **Unique case identifiers:** Rejects duplicate `id` values.
2. **Normalized prompt deduplication:** Detects duplicate prompts across splits.
3. **Source-ID traceability:** Every `sourceId` in every case must exist in the verified `MedicalSourceRegistry`.
4. **Synthetic PHI screening:** Screens prompts and expected answers with `@medforge/core`'s `detectPotentialPatientIdentifiers` (heuristic friction control; never a substitute for legal de-identification).
5. **Capacity bounds:** Rejects datasets exceeding configured `maxCases`.
6. **Fictional-only guarantee:** Every case asserts `containsFictionalVignetteOnly: true`.

## 3. Limitations

- All 64 cases are original, maintainer-authored synthetic educational evaluation cases awaiting independent human medical-educator review.
- Passing dataset integrity checks proves structural validity and source-ID linkage only, not medical accuracy or exam-level psychometric calibration.
