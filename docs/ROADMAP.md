# MedForge AI — Project Roadmap

This roadmap distinguishes **completed foundation work** from **planned future sprints**. Items under Sprint 1 and beyond are not yet implemented.

---

## Sprint 0.1 — Open-Source Foundation (`0.1.0`, Merged to `main`)

**Status:** Complete and merged (`07e5211`).

- Established clean package manifest (`medforge`), reproducible lockfile, Vitest test setup, GitHub Actions CI, `gitleaks` audit, and Apache License 2.0 (`LICENSE` + SPDX headers).
- Removed client-side `GEMINI_API_KEY` injection from Vite and labeled all prototype demonstration data honestly across all 5 screens.

---

## Sprint 0.2 — Modular Architecture Foundation (`0.2.0-dev`, Current on `feat/modular-architecture`)

**Status:** Complete on branch `feat/modular-architecture` (awaiting independent technical review).

- Upgraded Node.js LTS baseline to `>=22.12.0` and upgraded `vitest` (`^5.1.2`) and `vite` (`^8.4.1`), resolving Sprint 0.1 dev-dependency vulnerabilities.
- Converted repository into an npm workspaces monorepo (`apps/web`, `apps/api`, `packages/schemas`, `packages/core`, `packages/providers`, `examples/`).
- Built `@medforge/schemas` (13 Zod contracts), `@medforge/core` (5 deterministic domain utilities), and `@medforge/providers` (`AIProvider` abstraction + `MockAIProvider`).
- Built `@medforge/api` minimal Hono server (`GET /health`, `GET /api/v1/capabilities`) with restricted CORS and Zod env validation.
- Modularized `@medforge/web` into components, feature screens, typed fixtures, hooks, and local SVG avatar.
- Added executable developer examples and updated CI and documentation (`PACKAGE_BOUNDARIES.md`, `DATA_CONTRACTS.md`, `DEVELOPER_QUICKSTART.md`, ADR `0001`).

---

## Sprint 1 — Server-Side Provider Adapters & Controlled Workflows (Planned)

- Implement server-only AI provider adapters inside `@medforge/providers` (or adapter sub-modules) behind `@medforge/api`.
- Add request rate limiting, input sanitization, and structured response validation for study planning, note summarization, and Socratic mentor guidance.
- Keep all credentials strictly server-side with automated bundle leakage and boundary gates.

---

## Sprint 2 — Interactive Learning State & Persistence (Planned)

- Add local/server persistence for study plans, learner responses, and progress records.
- Enable interactive MCQ/OSCE practice flows in `@medforge/web` backed by `@medforge/core` scoring and progress aggregation.
- Add educator review tooling and automated evaluation benchmarks.
