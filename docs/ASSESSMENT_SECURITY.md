# Assessment Security & Privacy Controls

Sprint 3 introduces server-side handling of MCQ answer keys, SEQ/OSCE marking rubrics, and learner/examiner attempt state. The security model isolates secrets, answer keys, and grading authority at clear process boundaries.

## Threat Mitigations

### 1. Answer-Key Isolation (`LearnerVisible*` Projection + Server Store)
- Full `AssessmentItem` records remain inside [`InMemoryAssessmentAttemptStore`](../packages/assessment-server/src/attemptStore.ts) in `@medforge/assessment-server` and `@medforge/api`.
- Every learner-facing response passes through [`toLearnerVisibleItem`](../packages/assessment/src/attempts.ts) / `LearnerVisibleAssessmentItemSchema` (strict `.strict()` Zod objects excluding `correctOptionId`, `correctExplanation`, `distractorExplanations`, `expectedAnswerOutline`, `markingRubric`, and `examinerInstructions`).
- Pre-submission calls to `GET /api/v1/assessment/attempts/:id/results` fail with HTTP `400 ATTEMPT_NOT_SUBMITTED`.
- Post-submission explanation release honors `releaseExplanationsOnSubmit`.

### 2. Learner vs. Examiner Role Separation
- Creating an attempt mints distinct 192-bit random hex tokens (`randomBytes(24).toString('hex')`): `learnerAccessToken` and `examinerAccessToken` (stored exclusively as SHA-256 hashes and verified with `crypto.timingSafeEqual`).
- `POST /api/v1/assessment/attempts/:id/evaluate` strictly requires `X-Examiner-Token` (matching the attempt's `examinerAccessToken` or server `ASSESSMENT_EXAMINER_TOKEN`). Presenting a `learnerAccessToken` returns **`403 EXAMINER_AUTHORIZATION_REQUIRED`**.

### 3. Bounded State & DoS Controls
- `InMemoryAssessmentAttemptStore` enforces configurable `ASSESSMENT_MAX_ACTIVE_ATTEMPTS` (default `100`, rejecting overflow with `429 ATTEMPT_CAPACITY_EXCEEDED`), `ASSESSMENT_ATTEMPT_TTL_MS` (default `1800000` / 30 min automatic pruning), and `ASSESSMENT_MAX_ITEMS_PER_REQUEST` (default `50`).
- All JSON endpoints use streaming `readBoundedJsonBody`, per-identity + global `InMemoryRateLimiter`, and `liveConcurrencyLimiter`.

### 4. Privacy & Prompt-Injection Defense
- [`generateAssessmentWithOrchestrator`](../packages/assessment-server/src/aiGeneration.ts) runs `detectPotentialPatientIdentifiers` before dispatching prompts to any AI provider (`400 POTENTIAL_PHI_DETECTED`) and wraps source excerpts inside `<UNTRUSTED_SOURCE_DOCUMENT>` boundaries.
- Live AI output is never trusted verbatim: `AIOrchestrator` rejects malformed JSON (`INVALID_ASSESSMENT_PROPOSAL`), and `generateAssessmentWithOrchestrator` re-verifies every `EvidenceReference` span and `documentHash` before returning candidates.

### 5. Bundle & Runtime Enforcements
- [`@medforge/assessment-server`](../packages/assessment-server/package.json) blocks browser execution via `assertAssessmentServerRuntime` (`BROWSER_EXECUTION_FORBIDDEN`).
- Vite ([`vite.config.ts`](../apps/web/vite.config.ts)), CI ([`ci.yml`](../.github/workflows/ci.yml)), and [`boundaries.test.ts`](../packages/core/src/boundaries.test.ts) block `@medforge/assessment-server` from entering browser bundles.
