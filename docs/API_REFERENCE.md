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

Statelessly ingests UTF-8 Plain Text, Markdown, or base64-encoded text PDFs purely in memory under `ExtractionConcurrencyLimiter` (never writes files to disk, enforces `AI_MAX_KNOWLEDGE_BODY_BYTES` via streaming `readBoundedJsonBody`, `Content-Type: application/json`, and rate limits). Outside local development (`NODE_ENV === 'production'`), all `/api/v1/knowledge/*` endpoints require configured `AI_API_AUTH_TOKEN` Bearer auth or fail closed with `403 KNOWLEDGE_ENDPOINT_RESTRICTED`.

- **Optional field:** `repairPdfLineBreakHyphens` (`boolean`, defaults to `false` to preserve medical hyphens across line breaks).
- **Success (`200 OK`):** `{ "ingestion": IngestionResult, "knowledgeObject": KnowledgeObject, "validation": KnowledgeValidationResult }`.
- **Concurrency Saturated (`429 Too Many Requests`):** `EXTRACTION_CONCURRENCY_LIMIT_EXCEEDED` with `Retry-After: 1`.
- **Rejected / OCR (`422 Unprocessable Entity`):** `{ "ingestion": IngestionResult }` with structured code (`OCR_REQUIRED`, `PDF_ENCRYPTED`, `CORRUPT_PDF`, `INVALID_PDF_SIGNATURE`, `UNSUPPORTED_FILE_SIGNATURE`, `PDF_PAGE_LIMIT_EXCEEDED`, `EXTRACTION_CHAR_LIMIT_EXCEEDED`, `EXTRACTION_TIMEOUT`, `FILE_TOO_LARGE`).

## 6. `POST /api/v1/knowledge/retrieve`

Verifies internal source integrity upfront via `assertSourceIntegrity` (`400 SOURCE_INTEGRITY_ERROR` on tampered hashes, modified chunk text, or invalid page metadata), enforces server doc/chunk limits (`KNOWLEDGE_MAX_DOCUMENTS_PER_REQUEST`, `KNOWLEDGE_MAX_CHUNKS_PER_REQUEST`), and executes offline lexical BM25 retrieval (`retrieveChunks`), returning `RetrievalResult` (`200 OK`). Note: internal consistency verification checks that supplied objects match each other and does **not** authenticate third-party document origin.

## 7. `POST /api/v1/knowledge/validate`

Deterministically checks internal source integrity, validates candidate `knowledgeObject` schemas, concept/claim ID links, single/multi-page attribution, and verbatim excerpts, returning `KnowledgeValidationResult` (`200 OK`) with truthful `evidenceCoverage` and explicit error/warning findings.

## 8. `POST /api/v1/knowledge/enrich`

Dedicated knowledge enrichment endpoint routing through `enrichKnowledgeWithOrchestrator` (`AIOrchestrator` task `knowledge-extraction`):

- **Mock Mode (`providerId: 'mock'`, used exclusively by `@medforge/web` AI Lab):** Generates simulated proposals locally and verifies every excerpt span without network calls or credentials.
- **Live Mode (`providerId: 'anthropic' | 'gemini' | 'openai'`):** Requires `ENABLE_LIVE_AI=true`, `AI_API_AUTH_TOKEN` Bearer auth, `liveConcurrencyLimiter`, and strict `AIKnowledgeEnrichmentProposal` output from the provider (`502 INVALID_KNOWLEDGE_PROPOSAL` on malformed live responses with zero fallback to simulated content).
- **Integrity & Privacy:** Rejects inconsistent documents/chunks with `400 SOURCE_INTEGRITY_ERROR` and blocks potential PHI heuristics (`400 POTENTIAL_PHI_DETECTED`) prior to AI orchestration.

## 9. `POST /api/v1/assessment/validate`

Validates an `AssessmentItem` payload deterministically via `validateAssessmentItem` (`200 OK`), checking schema invariants, duplicate distractors, rubric mark sums, surface heuristics, and (when `documents`/`chunks` are provided) exact UTF-16 source excerpt offsets. Preserves `medicallyValidated: false` and `clinicallyValidated: false`.

## 10. `POST /api/v1/assessment/blueprint`

Takes `{ blueprint, items, seed?, maxSearchSteps? }`, enforces `ASSESSMENT_MAX_ITEMS_PER_REQUEST`, and executes `assembleAssessmentFromBlueprint` (`200 OK`). Returns `{ satisfied, status, searchBudgetExhausted, blueprintId, selectedItems, totalMarks, estimatedMinutes, unmetConstraints, resolutionNotes }` — rejecting conflicting duplicate item IDs (`status: 'invalid-input'`) and distinguishing `impossible` from `search-budget-exhausted` without silently substituting unrelated items.

## 11. `POST /api/v1/assessment/generate`

Routes `{ mode?, title?, document, chunks, knowledgeObjects?, request, maxTokens? }` through `generateAssessmentWithOrchestrator`:

- **Administered Mode (`mode: 'administered'`, default):** Stores complete generated items strictly server-side inside `InMemoryAssessmentDraftStore` (`ASSESSMENT_MAX_ACTIVE_DRAFTS`, `ASSESSMENT_DRAFT_TTL_MS`) and returns `{ status, code, message, mode: 'administered', answerKeysRetainedServerSide: true, draftId, draftAccessToken, expiresAt, learnerPreviewItems, validations, warnings, ... }` with **zero** answer keys, explanations, rubrics, or OSCE checklists transmitted to the browser.
- **Authoring / Self-Study Mode (`mode: 'authoring'`):** Returns complete draft items alongside an explicit `securityDisclosure` stating that authoring mode exposes answer keys and is not a secure examination workflow.
- **Task Allowlist & Live Gating:** Checks `AI_ALLOWED_TASKS` for `assessment-{mcq,seq,osce}-generation`; non-`mock` `providerId` requires `ENABLE_LIVE_AI=true`, `AI_API_AUTH_TOKEN` Bearer auth, and `liveConcurrencyLimiter`.
- **Integrity, PHI & Strict Schemas:** Rejects tampered sources (`400 SOURCE_INTEGRITY_ERROR`), potential PHI (`400 POTENTIAL_PHI_DETECTED`), and malformed live model responses (`502 INVALID_ASSESSMENT_PROPOSAL` with zero mock fallback).

## 12. Server-Held Drafts (`POST /api/v1/assessment/drafts`, `POST /api/v1/assessment/drafts/:id/authorizations`)

- **`POST /api/v1/assessment/drafts` (`201 Created`):** Privileged administration endpoint. Fails closed with `403 AUTHOR_AUTHORIZATION_NOT_CONFIGURED` when `ASSESSMENT_AUTHOR_TOKEN` is unset, and requires `X-Author-Token` (`403 AUTHOR_AUTHORIZATION_REQUIRED`). Accepts `{ title?, items, policy?, permittedWorkflow? }` (`permittedWorkflow` defaults to `'administered'`), validates and deep-clones items and immutable `AssessmentAdministrationPolicy` into `InMemoryAssessmentDraftStore`, and returns `{ draftId, permittedWorkflow, draftAccessToken, policy, expiresAt, learnerPreviewItems }` with zero answer keys, rubrics, or examiner scripts.
- **`POST /api/v1/assessment/drafts/:id/authorizations` (`201 Created`):** Privileged endpoint requiring `ASSESSMENT_AUTHOR_TOKEN` via `X-Author-Token` (`403 AUTHOR_AUTHORIZATION_NOT_CONFIGURED` when unset). Prunes expired tokens, enforces bounded authorizations per draft (`429 DRAFT_AUTHORIZATION_LIMIT_EXCEEDED`), and issues an additional workflow-bound learner `draftAccessToken`.

## 13. Server-Administered Attempts (`/api/v1/assessment/attempts*`)

Maintains full `AssessmentItem` keys inside `InMemoryAssessmentAttemptStore` under `ASSESSMENT_MAX_ACTIVE_ATTEMPTS` (`429 ATTEMPT_CAPACITY_EXCEEDED`) and `ASSESSMENT_ATTEMPT_TTL_MS`:

- **`POST /api/v1/assessment/attempts` (`201 Created`):** In `administered` mode (default), requires `{ mode: 'administered', draftId }` plus learner header `X-Draft-Token` bound to `permittedWorkflow: 'administered'`, rejects client-supplied `items` and learner-supplied policy overrides, atomically consumes single-use learner authorizations only on successful creation (`409 DRAFT_AUTHORIZATION_ALREADY_USED` on replay, `401 DRAFT_AUTHORIZATION_EXPIRED` on expiry, `403 DRAFT_WORKFLOW_MISMATCH` on cross-mode tokens), and returns `{ attemptId, draftId, mode, snapshot, learnerAccessToken, expiresAt }` (never disclosing an examiner token). Explicit `mode: 'practice'` allows unrestricted repetition using separate practice items or `permittedWorkflow: 'practice'` drafts, and strictly rejects `administered` draft tokens server-side with `403 DRAFT_WORKFLOW_MISMATCH`.
- **`POST /api/v1/assessment/attempts/:id/submit` (`200 OK`):** Authenticated with `X-Attempt-Token` (or Bearer fallback). Records `AssessmentResponse[]`, auto-grades MCQs, leaves SEQ/OSCE items `pending-manual-grading`, and projects results via `projectAttemptResults` honoring `releaseCorrectnessOnSubmit` and `releaseExplanationsOnSubmit`.
- **`POST /api/v1/assessment/attempts/:id/evaluate` (`200 OK`):** Authenticated strictly with `X-Examiner-Token` matching server-configured `ASSESSMENT_EXAMINER_TOKEN`. Fails closed with `403 EXAMINER_AUTHORIZATION_NOT_CONFIGURED` when unset and rejects learner/invalid tokens with `403 EXAMINER_AUTHORIZATION_REQUIRED`. Rejects duplicate `itemId` entries in one request and requires `revision: { reason }` to overwrite existing evaluations.
- **`GET /api/v1/assessment/attempts/:id/results` (`200 OK`):** Learner view requires `X-Attempt-Token` and rejects pre-submission/cancelled reads with `400 ATTEMPT_NOT_SUBMITTED`. Examiner view (`?view=examiner`) strictly requires `X-Examiner-Token` (`403 EXAMINER_AUTHORIZATION_NOT_CONFIGURED` when unset; `403 EXAMINER_AUTHORIZATION_REQUIRED` on learner/wrong token).

## 14. Adaptive Learning & Learner Intelligence (`/api/v1/adaptive/learners*`)

Maintains authenticated, bounded in-memory learner profiles, mastery states, SM-2 review schedules, and append-only learning histories inside `InMemoryAdaptiveLearnerStore` (`ADAPTIVE_MAX_ACTIVE_LEARNERS`, `ADAPTIVE_MAX_EVENTS_PER_LEARNER`, `ADAPTIVE_LEARNER_TTL_MS`):

- **`POST /api/v1/adaptive/learners` (`201 Created`):** Initializes a learner profile (`displayLabel`, `trainingStage`, `targetSpecialties`, `preferences`, `initialTopics`; `.strict()` — rejects client `policy` overrides with `400 INVALID_LEARNER_REQUEST`). Returns `{ learnerId, learnerAccessToken, state, snapshot, expiresAt }`. The 192-bit `learnerAccessToken` is returned once; only its SHA-256 hash is stored server-side.
- **`GET /api/v1/adaptive/learners/:id/state` (`200 OK`):** Authenticated with `X-Learner-Token` (`401 LEARNER_UNAUTHORIZED`). Returns `{ state, snapshot }`.
- **`POST /api/v1/adaptive/learners/:id/events` (`200 OK`):** Authenticated with `X-Learner-Token`. Records passive non-assessment study events (`study-session-completed`, `material-viewed`, `learning-objective-introduced`) with `demonstratesAssessmentPerformance: false` (never increasing mastery).
- **`POST /api/v1/adaptive/learners/:id/assessment-evidence` (`200 OK`):** Authenticated with `X-Learner-Token` and `X-Attempt-Token`. Accepts `{ attemptId }` strictly (`.strict()`). Enforces exclusive learner-to-attempt ownership binding (`409 ATTEMPT_OWNERSHIP_CONFLICT` on cross-learner reuse), resolves the attempt server-side, recomputes scores via `scoreAssessmentAttempt`, excludes unanswered & pending manual items, enforces monotonic revision ordering, and returns `{ state, snapshot, acceptedEvidenceIds, supersededEvidenceIds, skippedDuplicateIds, skippedStaleRevisionIds, unansweredItemIds, pendingManualItemIds, masteryUpdates }`.
- **`POST /api/v1/adaptive/learners/:id/reviews` (`200 OK`):** Authenticated with `X-Learner-Token`. Accepts `outcomeOrigin: 'self-reported-recall'` only (`400 FABRICATED_REVIEW_PROVENANCE` otherwise), rejects future-dated reviews and cross-card duplicate event IDs, validates `card.id` consistency, and returns `{ state, schedule }`.
- **`GET /api/v1/adaptive/learners/:id/recommendations` (`200 OK`):** Authenticated with `X-Learner-Token`. Returns `{ recommendations, gaps, priorities, reviewSchedule }`.
- **`POST /api/v1/adaptive/learners/:id/study-plan` (`200 OK`):** Authenticated with `X-Learner-Token`. Validates windows/postings/locked sessions, returns `{ plan }` including `feasible`, `feasibilityIssues`, `unscheduledTasks`, and `unfinishedTaskPortions`.
- **`GET /api/v1/adaptive/learners/:id/history` (`200 OK`):** Authenticated with `X-Learner-Token`. Exports complete `LearningHistory` including `profileSnapshot`, `initialTopics`, `reviewCards`, `reviewEvents`, `pendingManualEvaluationKeys`, and `unansweredItemKeys`.
- **`POST /api/v1/adaptive/learners/:id/import` (`200 OK`):** Authenticated with `X-Learner-Token`. Runs bounded untrusted practice import (`importUntrustedPracticeHistory`), quarantining imported evidence in `importedPracticeEvidenceRecords` without authoritative mastery promotion.
- **`DELETE /api/v1/adaptive/learners/:id` (`200 OK`):** Authenticated with `X-Learner-Token`. Deletes the learner record and tombstones its attempt ownership bindings until TTL expiry.
