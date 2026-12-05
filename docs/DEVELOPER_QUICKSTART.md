# Developer Quickstart

This guide explains how to install dependencies, run the frontend and backend API locally without credentials, run standalone examples, and optionally test live providers.

## Prerequisites

- **Node.js `>=22.12.0`** (Node 22 LTS recommended)
- **npm** (bundled with Node.js)

## 1. Install Dependencies

From the repository root:

```bash
npm ci
npm run build:packages
```

> **Note:** Until Sprint 1 is merged into `main`, switch to `feat/ai-provider-integration` after cloning (`git checkout feat/ai-provider-integration`).

## 2. Run the API & Frontend Prototype (Offline Mock Default)

Start the backend API on `http://127.0.0.1:3001`:

```bash
npm run dev:api
```

In a second terminal, start the frontend on `http://localhost:3000`:

```bash
npm run dev:web
```

Vite proxies `/api/*` requests to `http://127.0.0.1:3001`. In AI Mentor, default execution uses `MockAIProvider` with zero credentials or external calls.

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
```
