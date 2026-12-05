# Architecture Overview

This document describes **both** the current Sprint 0.1 prototype architecture and the planned target architecture for MedForge AI as a modular, provider-independent medical education intelligence framework.

---

## 1. Current Architecture (Sprint 0.1 — Implemented)

At `v0.1.0`, MedForge AI is a **client-only Single Page Application (SPA)** built with React 19, TypeScript, Tailwind CSS v4, and Vite 6.

### Current File Structure

```text
Medforge/
├── .github/workflows/ci.yml   # Automated CI: install, typecheck, test, build, leak check
├── docs/
│   ├── ARCHITECTURE.md        # This document
│   ├── LICENSING_PROPOSAL.md  # License audit and Apache-2.0 proposal
│   └── ROADMAP.md             # Phased development roadmap
├── src/
│   ├── App.tsx                # TopBar, PrototypeBanner, BottomNav, and 5 prototype screens
│   ├── App.test.tsx           # UI and prototype-transparency smoke tests
│   ├── index.css              # Tailwind v4 theme tokens and glass/utility styles
│   ├── main.tsx               # React root mount
│   ├── security.test.ts       # Configuration checks guarding against client secret injection
│   ├── test/setup.ts          # Vitest + jsdom + testing-library setup
│   └── types.ts               # Shared TypeScript interfaces (Screen, TimetableItem, etc.)
├── index.html                 # HTML entry document
├── metadata.json              # App metadata
├── package.json               # Package manifest (medforge@0.1.0, Node >=20)
├── package-lock.json          # Locked dependency graph
├── tsconfig.json              # TypeScript compiler configuration
├── vite.config.ts             # Vite build config (no secret injection)
└── vitest.config.ts           # Vitest configuration
```

### Current Data Flow

- **State & Data:** All metrics, timetables, surgical note summaries, mentor conversation turns, and specialty confidence heatmaps are static demonstration structures in `src/App.tsx`.
- **Network Requests:** None to any AI provider or backend API.
- **Credentials:** None required and none injected into the frontend bundle.

---

## 2. Target Architecture (Planned — Not Yet Implemented)

> **Status:** The architecture below represents the intended future evolution of MedForge AI. None of these backend or multi-package components exist in Sprint 0.1.

To evolve MedForge from a single-file frontend prototype into reusable, provider-independent medical education infrastructure, future sprints will separate the system into distinct layers:

```text
┌───────────────────────────────────────────────────────────────┐
│                Frontend Reference Client (React)              │
│   Dashboard │ Study Planner │ Note Lab │ Mentor │ Progress    │
└───────────────────────────────┬───────────────────────────────┘
                                │ HTTPS (Authenticated API)
                                ▼
┌───────────────────────────────────────────────────────────────┐
│              Server-Side Orchestration Gateway                │
│  Auth/Rate Limits │ Prompt Templates │ Citation & Safety Guard│
└───────┬───────────────────────┬───────────────────────┬───────┘
        │                       │                       │
        ▼                       ▼                       ▼
┌───────────────┐       ┌───────────────┐       ┌───────────────┐
│  Anthropic    │       │  Google/OpenAI│       │  Open-Weight  │
│   Adapter     │       │   Adapters    │       │ Local Adapter │
└───────────────┘       └───────────────┘       └───────────────┘
```

### Planned Architectural Principles

1. **Provider Independence (`ProviderAdapter` interface):**
   - Core educational workflows (study scheduling, note structuring, Socratic questioning, MCQ generation) will depend on an internal provider interface rather than a specific vendor SDK.
   - Adapters will normalize streaming, structured JSON outputs, token accounting, and error handling across cloud providers and local/open-weight inference servers.
2. **Strict Credential Security Boundary:**
   - Browser clients will never hold or receive AI provider API keys.
   - All provider keys will live exclusively in server-side runtime environment variables or secret managers (see [SECURITY.md](../SECURITY.md)).
3. **Domain-Modular Frontend Packages:**
   - Extract `src/App.tsx` screens into dedicated feature modules and shared UI primitives, backed by typed schemas and domain state stores.
4. **Educational Verification & Transparency:**
   - Model outputs will carry provider/model provenance metadata, source grounding/citations where applicable, and explicit non-clinical disclaimers.
