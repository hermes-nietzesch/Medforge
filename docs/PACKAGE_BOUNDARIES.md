# Package Boundaries

MedForge enforces strict dependency boundaries so reusable packages remain portable, testable without a browser or HTTP server, and cleanly separated from client-side bundles.

## Dependency Matrix

| Workspace | Allowed Internal Dependencies | Forbidden Dependencies |
| --- | --- | --- |
| `@medforge/schemas` | None | `react`, `react-dom`, `hono`, `@hono/node-server`, `@medforge/core`, `@medforge/providers`, `@medforge/web`, `@medforge/api`, live AI vendor SDKs |
| `@medforge/core` | `@medforge/schemas` | `react`, `react-dom`, browser DOM APIs, `hono`, `@hono/node-server`, `@medforge/providers`, `@medforge/web`, `@medforge/api`, live AI vendor SDKs |
| `@medforge/providers` | `@medforge/schemas` | `react`, `react-dom`, `hono`, `@hono/node-server`, `@medforge/web`, `@medforge/api`, live AI vendor SDKs |
| `@medforge/api` | `@medforge/schemas`, `@medforge/core`, `@medforge/providers` | `react`, `react-dom`, `@medforge/web`, live AI vendor SDKs (Sprint 0.2) |
| `@medforge/web` | `@medforge/schemas`, `@medforge/core` | `@medforge/api`, `@medforge/providers`, `hono`, `@hono/node-server`, live AI vendor SDKs |

## Provider Boundary Metadata vs. Enforceable Isolation

In Sprint 0.2, `ProviderConfigBoundary` (`serverSideOnly`, `credentialEnvVar`, `allowsClientExecution`) on `AIProvider` is **descriptive metadata only**—it documents intended execution rules and does **not** enforce runtime or bundler-level credential isolation by itself. Today, `@medforge/providers` contains only `MockAIProvider` (requiring zero credentials), and `@medforge/web` is prevented from importing `@medforge/providers` by workspace manifests and boundary tests.

When live adapters are introduced in Sprint 1, credential isolation must be enforced structurally via server-only adapter modules/subpaths, Vite/bundler import guards, runtime environment assertions, and server-side-only secret injection in `@medforge/api`.

## Public Package Exports

- **`@medforge/schemas` (`packages/schemas/src/index.ts`):**
  - Constants & primitives: `DEFAULT_EDUCATIONAL_DISCLAIMER`, `StableIdSchema`, `ContentOriginSchema`, `TimeOfDaySchema`, `IsoDateSchema`, `EducationalMetadataSchema`.
  - Domain schemas & types: `StudyTopicSchema`/`StudyTopic`, `LearningObjectiveSchema`/`LearningObjective`, `StudySessionCategorySchema`/`StudySessionCategory`, `StudySessionSchema`/`StudySession`, `StudyPlanSchema`/`StudyPlan`, `SourceReferenceSchema`/`SourceReference`, `LearningMaterialSchema`/`LearningMaterial`, `AssessmentOptionSchema`/`AssessmentOption`, `AssessmentQuestionSchema`/`AssessmentQuestion`, `LearnerResponseSchema`/`LearnerResponse`, `SpecialtyStatusSchema`/`SpecialtyStatus`, `SpecialtyProgressSchema`/`SpecialtyProgress`, `AIProviderTaskSchema`/`AIProviderTask`, `AIProviderRequestSchema`/`AIProviderRequest`, `AIProviderResponseSchema`/`AIProviderResponse`, `StructuredErrorSchema`/`StructuredError`.
- **`@medforge/core` (`packages/core/src/index.ts`):**
  - `normalizeStudyTopics` (and `RawStudyTopicInput`)
  - `parseTimeToMinutes`, `formatMinutesToTime`, `createStudySession` (and `CreateStudySessionInput`)
  - `calculateAvailableStudyTime` (and `TimeCommitment`, `AvailableStudySlot`, `CalculateAvailableStudyTimeInput`, `AvailableStudyTimeResult`)
  - `calculateAssessmentScore` (and `QuestionScoreDetail`, `AssessmentScoreResult`)
  - `deriveSpecialtyStatus`, `aggregateProgressBySpecialty` (and `TopicProgressRecord`)
- **`@medforge/providers` (`packages/providers/src/index.ts`):**
  - Types & interfaces: `AIProvider`, `ProviderIdentity`, `ProviderCapabilities`, `ProviderConfigBoundary`, `ProviderExecutionOptions`, `ProviderErrorDetails`.
  - Error class: `ProviderError`.
  - Implementation: `MockAIProvider`, `createMockProvider`, `MockProviderOptions`.

## Automated Enforcement

- `packages/core/src/boundaries.test.ts` scans package manifests and source imports across **all five workspaces** (`packages/schemas`, `packages/core`, `packages/providers`, `apps/api`, `apps/web`) and verifies that `examples/*.ts` import only public `@medforge/*` entry points.
- `apps/web/src/security.test.ts` verifies `@medforge/web` does not depend on `@medforge/api`, inject credentials into Vite, or reference external image hosts.
