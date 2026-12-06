# Learner Data Security & Adaptive Integrity

> **Prototype Storage Notice:** `InMemoryAdaptiveLearnerStore` (`@medforge/adaptive-server`) is a bounded in-memory prototype store intended for local development and automated testing. Do not store real patient data (PHI) or real student personally identifiable information (PII) in prototype instances.

## 1. Threat Model & Trust Boundaries

The adaptive learning subsystem enforces five security invariants:

| Threat | Mitigation | Implementation |
| --- | --- | --- |
| **Forged mastery / exam scores from client** | Adaptive API rejects client-supplied mastery scores or raw exam results (`.strict()` body schemas). Assessment evidence can only be ingested by `attemptId`, resolved server-side via `attemptStore.getTrustedAttemptForLearner(attemptId, learnerToken)` and recomputed deterministically via `scoreAssessmentAttempt`. | `packages/adaptive-server/src/learnerStore.ts`, `packages/assessment-server/src/attemptStore.ts`, `apps/api/src/app.ts` |
| **Cross-learner assessment attempt reuse** | `InMemoryAdaptiveLearnerStore` enforces exclusive atomic attempt-to-learner ownership bindings (`attemptBindings`, bounded by `maxAttemptBindings` with TTL pruning) plus pre-bound `ownerLearnerId` checks. Reusing a bound attempt on another learner fails with `409 ATTEMPT_OWNERSHIP_CONFLICT`. Deleting a learner tombstones its bindings until TTL expiry. Reassignment fails closed unless server-configured `adminAuthToken` is verified. | `packages/adaptive-server/src/learnerStore.ts`, `packages/assessment-server/src/attemptStore.ts` |
| **Authoritative policy tampering** | `InMemoryAdaptiveLearnerStore` enforces server-controlled `authoritativePolicy`. Ordinary learner creation requests (`POST /api/v1/adaptive/learners`, `.strict()`) cannot supply custom `policy` overrides (`400 INVALID_LEARNER_REQUEST` / `POLICY_OVERRIDE_FORBIDDEN`). | `packages/adaptive-server/src/learnerStore.ts`, `apps/api/src/app.ts` |
| **Privilege escalation & DoS via history import** | Untrusted practice import (`importUntrustedPracticeHistory`) is separated from trusted replay (`replayLearningHistory`), enforces independent bounds across `events`, `evidenceRecords`, `reviewCards`, `reviewEvents`, and `masteryUpdates`, rejects inconsistent marks/scores, and quarantines imported evidence in `importedPracticeEvidenceRecords` (`isImportedUnverified: true`) so it never promotes to authoritative mastery. | `packages/adaptive/src/learningHistory.ts`, `packages/adaptive-server/src/learnerStore.ts` |
| **Fabricated or future-dated review events** | Ordinary learner review requests (`POST /api/v1/adaptive/learners/:id/reviews`) accept `outcomeOrigin: 'self-reported-recall'` only (`400 FABRICATED_REVIEW_PROVENANCE` otherwise), reject future-dated timestamps beyond clock skew, enforce cross-card global `eventId` uniqueness, validate `card.id` consistency, and commit review state + learning event atomically. | `packages/adaptive/src/spacedRepetition.ts`, `packages/adaptive-server/src/learnerStore.ts` |
| **Answer-key leakage in reassessment** | `selectTargetedReassessmentItems` validates candidates, rejects conflicting duplicate IDs, and returns metadata-only `selectedItemSummaries` (with `itemContentVersion`). Protected answer keys, distractors, and rubrics are never returned. | `packages/adaptive/src/reassessment.ts` |
| **Server package leakage into browser bundle** | `@medforge/adaptive-server` invokes `assertAdaptiveServerRuntime()` on load and is explicitly blocked in `apps/web/vite.config.ts`, `apps/web/src/security.test.ts`, `packages/core/src/boundaries.test.ts`, and `.github/workflows/ci.yml`. | `packages/adaptive-server/src/runtimeGuard.ts` |

## 2. Bounded Memory, TTL & Deletion Controls

To prevent unbounded memory growth in the in-memory store:

- `ADAPTIVE_MAX_ACTIVE_LEARNERS` (default `500`, configurable in `apps/api/src/config.ts`) caps concurrent learner records; expired records are pruned first, and requests fail closed with `429` if capacity is reached.
- `ADAPTIVE_MAX_EVENTS_PER_LEARNER` (default `1000`) and cumulative `LearnerStateCapacityBounds` (`assertLearnerStateWithinCapacity`) independently bound learning events, authoritative evidence, quarantined imported evidence, review cards, review events, mastery updates, and pending manual evaluations across **all** mutation and repeated-import paths; any failure rejects atomically without mutating prior learner state.
- `ADAPTIVE_LEARNER_TTL_MS` (default `86400000` / 24h) expires idle prototype records. Assessment-to-learner ownership bindings (`attemptBindings`) honor `Math.max(learnerExpiresAt, now + ttlMs, attemptExpiresAtMs)` so bindings remain active throughout the corresponding assessment attempt lifetime (and remain tombstoned on learner deletion until expiry).
- `DELETE /api/v1/adaptive/learners/:id` allows an authenticated learner to immediately purge their in-memory profile, mastery state, review state, and learning history while tombstoning their attempt bindings until expiry.

## 3. Privacy & Educational Use Boundaries

- Learner profiles use non-PII `displayLabel` handles and opaque `learnerId` identifiers.
- No analytics telemetry, third-party trackers, or external cloud databases are invoked.
- All API responses and state artifacts carry `clinicallyValidated: false` and explicit educational disclaimers.
