# MedForge Adaptive Learning & Learner Intelligence Engine

> **Educational Prototype Disclaimer:** MedForge's adaptive learning engine is an explainable, deterministic educational study-planning prototype (`clinicallyValidated: false`, `educationalUseOnly: true`). Its mastery estimates, priority scores, review intervals, and study plans are **heuristic educational aids** — they are **not** psychometrically calibrated, **not** validated measures of clinical competency or exam readiness, and **not** clinical decision support tools.

## 1. Purpose & Architecture

Sprint 4 introduces two strictly separated workspace packages that turn verified Sprint 2 source-grounded knowledge and Sprint 3 assessment evidence into explainable, deterministic study recommendations and time-bounded study schedules:

- **`@medforge/adaptive` (`packages/adaptive`)** — Pure, deterministic, offline TypeScript engine (zero network calls, zero AI provider calls, zero Node-only filesystem or server dependencies). Safe for CLI scripts, unit tests, deterministic simulations, and read-only client inspection.
- **`@medforge/adaptive-server` (`packages/adaptive-server`)** — Server-only learner state store (`InMemoryAdaptiveLearnerStore`) with explicit runtime boundary enforcement (`assertAdaptiveServerRuntime()`), opaque SHA-256 hashed `learnerAccessToken` authentication (`timingSafeEqual`), server-side assessment attempt resolution via `@medforge/assessment-server`, bounded capacity/TTL/deletion controls, and practice-only history import safeguards.

```
Sprint 2 (@medforge/knowledge)  ──┐
Sprint 3 (@medforge/assessment) ──┼──▶ @medforge/adaptive (pure deterministic engine)
Learner Preferences & Schedule  ──┘         │
                                            ├── Mastery Estimation (Beta-Bernoulli + σ uncertainty)
                                            ├── Prerequisite Graph (DAG + cycle check + topological sort)
                                            ├── Knowledge Gap Detection (8 structured categories)
                                            ├── Spaced Repetition (bounded SM-2 with origin separation)
                                            ├── Learning Prioritization (6 bounded weighted components)
                                            ├── Explainable Recommendations (11 action types)
                                            ├── Study Schedule Generator (extends @medforge/core)
                                            ├── Targeted Reassessment Selection (metadata-only, no keys)
                                            └── Learning History Export & Deterministic Replay
                                            │
                                            ▼
                         @medforge/adaptive-server (server-only store)
                                            │
                                            ▼
                         apps/api (/api/v1/adaptive/learners/*)
                                            │
                                            ▼
                         apps/web (Dashboard Beginner Onboarding & Pathway Card)
```

## 2. Core Design Principles

1. **Explainable First, Not Black-Box:** Every mastery estimate, prerequisite gate, priority score, review interval, recommendation, and scheduled block includes human-readable explanations, explicit evidence counts, uncertainty bounds, and algorithm version metadata (`1.0.0-beta-bernoulli-sm2`).
2. **Honest Cold-Start Handling:** A complete beginner starts with `masteryScore: null` (never fabricated `0%` or `50%` certainty), `masteryStatus: 'unknown'`, `evidenceSufficiency: 'none'`, and high uncertainty (`uncertainty: 0.289` from a uniform $\text{Beta}(1, 1)$ prior).
3. **Foundation-First Learning:** When a learner targets an advanced topic without meeting prerequisite readiness, the engine recommends foundational nodes first (in topological order), while still allowing explicit, learner-acknowledged prerequisite overrides.
4. **Strict Security & Integrity Boundaries:**
   - The adaptive API never accepts client-supplied mastery scores, raw exam totals, or forged assessment scores.
   - Assessment evidence is resolved server-side from `@medforge/assessment-server` using `getTrustedAttemptForLearner(attemptId, learnerToken)` and recomputed deterministically via `scoreAssessmentAttempt`.
   - Imported learning histories are downgraded to `practice` origin by default (`treatImportedAsPracticeOnly: true`) so untrusted exports cannot inflate administered mastery.
   - Reassessment selection returns metadata-only `selectedItemSummaries` and never exposes protected answer keys or rubrics.
5. **Zero Unrequested AI Calls:** All adaptive logic runs deterministically offline without AI API calls.

## 3. Related Documentation

- [Learner Knowledge Model](./LEARNER_KNOWLEDGE_MODEL.md)
- [Mastery Estimation](./MASTERY_ESTIMATION.md)
- [Learning Prerequisites](./LEARNING_PREREQUISITES.md)
- [Spaced Repetition](./SPACED_REPETITION.md)
- [Learning Prioritization](./LEARNING_PRIORITIZATION.md)
- [Personalized Study Planning](./PERSONALIZED_STUDY_PLANNING.md)
- [Adaptive Learning Benchmarks](./ADAPTIVE_LEARNING_BENCHMARKS.md)
- [Learner Data Security](./LEARNER_DATA_SECURITY.md)
- [ADR 0005: Explainable Adaptive Learning Engine](./decisions/0005-explainable-adaptive-learning-engine.md)
