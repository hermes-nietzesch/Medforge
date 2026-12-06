# MedForge AI

[![License](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)
[![CI](https://github.com/hermes-nietzesch/Medforge/actions/workflows/ci.yml/badge.svg)](https://github.com/hermes-nietzesch/Medforge/actions/workflows/ci.yml)

> **Medical Education Prototype (`0.5.0-dev` — Sprint 3: Source-Grounded Medical Assessment Engine)**
>
> **Educational & Informational Use Only:** MedForge AI is an early-stage educational software prototype. It is **not** a medical device, clinical decision-support system, or validated diagnostic/therapeutic tool. Do not use it for patient care or clinical decision-making.

## Project Overview

MedForge AI is an open-source, modular, provider-independent medical education intelligence framework.

On `feat/medical-assessment-engine` (Sprint 3), MedForge provides:

- Shared runtime contracts (`@medforge/schemas`) and deterministic educational utilities (`@medforge/core`).
- Offline-first source-grounded knowledge engine (`@medforge/knowledge`): conservative medical text normalization, source-aware chunking with globally unique document-scoped chunk IDs, shared internal source integrity validation (`validateSourceIntegrity`), SHA-256 content + extracted-text identity hashing, multi-page evidence span verification, truthful `evidenceCoverage` reporting, lexical BM25 retrieval (`runSyntheticRetrievalBenchmark`), and deduplication.
- Server-only document ingestion & optional enrichment (`@medforge/knowledge-server`): isolated `node:worker_threads` text-based PDF parsing (`pdfjs-dist@6.5.438`) with V8 heap `resourceLimits`, hard `worker.terminate()` timeouts/cancellation, bounded extraction concurrency, Unicode-aware scanned-PDF detection, plus optional task-specific `AIKnowledgeEnrichmentProposal` enrichment through `AIOrchestrator` (never falling back to simulated output on malformed live responses).
- Deterministic, browser-safe medical assessment engine (`@medforge/assessment`): schema + evidence validation (`ASSESSMENT_VALIDATION_NOTE`, `declaredEvidenceMatchesVerified`, `evidenceVerified: false` without source context), seeded blueprint assembly (`assembleAssessmentFromBlueprint` with `maxSearchSteps` budget handling and duplicate-ID rejection), `InMemoryQuestionBank` (deep-cloned mutation safety), offline source-grounded MCQ/SEQ/OSCE derivation requiring >= 3 distinct verified concepts for MCQ distractors (`generateAssessmentItemsOffline`), answer-key isolated `LearnerVisible*` snapshots (omitting OSCE `checklistPreview` in administered mode), centralized `projectAttemptResults`, attempt lifecycle transitions, MCQ auto-scoring + consistent rubric/OSCE manual scoring + revision auditing + formative SEQ keyword hints, structured feedback, cohort analytics (submitted/evaluated-only default, score recomputation, namespaced rubric criteria), and `runSyntheticAssessmentQualityBenchmark` (31 synthetic verification cases).
- Server-only assessment administration & optional AI drafting (`@medforge/assessment-server`): `assertAssessmentServerRuntime` browser guard, `generateAssessmentWithOrchestrator` (PHI checks, prompt-injection fencing, strict live `AI{Mcq,Seq,Osce}GenerationProposal` validation), `InMemoryAssessmentDraftStore` (retaining complete generated items server-side in administered mode), and `InMemoryAssessmentAttemptStore` with bounded active capacity, TTL pruning, no examiner-token disclosure to learners, and fail-closed server-configured `ASSESSMENT_EXAMINER_TOKEN` authorization.
- Credential-free provider abstractions & deterministic `MockAIProvider` (`@medforge/providers`) alongside server-only `AnthropicProvider`, `GeminiProvider`, and `OpenAIProvider` (`@medforge/providers-server`).
- HTTP endpoints (`@medforge/api`) covering `/api/v1/ai/execute`, `/api/v1/knowledge/{ingest,retrieve,validate,enrich}`, and `/api/v1/assessment/{validate,blueprint,generate,drafts,attempts}` restricted to local-development or authenticated production deployments.
- A modular React reference frontend (`@medforge/web`) connecting **AI Mentor**, **AI Lab Knowledge Engine**, and **Lab Assessment Studio** intentionally to dedicated backend APIs (mock-only in browser, defaulting to Administered Learner Mode with zero answer keys in browser state, plus explicit Authoring / Self-Study Mode disclosure and runtime Zod response validation).

## Current Development Status

- **Main Branch (`main`):** Sprint 2 (`0.4.0-dev`) merged (`2bdde66`).
- **Active Development Branch (`feat/medical-assessment-engine`):** Sprint 3 (`0.5.0-dev`) — source-grounded medical assessment engine.
- **Default Mode:** `AI_PROVIDER=mock`, `ENABLE_LIVE_AI=false`, `AI_MAX_RETRIES=0`. All knowledge and assessment workflows run deterministically with zero API credentials.
- **Browser Live Execution Posture:** Browser-based live AI execution is explicitly disabled in `@medforge/web` until an authenticated user session mechanism exists. Use mock mode in the browser, or run authorized live requests server-side via [provider-live-server-execution.ts](examples/provider-live-server-execution.ts).
- **Live Adapter Verification Note:** All three live adapters (`AnthropicProvider`, `GeminiProvider`, `OpenAIProvider`) are implemented against official TypeScript SDKs and verified via mocked SDK integration tests; mocked tests do not establish live vendor API compatibility, which requires explicit operator opt-in and credentials.

## Workspace Structure

```text
Medforge/
├── apps/
│   ├── web/                # @medforge/web — modular React + Vite 8 + Tailwind v4 prototype
│   └── api/                # @medforge/api — Hono HTTP API (/health, /api/v1/capabilities, /providers, /ai, /knowledge, /assessment)
├── packages/
│   ├── schemas/            # @medforge/schemas — Zod runtime schemas (core, AI, knowledge, assessment contracts)
│   ├── core/               # @medforge/core — deterministic scheduling, scoring, progress & PHI heuristic utilities
│   ├── knowledge/          # @medforge/knowledge — offline normalization, chunking, BM25 retrieval, provenance & deduplication
│   ├── knowledge-server/   # @medforge/knowledge-server — server-only pdfjs-dist PDF ingestion & optional AI enrichment
│   ├── assessment/         # @medforge/assessment — deterministic validation, blueprints, bank, offline generation, scoring, analytics
│   ├── assessment-server/  # @medforge/assessment-server — server-only AI assessment generation & answer-key isolated AttemptStore
│   ├── providers/          # @medforge/providers — AIProvider interface, ProviderRegistry, MockAIProvider
│   └── providers-server/   # @medforge/providers-server — server-only Anthropic/Gemini/OpenAI adapters & AIOrchestrator
├── examples/               # 22 offline standalone examples + optional live server example + synthetic fixtures
├── docs/                   # Architecture, guides, knowledge docs, assessment docs, API reference, threat model, ADRs
├── .github/                # GitHub Actions CI workflow (includes npm audit & bundle leak gates)
└── package.json            # Root npm workspace manifest (Node >=22.13.0)
```

## Implemented vs. Planned Features

### Currently Implemented (`feat/medical-assessment-engine`)

- **Runtime Contracts (`@medforge/schemas`):** Core, provider, Sprint 2 knowledge contracts, plus Sprint 3 assessment contracts (`MCQItem`, `SEQItem`, `OSCEStation`, `.strict()` `LearnerVisible*`, `AssessmentBlueprint`, `QuestionBank`, `AssessmentAttempt`, `AssessmentScore`, `AssessmentFeedback`, `AssessmentPerformanceSummary`, `CohortItemAnalysisResult`, `AIMcqGenerationProposal`, `AISeqGenerationProposal`, `AIOsceGenerationProposal`).
- **Deterministic Knowledge & Assessment Engines (`@medforge/knowledge`, `@medforge/assessment`):** Pure TypeScript verification, BM25 retrieval, blueprint assembly, deterministic offline derivation, MCQ auto-scoring, rubric/OSCE manual scoring, answer-key stripping, analytics, and synthetic software benchmarks.
- **Server-Only Engines (`@medforge/knowledge-server`, `@medforge/assessment-server`, `@medforge/providers-server`):** Isolated `pdfjs-dist` worker ingestion, strict `AIOrchestrator` proposal generation, PHI checks, and in-memory server attempt store.
- **Backend API (`@medforge/api`):** `/health`, `/api/v1/capabilities`, `/api/v1/providers`, `/api/v1/ai/execute`, `/api/v1/knowledge/{ingest,retrieve,validate,enrich}`, and `/api/v1/assessment/{validate,blueprint,generate,attempts}`.
- **Frontend Reference (`@medforge/web`):** AI Mentor, AI Lab Knowledge Engine, and Lab Assessment Studio (mock generation, isolated server attempts, explicit `Pending Manual Grading` indicators) guarded against server/SDK imports.

### Planned Features (Not Yet Implemented)

- OCR for scanned/handwritten notes and persistent multi-document/bank storage (Sprint 4+).
- Distributed Redis rate/attempt stores, full user session auth, and psychometric IRT calibration.
- Educator review workflows transitioning reviewed items cleanly beyond prototype `clinicallyValidated: false`.

## Installation

### Prerequisites

- **Node.js `>=22.13.0`** (Node 22 LTS recommended)
- **npm** (included with Node.js)

### Clone & Install (`main` vs Sprint 3 Branch)

```bash
git clone https://github.com/hermes-nietzesch/Medforge.git
cd Medforge
git checkout feat/medical-assessment-engine
npm ci
```

No `.env` file or API key is required for mock execution, builds, tests, or offline examples. See [docs/AI_PROVIDER_GUIDE.md](docs/AI_PROVIDER_GUIDE.md) and [SECURITY.md](SECURITY.md) before configuring optional live providers.

## Development Commands

| Command | Description |
| --- | --- |
| `npm run dev` / `npm run dev:web` | Start `@medforge/web` Vite dev server on port `3000` |
| `npm run dev:api` | Start `@medforge/api` Hono server on `127.0.0.1:3001` |
| `npm run build:packages` | Build all eight reusable packages in dependency order |
| `npm run build` | Build all packages, `@medforge/api`, and `@medforge/web` |
| `npm run typecheck` | Run TypeScript type checking across all 10 workspaces |
| `npm test` | Run all unit, boundary, example, and API integration tests |
| `npm run examples` | Build packages and execute all 22 offline examples |
| `npm run clean` | Remove build outputs across root and workspaces |

## Documentation

- [Developer Quickstart](docs/DEVELOPER_QUICKSTART.md)
- [Assessment Engine Guide](docs/ASSESSMENT_ENGINE.md)
- [Assessment Blueprints](docs/ASSESSMENT_BLUEPRINTS.md)
- [MCQ Generation and Validation](docs/MCQ_GENERATION_AND_VALIDATION.md)
- [SEQ and OSCE Rubrics](docs/SEQ_AND_OSCE_RUBRICS.md)
- [Assessment Scoring and Analytics](docs/ASSESSMENT_SCORING.md)
- [Assessment Quality Benchmarks](docs/ASSESSMENT_QUALITY_BENCHMARKS.md)
- [Assessment Security](docs/ASSESSMENT_SECURITY.md)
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
- [ADR 0004: Source-Grounded Assessment Engine](docs/decisions/0004-source-grounded-assessment-engine.md)
- [Project Roadmap](docs/ROADMAP.md)
- [Contributing Guide](CONTRIBUTING.md)
- [Security Policy](SECURITY.md)
- [Changelog](CHANGELOG.md)

## Licensing & Disclaimer

MedForge AI is licensed under the **Apache License 2.0** ([LICENSE](LICENSE), SPDX: `Apache-2.0`). See [docs/LICENSING_PROPOSAL.md](docs/LICENSING_PROPOSAL.md).

MedForge AI is provided solely for software engineering and medical education prototyping. None of the metrics, sample schedules, surgical summaries, MCQs, OSCE prompts, or AI outputs are medically reviewed, clinically validated, or suitable for patient care.
