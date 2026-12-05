# Provider Implementation Guide

This guide explains how to implement a new provider adapter while preserving MedForge's server-only credential isolation and normalized output guarantees.

## 1. Choose the Right Package

- **Credential-free / shared abstractions** belong in `@medforge/providers` (`packages/providers`).
- **Live vendor SDK adapters** belong **strictly** in `@medforge/providers-server` (`packages/providers-server`). Never add vendor SDKs to `@medforge/core`, `@medforge/schemas`, `@medforge/providers`, or `@medforge/web`.

## 2. Implement the `AIProvider` Contract

Every adapter implements `AIProvider` from `@medforge/providers`:

1. Call `assertServerRuntime('<AdapterName>')` in the constructor and `execute()`.
2. Require explicit `model` and `apiKey` (unless an injected mock client is provided for unit testing).
3. Support dependency injection (`client?: CustomClientLike`) in constructor options and wrap real SDK instances in small typed adapter helpers rather than `as unknown as` casts so TypeScript verifies method signatures directly against installed SDK packages.
4. Explicitly disable implicit SDK retries (`maxRetries: 0` for Anthropic/OpenAI, `httpOptions: { retryOptions: { attempts: 1 } }` for `@google/genai`) so `AIOrchestrator` owns total attempts and hard deadlines.
5. Forward `options?.signal` (`AbortSignal`) to the underlying SDK and validate vendor-specific optional parameters cleanly (e.g., Anthropic `temperature` `0..1`, omitting `undefined` optional fields).
6. Pass `buildEducationalSystemInstruction(req.task)` and `buildEducationalUserPrompt(req)` from `packages/providers-server/src/prompts.ts`.
7. Parse raw output with `parseStructuredEducationalOutput(providerId, rawText)` so malformed JSON or missing fields fail with `ProviderError` (`MALFORMED_PROVIDER_RESPONSE` or `INVALID_PROVIDER_OUTPUT_SCHEMA`).
8. Normalize caught SDK exceptions with `normalizeProviderSdkError(providerId, err)` so raw SDK messages, HTTP headers, and API keys never leak to API callers and ambiguous timeouts stay `retryable: false`.
9. Return a response validated by `AIProviderResponseSchema` with:
   - `executionMode: 'live'`, `simulated: false`
   - `provenance: { schemaValid: true, aiGenerated: true, sourceGrounded: false, medicallyReviewed: false, clinicallyValidated: false }`
   - `sourceReferences: []` (unless genuinely retrieved from verified sources—never fabricate citations)

## 3. Register in `factory.ts` & `config.ts`

1. Add `<VENDOR>_API_KEY` and `<VENDOR>_MODEL` validation in `packages/providers-server/src/config.ts`.
2. Register the adapter inside `createServerProviderRegistry()` only when `config.enableLiveAi === true` and both key and model are configured.
3. Add non-sensitive metadata to `describeProviderAvailability()`.
4. Add mocked SDK unit tests covering request mapping, response normalization, `401`, `429` + `Retry-After` (delta-seconds and HTTP-date), `503`, malformed output, missing usage, optional parameter compatibility, non-cooperative timeouts, and cancellation. **Note:** Mocked adapter tests verify request/response normalization offline and do **not** establish live vendor API compatibility.
