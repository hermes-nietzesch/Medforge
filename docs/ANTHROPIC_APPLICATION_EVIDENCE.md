# MedForge AI — Draft Evidence Document for Future Anthropic Claude for Open Source Application

> **Status:** Draft factual evidence document prepared for independent review prior to any future submission. **This application has NOT been submitted.** All figures below reflect actual verified repository state as of release candidate `v0.1.0-alpha.1`.

## 1. Project Identity & Mission

- **Project Name:** MedForge AI
- **Repository URL:** https://github.com/hermes-nietzesch/Medforge
- **Proposed Initial Alpha Release:** `v0.1.0-alpha.1`
- **Software License:** Apache License 2.0 (`LICENSE`)
- **Mission:** Build an open-source, offline-first, provider-independent medical education framework combining source-grounded knowledge processing, structured assessments, explainable adaptive learning, and reproducible evaluation — prioritizing scientific honesty, provenance traceability, and strict safety boundaries over black-box claims.

## 2. Technical Contributions & Reusable Package Architecture

MedForge is architected as a **13-workspace TypeScript monorepo** with strict, test-enforced package boundaries:
- **Pure, Credential-Free Packages (7):** `@medforge/schemas`, `@medforge/core`, `@medforge/knowledge`, `@medforge/assessment`, `@medforge/adaptive`, `@medforge/providers`, `@medforge/evaluation`.
- **Server-Only Isolation Packages (4):** `@medforge/providers-server` (Anthropic, OpenAI, Gemini adapters + `AIOrchestrator`), `@medforge/knowledge-server` (isolated `node:worker_threads` `pdfjs-dist` extraction), `@medforge/assessment-server` (workflow-bound drafts & answer-key isolated attempt store), `@medforge/adaptive-server` (authenticated learner state store).
- **Reference Applications (2):** `@medforge/api` (Hono HTTP API) and `@medforge/web` (React 19 / Vite 8 / Tailwind v4 prototype).

## 3. Anthropic Adapter Implementation

- **Adapter Source Path:** `packages/providers-server/src/adapters/anthropic.ts` using the official `@anthropic-ai/sdk` (`v1.17.0`, Apache-2.0).
- **Safety & Reliability Controls:**
  - Server-only runtime guard (`assertServerRuntime()`), Vite bundler guard (`forbidServerOnlyImports()`), AST workspace boundary tests, and CI bundle leak scans ensuring `@anthropic-ai/sdk` and `ANTHROPIC_API_KEY` never enter browser bundles.
  - Implicit SDK retries disabled (`maxRetries: 0`), orchestrated via `AIOrchestrator` with hard total execution deadlines, structured error normalization, and zero silent mock fallback on malformed live responses.
  - Task-specific structured output contracts for `study-plan`, `note-summary`, `knowledge-extraction`, and `assessment-{mcq,seq,osce}-generation`.
- **Verification Honesty:** `AnthropicProvider` is implemented and verified through **mocked SDK unit/integration tests only**. **Claude has NOT yet been live-tested against the Anthropic API** in CI or offline evaluation (`status: "not-run"`, `0` live/billable requests made).

## 4. Medical Education Workflows & Reproducible Evaluation Methodology

- **Source Grounding:** Deterministic UTF-16 span verification, SHA-256 content identity hashing, page-range resolution, and lexical BM25 retrieval (`8` synthetic documents, `11` chunks, `10` evaluated queries: Precision@3 `37.5%`, Recall@3 `75%`, MRR `68.75%`, zero-relevance true negative rate `100%`, with documented lexical limitations on medical abbreviations, synonyms, and negation).
- **Assessment & Adaptive Integrity:** Server-side answer-key isolation (`36/36` synthetic assessment benchmark cases), Beta-Bernoulli mastery with explicit uncertainty, DAG prerequisite routing, bounded SM-2 scheduling, and append-only replay (`33/33` synthetic adaptive benchmark cases).
- **Reproducible Offline Evaluation (`@medforge/evaluation`):** 11-level validation taxonomy, 12 candidate reference sources (zero copyrighted redistribution), 64 provisional multi-specialty evaluation cases, 10-category adversarial hallucination/abstention fixtures, role-gated & comprehensive-fingerprint-bound human review workflow, and deterministic JSON/Markdown/CSV reports (`npm run evaluate`).

## 5. Genuine Current Project Status & Metrics

- **Stage:** Initial open-source alpha pre-release (`v0.1.0-alpha.1`).
- **Maintainer / Contributors:** 1 project maintainer (`@hermes-nietzesch`); zero fabricated external adoption, stars, forks, or download claims.
- **Automated Verification:** `173` automated tests passing across `13` workspaces (`npm test`), `45` offline developer examples passing (`npm run examples`), `0` high/critical dependency vulnerabilities, and `0` leaked secrets (`gitleaks v8.30.1`).
- **Human Medical Educator Reviews Completed:** `0 / 64` (all cases explicitly `provisional-unverified`, `medicallyReviewed: false`).
- **Clinical Validation & Human Learning Efficacy:** `false` (explicitly out of scope for alpha prototype).

## 6. Planned Use of Claude for Continued Development & Evaluation

If supported in the future through Claude for Open Source:
1. Execute budgeted, reproducible **live provider evaluation** of `AnthropicProvider` on the 64-case reference dataset and 10-category adversarial hallucination/abstention suite (measuring real structured-output compliance, citation grounding, abstention behavior, latency, and token cost).
2. Accelerate engineering polish on post-alpha roadmap items (persistent storage, accessibility test coverage, and educator review workflow tooling) while preserving independent human medical-educator review as the sole authority for medical accuracy.
