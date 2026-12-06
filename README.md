# MedForge AI

[![License](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)
[![CI](https://github.com/hermes-nietzesch/Medforge/actions/workflows/ci.yml/badge.svg)](https://github.com/hermes-nietzesch/Medforge/actions/workflows/ci.yml)

> **Medical Education Prototype (`0.7.0-dev` — Sprint 5: Medical Accuracy, Educational Quality & Reproducible Evaluation)**
>
> **Educational & Informational Use Only:** MedForge AI is an early-stage educational software prototype. It is **not** a medical device, clinical decision-support system, or validated diagnostic/therapeutic tool. Do not use it for patient care or clinical decision-making.

## Project Overview

MedForge AI is an open-source, modular, provider-independent medical education intelligence framework.

On `feat/medical-educational-validation` (Sprint 5), MedForge adds reproducible offline medical & educational evaluation (`@medforge/evaluation`) alongside Sprints 1–4:

- Shared runtime contracts (`@medforge/schemas`) — including 11-level validation taxonomy and evaluation contracts (`packages/schemas/src/evaluation.ts`) — and deterministic educational utilities (`@medforge/core`).
- Reproducible offline medical & educational evaluation engine (`@medforge/evaluation`): 12-source candidate medical reference registry (`sourceRegistry.ts`, zero copyrighted redistribution), 64-case multi-specialty reference dataset (`dataset.ts`, 6 specialties, 5 contamination-controlled splits, 8 task types, all `provisional-unverified`), automated claim & evidence attribution screening (`claimEvaluation.ts`, `evidenceEvaluation.ts`), MCQ/SEQ/OSCE quality & rubric checks (`assessmentEvaluation.ts`), role-gated & content-version-bound human medical-review workflow (`reviewWorkflow.ts`), Heart Failure pathway sequencing & gap audit (`educationalEvaluation.ts`), 10-category adversarial hallucination/abstention suite (`hallucinationEvaluation.ts`), offline `MockAIProvider` comparison with live providers explicitly marked `not-run` (`providerEvaluation.ts`), transparent numerator/denominator metrics (`metrics.ts`), and deterministic JSON/Markdown/CSV reporting (`reporting.ts`).
- Offline-first source-grounded knowledge engine (`@medforge/knowledge`): conservative medical text normalization, source-aware chunking with globally unique document-scoped chunk IDs, shared internal source integrity validation (`validateSourceIntegrity`), SHA-256 content + extracted-text identity hashing, multi-page evidence span verification, truthful `evidenceCoverage` reporting, lexical BM25 retrieval (`runSyntheticRetrievalBenchmark`), and deduplication.
- Server-only document ingestion & optional enrichment (`@medforge/knowledge-server`): isolated `node:worker_threads` text-based PDF parsing (`pdfjs-dist@6.5.438`) with V8 heap `resourceLimits`, hard `worker.terminate()` timeouts/cancellation, bounded extraction concurrency, Unicode-aware scanned-PDF detection, plus optional task-specific `AIKnowledgeEnrichmentProposal` enrichment through `AIOrchestrator` (never falling back to simulated output on malformed live responses).
- Deterministic, browser-safe medical assessment engine (`@medforge/assessment`) and server-only assessment administration (`@medforge/assessment-server`): schema + evidence validation, seeded blueprint assembly, `InMemoryQuestionBank`, offline source-grounded MCQ/SEQ/OSCE derivation, workflow-bound `InMemoryAssessmentDraftStore`, `InMemoryAssessmentAttemptStore`, genuine author/learner/examiner privilege separation, and 36-case synthetic quality benchmark.
- Deterministic, explainable adaptive learning engine (`@medforge/adaptive`): weighted Beta-Bernoulli mastery estimation with explicit epistemic uncertainty ($\sigma$), `null` cold-start scores, repeated-item decay/capping, validated DAG prerequisite graphs with cycle detection and topological sorting, 8-category knowledge gap detection, bounded idempotent SM-2 spaced repetition, 6-component bounded learning prioritization, 11-action explainable recommendations, realistic daily study scheduling extending `@medforge/core`, metadata-only targeted reassessment selection (zero answer keys), deterministic learning history replay, and a 12-case synthetic adaptive benchmark suite (`runSyntheticAdaptiveBenchmark`).
- Server-only adaptive learner state store (`@medforge/adaptive-server`): `assertAdaptiveServerRuntime` browser guard, `InMemoryAdaptiveLearnerStore` with SHA-256 hashed 192-bit `learnerAccessToken` (`timingSafeEqual`), server-resolved assessment evidence via `@medforge/assessment-server` (`getTrustedAttemptForLearner`), practice-only history import safeguards, and bounded capacity/TTL/deletion controls.
- Credential-free provider abstractions & deterministic `MockAIProvider` (`@medforge/providers`) alongside server-only `AnthropicProvider`, `GeminiProvider`, and `OpenAIProvider` (`@medforge/providers-server`).
- HTTP endpoints (`@medforge/api`) covering `/api/v1/ai/execute`, `/api/v1/knowledge/{ingest,retrieve,validate,enrich}`, `/api/v1/assessment/{validate,blueprint,generate,drafts,attempts}`, and `/api/v1/adaptive/learners/*`.
- A modular React reference frontend (`@medforge/web`) connecting **Dashboard Adaptive Pathway & Beginner Onboarding**, **AI Mentor**, **AI Lab Knowledge Engine**, and **Lab Assessment Studio** intentionally to dedicated backend APIs (mock-only in browser, zero automatic API calls on mount, and strict Vite/CI bundle isolation).

## Current Development Status

- **Main Branch (`main`):** Sprint 4 (`0.6.0-dev`) merged (`c7c986a`).
- **Active Development Branch (`feat/medical-educational-validation`):** Sprint 5 (`0.7.0-dev`) — medical accuracy, educational quality & reproducible offline evaluation (`medicallyReviewed: false`, `clinicallyValidated: false`, `humanLearningEfficacyProven: false`).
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
│   ├── adaptive/           # @medforge/adaptive — deterministic mastery, DAG prerequisites, gaps, SM-2 review, priority, study planning
│   ├── adaptive-server/    # @medforge/adaptive-server — server-only authenticated learner store & server-resolved evidence ingestion
│   ├── providers/          # @medforge/providers — AIProvider interface, ProviderRegistry, MockAIProvider
│   ├── evaluation/         # @medforge/evaluation — offline medical & educational evaluation engine, 64-case dataset & reporting
│   └── providers-server/   # @medforge/providers-server — server-only Anthropic/Gemini/OpenAI adapters & AIOrchestrator
├── examples/               # 45 offline standalone examples + optional live server example + synthetic fixtures
├── docs/                   # Architecture, guides, knowledge/assessment/adaptive docs, API reference, threat model, ADRs
├── .github/                # GitHub Actions CI workflow (includes npm audit & bundle leak gates)
└── package.json            # Root npm workspace manifest (Node >=22.13.0)
```

## Implemented vs. Planned Features

### Currently Implemented (`feat/adaptive-learning-engine`)

- **Runtime Contracts (`@medforge/schemas`):** Core, provider, Sprint 2 knowledge contracts, Sprint 3 assessment contracts, plus Sprint 4 adaptive learning contracts (`LearnerProfile`, `LearnerPreferences`, `LearnerKnowledgeState`, `TopicMasteryState`, `ConceptMasteryState`, `MasteryEvidence`, `LearningGraph`, `KnowledgeGap`, `ReviewCard`, `ReviewState`, `ReviewEvent`, `ReviewSchedule`, `LearningPriority`, `LearningRecommendation`, `AdaptiveStudyPlan`, `ReassessmentRecommendation`, `LearnerProgressSnapshot`, `AdaptiveLearningPolicy`).
- **Deterministic Knowledge, Assessment & Adaptive Engines (`@medforge/knowledge`, `@medforge/assessment`, `@medforge/adaptive`):** Pure TypeScript verification, BM25 retrieval, blueprint assembly, offline generation, scoring, mastery estimation, DAG prerequisite readiness, spaced repetition, prioritization, study planning, and synthetic benchmarks.
- **Server-Only Engines (`@medforge/knowledge-server`, `@medforge/assessment-server`, `@medforge/adaptive-server`, `@medforge/providers-server`):** Isolated `pdfjs-dist` worker ingestion, strict `AIOrchestrator` proposal generation, workflow-bound assessment drafts/attempts, and authenticated learner state storage.
- **Backend API (`@medforge/api`):** `/health`, `/api/v1/capabilities`, `/api/v1/providers`, `/api/v1/ai/execute`, `/api/v1/knowledge/{ingest,retrieve,validate,enrich}`, `/api/v1/assessment/{validate,blueprint,generate,drafts,attempts}`, and `/api/v1/adaptive/learners/*`.
- **Frontend Reference (`@medforge/web`):** Dashboard Beginner Onboarding & Adaptive Pathway Card, AI Mentor, AI Lab Knowledge Engine, and Lab Assessment Studio guarded against server/SDK imports.

### Planned Features (Not Yet Implemented)

- OCR for scanned/handwritten notes and persistent multi-document/bank/learner database storage (Sprint 5+).
- Distributed Redis rate/attempt/learner stores, full user session auth, and psychometric IRT/FSRS calibration.
- Educator review workflows transitioning reviewed items cleanly beyond prototype `clinicallyValidated: false`.

## Installation

### Prerequisites

- **Node.js `>=22.13.0`** (Node 22 LTS recommended)
- **npm** (included with Node.js)

### Clone & Install (`main` vs Sprint 4 Branch)

```bash
git clone https://github.com/hermes-nietzesch/Medforge.git
cd Medforge
git checkout feat/adaptive-learning-engine
npm ci
```

No `.env` file or API key is required for mock execution, builds, tests, or offline examples. See [docs/AI_PROVIDER_GUIDE.md](docs/AI_PROVIDER_GUIDE.md) and [SECURITY.md](SECURITY.md) before configuring optional live providers.

## Development Commands

| Command | Description |
| --- | --- |
| `npm run dev` / `npm run dev:web` | Start `@medforge/web` Vite dev server on port `3000` |
| `npm run dev:api` | Start `@medforge/api` Hono server on `127.0.0.1:3001` |
| `npm run build:packages` | Build all ten reusable packages in dependency order |
| `npm run build` | Build all packages, `@medforge/api`, and `@medforge/web` |
| `npm run typecheck` | Run TypeScript type checking across all 13 workspaces |
| `npm test` | Run all unit, boundary, example, and API integration tests |
| `npm run evaluate` | Build packages and run the reproducible offline Sprint 5 evaluation suite (0 billable calls) |
| `npm run examples` | Build packages and execute all 45 offline examples |
| `npm run clean` | Remove build outputs across root and workspaces |

## Documentation

- [Evaluation Framework](docs/EVALUATION_FRAMEWORK.md)
- [Medical Source Policy](docs/MEDICAL_SOURCE_POLICY.md)
- [Medical Evaluation Dataset](docs/MEDICAL_EVALUATION_DATASET.md)
- [Medical Review Guidelines](docs/MEDICAL_REVIEW_GUIDELINES.md)
- [Assessment Quality Evaluation](docs/ASSESSMENT_QUALITY_EVALUATION.md)
- [Hallucination & Abstention Evaluation](docs/HALLUCINATION_AND_ABSTENTION_EVALUATION.md)
- [Provider Evaluation](docs/PROVIDER_EVALUATION.md)
- [Educational Pathway Evaluation](docs/EDUCATIONAL_PATHWAY_EVALUATION.md)
- [Usability Evaluation (Internal Walkthrough)](docs/USABILITY_EVALUATION.md)
- [Pilot Testing Protocol](docs/PILOT_TESTING_PROTOCOL.md)
- [Validation Limitations](docs/VALIDATION_LIMITATIONS.md)
- [Developer Quickstart](docs/DEVELOPER_QUICKSTART.md)
- [Adaptive Learning Engine Guide](docs/ADAPTIVE_LEARNING_ENGINE.md)
- [Learner Knowledge Model](docs/LEARNER_KNOWLEDGE_MODEL.md)
- [Mastery Estimation](docs/MASTERY_ESTIMATION.md)
- [Learning Prerequisites](docs/LEARNING_PREREQUISITES.md)
- [Spaced Repetition](docs/SPACED_REPETITION.md)
- [Learning Prioritization](docs/LEARNING_PRIORITIZATION.md)
- [Personalized Study Planning](docs/PERSONALIZED_STUDY_PLANNING.md)
- [Adaptive Learning Benchmarks](docs/ADAPTIVE_LEARNING_BENCHMARKS.md)
- [Learner Data Security](docs/LEARNER_DATA_SECURITY.md)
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
- [ADR 0005: Explainable Adaptive Learning Engine](docs/decisions/0005-explainable-adaptive-learning-engine.md)
- [Project Roadmap](docs/ROADMAP.md)
- [Contributing Guide](CONTRIBUTING.md)
- [Security Policy](SECURITY.md)
- [Changelog](CHANGELOG.md)

## Licensing & Disclaimer

MedForge AI is licensed under the **Apache License 2.0** ([LICENSE](LICENSE), SPDX: `Apache-2.0`). See [docs/LICENSING_PROPOSAL.md](docs/LICENSING_PROPOSAL.md).

MedForge AI is provided solely for software engineering and medical education prototyping. None of the metrics, sample schedules, surgical summaries, MCQs, OSCE prompts, or AI outputs are medically reviewed, clinically validated, or suitable for patient care.
