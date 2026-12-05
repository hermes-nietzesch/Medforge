# Architecture Overview

This document describes MedForge's modular eight-workspace architecture (`feat/medical-knowledge-engine`) and distinguishes implemented components from planned future sprints.

---

## 1. Current Architecture (Sprint 2 — Implemented)

MedForge AI is an **npm workspaces monorepo** separating shared Zod contracts, deterministic utilities, pure deterministic knowledge processing, server-only binary PDF parsing, credential-free provider abstractions, server-only live AI adapters, the Hono API service, and the React reference frontend.

### Workspace Dependency Graph

```text
                      ┌─────────────────────┐
                      │  @medforge/schemas  │
                      └─────────┬───────────┘
                                │
        ┌───────────────────────┼───────────────────────┐
        ▼                       ▼                       ▼
┌──────────────┐       ┌──────────────────┐    ┌─────────────────────┐
│@medforge/core│       │@medforge/providers│   │ @medforge/knowledge │
└──────┬───────┘       └────────┬─────────┘    └──────────┬──────────┘
       │                        │                         │
       ├─────────────┐          ▼                         │
       ▼             │  ┌─────────────────────────┐       │
┌─────────────┐      │  │@medforge/providers-server│      │
│@medforge/web│      │  └───────────┬─────────────┘       │
└─────────────┘      │              │                     │
                     │              ▼                     ▼
                     │         ┌──────────────────────────────┐
                     │         │ @medforge/knowledge-server   │
                     │         └──────────────┬───────────────┘
                     ▼                        ▼
                   ┌──────────────────────────────────────────┐
                   │              @medforge/api               │
                   └──────────────────────────────────────────┘
```

- **Credential-Free Client & Deterministic Core:** `@medforge/schemas`, `@medforge/core`, `@medforge/knowledge`, `@medforge/providers`, and `@medforge/web` contain zero vendor SDKs, zero PDF parser binaries, and zero API keys.
- **Server-Only Isolation:** `@medforge/providers-server` (AI SDKs) and `@medforge/knowledge-server` (`pdfjs-dist` worker-thread extraction) run strictly server-side, enforced by workspace dependency boundaries, Vite's `forbidServerOnlyImports()`, `assertServerRuntime()` / `assertKnowledgeServerRuntime()`, negative bundler tests, and CI bundle scans.
- **API Gateway (`@medforge/api`):** Exposes `/health`, `/api/v1/capabilities`, `/api/v1/providers`, `/api/v1/ai/execute`, `/api/v1/knowledge/ingest`, `/api/v1/knowledge/retrieve`, `/api/v1/knowledge/validate`, and `/api/v1/knowledge/enrich` with source integrity validation, bounded streaming body readers, extraction concurrency limits, and local-development vs authenticated production trust boundaries.
- **Frontend Reference (`@medforge/web`):** `MentorScreen` (mock-only in browser) and `LabScreen` (intentional file upload, deterministic BM25 retrieval, evidence coverage & page-range display, and dedicated `/api/v1/knowledge/enrich` mock enrichment with cancel/stale guards) perform zero automatic background requests on navigation.

---

## 2. Planned Architecture (Sprint 3+ — Not Yet Implemented)

- Persistent storage for study plans, ingested materials, and learner assessment histories.
- Distributed rate limiting and user session authentication enabling opt-in live AI sessions.
- Interactive MCQ/OSCE engines and educator review workflows.
