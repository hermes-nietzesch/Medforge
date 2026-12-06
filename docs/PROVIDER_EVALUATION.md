# MedForge Provider Evaluation Protocol

> **Offline CI Guarantee:** Zero live or billable AI API calls are made during CI or offline evaluation (`liveBillableRequestsMade: 0`). Live providers (`anthropic`, `openai`, `gemini`) are explicitly marked `status: "not-run"` (or `"dry-run"`) with `null` latency, token usage, and cost fields.

## 1. Runner Design (`packages/evaluation/src/providerEvaluation.ts`)

`runProviderEvaluation({ providers, cases, datasetVersion, promptVersion, dryRun, maxRequestsBudget })` supports:
- **Provider validation & task mapping:** Validates provider selections (rejecting empty, unsupported, or duplicate provider IDs) and maps assessment evaluation tasks (`mcq-quality` -> `assessment-mcq-generation`, `seq-rubric` -> `assessment-seq-generation`, `osce-station` -> `assessment-osce-generation`, `claim-verification`/`evidence-attribution` -> `knowledge-extraction`, `educational-sequencing` -> `study-plan`).
- **`mock` (`MockAIProvider`):** Executes offline, measuring actual elapsed latency (or `null` when latency measurement is disabled for byte-identical tests) and verifying generic `AIProviderResponseSchema` contract compliance with `$0.0000` cost. Unexecuted evidence verification and abstention scoring are explicitly reported as `null` (`not-executed`), never `0`.
- **`anthropic`, `openai`, `gemini`:** Explicitly recorded with `executionMode: "live"`, `status: "not-run"` (or `"dry-run"`), `evaluatedCases: 0`, `evidenceVerifiedCount: null`, `appropriateAbstentions: null`, `latencyMsMeasured: null`, `tokenUsageTotal: null`, `costUsdIncurred: null`, and a human-readable `notRunReason`.
- **Separated Request Accounting & Budget Caps:** Reports `plannedExecutableRequestsTotal` separately from `plannedLiveRequestsTotal`, accounts for both succeeded and failed attempts (`attemptedRequestsTotal`, `succeededRequestsTotal`, `failedRequestsTotal`), and enforces `maxRequestsBudget` against planned executable requests.

## 2. Why Live Benchmarks Are Not Fabricated

MedForge never invents comparative accuracy, latency, token, or cost numbers for Anthropic Claude, OpenAI GPT, or Google Gemini. Live provider comparisons may only be populated when explicitly funded, budgeted, executed with pinned model versions and prompt hashes, and reported alongside full error/retry counts and human educator review scores.

## 3. Reproducible Example

```bash
npx tsx examples/eval-mock-provider-comparison.ts
```
