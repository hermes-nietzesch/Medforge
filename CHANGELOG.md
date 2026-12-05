# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased] — Sprint 1: Provider-Independent AI Integration (`feat/ai-provider-integration`)

### Added

- `@medforge/providers-server` server-only workspace implementing `AnthropicProvider` (`@anthropic-ai/sdk`), `GeminiProvider` (`@google/genai`), `OpenAIProvider` (`openai`), `loadProviderConfig`, `createServerProviderRegistry`, `describeProviderAvailability`, `AIOrchestrator`, `normalizeProviderSdkError`, and `assertServerRuntime`.
- `ProviderRegistry` and `createDefaultRegistry` in `@medforge/providers` with explicit selection and zero silent cross-provider fallback.
- Extended `@medforge/schemas` (`ExecutionModeSchema`, `TokenUsageSchema`, `ValidationStatusSchema`, `ContentProvenanceSchema`, `StructuredEducationalContentSchema`, `StructuredErrorCategorySchema`) distinguishing schema validity, AI generation, source grounding, medical review, and clinical validation.
- Best-effort `detectPotentialPatientIdentifiers` safety friction helper in `@medforge/core` (explicitly documenting `guaranteesAnonymization: false`).
- `@medforge/api` endpoints `GET /api/v1/providers` and `POST /api/v1/ai/execute` with Bearer token auth for live execution, body/token caps, task allowlists, single-instance in-memory rate/concurrency limiters, and sanitized `StructuredError` responses.
- AI Mentor reference integration in `@medforge/web` (`MentorScreen` + `mentorClient.ts`) with mock/live indicator, medical privacy warning, client-side PHI friction check, submit/cancel controls, structured response card, and `forbidServerOnlyImports()` Vite bundler guard.
- Four new provider examples in `examples/` (`provider-mock-execution.ts`, `provider-registry-selection.ts`, `provider-errors-and-cancellation.ts`, `provider-live-server-execution.ts`).
- Documentation: `docs/AI_PROVIDER_GUIDE.md`, `docs/PROVIDER_IMPLEMENTATION_GUIDE.md`, `docs/API_REFERENCE.md`, `docs/MEDICAL_PRIVACY_THREAT_MODEL.md`, and `docs/decisions/0002-server-only-provider-architecture.md`.

### Changed

- Merged Sprint 0.2 (`feat/modular-architecture`) into `main` (`be9dac7`).
- Strengthened `packages/core/src/boundaries.test.ts` to inspect static, side-effect, re-export, dynamic `import()`, `require()`, and relative-path bypasses across all 6 workspaces and `examples/*.ts`.
- Expanded `.env.example` and `.github/workflows/ci.yml` to verify all 6 workspaces, run offline examples, and guard `apps/web/dist/` against provider SDKs and multi-vendor credential sentinels.

## [0.2.0-dev] — Sprint 0.2: Modular Architecture Foundation (Merged to `main`)

- Converted repository into npm workspaces monorepo (`apps/web`, `apps/api`, `packages/schemas`, `packages/core`, `packages/providers`), upgraded Node.js baseline to `>=22.12.0`, `vitest` to `^5.1.2`, and `vite` to `^8.4.1` (0 vulnerabilities), and hardened `StudyPlanSchema` and `calculateAssessmentScore`.

## [0.1.0] — Sprint 0.1: Open-Source Foundation (Merged to `main`)

- Added Apache License 2.0 (`LICENSE`, SPDX headers), Vitest smoke/security tests, `gitleaks` audit, and prototype transparency across all 5 screens.
