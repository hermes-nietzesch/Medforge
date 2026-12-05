# Architecture Overview

This document describes the modular monorepo architecture implemented in Sprint 0.2 (`feat/modular-architecture`) and distinguishes currently implemented components from planned future capabilities.

---

## 1. Current Architecture (Sprint 0.2 — Implemented)

MedForge AI is organized as an **npm workspaces monorepo** separating runtime schemas, deterministic domain utilities, provider-independent abstractions, a minimal HTTP API service, and the modular React reference frontend.

### Monorepo Topology

```text
Medforge/
├── apps/
│   ├── web/        # @medforge/web — React 19 + Vite 8 + Tailwind v4 reference prototype
│   └── api/        # @medforge/api — Hono HTTP API (/health, /api/v1/capabilities)
├── packages/
│   ├── schemas/    # @medforge/schemas — Zod runtime schemas & inferred TS contracts
│   ├── core/       # @medforge/core — pure deterministic utilities (zero React/HTTP/AI deps)
│   └── providers/  # @medforge/providers — AIProvider contract & deterministic MockAIProvider
├── examples/       # Standalone executable scripts demonstrating package reuse
└── docs/           # Architecture, boundaries, contracts, quickstart, roadmap, ADRs
```

### Workspace Dependency Graph

```text
        ┌─────────────────────┐
        │  @medforge/schemas  │
        └─────────┬───────────┘
                  │
       ┌──────────┴──────────┐
       ▼                     ▼
┌──────────────┐     ┌──────────────────┐
│@medforge/core│     │@medforge/providers│
└──────┬───────┘     └────────┬─────────┘
       │                      │
       ├──────────┬───────────┤
       ▼          ▼           │
┌─────────────┐ ┌─────────────────────┐
│@medforge/web│ │   @medforge/api     │
└─────────────┘ └─────────────────────┘
```

- `@medforge/web` depends on `@medforge/schemas` and `@medforge/core` (and never on `@medforge/api`, `@medforge/providers`, or live AI SDKs).
- `@medforge/api` depends on `@medforge/schemas`, `@medforge/core`, and `@medforge/providers` (`MockAIProvider` only).
- Automated boundary tests in `packages/core/src/boundaries.test.ts` and `apps/web/src/security.test.ts` enforce these dependency rules across all five workspaces and developer examples.

### Current Data & Security Flow

- **Frontend (`@medforge/web`):** Renders 5 modular screens (`Dashboard`, `Plan`, `Lab`, `Mentor`, `Progress`) from typed demonstration fixtures (`src/fixtures/prototypeFixtures.ts`), computes available study time locally via `@medforge/core`, displays a persistent educational/non-clinical disclaimer, and makes zero external network requests.
- **Backend (`@medforge/api`):** Validates server config via Zod, enforces restricted development CORS, and exposes read-only `GET /health` and `GET /api/v1/capabilities`. Live AI execution is explicitly disabled (`liveAiEnabled: false`).
- **Providers (`@medforge/providers`):** Contains `MockAIProvider` only—deterministic, credential-free, and tagged `simulated: true`.

---

## 2. Target Architecture (Planned — Sprint 1+, Not Yet Implemented)

> **Status:** The capabilities below are planned for future sprints and are **not implemented** in Sprint 0.2.

```text
@medforge/web (Browser)
   │ HTTPS (Authenticated API)
   ▼
@medforge/api (Server-Side Gateway: Auth, Rate Limits, Validation, Audit)
   │
   ├──► @medforge/core (Scheduling, Assessment, Progress Engines)
   └──► @medforge/providers (Server-Only Provider Adapters)
          ├── Anthropic Adapter (Server-side secret)
          ├── Google Gemini Adapter (Server-side secret)
          ├── OpenAI Adapter (Server-side secret)
          └── Local / Open-Weight Inference Adapter
```

### Planned Principles

1. **Strict Server-Side Credential Boundary:** Provider API keys will only exist in `@medforge/api` runtime environment variables or secret managers—never in `@medforge/web` bundles or `@medforge/core`.
2. **Medical Privacy:** Identifiable patient data (PHI) must never be transmitted to third-party LLM providers or stored in fixtures/logs.
3. **Explicit Provenance:** Every payload differentiates `'synthetic'`, `'user-supplied'`, and `'ai-generated'` content with `educationalUseOnly: true` and `clinicallyValidated: false`.
