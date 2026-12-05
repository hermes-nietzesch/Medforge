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

This executes all twelve offline examples (Zero API keys required):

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
