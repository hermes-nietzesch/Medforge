# Contributing to MedForge AI

Thank you for your interest in contributing to MedForge AI. This document describes the development workflow, technical standards, and scope boundaries for contributors.

## Code of Conduct

All contributors and maintainers are expected to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Development Setup

1. Ensure you are running **Node.js `>=20.0.0`** (Node 22 LTS recommended).
2. Fork and clone the repository:

   ```bash
   git clone https://github.com/hermes-nietzesch/Medforge.git
   cd Medforge
   ```

3. Install exact dependencies:

   ```bash
   npm ci
   ```

4. Create a feature branch from `main`:

   ```bash
   git checkout -b feat/your-change-name
   ```

## Required Checks Before Opening a Pull Request

Every pull request must pass all local verification checks and GitHub Actions CI:

```bash
npm run typecheck
npm test
npm run build
```

## Engineering & Security Rules

1. **Never expose secrets in client bundles:**
   - Never add API keys, tokens, or credentials to tracked files.
   - Never inject secret environment variables into Vite via `define` in `vite.config.ts`.
   - Never prefix secret keys with `VITE_` (Vite exposes `VITE_*` variables to browser JavaScript).
   - Future live AI integrations must run behind a server-side proxy as described in [SECURITY.md](SECURITY.md) and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
2. **Maintain prototype transparency:**
   - Any simulated or hardcoded data in the UI must be explicitly labeled as demonstration data.
   - Never display copy implying a specific AI model (such as Claude, Gemini, or GPT) processed user data unless an actual server-backed request occurred.
   - Never claim clinical validation or diagnostic accuracy.
3. **Preserve existing licensing headers:**
   - Preserve existing `SPDX-License-Identifier` headers in source files.
   - Do not add dependencies with incompatible licenses without maintainer review (see [docs/LICENSING_PROPOSAL.md](docs/LICENSING_PROPOSAL.md)).
4. **Keep pull requests focused:**
   - Match the current sprint scope and avoid unrelated UI redesigns or unapproved architectural changes.

## Pull Request Process

1. Ensure `git status` contains only intentional changes (no `.env*`, build artifacts, or temporary files).
2. Include a clear summary of what changed, why, and which commands you ran to verify.
3. Wait for maintainer/architect review before merging into `main`.
