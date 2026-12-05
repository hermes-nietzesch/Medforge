# MedForge AI

[![License](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)
[![CI](https://github.com/hermes-nietzesch/Medforge/actions/workflows/ci.yml/badge.svg)](https://github.com/hermes-nietzesch/Medforge/actions/workflows/ci.yml)

> **Medical Education Prototype (`0.4.0-dev` — Sprint 2: Source-Grounded Medical Knowledge Engine)**
>
> **Educational & Informational Use Only:** MedForge AI is an early-stage educational software prototype. It is **not** a medical device, clinical decision-support system, or validated diagnostic/therapeutic tool. Do not use it for patient care or clinical decision-making.

## Project Overview

MedForge AI is an open-source, modular, provider-independent medical education intelligence framework.

On `feat/medical-knowledge-engine` (Sprint 2), MedForge provides:

- Shared runtime contracts (`@medforge/schemas`) and deterministic educational utilities (`@medforge/core`).
- Offline-first source-grounded knowledge engine (`@medforge/knowledge`): conservative medical text normalization, source-aware chunking with globally unique document-scoped chunk IDs, shared internal source integrity validation (`validateSourceIntegrity`), SHA-256 content + extracted-text identity hashing, multi-page evidence span verification, truthful `evidenceCoverage` reporting, lexical BM25 retrieval (`runSyntheticRetrievalBenchmark`), and deduplication.
- Server-only document ingestion & optional enrichment (`@medforge/knowledge-server`): isolated `node:worker_threads` text-based PDF parsing (`pdfjs-dist@6.5.438`) with V8 heap `resourceLimits`, hard `worker.terminate()` timeouts/cancellation, bounded extraction concurrency, Unicode-aware scanned-PDF detection, plus optional task-specific `AIKnowledgeEnrichmentProposal` enrichment through `AIOrchestrator` (never falling back to simulated output on malformed live responses).
- Credential-free provider abstractions & deterministic `MockAIProvider` (`@medforge/providers`) alongside server-only `AnthropicProvider`, `GeminiProvider`, and `OpenAIProvider` (`@medforge/providers-server`).
- Stateless HTTP endpoints (`@medforge/api`) covering `/api/v1/ai/execute` and `/api/v1/knowledge/{ingest,retrieve,validate,enrich}` restricted to local-development or authenticated production deployments.
- A modular React reference frontend (`@medforge/web`) connecting both **AI Mentor** and **AI Lab** intentionally to dedicated backend APIs (mock-only in browser) with zero automatic transmission.

## Current Development Status

- **Main Branch (`main`):** Sprint 1 (`0.3.0-dev`) merged (`781c6bc`).
- **Active Development Branch (`feat/medical-knowledge-engine`):** Sprint 2 (`0.4.0-dev`) — source-grounded knowledge engine.
- **Default Mode:** `AI_PROVIDER=mock`, `ENABLE_LIVE_AI=false`, `AI_MAX_RETRIES=0`. All knowledge ingestion, chunking, retrieval, validation, and Lab workflows run deterministically with zero API credentials.
- **Browser Live Execution Posture:** Browser-based live AI execution is explicitly disabled in `@medforge/web` until an authenticated user session mechanism exists. Use mock mode in the browser, or run authorized live requests server-side via [provider-live-server-execution.ts](examples/provider-live-server-execution.ts).
- **Live Adapter Verification Note:** All three live adapters (`AnthropicProvider`, `GeminiProvider`, `OpenAIProvider`) are implemented against official TypeScript SDKs and verified via mocked SDK integration tests; mocked tests do not establish live vendor API compatibility, which requires explicit operator opt-in and credentials.

## Workspace Structure

```text
Medforge/
├── apps/
│   ├── web/              # @medforge/web — modular React + Vite 8 + Tailwind v4 prototype
│   └── api/              # @medforge/api — Hono HTTP API (/health, /api/v1/capabilities, /providers, /ai/execute)
├── packages/
│   ├── schemas/          # @medforge/schemas — Zod runtime schemas (core, AI, Sprint 2 knowledge contracts)
│   ├── core/             # @medforge/core — deterministic scheduling, scoring, progress & PHI heuristic utilities
│   ├── knowledge/        # @medforge/knowledge — offline normalization, chunking, BM25 retrieval, provenance & deduplication
│   ├── knowledge-server/ # @medforge/knowledge-server — server-only pdfjs-dist PDF ingestion & optional AI enrichment
│   ├── providers/        # @medforge/providers — AIProvider interface, ProviderRegistry, MockAIProvider
│   └── providers-server/ # @medforge/providers-server — server-only Anthropic/Gemini/OpenAI adapters & AIOrchestrator
├── examples/             # Standalone executable developer examples + synthetic fixtures
├── docs/                 # Architecture, guides, knowledge docs, API reference, threat model, ADRs
├── .github/              # GitHub Actions CI workflow (includes npm audit & bundle leak gates)
└── package.json          # Root npm workspace manifest (Node >=22.13.0)
```

## Implemented vs. Planned Features

### Currently Implemented (`feat/medical-knowledge-engine`)

- **Runtime Contracts (`@medforge/schemas`):** Core educational & AI provider contracts plus 15 Sprint 2 knowledge contracts (`SourceDocument` with `contentHash` + `extractedTextHash`, `DocumentChunk`, `EvidenceReference` with single/multi-page attribution, `EvidenceCoverage`, `KnowledgeObject`, `RetrievalResult`, `IngestionResult`, `KnowledgeValidationResult`, `AIKnowledgeEnrichmentProposal`, `KnowledgeEnrichmentOutput`, etc.).
- **Deterministic Knowledge Engine (`@medforge/knowledge`):** Conservative normalization (hyphen-preserving by default), document-scoped unique chunk IDs, `validateSourceIntegrity` pre-checks, offline BM25 retrieval + synthetic retrieval benchmark (`runSyntheticRetrievalBenchmark`), accurate page-range verification, and truthful `evidenceCoverage` reporting.
- **Server-Only Document Parsing (`@medforge/knowledge-server`):** Isolated `node:worker_threads` PDF parsing (`pdfjs-dist@6.5.438`) with content-signature checks, heap/timeout/char/concurrency limits, Unicode scanned-PDF heuristics, and strict task-specific `AIOrchestrator` enrichment (`INVALID_KNOWLEDGE_PROPOSAL` on malformed live output).
- **Backend API (`@medforge/api`):** `/health`, `/api/v1/capabilities`, `/api/v1/providers`, `/api/v1/ai/execute`, plus `/api/v1/knowledge/ingest`, `/retrieve`, `/validate`, and `/enrich`.
- **Frontend Reference (`@medforge/web`):** AI Mentor (mock-only in browser) and AI Lab (intentional upload, preview, coverage badges, chunk/page-range provenance view, BM25 search, dedicated `/api/v1/knowledge/enrich` mock enrichment, cancel/stale-result protection) guarded against server/PDF imports.

### Planned Features (Not Yet Implemented)

- OCR for scanned/handwritten notes and persistent multi-document libraries (Sprint 3+).
- Full adaptive spaced-repetition, MCQ/OSCE engines, distributed Redis rate limiting, and user session auth.
- Educator review workflows transitioning content beyond prototype `clinicallyValidated: false`.

## Installation

### Prerequisites

- **Node.js `>=22.13.0`** (Node 22 LTS recommended)
- **npm** (included with Node.js)

### Clone & Install (`main` vs Sprint 2 Branch)

```bash
git clone https://github.com/hermes-nietzesch/Medforge.git
cd Medforge
git checkout feat/medical-knowledge-engine
npm ci
```

No `.env` file or API key is required for mock execution, builds, tests, or offline examples. See [docs/AI_PROVIDER_GUIDE.md](docs/AI_PROVIDER_GUIDE.md) and [SECURITY.md](SECURITY.md) before configuring optional live providers.

## Development Commands

| Command | Description |
| --- | --- |
| `npm run dev` / `npm run dev:web` | Start `@medforge/web` Vite dev server on port `3000` |
| `npm run dev:api` | Start `@medforge/api` Hono server on `127.0.0.1:3001` |
| `npm run build:packages` | Build all six reusable packages in dependency order |
| `npm run build` | Build all packages, `@medforge/api`, and `@medforge/web` |
| `npm run typecheck` | Run TypeScript type checking across all 8 workspaces |
| `npm test` | Run all unit, boundary, example, and API integration tests |
| `npm run examples` | Build packages and execute all 12 offline examples |
| `npm run clean` | Remove build outputs across root and workspaces |

## Documentation

- [Developer Quickstart](docs/DEVELOPER_QUICKSTART.md)
- [Knowledge Engine Guide](docs/KNOWLEDGE_ENGINE.md)
- [Document Ingestion Guide](docs/DOCUMENT_INGESTION.md)
- [Evidence & Provenance](docs/EVIDENCE_AND_PROVENANCE.md)
- [Retrieval Benchmarks](docs/RETRIEVAL_BENCHMARKS.md)
- [AI Provider Guide](docs/AI_PROVIDER_GUIDE.md)
- [Provider Implementation Guide](docs/PROVIDER_IMPLEMENTATION_GUIDE.md)
- [Backend API Reference](docs/API_REFERENCE.md)
- [Medical Privacy Threat Model](docs/MEDICAL_PRIVACY_THREAT_MODEL.md)
- [Architecture Overview](docs/ARCHITECTURE.md)
- [Package Boundaries](docs/PACKAGE_BOUNDARIES.md)
- [Data Contracts](docs/DATA_CONTRACTS.md)
- [ADR 0001: Monorepo Architecture](docs/decisions/0001-monorepo-architecture.md)
- [ADR 0002: Server-Only Provider Architecture](docs/decisions/0002-server-only-provider-architecture.md)
- [ADR 0003: Source-Grounded Knowledge Engine](docs/decisions/0003-source-grounded-knowledge-engine.md)
- [Project Roadmap](docs/ROADMAP.md)
- [Contributing Guide](CONTRIBUTING.md)
- [Security Policy](SECURITY.md)
- [Changelog](CHANGELOG.md)

## Licensing & Disclaimer

MedForge AI is licensed under the **Apache License 2.0** ([LICENSE](LICENSE), SPDX: `Apache-2.0`). See [docs/LICENSING_PROPOSAL.md](docs/LICENSING_PROPOSAL.md).

MedForge AI is provided solely for software engineering and medical education prototyping. None of the metrics, sample schedules, surgical summaries, MCQs, OSCE prompts, or AI outputs are medically reviewed, clinically validated, or suitable for patient care.
