# ADR 0001: Monorepo Architecture with npm Workspaces

- **Status:** Accepted (Sprint 0.2)
- **Date:** 2026-12-05
- **Context:** MedForge AI started in Sprint 0.1 as a single-file Vite + React prototype (`src/App.tsx`). To fulfill the project vision of serving both as a standalone medical education reference app and as reusable, provider-independent infrastructure, domain contracts, scheduling/assessment utilities, provider interfaces, frontend UI, and backend API boundaries needed clean separation.

## Decision

Adopt an **npm workspaces monorepo** (`apps/web`, `apps/api`, `packages/schemas`, `packages/core`, `packages/providers`) using native npm tooling, strict TypeScript project configuration (`tsconfig.base.json` with `NodeNext`), and Node.js `>=22.12.0` LTS.

## Alternatives Considered

1. **Single-package folder split (`src/core`, `src/api`, `src/web`):**
   - Simpler initially, but does not enforce explicit dependency graphs, separate `package.json` manifests, or independent public package entry points (`exports` / `types`).
2. **External monorepo orchestrators (Turborepo / Nx / pnpm):**
   - Adds extra tooling and configuration overhead premature for a 5-workspace foundation when native `npm workspaces` and simple explicit scripts suffice.

## Consequences

### Positive

- Clear dependency boundaries enforced via separate `package.json` manifests and automated boundary tests.
- Reusable packages (`@medforge/schemas`, `@medforge/core`, `@medforge/providers`) compile independently and execute in Node.js without React or HTTP framework dependencies.
- Upgrades Node.js baseline to `>=22.12.0` and `vitest` to `^5.1.2`, resolving Sprint 0.1 dev-dependency security advisories.

### Trade-offs

- Contributors must run `npm run build:packages` (automatically chained in root `typecheck`, `test`, `build`, and `examples` scripts) when modifying `packages/*` so `dist/` declarations stay current for downstream workspaces.
- Workspace packages remain `"private": true` until versioning, release automation, and public npm publishing are explicitly authorized.
