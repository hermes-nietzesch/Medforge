# Architecture Overview

This document describes the Sprint 1 provider-independent architecture (`feat/ai-provider-integration`) and distinguishes currently implemented components from planned future sprints.

---

## 1. Current Architecture (Sprint 1 — Implemented)

MedForge AI is an **npm workspaces monorepo** with six workspaces separating shared contracts, deterministic educational utilities, credential-free provider abstractions, server-only live vendor adapters, the backend API gateway, and the React reference frontend.

### Workspace Dependency Graph

```text
           ┌─────────────────────┐
           │  @medforge/schemas  │
           └─────────┬───────────┘
                     │
       ┌─────────────┴─────────────┐
       ▼                           ▼
┌──────────────┐           ┌──────────────────┐
│@medforge/core│           │@medforge/providers│
└──────┬───────┘           └────────┬─────────┘
       │                            │
       ├─────────────┬──────────────┤
       ▼             │              ▼
┌─────────────┐      │   ┌───────────────────────────┐
│@medforge/web│      │   │@medforge/providers-server │ (Server-only SDKs)
└─────────────┘      │   └─────────────┬─────────────┘
                     ▼                 ▼
                   ┌─────────────────────┐
                   │   @medforge/api     │ (Auth, Rate/Concurrency Limits, Orchestrator)
                   └─────────────────────┘
```

- **Credential-Free Client & Shared Core:** `@medforge/schemas`, `@medforge/core`, `@medforge/providers`, and `@medforge/web` contain zero vendor SDKs and zero API keys.
- **Server-Only Isolation:** `@medforge/providers-server` houses `AnthropicProvider`, `GeminiProvider`, `OpenAIProvider`, and `AIOrchestrator`, guarded by workspace boundaries, `apps/web/vite.config.ts`'s `forbidServerOnlyImports()` plugin, and runtime `assertServerRuntime()` checks.
- **API Gateway (`@medforge/api`):** Exposes `GET /health`, `GET /api/v1/capabilities`, `GET /api/v1/providers`, and `POST /api/v1/ai/execute` (mock by default; Bearer auth + concurrency/rate/token caps required for live mode).
- **Frontend Reference (`@medforge/web`):** `MentorScreen` connects intentionally on user submit/cancel (never automatically on navigation), defaults to mock mode, displays privacy warnings, and runs `detectPotentialPatientIdentifiers` before sending requests.

---

## 2. Planned Architecture (Sprint 2+ — Not Yet Implemented)

- AI Lab document/image ingestion pipeline (`@medforge/api` + structured extraction workflows).
- Persistent storage for study plans, session logs, and learner assessment histories.
- Distributed rate limiting and user authentication replacing single-instance prototype tokens/limits.
- Educator review workflows and clinical/educational evaluation benchmarks.
