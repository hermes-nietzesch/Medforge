# Package Boundaries

MedForge enforces strict dependency boundaries across all six workspaces and developer examples.

## Dependency Matrix

| Workspace | Allowed Internal Dependencies | Forbidden Dependencies / Specifiers |
| --- | --- | --- |
| `@medforge/schemas` | None | `react`, `react-dom`, `hono`, `@hono/node-server`, `@medforge/core`, `@medforge/providers`, `@medforge/providers-server`, `@medforge/web`, `@medforge/api`, live AI SDKs |
| `@medforge/core` | `@medforge/schemas` | `react`, `react-dom`, `hono`, `@hono/node-server`, `@medforge/providers`, `@medforge/providers-server`, `@medforge/web`, `@medforge/api`, live AI SDKs |
| `@medforge/providers` | `@medforge/schemas` | `react`, `react-dom`, `hono`, `@hono/node-server`, `@medforge/providers-server`, `@medforge/web`, `@medforge/api`, live AI SDKs |
| `@medforge/providers-server` | `@medforge/schemas`, `@medforge/core`, `@medforge/providers` | `react`, `react-dom`, `hono`, `@hono/node-server`, `@medforge/web`, `@medforge/api` |
| `@medforge/api` | `@medforge/schemas`, `@medforge/core`, `@medforge/providers`, `@medforge/providers-server` | `react`, `react-dom`, `@medforge/web`, direct live AI SDKs |
| `@medforge/web` | `@medforge/schemas`, `@medforge/core` | `@medforge/api`, `@medforge/providers`, `@medforge/providers-server`, `hono`, `@hono/node-server`, live AI SDKs |

## Enforceable Server-Only Isolation Mechanisms

Unlike Sprint 0.2's descriptive `ProviderConfigBoundary` metadata alone, Sprint 1 enforces isolation structurally:

1. **Package Split:** Live SDKs live exclusively in `@medforge/providers-server` (never in `@medforge/providers` or `@medforge/web`).
2. **Vite Bundler Restriction:** `forbidServerOnlyImports()` in `apps/web/vite.config.ts` checks both `resolveId()` (including relative paths) and post-resolution `load()` hooks to fail builds if `@medforge/web` attempts to import `@medforge/providers-server`, `@medforge/api`, `hono`, `@hono/node-server`, `@anthropic-ai/sdk`, `@google/genai`, or `openai` via static imports, dynamic `import()`, side-effect imports, re-exports, aliases, or relative paths. Verified by real negative Vite `build()` tests in `apps/web/src/security.test.ts`.
3. **Runtime Guard:** `assertServerRuntime()` throws `BROWSER_EXECUTION_FORBIDDEN` if browser globals (`window` or `document`) exist.
4. **Multi-Form Import Boundary Tests:** `packages/core/src/boundaries.test.ts` inspects package manifests and source files across all 6 workspaces and `examples/*.ts` for static imports, side-effect imports, re-exports, dynamic `import()`, template `import()`, `require()`, `createRequire()`, `@/` aliases, and relative-path bypasses.
5. **CI Bundle Sentinel & SDK Scan:** `.github/workflows/ci.yml` injects sentinel API keys during `@medforge/web` build and fails if any sentinel or SDK identifier appears in `apps/web/dist/`.

## Public Package Exports

- **`@medforge/schemas`:** All 13 core contracts plus `TopicIdSchema`, `ProviderAvailabilitySummarySchema`, `ProvidersListResponseSchema`, `ExecutionModeSchema`, `TokenUsageSchema`, `ValidationStatusSchema`, `ContentProvenanceSchema`, `StructuredEducationalContentSchema`, `StructuredErrorCategorySchema`.
- **`@medforge/core`:** `normalizeStudyTopics`, `parseTimeToMinutes`, `formatMinutesToTime`, `createStudySession`, `calculateAvailableStudyTime`, `calculateAssessmentScore`, `deriveSpecialtyStatus`, `aggregateProgressBySpecialty`, `detectPotentialPatientIdentifiers`.
- **`@medforge/providers`:** `AIProvider`, `ProviderIdentity`, `ProviderCapabilities`, `ProviderConfigBoundary`, `ProviderExecutionOptions`, `ProviderError`, `MockAIProvider`, `createMockProvider`, `ProviderRegistry`, `createDefaultRegistry`, `ProviderMetadataSummary`.
- **`@medforge/providers-server`:** `assertServerRuntime`, `loadProviderConfig`, `buildEducationalSystemInstruction`, `buildEducationalUserPrompt`, `parseStructuredEducationalOutput`, `normalizeProviderSdkError`, `parseRetryAfterSeconds`, `AnthropicProvider`, `GeminiProvider`, `OpenAIProvider`, `createServerProviderRegistry`, `describeProviderAvailability`, `AIOrchestrator`, `createAIOrchestrator`.
