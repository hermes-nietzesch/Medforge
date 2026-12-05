# MedForge AI — Project Roadmap

This roadmap distinguishes **completed foundation work** from **planned future sprints**. Items listed under Sprint 0.2 and beyond are design targets and are not yet implemented.

---

## Sprint 0.1 — Open-Source Foundation (Current — `v0.1.0`)

**Status:** Complete on branch `feat/open-source-foundation` (awaiting maintainer review)

- Clean package manifest (`medforge@0.1.0`), supported Node.js engine (`>=20.0.0`), pruned unused dependencies, and committed `package-lock.json`.
- Removed client-side `GEMINI_API_KEY` bundle injection from `vite.config.ts` and hardened `.env.example` and `.gitignore`.
- Added accurate open-source documentation (`README.md`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md`, `CHANGELOG.md`, `docs/ARCHITECTURE.md`, `docs/ROADMAP.md`, `docs/LICENSING_PROPOSAL.md`).
- Added global prototype/non-clinical disclaimer and explicitly labeled demonstration data across all 5 screens (`Dashboard`, `Plan`, `Lab`, `Mentor`, `Progress`), removing misleading model-processing claims.
- Added Vitest smoke/security tests and GitHub Actions CI workflow.

---

## Sprint 0.2 — Frontend Modularization & Local State (Planned)

- Split monolithic `src/App.tsx` into modular screen components, shared UI primitives, and typed mock/seed data modules.
- Add interactive client-side state for timetable editing, study task completion, and sample MCQ review (persisted locally via browser storage or structured JSON export).
- Expand component-level unit and accessibility tests.
- Apply repository-wide `LICENSE` after maintainer confirmation of `docs/LICENSING_PROPOSAL.md`.

---

## Sprint 0.3 — Provider-Independent Backend & Adapter Specification (Planned)

- Define a provider-agnostic TypeScript `AIProvider` contract (chat completion, structured extraction, citation metadata, error normalization).
- Build a minimal server-side proxy/API gateway so all provider credentials remain strictly server-side.
- Implement initial pluggable adapters (e.g., Anthropic, Google Gemini, OpenAI, and OpenAI-compatible local/open-weight endpoints).

---

## Sprint 0.4 — Core Educational Workflows & Evaluation (Planned)

- Connect AI Lab note structuring, Mentor Socratic questioning, and active recall generation to the server-side adapter layer with explicit model provenance labels.
- Add structured educator review guidelines and automated evaluation checks for educational accuracy, disclaimer preservation, and prompt-injection resilience.
