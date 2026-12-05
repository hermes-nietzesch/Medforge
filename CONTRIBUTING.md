# Contributing to MedForge AI

Thank you for your interest in contributing to MedForge AI. This document describes the workspace development workflow, technical standards, and architectural boundaries for contributors.

## Code of Conduct

All contributors and maintainers are expected to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Development Setup

1. Ensure you are running **Node.js `>=22.12.0`** (Node 22 LTS recommended).
2. Fork and clone the repository:

   ```bash
   git clone https://github.com/hermes-nietzesch/Medforge.git
   cd Medforge
   ```

3. Install workspace dependencies:

   ```bash
   npm ci
   ```

4. Create a feature branch from `main` (or the active sprint base branch as directed):

   ```bash
   git checkout -b feat/your-change-name
   ```

## Required Checks Before Opening a Pull Request

Every pull request must pass all local workspace checks and GitHub Actions CI:

```bash
npm run build:packages
npm run typecheck
npm test
npm run build
npm run examples
```

## Engineering, Security & Boundary Rules

1. **Respect package dependency boundaries ([docs/PACKAGE_BOUNDARIES.md](docs/PACKAGE_BOUNDARIES.md)):**
   - `@medforge/schemas` has no internal `@medforge/*` dependencies.
   - `@medforge/core` may depend only on `@medforge/schemas`—never React, DOM APIs, Hono, HTTP servers, or AI vendor SDKs.
   - `@medforge/providers` may depend only on `@medforge/schemas` (and optionally `@medforge/core` only if strictly needed).
   - `@medforge/web` must never import `@medforge/api` or server-only secrets.
2. **Never expose secrets in client bundles:**
   - Never add API keys, tokens, or credentials to tracked files.
   - Never inject secret environment variables into Vite via `define` in `apps/web/vite.config.ts`.
   - Never prefix secret keys with `VITE_`.
   - Future live AI integrations must run exclusively behind `@medforge/api` as described in [SECURITY.md](SECURITY.md).
3. **Maintain prototype transparency:**
   - Simulated or hardcoded UI data must remain explicitly labeled as demonstration data.
   - Never display copy implying a specific AI model processed user data unless an actual server-backed request occurred.
   - Never include real patient identifiers or Protected Health Information (PHI) in fixtures, tests, or examples.
4. **Preserve Apache-2.0 licensing:**
   - Include `SPDX-License-Identifier: Apache-2.0` headers in new original source files.
   - Verify license compatibility before adding dependencies (see [docs/LICENSING_PROPOSAL.md](docs/LICENSING_PROPOSAL.md)).

## Pull Request Process

1. Ensure `git status` contains only intentional changes (no `.env*`, `dist/`, or temporary files) and `git diff --check` reports zero issues.
2. Include a clear summary of affected workspaces, why the change was made, and the exact commands run to verify.
3. Wait for maintainer/architect review before merging into `main`.
