# MedForge Medical & Educational Evaluation Framework

> **Educational Prototype Boundary:** Automated evaluation verifies software invariants, schema validity, internal source consistency, and exact text matching only. Passing automated checks **never** establishes logical entailment, medical factual accuracy, psychometric validity, clinical validation, or human learning efficacy. An AI reviewer does not constitute an independent medical expert.

## 1. Purpose

Sprint 5 introduces `@medforge/evaluation` (`packages/evaluation`) and shared contracts in `packages/schemas/src/evaluation.ts` to provide a reproducible, offline-first evaluation framework for MedForge's medical knowledge, assessment, adaptive learning, and provider-comparison pipelines.

## 2. Explicit 11-Level Validation Taxonomy

MedForge separates what automated software checks can establish from what requires independent human medical-educator review, psychometric analysis, or formal human-subjects study:

| # | Validation Category | Established by Offline Automated Checks? | Requirement |
| --- | --- | --- | --- |
| 1 | `schema-validity` | Yes | Zod schema validation |
| 2 | `deterministic-software-correctness` | Yes | Unit/integration tests & deterministic replay |
| 3 | `internal-source-consistency` | Yes | Document/chunk/span/hash integrity |
| 4 | `exact-excerpt-verification` | Yes | Verbatim NFC-normalized substring verification |
| 5 | `source-authenticity` | **No** | Independent human verification of external source authenticity |
| 6 | `logical-entailment` | **No** | Human medical educator review |
| 7 | `medical-factual-accuracy` | **No** | Qualified medical educator / SME review |
| 8 | `educational-appropriateness` | **No** | Curriculum-aligned medical educator review |
| 9 | `psychometric-validity` | **No** | Empirical cohort item analysis |
| 10 | `clinical-validation` | **No** | Formal clinical validation (explicitly out of scope for prototype) |
| 11 | `human-learning-efficacy` | **No** | Controlled human-subjects educational study |

## 3. Reproducible Offline Command

Run the complete offline evaluation suite with zero network calls and zero billable AI requests:

```bash
npm run evaluate
```

The runner outputs structured JSON, Markdown, and CSV reports via `runFullOfflineEvaluationSuite`, `formatEvaluationReportJson`, `formatEvaluationReportMarkdown`, and `formatEvaluationReportCsv`.

## 4. Transparent Metric Rules

- Every metric reports an explicit `numerator`, `denominator`, `rate`, `missingOrUnevaluatedCount`, `notRunCount`, `scope`, and `limitations`.
- When `denominator === 0` (for example, completed external human medical-educator reviews = `0/0`), `rate` is explicitly `null` (`N/A (0/0)` in Markdown, empty in CSV) rather than a fabricated default score.
- Automated synthetic metrics, automated reference-source metrics, and human-review metrics are never merged into a single blended headline number.

## 5. Related Documentation

- [Medical Source Policy](./MEDICAL_SOURCE_POLICY.md)
- [Medical Evaluation Dataset](./MEDICAL_EVALUATION_DATASET.md)
- [Medical Review Guidelines](./MEDICAL_REVIEW_GUIDELINES.md)
- [Assessment Quality Evaluation](./ASSESSMENT_QUALITY_EVALUATION.md)
- [Hallucination and Abstention Evaluation](./HALLUCINATION_AND_ABSTENTION_EVALUATION.md)
- [Provider Evaluation](./PROVIDER_EVALUATION.md)
- [Educational Pathway Evaluation](./EDUCATIONAL_PATHWAY_EVALUATION.md)
- [Usability Evaluation](./USABILITY_EVALUATION.md)
- [Pilot Testing Protocol](./PILOT_TESTING_PROTOCOL.md)
- [Validation Limitations](./VALIDATION_LIMITATIONS.md)
- [ADR 0006 — Reproducible Medical & Educational Evaluation](./decisions/0006-reproducible-medical-educational-evaluation.md)
