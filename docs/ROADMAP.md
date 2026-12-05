# MedForge AI — Project Roadmap

This roadmap distinguishes **completed work** from **planned future sprints**.

---

## Sprint 0.1 — Open-Source Foundation (`0.1.0`, Merged to `main`)

- Apache License 2.0, reproducible lockfile, Vitest smoke tests, GitHub Actions CI, `gitleaks` scan, and prototype transparency across all 5 UI screens.

## Sprint 0.2 — Modular Architecture Foundation (`0.2.0-dev`, Merged to `main` at `be9dac7`)

- npm workspaces monorepo (`apps/web`, `apps/api`, `packages/schemas`, `packages/core`, `packages/providers`), Node `>=22.12.0`, `vitest@^5.1.2`, `vite@^8.4.1`, `StudyPlan` & assessment integrity hardening, and developer examples.

## Sprint 1 — Provider-Independent AI Integration (`0.3.0-dev`, Current on `feat/ai-provider-integration`)

**Status:** Complete on branch `feat/ai-provider-integration` (awaiting independent technical review).

- `@medforge/providers-server` with `AnthropicProvider`, `GeminiProvider`, `OpenAIProvider`, `loadProviderConfig`, `AIOrchestrator`, and runtime/bundler/boundary credential isolation.
- `ProviderRegistry` and enriched structured responses in `@medforge/providers` and `@medforge/schemas`.
- `@medforge/api` `GET /api/v1/providers` and `POST /api/v1/ai/execute` with Bearer auth, rate/concurrency limits, and PHI safety checks.
- AI Mentor reference integration in `@medforge/web` (mock-first, intentional submit/cancel, privacy warnings).

---

## Sprint 2 — Document Ingestion & Knowledge Workflows (Planned)

- Connect AI Lab note/handout ingestion to server-side structured extraction workflows.
- Add persistent storage for study plans, generated materials, and assessment histories.
- Introduce interactive MCQ/OSCE practice loops and educator review tooling.
