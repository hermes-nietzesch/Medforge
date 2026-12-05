# AI Provider Guide

This guide explains how MedForge executes AI tasks offline by default, how to configure optional live server-side providers, and how retries, billing separation, and safety controls operate.

## 1. Running Without Credentials (Default)

By default (`AI_PROVIDER=mock`, `ENABLE_LIVE_AI=false`), MedForge requires **zero API keys, zero network access, and zero paid accounts**.

- `MockAIProvider` in `@medforge/providers` handles all four tasks (`study-plan`, `note-summary`, `mcq-generation`, `mentor-guidance`) deterministically offline.
- Every mock response explicitly sets `executionMode: "mock"`, `simulated: true`, and `provenance.aiGenerated: false`.

## 2. Billing & Account Notice (Claude Subscriptions vs. API Billing)

- **Claude Subscriptions (Pro / Max / Team / Enterprise) and Anthropic API Billing (Console) are completely separate products.**
- A consumer Claude subscription or Claude for Open Source seat does **not** include free Anthropic API credits for `ANTHROPIC_API_KEY`.
- Similarly, Google Gemini API (`GOOGLE_API_KEY`) and OpenAI API (`OPENAI_API_KEY`) usage is billed separately from consumer chat subscriptions according to each provider's API terms.

## 3. Optional Server-Side Live Provider Configuration

Live providers run **exclusively** inside `@medforge/providers-server` and `@medforge/api`. Never place API keys in `.env` variables prefixed with `VITE_`.

### Environment Variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `AI_PROVIDER` | `mock` | Default provider (`mock`, `anthropic`, `gemini`, `openai`) |
| `ENABLE_LIVE_AI` | `false` | Master gate; must be `true` to register/execute live adapters |
| `AI_API_AUTH_TOKEN` | _(unset)_ | Required (`>= 16` chars) on `@medforge/api` before any live `POST /api/v1/ai/execute` request is accepted |
| `ANTHROPIC_API_KEY` | _(unset)_ | Server-side Anthropic API key |
| `ANTHROPIC_MODEL` | _(unset)_ | Explicit Anthropic model ID (e.g., `claude-sonnet-4-5`) |
| `GOOGLE_API_KEY` | _(unset)_ | Server-side Gemini Developer API key |
| `GOOGLE_MODEL` | _(unset)_ | Explicit Gemini model ID (e.g., `gemini-2.5-flash`) |
| `OPENAI_API_KEY` | _(unset)_ | Server-side OpenAI API key |
| `OPENAI_MODEL` | _(unset)_ | Explicit OpenAI model ID (e.g., `gpt-4.1-mini`) |
| `AI_REQUEST_TIMEOUT_MS` | `15000` | Total hard execution deadline covering all attempts and retry backoff (`1000–120000` ms) |
| `AI_MAX_OUTPUT_TOKENS` | `1024` | Server ceiling clamping client `maxTokens` (`64–4096`) |
| `AI_MAX_INPUT_BYTES` | `16384` | Max combined UTF-8 bytes across `prompt`, `contextText`, and `topicIds` (`512–65536`) |
| `AI_MAX_RETRIES` | `0` | Optional retries for transient `429`/`5xx` errors (`0–3`; max upstream attempts = `AI_MAX_RETRIES + 1`, default `1`) |

## 4. Retry, Cancellation & Expenditure Safeguards

- **No silent fallback:** Requesting an unconfigured or disabled provider fails with `PROVIDER_NOT_FOUND` or `LIVE_AI_DISABLED` rather than silently routing to another paid vendor.
- **Single retry authority (SDK retries disabled):** `@anthropic-ai/sdk` (`maxRetries: 0`), `openai` (`maxRetries: 0`), and `@google/genai` (`httpOptions: { retryOptions: { attempts: 1 } }`) have implicit SDK retries disabled so `AIOrchestrator` owns total attempts cleanly.
- **Retries disabled by default & bounded (`maxAttempts = AI_MAX_RETRIES + 1`):** `AI_MAX_RETRIES` defaults to `0` (maximum `1` upstream attempt per request). When explicitly enabled (`1..3`, capping total attempts at `2..4`), only non-timeout transient `rate_limit` (`429`) and `unavailable` (`500`/`502`/`503`/`529`) errors are retried.
- **No automatic timeout retry:** Local deadline expirations and HTTP `408`/`504` timeouts set `retryable: false` and are never automatically retried because the upstream vendor may already have processed or billed the request.
- **Hard total deadline & `Retry-After` handling:** `AI_REQUEST_TIMEOUT_MS` governs the entire orchestration loop (provider calls plus backoff). Both numeric delta-seconds and HTTP-date `Retry-After` headers are honored; if the required delay equals or exceeds the remaining deadline, orchestration terminates immediately with a retryable `ProviderError` without issuing a premature retry.
- **Cancellation limitations (no exactly-once billing guarantee):** Local deadline enforcement and `AbortSignal` cancellation reject the response promptly and prevent further attempts or late UI updates, **but cannot guarantee termination of remote billable provider processing** once an HTTP request has left the server. Concurrency slots remain held until hung upstream promises settle.
- **Browser live execution disabled:** `@medforge/web` disables live provider submission in the browser until an authenticated user session mechanism exists. Use `examples/provider-live-server-execution.ts` on the server when testing authorized keys.
- **Mocked vs. live verification:** All three live adapters are verified against mocked SDK clients; mocked tests do not establish live vendor API compatibility.
- **Token reporting:** When providers return token counts, MedForge forwards `usage` (`inputTokens`, `outputTokens`, `totalTokens`) without fabricating dollar cost estimates.
