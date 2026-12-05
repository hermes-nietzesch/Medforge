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

## Sprint 2 — Source-Grounded Medical Knowledge Engine (`0.4.0-dev`, Current on `feat/medical-knowledge-engine`)

**Status:** Complete on branch `feat/medical-knowledge-engine` (awaiting independent technical review).

- `@medforge/knowledge`: Pure deterministic text normalization, source-aware chunking, SHA-256 identity hashing, evidence reference verification, lexical BM25 retrieval, concept/claim derivation, and provenance-preserving deduplication.
- `@medforge/knowledge-server`: Server-only in-memory Plain Text / Markdown / `pdfjs-dist` PDF ingestion (content signatures, resource caps, `OCR_REQUIRED` / encrypted / corrupt rejection) and optional `AIOrchestrator` enrichment.
- `@medforge/api` stateless knowledge endpoints (`/api/v1/knowledge/ingest`, `/retrieve`, `/validate`) and AI Lab reference UI in `@medforge/web`.

---

## Sprint 3+ — Persistent Libraries, Interactive Assessment Engine & Educator Workflows (Planned)

- Introduce persistent storage for study plans, ingested materials, and learner assessment histories.
- Complete adaptive MCQ/OSCE engines and educator review/approval workflows (transitioning reviewed items safely beyond prototype defaults).
