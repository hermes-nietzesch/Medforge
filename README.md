# MedForge AI

[![License](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)
[![CI](https://github.com/hermes-nietzesch/Medforge/actions/workflows/ci.yml/badge.svg)](https://github.com/hermes-nietzesch/Medforge/actions/workflows/ci.yml)

> **Medical Education Prototype (`0.2.0-dev` — Sprint 0.2: Modular Architecture Foundation)**
>
> **Educational & Informational Use Only:** MedForge AI is an early-stage educational software prototype displaying demonstration data. It is **not** a medical device, clinical decision-support system, or validated diagnostic/therapeutic tool. Do not use it for patient care or clinical decision-making.

## Project Overview

MedForge AI is an open-source project evolving from a single-file React prototype into a modular, provider-independent medical education intelligence framework.

On `feat/modular-architecture` (Sprint 0.2), the repository is organized as an npm workspaces monorepo with:

- Reusable, framework-independent TypeScript packages (`@medforge/schemas`, `@medforge/core`, `@medforge/providers`).
- A modular React reference frontend (`@medforge/web`) consuming those shared packages.
- A minimal Hono HTTP API service (`@medforge/api`) exposing `/health` and `/api/v1/capabilities`.
- Standalone executable examples demonstrating package usage outside React.

## Current Development Status

- **Main Branch (`main`):** Sprint 0.1 (`0.1.0`) — open-source foundation merged.
- **Active Development Branch (`feat/modular-architecture`):** Sprint 0.2 (`0.2.0-dev`) — modular monorepo architecture.
- **Live AI Status:** Disabled / Not Connected. No requests are sent to Anthropic, Google Gemini, OpenAI, or any external LLM API. Only the deterministic `MockAIProvider` exists.
- **Persistence & Auth:** Not yet implemented.

## Workspace Structure

```text
Medforge/
├── apps/
│   ├── web/        # @medforge/web — modular React + Vite + Tailwind prototype
│   └── api/        # @medforge/api — minimal Hono HTTP API (/health, /api/v1/capabilities)
├── packages/
│   ├── schemas/    # @medforge/schemas — Zod runtime schemas & TypeScript contracts
│   ├── core/       # @medforge/core — pure deterministic medical study & scoring utilities
│   └── providers/  # @medforge/providers — provider abstraction & deterministic MockAIProvider
├── examples/       # Standalone executable scripts using @medforge/core & @medforge/schemas
├── docs/           # Architecture, package boundaries, data contracts, quickstart, ADRs
├── .github/        # GitHub Actions CI workflow
├── LICENSE         # Apache License 2.0
└── package.json    # Root npm workspace manifest (Node >=22.12.0)
```

## Implemented vs. Planned Features

### Currently Implemented (`feat/modular-architecture`)

- **Runtime Data Contracts (`@medforge/schemas`):** Zod-validated schemas and TypeScript types for study topics, objectives, sessions, plans, source references, learning materials, assessment questions/options/responses, specialty progress, provider requests/responses, and structured errors.
- **Deterministic Core Engine (`@medforge/core`):** Framework-independent functions (`normalizeStudyTopics`, `createStudySession`, `calculateAvailableStudyTime`, `calculateAssessmentScore`, `aggregateProgressBySpecialty`).
- **Provider Abstraction (`@medforge/providers`):** `AIProvider` contract, `ProviderError`, `AbortSignal` cancellation, descriptive credential-boundary metadata (with enforceable server-only isolation planned for Sprint 1), and `MockAIProvider` returning explicitly simulated offline outputs.
- **Minimal API (`@medforge/api`):** Hono service implementing `GET /health`, `GET /api/v1/capabilities`, Zod-validated server env config, restricted CORS, and structured JSON errors.
- **Modular Web App (`@medforge/web`):** Extracted `AppShell`, `TopBar`, `BottomNav`, `PrototypeBanner`, local SVG `DemoAvatar`, `StatusBadge`, 5 feature screens (`Dashboard`, `Plan`, `Lab`, `Mentor`, `Progress`), typed demonstration fixtures, and real-time deterministic study-window summary in the Planner powered by `@medforge/core`.
- **Developer Examples (`examples/`):** Executable TypeScript examples for study-time calculation and assessment validation/scoring.

### Planned Features (Not Yet Implemented)

- Real server-side AI provider adapters (Anthropic, Google Gemini, OpenAI, local/open-weight servers) — planned for Sprint 1+.
- Database persistence, user authentication, and file/OCR upload processing.
- Interactive MCQ/OSCE quiz engine and spaced-repetition scheduling in the web UI.
- Educator review workflows and clinical/educational evaluation benchmarks.

## Technology Stack

- **Runtime & Workspaces:** Node.js `>=22.12.0` (LTS), npm workspaces
- **Language:** TypeScript (`~5.8.2`)
- **Validation:** Zod (`^4.6.7`)
- **Frontend (`@medforge/web`):** React 19, Vite 8 (`^8.4.1`), Tailwind CSS v4, `motion`, `lucide-react`
- **Backend (`@medforge/api`):** Hono (`^4.13.23`), `@hono/node-server` (`^2.1.11`)
- **Testing & Execution:** Vitest (`^5.1.2`), jsdom, React Testing Library, `tsx` (`^4.23.15`)

## Installation

### Prerequisites

- **Node.js `>=22.12.0`** (Node 22 LTS recommended)
- **npm** (included with Node.js)

### Clone & Install from `main`

```bash
git clone https://github.com/hermes-nietzesch/Medforge.git
cd Medforge
npm ci
```

### Working on the Sprint 0.2 Modular Architecture Branch

Before Sprint 0.2 is merged into `main`, check out `feat/modular-architecture` after cloning:

```bash
git clone https://github.com/hermes-nietzesch/Medforge.git
cd Medforge
git checkout feat/modular-architecture
npm ci
```

No `.env` file or API key is required to run the web prototype, API server, tests, or examples. See [SECURITY.md](SECURITY.md) for credential boundary rules.

## Development Commands

| Command | Description |
| --- | --- |
| `npm run dev` / `npm run dev:web` | Start `@medforge/web` Vite dev server on port `3000` |
| `npm run dev:api` | Start `@medforge/api` Hono server on `127.0.0.1:3001` |
| `npm run build:packages` | Compile `@medforge/schemas`, `@medforge/core`, and `@medforge/providers` |
| `npm run build` | Build all packages, `@medforge/api`, and `@medforge/web` |
| `npm run typecheck` | Run TypeScript type checking across all workspaces |
| `npm test` | Build packages and run all unit & integration tests |
| `npm run test:unit` | Run tests for `schemas`, `core`, `providers`, and `web` |
| `npm run test:integration` | Run `@medforge/api` HTTP integration tests |
| `npm run examples` | Build packages and execute both examples under `examples/` |
| `npm run clean` | Remove build outputs across root and workspaces |

## Documentation

- [Developer Quickstart](docs/DEVELOPER_QUICKSTART.md)
- [Architecture Overview](docs/ARCHITECTURE.md)
- [Package Boundaries](docs/PACKAGE_BOUNDARIES.md)
- [Data Contracts](docs/DATA_CONTRACTS.md)
- [ADR 0001: Monorepo Architecture](docs/decisions/0001-monorepo-architecture.md)
- [Project Roadmap](docs/ROADMAP.md)
- [Contributing Guide](CONTRIBUTING.md)
- [Code of Conduct](CODE_OF_CONDUCT.md)
- [Security Policy](SECURITY.md)
- [Changelog](CHANGELOG.md)

## Licensing

MedForge AI is licensed under the **Apache License 2.0** ([LICENSE](LICENSE), SPDX: `Apache-2.0`). See [docs/LICENSING_PROPOSAL.md](docs/LICENSING_PROPOSAL.md) for the full third-party dependency audit and approval record.

## Medical Education Disclaimer

MedForge AI is provided solely for software engineering and medical education prototyping. None of the metrics, sample schedules, surgical summaries, MCQs, OSCE prompts, or insights displayed in the application are medically reviewed, clinically validated, or dynamically generated by a clinical system. Always rely on accredited medical curricula, peer-reviewed clinical guidelines, and qualified supervising clinicians for medical training and patient care.
