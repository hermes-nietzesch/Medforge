# MedForge Developer Examples

These standalone TypeScript examples demonstrate MedForge packages running independently of the React frontend.

All data in these examples is synthetic educational data.

## Prerequisites

From the repository root:

```bash
npm ci
npm run build:packages
```

## Run All Offline Examples (No Credentials Required)

```bash
npm run examples
```

This executes all forty-five offline examples (Zero API keys required):

1. `examples/study-time-calculator.ts` — normalizes synthetic study topics and computes free study blocks via `@medforge/core`.
2. `examples/assessment-scorer.ts` — validates synthetic MCQs and learner responses via `@medforge/schemas` and computes score breakdowns via `@medforge/core`.
3. `examples/provider-mock-execution.ts` — executes `MockAIProvider` offline via `@medforge/providers`.
4. `examples/provider-registry-selection.ts` — demonstrates `ProviderRegistry` discovery and explicit resolution with no silent cross-provider fallback.
5. `examples/provider-errors-and-cancellation.ts` — demonstrates `AbortSignal` cancellation and `StructuredError` validation failures.
6. `examples/knowledge-markdown-ingestion.ts` — ingests a synthetic Markdown fixture (`examples/fixtures/acute-cholecystitis-note.md`) offline via `@medforge/knowledge`.
7. `examples/knowledge-pdf-ingestion.ts` — creates and extracts a synthetic 2-page text PDF in memory via `@medforge/knowledge-server`.
8. `examples/knowledge-normalize-and-chunk.ts` — normalizes Unicode/line-wraps and verifies exact character slice bounds across chunks.
9. `examples/knowledge-bm25-retrieval.ts` — runs offline lexical BM25 retrieval across relevant and irrelevant synthetic documents.
10. `examples/knowledge-object-validation.ts` — constructs and deterministically validates a `KnowledgeObject`.
11. `examples/knowledge-fabricated-evidence-check.ts` — detects and rejects a fabricated `documentId` / mismatched excerpt.
12. `examples/knowledge-mock-enrichment.ts` — executes optional `MockAIProvider` enrichment through `AIOrchestrator` with citation verification.
13. `examples/assessment-mcq-build-validate.ts` — constructs and validates a source-grounded MCQ with exact UTF-16 evidence offsets via `@medforge/assessment`.
14. `examples/assessment-seq-rubric-score.ts` — demonstrates formative keyword hints vs manual rubric scoring for `SEQItem`.
15. `examples/assessment-osce-checklist-score.ts` — scores an `OSCEStation` checklist, weighted global ratings, and critical action omissions.
16. `examples/assessment-blueprint-assembly.ts` — runs deterministic seeded blueprint assembly and fails closed on unsatisfied constraints.
17. `examples/assessment-offline-generation.ts` — generates deterministic source-grounded MCQs offline from >= 3 verified claims.
18. `examples/assessment-fabricated-evidence-rejection.ts` — verifies rejection of mismatched or fabricated evidence citations.
19. `examples/assessment-attempt-lifecycle.ts` — runs the complete attempt lifecycle, learner key isolation, submit, manual evaluation, and feedback generation.
20. `examples/assessment-performance-summary.ts` — aggregates educational summary metrics across specialty and difficulty buckets (`clinicallyValidated: false`).
21. `examples/assessment-quality-benchmark.ts` — executes `runSyntheticAssessmentQualityBenchmark()` across all 14 synthetic quality cases.
22. `examples/assessment-mock-ai-proposal.ts` — runs mock AI assessment generation via `generateAssessmentWithOrchestrator` in `@medforge/assessment-server`.
23. `examples/adaptive-beginner-init.ts` — initializes a zero-history beginner learner via `@medforge/adaptive` (`masteryScore: null`, high uncertainty).
24. `examples/adaptive-mcq-evidence.ts` — ingests MCQ attempt evidence and computes bounded Beta-Bernoulli mastery and uncertainty updates.
25. `examples/adaptive-manual-evaluation.ts` — demonstrates excluding pending manual SEQ/OSCE evaluations until examiner-scored.
26. `examples/adaptive-score-revision.ts` — demonstrates deterministic superseding when an examiner revises a manual score.
27. `examples/adaptive-duplicate-detection.ts` — demonstrates idempotent deduplication when the same attempt is re-ingested.
28. `examples/adaptive-learning-graph.ts` — validates a directed prerequisite graph, checks cycles, sorts topologically, and computes foundation-first readiness.
29. `examples/adaptive-knowledge-gaps.ts` — detects structured knowledge gaps across unassessed, weak, prerequisite, overdue, and pending categories.
30. `examples/adaptive-spaced-repetition.ts` — runs bounded deterministic SM-2 spaced repetition review scheduling with lapse recovery.
31. `examples/adaptive-recommendations.ts` — generates ranked, explainable study recommendations across prerequisites, gaps, and due reviews.
32. `examples/adaptive-study-schedule.ts` — builds a realistic daily study plan respecting clinical postings, breaks, locked sessions, and overflow trade-offs.
33. `examples/adaptive-reassessment.ts` — selects targeted reassessment items with metadata-only summaries (zero answer-key leakage).
34. `examples/adaptive-history-replay.ts` — exports and deterministically replays append-only learning history with exact state reproduction.
35. `examples/adaptive-benchmark.ts` — executes `runSyntheticAdaptiveBenchmark()` across all 33 synthetic learner profiles and adversarial checks.
36. `examples/eval-load-validate-dataset.ts` — loads and validates all 64 reference medical evaluation cases across 6 specialties, 5 splits, and 8 task types via `@medforge/evaluation`.
37. `examples/eval-source-registry-integrity.ts` — validates the 12-source candidate medical reference registry and non-redistribution policy.
38. `examples/eval-reject-fabricated-evidence.ts` — verifies grounded evidence attribution and rejects fabricated source IDs, altered excerpts, and wrong page numbers.
39. `examples/eval-assessment-structure.ts` — runs MCQ/SEQ/OSCE structural & heuristic quality checks (`establishesClinicalCompetency: false`).
40. `examples/eval-educational-sequencing.ts` — verifies foundation-first routing, prerequisite deferral, study-plan feasibility, and Heart Failure pathway gap audit.
41. `examples/eval-hallucination-fixtures.ts` — runs the 10-category offline adversarial hallucination and abstention suite.
42. `examples/eval-mock-provider-comparison.ts` — compares `MockAIProvider` offline while marking live providers (`anthropic`, `openai`, `gemini`) explicitly `not-run` with zero billable calls.
43. `examples/eval-generate-report.ts` — generates a reproducible offline `EvaluationReport` in JSON, Markdown, and CSV formats (`npm run evaluate`).
44. `examples/eval-pending-human-review.ts` — creates a blank pending human medical-educator review template bound to a content-version fingerprint.
45. `examples/eval-invalidate-review-on-change.ts` — demonstrates automatic review superseding when artifact content changes.

## Run Individual Examples

```bash
npx tsx examples/study-time-calculator.ts
npx tsx examples/assessment-scorer.ts
npx tsx examples/provider-mock-execution.ts
npx tsx examples/provider-registry-selection.ts
npx tsx examples/provider-errors-and-cancellation.ts
```

## Optional Live Server-Side Example (Explicit Opt-In)

`examples/provider-live-server-execution.ts` never sends network requests unless `ENABLE_LIVE_AI=true`, `AI_PROVIDER` (`anthropic`, `gemini`, or `openai`), and the corresponding server-side API key + model are explicitly supplied:

```bash
ENABLE_LIVE_AI=true AI_PROVIDER=openai OPENAI_API_KEY=... OPENAI_MODEL=gpt-4.1-mini npx tsx examples/provider-live-server-execution.ts
```

Running it without live opt-in exits cleanly with `executed: false` and safe availability metadata.
