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

- **Content-Type Enforcement:** Rejects missing or non-JSON `Content-Type` headers with `415 UNSUPPORTED_MEDIA_TYPE`.
- **Streaming Body Size Limit:** Validates `Content-Length` integers (`400 INVALID_CONTENT_LENGTH` if malformed), immediately rejects declared lengths above `AI_MAX_REQUEST_BODY_BYTES` (`413`), and reads streams with a bounded `ReadableStream` reader that cancels chunked or misleadingly labeled oversized streams before buffering in memory (`413 PAYLOAD_TOO_LARGE`).
- **Strict Input Schema & Field Hygiene:** Validates `AIProviderRequestSchema` (`topicIds` constrained to lowercase kebab-case `TopicIdSchema`, max 64 chars, max 20 items).
- **Task Allowlist:** Rejects tasks outside `AI_ALLOWED_TASKS` with `403 TASK_NOT_ALLOWED`.
- **PHI Heuristic Guard:** Scans all externally transmitted user-controlled fields (`prompt`, `contextText`, and `topicIds`) via `detectPotentialPatientIdentifiers` (`400 POTENTIAL_PHI_DETECTED`). Heuristic scanning does **not** guarantee de-identification or HIPAA/GDPR compliance.
- **Live Execution Auth:** Any non-`mock` `providerId` requires `ENABLE_LIVE_AI=true` (`403 LIVE_AI_DISABLED`), server-configured `AI_API_AUTH_TOKEN` (`403 LIVE_AUTH_NOT_CONFIGURED`), and a matching `Authorization: Bearer <token>` header verified with constant-time comparison (`401 UNAUTHORIZED`).
- **Rate Limiting & Concurrency:** Authenticated rate-limit buckets are derived only **after** Bearer authentication succeeds using canonicalized token digests; unauthenticated/mock requests share one `'anonymous-local'` bucket regardless of spoofed `Authorization` or forwarding headers (`X-Forwarded-For`, `Forwarded`, `X-Real-IP`). A bounded `InMemoryRateLimiter` (default max `256` buckets with periodic pruning + fail-closed capacity ceiling) enforces both per-identity and global (`AI_GLOBAL_RATE_LIMIT_MAX_REQUESTS`) ceilings (`429 RATE_LIMIT_EXCEEDED`). `ConcurrencyLimiter` (`429 CONCURRENCY_LIMIT_EXCEEDED`) holds live slots until upstream promises actually settle, including when a non-cooperative provider ignores `AbortSignal` after a timeout (`504`). Note: in-memory limits are for single-instance development only, not distributed production clusters.
- **No Upstream Timeout Auto-Retry:** `AI_MAX_RETRIES` defaults to `0` (`maxAttemptsPerRequest: 1`). Even when retries are enabled (`1..3`), `AIOrchestrator` disables implicit vendor SDK retries and never automatically retries `408`/`504`/local timeouts or backoff delays exceeding the total deadline (`AI_REQUEST_TIMEOUT_MS`).

### Request Body (`AIProviderRequest`)

```json
{
  "requestId": "mentor-req-1",
  "providerId": "mock",
  "task": "mentor-guidance",
  "prompt": "Outline acute cholecystitis management priorities for surgical rounds.",
  "topicIds": ["topic-surgery-cholecystitis"],
  "maxTokens": 512
}
```

### Success Response (`200 OK`, `AIProviderResponse`)

Returns validated JSON including `executionMode` (`"mock"` | `"live"`), `simulated`, `structuredContent` (`summary`, `keyPoints`, `studyQuestions`, `cautions`), `usage` (optional token counts), `durationMs`, `validationStatus`, `provenance` (`medicallyReviewed: false`, `clinicallyValidated: false`), `sourceReferences`, and `metadata`.

### Error Responses

All errors return `{ "error": StructuredError }` (`400`, `401`, `403`, `408`, `413`, `415`, `429`, `500`, `502`, `503`, `504`) with sanitized messages and zero raw SDK errors or secrets.

## 5. `POST /api/v1/knowledge/ingest`

Statelessly ingests UTF-8 Plain Text, Markdown, or base64-encoded text PDFs purely in memory (never writes files to disk, never stores multi-tenant documents, enforces `AI_MAX_KNOWLEDGE_BODY_BYTES` via streaming `readBoundedJsonBody`, `Content-Type: application/json`, and rate limits).

- **Success (`200 OK`):** `{ "ingestion": IngestionResult, "knowledgeObject": KnowledgeObject, "validation": KnowledgeValidationResult }`.
- **Rejected / OCR (`422 Unprocessable Entity`):** `{ "ingestion": IngestionResult }` with structured code (`OCR_REQUIRED`, `PDF_ENCRYPTED`, `CORRUPT_PDF`, `INVALID_PDF_SIGNATURE`, `UNSUPPORTED_FILE_SIGNATURE`, `PDF_PAGE_LIMIT_EXCEEDED`, `EXTRACTION_CHAR_LIMIT_EXCEEDED`, `EXTRACTION_TIMEOUT`, `FILE_TOO_LARGE`).

## 6. `POST /api/v1/knowledge/retrieve`

Executes deterministic offline lexical BM25 retrieval (`retrieveChunks`) across supplied validated `documents` (`max 50`) and `chunks` (`max 500`), returning `RetrievalResult` (`200 OK`).

## 7. `POST /api/v1/knowledge/validate`

Deterministically validates a candidate `knowledgeObject` against supplied `documents` (`max 50`) and `chunks` (`max 500`), returning `KnowledgeValidationResult` (`200 OK`) with explicit findings for any fabricated document ID, chunk mismatch, or altered excerpt.
