# MedForge AI

[![License](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)
[![CI](https://github.com/hermes-nietzesch/Medforge/actions/workflows/ci.yml/badge.svg)](https://github.com/hermes-nietzesch/Medforge/actions/workflows/ci.yml)

> **Medical Education Prototype (`0.3.0-dev` — Sprint 1: Provider-Independent AI Integration)**
>
> **Educational & Informational Use Only:** MedForge AI is an early-stage educational software prototype. It is **not** a medical device, clinical decision-support system, or validated diagnostic/therapeutic tool. Do not use it for patient care or clinical decision-making.

## Project Overview

MedForge AI is an open-source, modular, provider-independent medical education intelligence framework.

On `feat/ai-provider-integration` (Sprint 1), MedForge provides:

- Shared runtime schemas (`@medforge/schemas`) and deterministic educational utilities (`@medforge/core`).
- Credential-free provider abstractions, registry, and deterministic `MockAIProvider` (`@medforge/providers`).
- Server-only live provider adapters (`AnthropicProvider`, `GeminiProvider`, `OpenAIProvider`) and `AIOrchestrator` (`@medforge/providers-server`).
- Authenticated, rate-limited HTTP API endpoints (`@medforge/api`).
- A modular React reference frontend (`@medforge/web`) with AI Mentor connected intentionally to the backend execution layer (defaulting to offline mock mode).

## Current Development Status

- **Main Branch (`main`):** Sprint 0.2 (`0.2.0-dev`) — modular monorepo architecture merged.
- **Active Development Branch (`feat/ai-provider-integration`):** Sprint 1 (`0.3.0-dev`) — provider-independent AI execution layer.
- **Default AI Mode:** `AI_PROVIDER=mock`, `ENABLE_LIVE_AI=false`, `AI_MAX_RETRIES=0`. Zero API credentials or paid accounts are required for local development, builds, tests, or CI.
- **Browser Live Execution Posture:** Browser-based live AI execution is explicitly disabled in `@medforge/web` until an authenticated user session mechanism exists. Use mock mode in the browser, or run authorized live requests server-side via [provider-live-server-execution.ts](examples/provider-live-server-execution.ts).
- **Live Adapter Verification Note:** All three live adapters (`AnthropicProvider`, `GeminiProvider`, `OpenAIProvider`) are implemented against official TypeScript SDKs and verified via mocked SDK integration tests; mocked tests do not establish live vendor API compatibility, which requires explicit operator opt-in and credentials.

## Workspace Structure

```text
Medforge/
├── apps/
│   ├── web/              # @medforge/web — modular React + Vite 8 + Tailwind v4 prototype
│   └── api/              # @medforge/api — Hono HTTP API (/health, /api/v1/capabilities, /providers, /ai/execute)
├── packages/
│   ├── schemas/          # @medforge/schemas — Zod runtime schemas & inferred TS contracts
│   ├── core/             # @medforge/core — deterministic scheduling, scoring, progress & PHI heuristic utilities
│   ├── providers/        # @medforge/providers — AIProvider interface, ProviderRegistry, MockAIProvider
│   └── providers-server/ # @medforge/providers-server — server-only Anthropic/Gemini/OpenAI adapters & AIOrchestrator
├── examples/             # Standalone executable developer examples
├── docs/                 # Architecture, guides, API reference, privacy threat model, ADRs
├── .github/              # GitHub Actions CI workflow (includes npm audit & bundle leak gates)
└── package.json          # Root npm workspace manifest (Node >=22.12.0)
```

## Implemented vs. Planned Features

### Currently Implemented (`feat/ai-provider-integration`)

- **Runtime Contracts (`@medforge/schemas`):** Enriched `AIProviderRequest`, `AIProviderResponse` (`executionMode`, `usage`, `durationMs`, `structuredContent`, `validationStatus`, `provenance`), and `StructuredError` alongside study/assessment schemas.
- **Core Utilities (`@medforge/core`):** Topic normalization, session creation, study-time availability, assessment scoring, specialty aggregation, and best-effort `detectPotentialPatientIdentifiers` safety friction guard.
- **Provider Registry & Mock (`@medforge/providers`):** `ProviderRegistry` (explicit resolution, no silent fallback) and deterministic offline `MockAIProvider`.
- **Server-Only Provider Layer (`@medforge/providers-server`):** `AnthropicProvider`, `GeminiProvider`, `OpenAIProvider`, `loadProviderConfig`, `AIOrchestrator` (timeouts, cancellation, bounded transient retries), and `assertServerRuntime` browser block.
- **Backend API (`@medforge/api`):** `GET /health`, `GET /api/v1/capabilities`, `GET /api/v1/providers`, `POST /api/v1/ai/execute` with Bearer auth for live mode, single-instance rate/concurrency limits, body-size limits, and sanitized error responses.
- **Frontend Mentor Reference (`@medforge/web`):** Explicit mock/live mode indicator, medical privacy warning, heuristic PHI guard, intentional submit/cancel controls, structured response card, and Rollup/Vite server-import blocker.

### Planned Features (Not Yet Implemented)

- AI Lab document/OCR upload pipeline (Sprint 2).
- Database persistence, user accounts, and distributed Redis-backed rate limiting.
- Full knowledge, adaptive spaced-repetition, and interactive MCQ/OSCE engines.
- Educator review workflows and evaluation benchmarks.

## Installation

### Prerequisites

- **Node.js `>=22.12.0`** (Node 22 LTS recommended)
- **npm** (included with Node.js)

### Clone & Install (`main` vs Sprint 1 Branch)

```bash
git clone https://github.com/hermes-nietzesch/Medforge.git
cd Medforge
git checkout feat/ai-provider-integration
npm ci
```

No `.env` file or API key is required for mock execution, builds, tests, or offline examples. See [docs/AI_PROVIDER_GUIDE.md](docs/AI_PROVIDER_GUIDE.md) and [SECURITY.md](SECURITY.md) before configuring optional live providers.

## Development Commands

| Command | Description |
| --- | --- |
| `npm run dev` / `npm run dev:web` | Start `@medforge/web` Vite dev server on port `3000` |
| `npm run dev:api` | Start `@medforge/api` Hono server on `127.0.0.1:3001` |
| `npm run build:packages` | Build all four reusable packages in dependency order |
| `npm run build` | Build all packages, `@medforge/api`, and `@medforge/web` |
| `npm run typecheck` | Run TypeScript type checking across all 6 workspaces |
| `npm test` | Run all unit, boundary, example, and API integration tests |
| `npm run examples` | Build packages and execute all 5 offline examples |
| `npm run clean` | Remove build outputs across root and workspaces |

## Documentation

- [Developer Quickstart](docs/DEVELOPER_QUICKSTART.md)
- [AI Provider Guide](docs/AI_PROVIDER_GUIDE.md)
- [Provider Implementation Guide](docs/PROVIDER_IMPLEMENTATION_GUIDE.md)
- [Backend API Reference](docs/API_REFERENCE.md)
- [Medical Privacy Threat Model](docs/MEDICAL_PRIVACY_THREAT_MODEL.md)
- [Architecture Overview](docs/ARCHITECTURE.md)
- [Package Boundaries](docs/PACKAGE_BOUNDARIES.md)
- [Data Contracts](docs/DATA_CONTRACTS.md)
- [ADR 0001: Monorepo Architecture](docs/decisions/0001-monorepo-architecture.md)
- [ADR 0002: Server-Only Provider Architecture](docs/decisions/0002-server-only-provider-architecture.md)
- [Project Roadmap](docs/ROADMAP.md)
- [Contributing Guide](CONTRIBUTING.md)
- [Security Policy](SECURITY.md)
- [Changelog](CHANGELOG.md)

## Licensing & Disclaimer

MedForge AI is licensed under the **Apache License 2.0** ([LICENSE](LICENSE), SPDX: `Apache-2.0`). See [docs/LICENSING_PROPOSAL.md](docs/LICENSING_PROPOSAL.md).

MedForge AI is provided solely for software engineering and medical education prototyping. None of the metrics, sample schedules, surgical summaries, MCQs, OSCE prompts, or AI outputs are medically reviewed, clinically validated, or suitable for patient care.
