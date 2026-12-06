# MedForge AI — Project Roadmap

This roadmap distinguishes **completed work** from **planned future sprints**.

---

## Sprint 0.1 — Open-Source Foundation (`0.1.0`, Merged to `main`)

- Apache License 2.0, reproducible lockfile, Vitest smoke tests, GitHub Actions CI, `gitleaks` scan, and prototype transparency across all 5 UI screens.

## Sprint 0.2 — Modular Architecture Foundation (`0.2.0-dev`, Merged to `main` at `be9dac7`)

- npm workspaces monorepo (`apps/web`, `apps/api`, `packages/schemas`, `packages/core`, `packages/providers`), Node `>=22.12.0`, `vitest@^5.1.2`, `vite@^8.4.1`, `StudyPlan` & assessment integrity hardening, and developer examples.

## Sprint 1 — Provider-Independent AI Integration (`0.3.0-dev`, Merged to `main`)

**Status:** Complete and merged to `main` (`781c6bc`).

- `@medforge/providers-server` with `AnthropicProvider`, `GeminiProvider`, `OpenAIProvider`, `loadProviderConfig`, `AIOrchestrator` (hard deadlines, disabled implicit SDK retries, no timeout auto-retry), and runtime/bundler/boundary credential isolation.
- `ProviderRegistry` and enriched structured responses in `@medforge/providers` and `@medforge/schemas`.
- `@medforge/api` `GET /api/v1/providers` and `POST /api/v1/ai/execute` with post-auth canonical rate limiting, global ceilings, streaming body-size enforcement, concurrency hold, and PHI checks.
- AI Mentor reference integration in `@medforge/web` (mock-only in browser, intentional submit/cancel, unmount cleanup, race guards).

## Sprint 2 — Source-Grounded Medical Knowledge Engine (`0.4.0-dev`, Merged to `main` at `2bdde66`)

**Status:** Complete and merged to `main` (`2bdde66`).

- `@medforge/knowledge`: Pure deterministic text normalization, source-aware chunking, SHA-256 identity hashing, evidence reference verification, lexical BM25 retrieval, concept/claim derivation, and provenance-preserving deduplication.
- `@medforge/knowledge-server`: Server-only in-memory Plain Text / Markdown / `pdfjs-dist` PDF ingestion (content signatures, resource caps, `OCR_REQUIRED` / encrypted / corrupt rejection) and optional `AIOrchestrator` enrichment.
- `@medforge/api` stateless knowledge endpoints (`/api/v1/knowledge/ingest`, `/retrieve`, `/validate`, `/enrich`) and AI Lab reference UI in `@medforge/web`.

## Sprint 3 — Source-Grounded Medical Assessment Engine (`0.5.0-dev`, Merged to `main` at `ee26c59`)

**Status:** Complete and merged to `main` (`ee26c59`).

- `@medforge/assessment`: Pure deterministic validation, seeded blueprint assembly, `InMemoryQuestionBank`, offline source-grounded MCQ/SEQ/OSCE derivation, `LearnerVisible*` answer-key stripping, attempt lifecycle, MCQ auto-scoring, rubric/OSCE manual evaluation tallying, feedback, cohort analytics, and 14-case synthetic quality benchmark.
- `@medforge/assessment-server`: Server-only `AIOrchestrator` task integration, PHI + prompt-injection defenses, server-controlled workflow-bound drafts (`InMemoryAssessmentDraftStore`), and `InMemoryAssessmentAttemptStore` enforcing bounded active capacity, TTL expiry, and learner vs examiner role isolation.
- `@medforge/api` `/api/v1/assessment/*` routes and **Assessment Studio** inside `@medforge/web` AI Lab.

## Sprint 4 — Adaptive Learning & Learner Intelligence Engine (`0.6.0-dev`, Merged to `main` at `c7c986a`)

**Status:** Complete and merged to `main` (`c7c986a`).

- `@medforge/adaptive`: Pure deterministic Beta-Bernoulli mastery estimation with explicit uncertainty ($\sigma$) and repeated-item decay/capping, validated DAG prerequisite graphs with cycle detection and topological sorting, 8-category knowledge gap detection, bounded idempotent SM-2 spaced repetition, 6-component bounded learning prioritization, explainable recommendations, realistic daily study scheduling extending `@medforge/core`, metadata-only targeted reassessment selection, deterministic learning history replay, and a 33-case synthetic adaptive benchmark suite.
- `@medforge/adaptive-server`: Server-only `InMemoryAdaptiveLearnerStore` with runtime boundary guards, SHA-256 hashed 192-bit `learnerAccessToken` (`timingSafeEqual`), server-resolved assessment evidence via `@medforge/assessment-server`, practice-only history import safeguards, and bounded capacity/TTL/deletion controls.
- `@medforge/api` `/api/v1/adaptive/learners/*` routes and beginner onboarding / adaptive pathway dashboard in `@medforge/web`.

## Sprint 5 — Medical Accuracy, Educational Quality & Reproducible Evaluation (`0.7.0-dev`, Merged to `main` at `15fd92c`)

**Status:** Complete and merged to `main` (`15fd92c`).

- `@medforge/evaluation` & `packages/schemas/src/evaluation.ts`: Explicit 11-level validation taxonomy, 12-source candidate medical reference registry (zero copyrighted redistribution), 64-case multi-specialty reference dataset (`provisional-unverified`), automated claim & evidence attribution evaluation, MCQ/SEQ/OSCE structural & rubric quality checks, role-gated & comprehensive-fingerprint-bound human medical-review workflow, Heart Failure pathway sequencing & gap audit, 10-category offline adversarial hallucination/abstention suite, offline `MockAIProvider` comparison with live providers explicitly `not-run`, transparent numerator/denominator metrics, and deterministic JSON/Markdown/CSV reporting (`npm run evaluate`).
- Real local browser E2E verification, Sprint 5 closeout usability fixes, and voluntary non-clinical [Pilot Testing Protocol](./PILOT_TESTING_PROTOCOL.md).

## Sprint 6 — Open-Source Alpha Release Preparation (`v0.1.0-alpha.1`, Current on `feat/open-source-release`)

**Status:** Release candidate ready on `feat/open-source-release` (awaiting independent final release review before tagging/publishing).

- Polished open-source landing page (`README.md`), Apache-2.0 SVG branding & social preview, 8 genuine PII-free application screenshots, structured GitHub issue/PR templates (including Medical Content Correction), `SUPPORT.md`, `CONTRIBUTORS.md`, `THIRD_PARTY_NOTICES.md`, `RELEASE_NOTES.md`, `docs/INDEX.md`, `docs/GOOD_FIRST_ISSUES.md`, `docs/RELEASE_DEMONSTRATION.md`, `docs/RELEASE_EVALUATION_REPORT.md`, and draft `docs/ANTHROPIC_APPLICATION_EVIDENCE.md`.

---

## Post-Alpha Roadmap (Planned — Not Yet Implemented)

- Introduce persistent storage for study plans, ingested materials, question banks, and longitudinal learner assessment & adaptive histories.
- Add full authenticated user sessions, distributed rate/attempt/learner stores, OCR for scanned PDFs, and faculty review workflows beyond prototype `clinicallyValidated: false`.
