# Assessment Security & Privacy Controls

Sprint 3 introduces server-side handling of MCQ answer keys, SEQ/OSCE marking rubrics, server-held assessment drafts, and role-separated learner/examiner attempt state. The security model isolates secrets, answer keys, and grading authority at clear process boundaries while remaining honest about single-process prototype limits (not high-stakes exam proctoring or multi-tenant production security).

## Threat Mitigations

### 1. End-to-End Answer-Key Isolation (`InMemoryAssessmentDraftStore` + `LearnerVisible*` Projection)
- **Administered Mode (Default):** `POST /api/v1/assessment/generate` defaults to `mode: "administered"`. Complete `AssessmentItem` records (answer keys, rationales, distractor explanations, SEQ rubrics, OSCE checklists, and examiner instructions) are stored strictly server-side inside [`InMemoryAssessmentDraftStore`](../packages/assessment-server/src/draftStore.ts). The response returns only an opaque `draftId`, an ownership `draftAccessToken`, and stripped `learnerPreviewItems`.
- **Server-Side Draft Administration:** `POST /api/v1/assessment/attempts` in `administered` mode requires `{ mode: "administered", draftId }` plus header `X-Draft-Token` (or configured `X-Author-Token`), and rejects client-supplied item payloads.
- **Explicit Authoring / Self-Study Mode:** `mode: "authoring"` returns complete draft items for educator inspection accompanied by an explicit `securityDisclosure` stating that authoring mode is not a secure examination workflow.
- **Strict Learner Projections:** Every learner-facing snapshot passes through [`toLearnerVisibleItem`](../packages/assessment/src/attempts.ts) / `LearnerVisibleAssessmentItemSchema` (strict `.strict()` Zod objects excluding `correctOptionId`, `correctExplanation`, `distractorExplanations`, `expectedAnswerOutline`, `markingRubric`, `examinerInstructions`, and administered-mode OSCE `checklistPreview`).
- **Centralized Result Release Policy:** [`projectAttemptResults`](../packages/assessment/src/feedback.ts) enforces pre-submission/cancelled denial for learners (`400 ATTEMPT_NOT_SUBMITTED`), separates `releaseCorrectnessOnSubmit` from `releaseExplanationsOnSubmit`, and strips internal `examinerNote`, `examinerInstructions`, and hidden rubric details from learner views.

### 2. Genuine Role Separation (Learner vs. Author vs. Examiner)
- **No Examiner Credential Disclosure to Learners:** `POST /api/v1/assessment/attempts` returns only `learnerAccessToken` and NEVER mints or discloses an examiner token in the attempt-creation response.
- **Fail-Closed Examiner Authorization:** `POST /api/v1/assessment/attempts/:id/evaluate` and `GET /api/v1/assessment/attempts/:id/results?view=examiner` strictly require server-configured `ASSESSMENT_EXAMINER_TOKEN` sent via `X-Examiner-Token` (verified via SHA-256 hash + `crypto.timingSafeEqual`). When `ASSESSMENT_EXAMINER_TOKEN` is unset, examiner endpoints fail closed with **`403 EXAMINER_AUTHORIZATION_NOT_CONFIGURED`**. Presenting a `learnerAccessToken` or invalid token returns **`403 EXAMINER_AUTHORIZATION_REQUIRED`**.
- **Author Role:** Optional `ASSESSMENT_AUTHOR_TOKEN` (`X-Author-Token`) separates server-side draft creation/resolution from learner sessions.

### 3. Bounded State & DoS Controls
- `InMemoryAssessmentDraftStore` enforces `ASSESSMENT_MAX_ACTIVE_DRAFTS` (default `100`, rejecting overflow with `429 DRAFT_CAPACITY_EXCEEDED`) and `ASSESSMENT_DRAFT_TTL_MS` (default `1800000` / 30 min automatic pruning), cloning items on write and read to prevent external mutation.
- `InMemoryAssessmentAttemptStore` enforces `ASSESSMENT_MAX_ACTIVE_ATTEMPTS` (default `100`, rejecting overflow with `429 ATTEMPT_CAPACITY_EXCEEDED`), `ASSESSMENT_ATTEMPT_TTL_MS` (default `1800000`), and `ASSESSMENT_MAX_ITEMS_PER_REQUEST` (default `50`).
- All JSON endpoints use streaming `readBoundedJsonBody`, per-identity + global `InMemoryRateLimiter`, and `liveConcurrencyLimiter`.

### 4. Privacy & Prompt-Injection Defense
- [`generateAssessmentWithOrchestrator`](../packages/assessment-server/src/aiGeneration.ts) runs `detectPotentialPatientIdentifiers` before dispatching prompts to any AI provider (`400 POTENTIAL_PHI_DETECTED`) and wraps source excerpts inside `<UNTRUSTED_SOURCE_DOCUMENT>` boundaries.
- Live AI output is never trusted verbatim: `AIOrchestrator` rejects malformed JSON (`INVALID_ASSESSMENT_PROPOSAL`), and `generateAssessmentWithOrchestrator` re-verifies every `EvidenceReference` span and `documentHash` before returning candidates.

### 5. Bundle & Runtime Enforcements
- [`@medforge/assessment-server`](../packages/assessment-server/package.json) blocks browser execution via `assertAssessmentServerRuntime` (`BROWSER_EXECUTION_FORBIDDEN`).
- Vite ([`vite.config.ts`](../apps/web/vite.config.ts)), CI ([`ci.yml`](../.github/workflows/ci.yml)), and [`boundaries.test.ts`](../packages/core/src/boundaries.test.ts) block `@medforge/assessment-server` from entering browser bundles.

## Prototype Boundaries & Non-Claims
- In-memory stores are ephemeral single-process prototype stores; they are **not** durable multi-tenant exam databases, proctored high-stakes examination infrastructure, or clinically validated medical software.
