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

This executes all five offline examples:

1. `examples/study-time-calculator.ts` — normalizes synthetic study topics and computes free study blocks via `@medforge/core`.
2. `examples/assessment-scorer.ts` — validates synthetic MCQs and learner responses via `@medforge/schemas` and computes score breakdowns via `@medforge/core`.
3. `examples/provider-mock-execution.ts` — executes `MockAIProvider` offline via `@medforge/providers`.
4. `examples/provider-registry-selection.ts` — demonstrates `ProviderRegistry` discovery and explicit resolution with no silent cross-provider fallback.
5. `examples/provider-errors-and-cancellation.ts` — demonstrates `AbortSignal` cancellation and `StructuredError` validation failures.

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
