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

## Sprint 3 — Source-Grounded Medical Assessment Engine (`0.5.0-dev`, Current on `feat/medical-assessment-engine`)

**Status:** Complete on branch `feat/medical-assessment-engine` (awaiting independent technical review).

- `@medforge/assessment`: Pure deterministic validation, seeded blueprint assembly, `InMemoryQuestionBank`, offline source-grounded MCQ/SEQ/OSCE derivation, `LearnerVisible*` answer-key stripping, attempt lifecycle, MCQ auto-scoring, rubric/OSCE manual evaluation tallying, feedback, cohort analytics, and 14-case synthetic quality benchmark.
- `@medforge/assessment-server`: Server-only `AIOrchestrator` task integration, PHI + prompt-injection defenses, and `InMemoryAssessmentAttemptStore` enforcing bounded active capacity, TTL expiry, and learner vs examiner role isolation.
- `@medforge/api` `/api/v1/assessment/*` routes and **Assessment Studio** inside `@medforge/web` AI Lab.

---

## Sprint 4+ — Persistent Storage, User Auth & Clinical Review Workflows (Planned)

- Introduce persistent storage for study plans, ingested materials, question banks, and longitudinal learner assessment histories.
- Add full authenticated user sessions, distributed rate/attempt stores, OCR for scanned PDFs, and faculty review workflows beyond prototype `clinicallyValidated: false`.
