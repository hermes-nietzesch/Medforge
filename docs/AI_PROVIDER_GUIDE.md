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
| `AI_REQUEST_TIMEOUT_MS` | `15000` | Per-attempt execution timeout (`1000–120000` ms) |
| `AI_MAX_OUTPUT_TOKENS` | `1024` | Server ceiling clamping client `maxTokens` (`64–4096`) |
| `AI_MAX_INPUT_BYTES` | `16384` | Max combined UTF-8 input bytes (`512–65536`) |
| `AI_MAX_RETRIES` | `2` | Bounded retries for transient `429`/`5xx`/timeout errors (`0–3`) |

## 4. Retry & Expenditure Safeguards

- **No silent fallback:** Requesting an unconfigured or disabled provider fails with `PROVIDER_NOT_FOUND` or `LIVE_AI_DISABLED` rather than silently routing to another paid vendor.
- **Bounded retries:** Only `rate_limit`, `unavailable`, and `timeout` errors are retried (up to `AI_MAX_RETRIES`, honoring `Retry-After` up to 10s). Authentication failures (`401`/`403`), invalid schemas, and cancellations are never retried.
- **Token reporting:** When providers return token counts, MedForge forwards `usage` (`inputTokens`, `outputTokens`, `totalTokens`) without fabricating dollar cost estimates.
