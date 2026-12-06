# Learner Data Security & Adaptive Integrity

> **Prototype Storage Notice:** `InMemoryAdaptiveLearnerStore` (`@medforge/adaptive-server`) is a bounded in-memory prototype store intended for local development and automated testing. Do not store real patient data (PHI) or real student personally identifiable information (PII) in prototype instances.

## 1. Threat Model & Trust Boundaries

The adaptive learning subsystem enforces five security invariants:

| Threat | Mitigation | Implementation |
| --- | --- | --- |
| **Forged mastery / exam scores from client** | Adaptive API rejects client-supplied mastery scores or raw exam results (`.strict()` body schemas). Assessment evidence can only be ingested by `attemptId`, resolved server-side via `attemptStore.getTrustedAttemptForLearner(attemptId, learnerToken)` and recomputed deterministically via `scoreAssessmentAttempt`. | `packages/adaptive-server/src/learnerStore.ts`, `packages/assessment-server/src/attemptStore.ts`, `apps/api/src/app.ts` |
| **Cross-learner state tampering / enumeration** | Creating a learner returns a single-issuance, 192-bit opaque `learnerAccessToken` (`randomBytes(24).toString('hex')`). Only the SHA-256 hash is stored server-side and compared via `timingSafeEqual`. Every read, update, ingestion, review, plan, export, import, and delete endpoint requires `X-Learner-Token`. | `packages/adaptive-server/src/learnerStore.ts` |
| **Privilege escalation via history import** | `POST /api/v1/adaptive/learners/:id/import` enforces `treatImportedAsPracticeOnly: true`, downgrading any imported `administered-assessment` evidence to `practice-assessment` weight and re-validating every event against Zod schemas. | `packages/adaptive/src/learningHistory.ts`, `packages/adaptive-server/src/learnerStore.ts` |
| **Answer-key leakage in reassessment** | `selectTargetedReassessmentItems` returns metadata-only `selectedItemSummaries` (`itemId`, `itemType`, `topicId`, `conceptIds`, `intendedDifficulty`, `contentOrigin`, `reviewStatus`, `priorExposureCount`). Protected answer keys, distractors, and scoring rubrics are never returned. | `packages/adaptive/src/reassessment.ts` |
| **Server package leakage into browser bundle** | `@medforge/adaptive-server` invokes `assertAdaptiveServerRuntime()` on load and is explicitly blocked in `apps/web/vite.config.ts`, `apps/web/src/security.test.ts`, `packages/core/src/boundaries.test.ts`, and `.github/workflows/ci.yml`. | `packages/adaptive-server/src/runtimeGuard.ts` |

## 2. Bounded Memory, TTL & Deletion Controls

To prevent unbounded memory growth in the in-memory store:

- `ADAPTIVE_MAX_ACTIVE_LEARNERS` (default `500`, configurable in `apps/api/src/config.ts`) caps concurrent learner records; expired records are pruned first, and requests fail closed with `429` if capacity is reached.
- `ADAPTIVE_MAX_EVENTS_PER_LEARNER` (default `1000`) bounds append-only event history per learner.
- `ADAPTIVE_LEARNER_TTL_MS` (default `86400000` / 24h) expires idle prototype records.
- `DELETE /api/v1/adaptive/learners/:id` allows an authenticated learner to immediately purge their in-memory profile, mastery state, review state, and learning history.

## 3. Privacy & Educational Use Boundaries

- Learner profiles use non-PII `displayLabel` handles and opaque `learnerId` identifiers.
- No analytics telemetry, third-party trackers, or external cloud databases are invoked.
- All API responses and state artifacts carry `clinicallyValidated: false` and explicit educational disclaimers.
