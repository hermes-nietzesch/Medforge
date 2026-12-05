# Backend API Reference (`@medforge/api`)

All endpoints enforce restricted CORS (`CORS_ALLOWED_ORIGINS`, disallowing `*`), strict Zod validation, and `StructuredError` JSON error envelopes. **CORS is a browser origin policy only and is never treated as authentication.**

## 1. `GET /health`

Returns liveness and prototype mode metadata (`200 OK`).

```json
{
  "status": "ok",
  "service": "@medforge/api",
  "version": "0.3.0-dev",
  "mode": "prototype",
  "timestamp": "2026-12-05T21:30:00.000Z"
}
```

## 2. `GET /api/v1/capabilities`

Returns framework component status, allowed tasks, active limits, and educational/non-clinical metadata (`200 OK`).

## 3. `GET /api/v1/providers`

Returns non-sensitive provider availability metadata (`mock`, `anthropic`, `gemini`, `openai`) including `configured`, `enabled`, `mode`, `model`, and `supportedTasks`. Never returns API keys or raw environment variables.

## 4. `POST /api/v1/ai/execute`

Executes an educational AI task through `AIOrchestrator`.

### Security & Abuse Controls

- **Body Size Limit:** Rejects payloads over `AI_MAX_REQUEST_BODY_BYTES` with `413 PAYLOAD_TOO_LARGE`.
- **Task Allowlist:** Rejects tasks outside `AI_ALLOWED_TASKS` with `403 TASK_NOT_ALLOWED`.
- **PHI Heuristic Guard:** Rejects obvious patient identifiers (`detectPotentialPatientIdentifiers`) with `400 POTENTIAL_PHI_DETECTED`.
- **Live Execution Auth:** Any non-`mock` `providerId` requires `ENABLE_LIVE_AI=true` (`403 LIVE_AI_DISABLED`), server-configured `AI_API_AUTH_TOKEN` (`403 LIVE_AUTH_NOT_CONFIGURED`), and a matching `Authorization: Bearer <token>` header (`401 UNAUTHORIZED`).
- **Rate Limiting & Concurrency:** Single-instance `InMemoryRateLimiter` (`429 RATE_LIMIT_EXCEEDED` with `Retry-After`, ignoring spoofed `X-Forwarded-For` headers) and `ConcurrencyLimiter` (`429 CONCURRENCY_LIMIT_EXCEEDED`). Note: in-memory limits are for single-instance development only, not distributed production clusters.

### Request Body (`AIProviderRequest`)

```json
{
  "requestId": "mentor-req-1",
  "providerId": "mock",
  "task": "mentor-guidance",
  "prompt": "Outline acute cholecystitis management priorities for surgical rounds.",
  "topicIds": [],
  "maxTokens": 512
}
```

### Success Response (`200 OK`, `AIProviderResponse`)

Returns validated JSON including `executionMode` (`"mock"` | `"live"`), `simulated`, `structuredContent` (`summary`, `keyPoints`, `studyQuestions`, `cautions`), `usage` (optional token counts), `durationMs`, `validationStatus`, `provenance`, `sourceReferences`, and `metadata`.

### Error Responses

All errors return `{ "error": StructuredError }` (`400`, `401`, `403`, `408`, `413`, `429`, `500`, `502`, `503`, `504`) with sanitized messages and zero raw SDK errors or secrets.
