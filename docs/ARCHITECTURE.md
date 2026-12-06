# Architecture Overview

This document describes MedForge's modular ten-workspace architecture (`feat/medical-assessment-engine`) and distinguishes implemented components from planned future sprints.

---

## 1. Current Architecture (Sprint 3 — Implemented)

MedForge AI is an **npm workspaces monorepo** separating shared Zod contracts, deterministic utilities, pure deterministic knowledge & assessment engines, server-only binary PDF parsing, AI assessment generation & answer-key isolated attempt administration, credential-free provider abstractions, server-only live AI adapters, the Hono API service, and the React reference frontend.

### Workspace Dependency Graph

```text
                       ┌─────────────────────┐
                       │  @medforge/schemas  │
                       └──────────┬──────────┘
                                  │
         ┌────────────────────────┼────────────────────────┐
         ▼                        ▼                        ▼
 ┌──────────────┐        ┌─────────────────┐     ┌────────────────────┐
 │@medforge/core│        │@medforge/providers│    │@medforge/knowledge │
 └──────┬───────┘        └────────┬────────┘     └─────────┬──────────┘
        │                         │                        │
        ├─────────┐               ▼                        ▼
        │         │     ┌──────────────────────────┐  ┌──────────────────────┐
        │         │     │@medforge/providers-server│  │ @medforge/assessment │
        │         │     └─────────────┬────────────┘  └──────────┬───────────┘
        ▼         │                   │                          │
 ┌─────────────┐  │      ┌────────────┴────────────┐             │
 │@medforge/web│  │      ▼                         ▼             ▼
 └─────────────┘  │ ┌─────────────────────────┐  ┌─────────────────────────────┐
                  │ │@medforge/knowledge-server│ │@medforge/assessment-server  │
                  │ └────────────┬────────────┘  └──────────────┬──────────────┘
                  │              │                              │
                  ▼              ▼                              ▼
                ┌────────────────────────────────────────────────────────────┐
                │                       @medforge/api                        │
                └────────────────────────────────────────────────────────────┘
```

- **Credential-Free Client & Deterministic Core:** `@medforge/schemas`, `@medforge/core`, `@medforge/knowledge`, `@medforge/assessment`, `@medforge/providers`, and `@medforge/web` contain zero vendor SDKs, zero PDF parser binaries, zero server answer-key stores, and zero API keys.
- **Server-Only Isolation:** `@medforge/providers-server`, `@medforge/knowledge-server`, and `@medforge/assessment-server` run strictly server-side, enforced by workspace dependency boundaries, Vite's `forbidServerOnlyImports()`, runtime guards (`assertServerRuntime`, `assertKnowledgeServerRuntime`, `assertAssessmentServerRuntime`), negative bundler tests, and CI bundle scans.
- **API Gateway (`@medforge/api`):** Exposes `/health`, `/api/v1/capabilities`, `/api/v1/providers`, `/api/v1/ai/execute`, `/api/v1/knowledge/{ingest,retrieve,validate,enrich}`, and `/api/v1/assessment/{validate,blueprint,generate,attempts}` with source integrity checks, bounded JSON readers, rate/capacity limits, and separate learner vs examiner authorization tokens.
- **Frontend Reference (`@medforge/web`):** `MentorScreen`, `LabScreen` (Knowledge Engine + Assessment Studio tabs) use mock/deterministic defaults and receive only sanitized `LearnerVisible*` snapshots during server-administered practice sessions.

---

## 2. Planned Architecture (Sprint 4+ — Not Yet Implemented)

- Persistent storage (database/object store) for study plans, ingested materials, question banks, and longitudinal learner records.
- Distributed rate limiting and full user session authentication enabling opt-in live AI sessions.
- Educator review/approval workflows and empirical psychometric IRT calibration beyond prototype defaults.
