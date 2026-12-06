# MedForge Provider Evaluation Protocol

> **Offline CI Guarantee:** Zero live or billable AI API calls are made during CI or offline evaluation (`liveBillableRequestsMade: 0`). Live providers (`anthropic`, `openai`, `gemini`) are explicitly marked `status: "not-run"` (or `"dry-run"`) with `null` latency, token usage, and cost fields.

## 1. Runner Design (`packages/evaluation/src/providerEvaluation.ts`)

`runProviderEvaluation({ providers, cases, datasetVersion, promptVersion, dryRun, maxRequestsBudget })` supports:
- **`mock` (`MockAIProvider`):** Executes offline, verifying `AIProviderResponseSchema` structured output compliance across evaluation cases with zero network calls and `$0.0000` cost.
- **`anthropic`, `openai`, `gemini`:** Explicitly recorded with `executionMode: "live"`, `status: "not-run"` (or `"dry-run"`), `evaluatedCases: 0`, `latencyMsMeasured: null`, `tokenUsageTotal: null`, `costUsdIncurred: null`, and a human-readable `notRunReason`.
- **Dry-run & Budget Caps:** Passing `dryRun: true` computes planned request counts without executing requests; `maxRequestsBudget` rejects runs exceeding the configured ceiling.

## 2. Why Live Benchmarks Are Not Fabricated

MedForge never invents comparative accuracy, latency, token, or cost numbers for Anthropic Claude, OpenAI GPT, or Google Gemini. Live provider comparisons may only be populated when explicitly funded, budgeted, executed with pinned model versions and prompt hashes, and reported alongside full error/retry counts and human educator review scores.

## 3. Reproducible Example

```bash
npx tsx examples/eval-mock-provider-comparison.ts
```
