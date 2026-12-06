# Contributing to MedForge AI

Thank you for your interest in contributing to MedForge AI. This document describes the workspace development workflow, technical standards, and security boundaries for contributors.

## Code of Conduct

All contributors and maintainers are expected to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Development Setup

1. Ensure you are running **Node.js `>=22.13.0`** (Node 22 LTS recommended).
2. Clone the repository and install workspace dependencies:

   ```bash
   git clone https://github.com/hermes-nietzesch/Medforge.git
   cd Medforge
   npm ci
   ```

3. Create a feature branch from `main` (or the active sprint branch as directed):

   ```bash
   git checkout -b feat/your-change-name
   ```

## Required Checks Before Opening a Pull Request

```bash
npm run build:packages
npm run typecheck
npm test
npm run build
npm run examples
npm run evaluate
```

## Engineering, Security & Boundary Rules

1. **Respect package dependency boundaries ([docs/PACKAGE_BOUNDARIES.md](docs/PACKAGE_BOUNDARIES.md)):**
   - `@medforge/schemas` has no internal `@medforge/*` dependencies.
   - `@medforge/core` may depend only on `@medforge/schemas`—never React, DOM APIs, Hono, HTTP servers, or AI vendor SDKs.
   - `@medforge/knowledge` stays credential-free and pure TypeScript, depending only on `@medforge/schemas` and `@medforge/core`.
   - `@medforge/knowledge-server` owns `pdfjs-dist` binary PDF parsing and optional AI enrichment via `AIOrchestrator` and may never be imported by `@medforge/web`.
   - `@medforge/assessment` stays pure, credential-free, and browser-safe (`@medforge/schemas`, `@medforge/core`, `@medforge/knowledge`).
   - `@medforge/assessment-server` owns server-only AI assessment generation and answer-key isolated draft/attempt storage and may never be imported by `@medforge/web`.
   - `@medforge/adaptive` stays pure, deterministic, offline, and browser-safe (`@medforge/schemas`, `@medforge/core`, `@medforge/knowledge`, `@medforge/assessment`).
   - `@medforge/adaptive-server` owns authenticated server-side learner state and trusted assessment evidence ingestion and may never be imported by `@medforge/web`.
   - `@medforge/providers` stays credential-free and may depend only on `@medforge/schemas`.
   - `@medforge/evaluation` stays pure, offline, credential-free, and zero-billable-calls (`@medforge/schemas`, `@medforge/core`, `@medforge/knowledge`, `@medforge/assessment`, `@medforge/adaptive`, `@medforge/providers`) — never importing React, Hono, server stores, or live AI vendor SDKs.
   - Live vendor SDK adapters belong exclusively in `@medforge/providers-server` and may never be imported by `@medforge/web`.
2. **Never expose secrets in client bundles or logs:**
   - Never add API keys, tokens, or credentials to tracked files, tests, or fixtures.
   - Never prefix secrets with `VITE_`.
   - Live AI calls must route strictly through `@medforge/api` + `@medforge/providers-server`.
3. **Maintain prototype transparency & medical privacy:**
   - Distinguish mock/simulated output, live unverified AI output, and clinically validated material (none is clinically validated).
   - Never include real patient identifiers or Protected Health Information (PHI) in fixtures, tests, or examples.
4. **Preserve Apache-2.0 licensing:**
   - Include `SPDX-License-Identifier: Apache-2.0` headers in all original source files.
