# MedForge AI `v0.1.0-alpha.1` — Initial Open-Source Release

> **Alpha Pre-Release & Non-Clinical Warning:** `v0.1.0-alpha.1` is MedForge AI's first formal open-source **alpha pre-release**. It is **not** a production-ready multi-tenant platform, **not** a medical device, **not** a clinical decision-support system, **not** a validated diagnostic or treatment tool, **not** clinically validated, and **not** a proven method for improving medical examination outcomes. Packages remain `private: true` in this source release (no npm publication).

## 1. Release Overview

MedForge AI `v0.1.0-alpha.1` packages a 13-workspace, offline-first, provider-independent TypeScript monorepo for source-grounded medical education research and software development (`173` automated tests passing across `13` workspaces, `45` offline developer examples passing):

- **AI Provider Architecture (`@medforge/providers`, `@medforge/providers-server`):** Credential-free `MockAIProvider` and `ProviderRegistry` alongside server-only adapters for Anthropic (`packages/providers-server/src/adapters/anthropic.ts`, `@anthropic-ai/sdk`), OpenAI (`openai`), and Google Gemini (`@google/genai`) with `AIOrchestrator` hard execution deadlines, disabled implicit SDK retries, and zero silent mock fallback on malformed live responses.
- **Source-Grounded Knowledge Engine (`@medforge/knowledge`, `@medforge/knowledge-server`):** Conservative medical text normalization, isolated `node:worker_threads` text PDF extraction (`pdfjs-dist@6.5.438`) with heap/timeout limits and scanned-PDF detection (`OCR_REQUIRED`), SHA-256 content identity hashing, exact UTF-16 span & page-range provenance verification, and lexical BM25 retrieval (`8` synthetic documents, `11` chunks, `10` evaluated queries: Precision@3 `37.5%`, Recall@3 `75%`, MRR `68.75%`, zero-relevance true negative rate `100%`; known lexical limitations on medical abbreviations, synonyms, and negation).
- **Medical Assessment Engine (`@medforge/assessment`, `@medforge/assessment-server`):** Schema and evidence validation for MCQ, SEQ, and OSCE items, seeded blueprint assembly, offline source-grounded item derivation (with normalized duplicate-prompt prevention and explicit partial/insufficient fulfillment), server-held workflow-bound drafts (`InMemoryAssessmentDraftStore`), answer-key isolated learner attempts (`InMemoryAssessmentAttemptStore`), examiner/author/learner role separation, and `36/36` synthetic quality benchmark cases.
- **Explainable Adaptive Learning Engine (`@medforge/adaptive`, `@medforge/adaptive-server`):** Weighted Beta-Bernoulli mastery estimation with explicit uncertainty ($\sigma$), `null` cold-start scores, DAG prerequisite graphs, 8-category knowledge gap detection, bounded SM-2 spaced repetition, realistic daily study scheduling, append-only history replay, authenticated in-memory learner store (`X-Learner-Token`), and `33/33` synthetic adaptive benchmark cases.
- **Reproducible Evaluation Framework (`@medforge/evaluation`):** Explicit 11-level validation taxonomy, 12-source candidate medical reference registry (metadata/license only), 64-case multi-specialty provisional dataset, automated claim/evidence/assessment quality screening, role-gated & comprehensive-fingerprint-bound human review workflow, 10-category offline adversarial hallucination suite, offline `MockAIProvider` comparison (`liveBillableRequestsMade: 0`), and JSON/Markdown/CSV report generation (`npm run evaluate`).
- **Reference Applications (`@medforge/api`, `@medforge/web`):** Hono HTTP API and modular React 19 / Vite 8 / Tailwind v4 reference UI running completely offline without API credentials.

## 2. Versioning Policy

- **Repository Release Version:** `v0.1.0-alpha.1` (GitHub source release candidate).
- **Internal Workspace Development Versions:** Individual workspace `package.json` versions (`0.1.0-dev`–`0.7.0-dev`) remain internal `private: true` development versions locked coherently in `package-lock.json` until a future npm publishing strategy is separately authorized.

## 3. Offline Quickstart

```bash
git clone https://github.com/hermes-nietzesch/Medforge.git
cd Medforge
npm ci
npm run build:packages
npm run dev:api   # Terminal 1 (http://127.0.0.1:3001)
npm run dev:web   # Terminal 2 (http://localhost:3000)
```

Run verification & offline evaluation without credentials:
```bash
npm run typecheck && npm test && npm run build && npm run examples && npm run evaluate
```

## 4. Security Model Highlights

- Strict browser/server boundary enforcement (`forbidServerOnlyImports()` in Vite, runtime `assert*ServerRuntime()` guards, AST import tests in `boundaries.test.ts`, and CI bundle leak scans).
- Zero live AI calls by default (`ENABLE_LIVE_AI=false`); live server execution requires Bearer auth (`AI_API_AUTH_TOKEN`), post-auth rate limiting, and streaming body limits.
- Heuristic PHI friction checks (`detectPotentialPatientIdentifiers`) across prompts and documents (explicitly `guaranteesAnonymization: false`).

## 5. Known Limitations

- **Zero external human medical-educator reviews (`0/64`):** All 64 reference cases and demo items remain `provisional-unverified` (`medicallyReviewed: false`).
- **No clinical validation or learning efficacy proof:** `clinicallyValidated: false`, `humanLearningEfficacyProven: false`.
- **No live AI provider comparative benchmarks:** Live providers (`anthropic`, `openai`, `gemini`) are verified only via mocked SDK tests and marked `not-run` in offline evaluation.
- **In-memory single-instance server stores:** Drafts, attempts, learner states, and rate limiters reset on server restart; persistent storage and multi-user auth are planned post-alpha.
- **UI polish items:** Interactive prerequisite graph visualization is deferred post-alpha; deterministic offline MCQ generation on long prose can truncate long options near ~200 characters.

## 6. Contribution Opportunities & Roadmap

See [CONTRIBUTING.md](CONTRIBUTING.md), [docs/GOOD_FIRST_ISSUES.md](docs/GOOD_FIRST_ISSUES.md), and [docs/ROADMAP.md](docs/ROADMAP.md).
