# Architecture Overview

This document describes MedForge's modular twelve-workspace architecture (`feat/adaptive-learning-engine`) and distinguishes implemented components from planned future sprints.

---

## 1. Current Architecture (Sprint 4 — Implemented)

MedForge AI is an **npm workspaces monorepo** separating shared Zod contracts, deterministic utilities, pure deterministic knowledge, assessment & adaptive learning engines, server-only binary PDF parsing, AI assessment generation, answer-key isolated draft/attempt administration, authenticated adaptive learner state storage, credential-free provider abstractions, server-only live AI adapters, the Hono API service, and the React reference frontend.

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

- **Credential-Free Client & Deterministic Core:** `@medforge/schemas`, `@medforge/core`, `@medforge/knowledge`, `@medforge/assessment`, `@medforge/adaptive`, `@medforge/providers`, and `@medforge/web` contain zero vendor SDKs, zero PDF parser binaries, zero server answer-key/learner stores, and zero API keys.
- **Server-Only Isolation:** `@medforge/providers-server`, `@medforge/knowledge-server`, `@medforge/assessment-server`, and `@medforge/adaptive-server` run strictly server-side, enforced by workspace dependency boundaries, Vite's `forbidServerOnlyImports()`, runtime guards (`assertServerRuntime`, `assertKnowledgeServerRuntime`, `assertAssessmentServerRuntime`, `assertAdaptiveServerRuntime`), negative bundler tests, and CI bundle scans.
- **API Gateway (`@medforge/api`):** Exposes `/health`, `/api/v1/capabilities`, `/api/v1/providers`, `/api/v1/ai/execute`, `/api/v1/knowledge/{ingest,retrieve,validate,enrich}`, `/api/v1/assessment/{validate,blueprint,generate,drafts,attempts}`, and `/api/v1/adaptive/learners/*` with source integrity checks, bounded JSON readers, rate/capacity limits, separate learner vs examiner authorization tokens, and server-resolved adaptive evidence ingestion.
- **Frontend Reference (`@medforge/web`):** `DashboardScreen` (Beginner Onboarding & Adaptive Pathway Card), `MentorScreen`, and `LabScreen` (Knowledge Engine + Assessment Studio tabs) use mock/deterministic defaults, zero automatic API fetches on mount, and sanitized learner snapshots.

---

## 2. Planned Architecture (Sprint 5+ — Not Yet Implemented)

- Persistent storage (database/object store) for study plans, ingested materials, question banks, and longitudinal learner records.
- Distributed rate limiting and full user session authentication enabling opt-in live AI sessions.
- Educator review/approval workflows and empirical psychometric IRT calibration beyond prototype defaults.
