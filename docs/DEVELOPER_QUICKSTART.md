# Developer Quickstart

This guide explains how to install dependencies, run the frontend and API locally, reuse MedForge packages, and run verification checks.

## Prerequisites

- **Node.js `>=22.12.0`** (Node 22 LTS recommended)
- **npm** (bundled with Node.js)

## 1. Install Dependencies

From the repository root:

```bash
npm ci
npm run build:packages
```

> **Note:** Until Sprint 0.2 is merged into `main`, switch to `feat/modular-architecture` after cloning (`git checkout feat/modular-architecture`).

## 2. Run the Frontend Prototype (`@medforge/web`)

```bash
npm run dev:web
```

Vite serves the educational prototype at `http://localhost:3000`. All screens run offline with demonstration data and zero AI API calls.

## 3. Run the Minimal Backend API (`@medforge/api`)

```bash
npm run dev:api
```

By default, `@medforge/api` listens on `http://127.0.0.1:3001` and exposes:

- `GET /health`
- `GET /api/v1/capabilities`

Optional environment variables (defaults apply automatically in development):

- `PORT` (default `3001`)
- `CORS_ALLOWED_ORIGINS` (comma-separated URLs, default `http://localhost:3000,http://127.0.0.1:3000`; `*` is rejected)
- `ENABLE_LIVE_AI` (must remain unset or `false` in Sprint 0.2)

## 4. Run Standalone Developer Examples

```bash
npm run examples
```

See [examples/README.md](../examples/README.md) for details on `study-time-calculator.ts` and `assessment-scorer.ts`.

## 5. Use `@medforge/core` and `@medforge/providers` in Your Own Code

```ts
import {calculateAvailableStudyTime} from '@medforge/core';
import {createMockProvider} from '@medforge/providers';

const slots = calculateAvailableStudyTime({
  dayStart: '06:00',
  dayEnd: '21:00',
  commitments: [{label: 'Ward Rounds', startTime: '08:00', endTime: '14:00'}],
});

const provider = createMockProvider();
const simulated = await provider.execute({
  requestId: 'req-1',
  task: 'study-plan',
  prompt: 'Outline a 2-hour surgical anatomy review.',
  topicIds: [],
});
```

## 6. Run All Verification Checks

```bash
npm run typecheck
npm test
npm run build
npm run examples
```
