# Developer Quickstart

This guide explains how to install dependencies, run the frontend and backend API locally without credentials, run standalone examples, and optionally test live providers.

## Prerequisites

- **Node.js `>=22.13.0`** (Node 22 LTS recommended)
- **npm** (bundled with Node.js)

## 1. Install Dependencies

From the repository root:

```bash
npm ci
npm run build:packages
```

> **Note:** On `v0.1.0-alpha.1`, all 13 workspaces (`@medforge/schemas`, `@medforge/core`, `@medforge/knowledge`, `@medforge/assessment`, `@medforge/adaptive`, `@medforge/providers`, `@medforge/evaluation`, `@medforge/providers-server`, `@medforge/knowledge-server`, `@medforge/assessment-server`, `@medforge/adaptive-server`, `@medforge/api`, `@medforge/web`) build and test cleanly offline with zero credentials.

### Platform Notes (Verified Only)
- **Ubuntu Linux (`ubuntu-latest` in GitHub Actions CI, Node 22):** Verified cleanly via `npm ci`, full test/build/examples/evaluate suite, and bundle leak checks.
- **Windows 11 (x64, Node 22):** Verified locally across full test/build/examples/evaluate suite and local browser E2E walkthrough. If a fresh `npm ci` on Windows reports missing optional native Rollup/LightningCSS bindings (`npm/cli#4828`), install them locally without modifying `package-lock.json`: `npm install --no-save --package-lock=false @rolldown/binding-win32-x64-msvc lightningcss-win32-x64-msvc`.
- **macOS:** Not yet independently verified in this release (community verification welcome — see [Good First Issues](./GOOD_FIRST_ISSUES.md)).

## 2. Run the API & Frontend Prototype (Offline Mock & Deterministic Defaults)

Start the backend API on `http://127.0.0.1:3001`:

```bash
npm run dev:api
```

In a second terminal, start the frontend on `http://localhost:3000`:

```bash
npm run dev:web
```

Vite proxies `/api/*` requests to `http://127.0.0.1:3001`. In AI Mentor, default execution uses `MockAIProvider` (live browser AI execution is disabled). In AI Lab, document ingestion, BM25 retrieval, mock draft assessment generation, and server-administered practice attempts run deterministically without AI keys.

## 3. Run Standalone Developer Examples

```bash
npm run examples
```

See [examples/README.md](../examples/README.md) for all offline and optional live examples.

## 4. Optional Live Provider Testing

To test a live server-side adapter via `@medforge/api`, set `ENABLE_LIVE_AI=true`, `AI_API_AUTH_TOKEN`, `AI_PROVIDER`, and that provider's API key + model in your local server environment (never in `VITE_*` variables). See [docs/AI_PROVIDER_GUIDE.md](AI_PROVIDER_GUIDE.md).

## 5. Run Full Verification Suite

```bash
npm run typecheck
npm test
npm run build
npm run examples
npm run evaluate
```
