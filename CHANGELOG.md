# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased] — Sprint 0.2: Modular Architecture Foundation (`feat/modular-architecture`)

### Added

- npm workspaces monorepo layout (`apps/web`, `apps/api`, `packages/schemas`, `packages/core`, `packages/providers`) and shared `tsconfig.base.json`.
- `@medforge/schemas` runtime validation contracts using `zod` (`StudyTopic`, `LearningObjective`, `StudySession`, `StudyPlan`, `SourceReference`, `LearningMaterial`, `AssessmentOption`, `AssessmentQuestion`, `LearnerResponse`, `SpecialtyProgress`, `AIProviderRequest`, `AIProviderResponse`, `StructuredError`) with positive/negative tests.
- `@medforge/core` deterministic, framework-independent utilities (`normalizeStudyTopics`, `createStudySession`, `calculateAvailableStudyTime`, `calculateAssessmentScore`, `aggregateProgressBySpecialty`) with unit tests and package-boundary enforcement tests.
- `@medforge/providers` provider-independent abstraction (`AIProvider`, `ProviderIdentity`, `ProviderCapabilities`, `ProviderConfigBoundary`, `ProviderError`, `AbortSignal` support) and deterministic offline `MockAIProvider`.
- `@medforge/api` minimal Hono HTTP API implementing `GET /health`, `GET /api/v1/capabilities`, Zod-validated server env config, restricted development CORS, and `StructuredError` responses, with integration tests.
- Modularized `@medforge/web` components (`AppShell`, `TopBar`, `BottomNav`, `PrototypeBanner`, local SVG `DemoAvatar`, `StatusBadge`), feature screens (`DashboardScreen`, `PlannerScreen`, `LabScreen`, `MentorScreen`, `ProgressScreen`), typed `prototypeFixtures`, and `useNavigation` hook.
- Standalone executable examples (`examples/study-time-calculator.ts`, `examples/assessment-scorer.ts`, `examples/README.md`) and automated example execution tests.
- Architecture and developer documentation: `docs/PACKAGE_BOUNDARIES.md`, `docs/DATA_CONTRACTS.md`, `docs/DEVELOPER_QUICKSTART.md`, and `docs/decisions/0001-monorepo-architecture.md`.

### Changed

- Merged Sprint 0.1 (`feat/open-source-foundation`) into `main` (`07e5211`).
- Upgraded Node.js engine baseline to `>=22.12.0` LTS and upgraded `vitest` to `^5.1.2` and `vite` to `^8.4.1` to remediate the Sprint 0.1 dev-dependency vulnerabilities in `@vitest/mocker` and `tinypool`.
- Replaced external `https://picsum.photos/seed/doctor/200/200` avatar in `TopBar` with a local SVG `DemoAvatar`.
- Connected `@medforge/web` Planner screen to `@medforge/core`'s `calculateAvailableStudyTime` for deterministic offline window calculation while preserving all demo/non-clinical disclaimers.
- Added GitHub Actions dependency vulnerability audit gates (`npm audit --audit-level=high` and `npm audit --omit=dev --audit-level=high`) in `.github/workflows/ci.yml`.
- Hardened `StudyPlanSchema` runtime validation (posting hours ordering, `totalStudyMinutes` sum consistency, unique session IDs, non-overlapping single-day sessions) and `calculateAssessmentScore` integrity checks (rejecting duplicate question IDs, invalid `selectedOptionId`, and unknown `questionId` responses while preserving latest-response-wins).
- Expanded `packages/core/src/boundaries.test.ts` to enforce dependency/import boundaries across all five workspaces and public-entrypoint usage in `examples/*.ts`.
- Clarified in `SECURITY.md`, `docs/PACKAGE_BOUNDARIES.md`, and `packages/providers/src/types.ts` that `ProviderConfigBoundary` is descriptive metadata only and enforceable server-only credential isolation is required in Sprint 1.
- Updated `.github/workflows/ci.yml` to build packages, run dependency audits, typecheck, test, build apps, run developer examples, and guard `apps/web/dist/` against secret leakage across the monorepo.

## [0.1.0] — Sprint 0.1: Open-Source Foundation (Merged to `main`)

### Added

- Official, unmodified Apache License 2.0 text in `LICENSE` (`Apache-2.0`) and `"license": "Apache-2.0"` in `package.json`, with standardized `SPDX-License-Identifier: Apache-2.0` headers across original source files.
- Apache-2.0 license badge and GitHub Actions CI status badge in `README.md`.
- Reproducible `package-lock.json`, Vitest + jsdom + React Testing Library smoke/security tests, and GitHub Actions CI workflow.
- Open-source repository documentation (`README.md`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md`, `CHANGELOG.md`, `docs/ARCHITECTURE.md`, `docs/ROADMAP.md`, `docs/LICENSING_PROPOSAL.md`).
- Global educational prototype / non-clinical disclaimer banner and explicit demonstration-data labeling across Dashboard, Plan, Lab, Mentor, and Progress screens.

### Security

- Completed historical Git and working-tree secret scan using `gitleaks` (`0` real credentials found).
- Removed `loadEnv` and client-bundle `process.env.GEMINI_API_KEY` injection from `vite.config.ts`.
- Removed unused dependencies (`@google/genai`, `express`, `dotenv`, `autoprefixer`, `tsx`, `@types/express`) and hardened `.env.example` and `.gitignore`.

## [0.0.0] — Baseline (`0f2369d`)

### Added

- Initial MedForge AI frontend prototype generated from Google AI Studio template.
