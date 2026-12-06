# ADR 0006 — Reproducible Medical & Educational Evaluation Architecture

- **Status:** Accepted (Sprint 5)
- **Date:** 2026-12-06

## Context

Prior to Sprint 5, MedForge had strong deterministic unit/integration tests across knowledge ingestion, assessment, and adaptive learning, but lacked a dedicated, unified evaluation workspace to track:
- Reputable candidate medical sources and copyright/non-redistribution policies
- A multi-specialty, contamination-controlled evaluation dataset
- Explicit separation between software verification and human medical-educator review
- Content-version-bound human review invalidation
- Offline adversarial hallucination/abstention testing and transparent provider-comparison reporting without incurring billable AI calls in CI.

## Decision

1. **Dedicated Pure Workspace (`@medforge/evaluation`):** Add `packages/evaluation` depending only on pure packages (`@medforge/schemas`, `@medforge/core`, `@medforge/knowledge`, `@medforge/assessment`, `@medforge/adaptive`, `@medforge/providers`) with zero server, React, or live vendor SDK imports (enforced by `packages/core/src/boundaries.test.ts`).
2. **Shared Zod Contracts (`packages/schemas/src/evaluation.ts`):** Encode the 11-level validation taxonomy, source registry, 64-case dataset manifest, claim/evidence/assessment evaluation results, human review workflow, 10 hallucination categories, provider run records, transparent numerator/denominator metrics (`rate: null` when `denominator === 0`), and reproducible reports.
3. **Strict Offline CI & Non-Fabrication Invariants:** `npm run evaluate` runs offline in CI with `MockAIProvider` only (`liveBillableRequestsMade: 0`), marks live providers `not-run`, and hardcodes `medicallyReviewed: false`, `clinicallyValidated: false`, and `humanLearningEfficacyProven: false`.
4. **Role-Gated, Version-Bound Human Review:** Learners, maintainers, and `isSyntheticFixture: true` records can never grant `grantsMedicalReviewStatus: true`, and any content fingerprint change immediately supersedes prior reviews.

## Consequences

- Every CI run produces reproducible, auditable offline evaluation metrics with zero API cost and zero inflated validation claims.
- Future external medical educator reviews and budgeted live provider runs can plug cleanly into the existing schemas and report formatters without redesign.
