# ADR 0005: Explainable Deterministic Adaptive Learning Engine

- **Status:** Accepted (Sprint 4 — `feat/adaptive-learning-engine`)
- **Date:** 2026-12-06
- **Deciders:** MedForge Architecture & Engineering

## Context

After building the AI provider orchestration layer (Sprint 1), source-grounded medical knowledge engine (Sprint 2), and source-grounded assessment engine with server-side answer-key isolation (Sprint 3), MedForge needs an adaptive learning engine that answers five daily learner questions:

1. What do I already know — and how confident is the system?
2. What foundational prerequisites do I need before tackling advanced topics?
3. What is due for spaced repetition review today?
4. What should I study next given my available time and clinical postings?
5. How can I verify whether remediation actually closed my knowledge gap?

A common pitfall in EdTech prototypes is reaching immediately for opaque black-box ML/LLM recommenders or uncalibrated psychometric claims ("AI-verified 94% board readiness"). In medical education, uncalibrated black-box recommendations erode learner trust, cannot be audited by educators, fail cold-start beginners, and risk overstating clinical competence.

## Decision

We split Sprint 4 into two packages with a strict client/server trust boundary:

1. **`@medforge/adaptive` (pure, deterministic, offline):**
   - Uses a closed-form weighted **Beta-Bernoulli** model ($\text{Beta}(1, 1)$ prior) for topic/concept mastery estimation, reporting explicit epistemic uncertainty ($\sigma$), evidence sufficiency (`none`/`insufficient`/`emerging`/`sufficient`), `null` mastery for unassessed topics, repeated-item decay/capping, and non-clinical status labels.
   - Uses a validated **Directed Acyclic Graph (DAG)** with cycle detection and deterministic topological sorting for foundation-first prerequisite pathways and explicit learner overrides.
   - Uses a bounded, idempotent **SM-2-inspired** spaced repetition scheduler with strict separation between self-rated review and assessed retrieval.
   - Uses a **6-component bounded priority scorer** (`knowledgeGap`, `prerequisiteImportance`, `examUrgency`, `overdueReview`, `learnerImportance`, `evidenceNeed`) with deterministic tie-breaking.
   - Extends `@medforge/core`'s `calculateAvailableStudyTime` for realistic, break-respecting daily study planning with explicit `unscheduledTasks` and `tradeOffExplanations`.
   - Provides deterministic append-only learning history export/replay and a 12-case synthetic offline benchmark suite.
2. **`@medforge/adaptive-server` (server-only):**
   - Enforces `assertAdaptiveServerRuntime()` and is blocked from browser bundles via Vite alias/plugin guards and CI bundle scans.
   - Authenticates learner state access via SHA-256 hashed 192-bit `learnerAccessToken` (`timingSafeEqual`).
   - Resolves assessment evidence strictly server-side from `@medforge/assessment-server` (`getTrustedAttemptForLearner`) and recomputes scores via `scoreAssessmentAttempt`, preventing forged client mastery updates.
   - Downgrades imported histories to `practice` origin by default (`treatImportedAsPracticeOnly: true`).

## Consequences

### Positive
- 100% deterministic, reproducible, offline-testable, and zero-cost (no AI calls required).
- Every mastery estimate, prerequisite gate, priority rank, and scheduled session is fully explainable and auditable.
- Honest cold-start behavior for complete beginners (`masteryScore: null`, high uncertainty).
- Clean upgrade path to calibrated IRT/FSRS models in future sprints once educator-validated cohort data exists.

### Trade-offs & Limitations
- Heuristic weights and SM-2 intervals are uncalibrated and must remain labeled `clinicallyValidated: false`.
- In-memory learner storage (`InMemoryAdaptiveLearnerStore`) is ephemeral across server restarts and bounded for prototype safety; persistent encrypted storage is deferred to a later production-hardening sprint.
