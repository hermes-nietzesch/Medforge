# Package Boundaries

MedForge enforces strict dependency boundaries so reusable packages remain portable, testable without a browser or HTTP server, and safe from client-side credential leaks.

## Dependency Matrix

| Workspace | Allowed Internal Dependencies | Forbidden Dependencies |
| --- | --- | --- |
| `@medforge/schemas` | None | `react`, `hono`, `@medforge/core`, `@medforge/providers`, `@medforge/web`, `@medforge/api`, AI vendor SDKs |
| `@medforge/core` | `@medforge/schemas` | `react`, `react-dom`, browser DOM APIs, `hono`, HTTP servers, AI vendor SDKs, `@medforge/web`, `@medforge/api` |
| `@medforge/providers` | `@medforge/schemas` | `react`, `react-dom`, `hono`, `@medforge/web`, `@medforge/api` |
| `@medforge/api` | `@medforge/schemas`, `@medforge/core`, `@medforge/providers` | `react`, `react-dom`, `@medforge/web` |
| `@medforge/web` | `@medforge/schemas`, `@medforge/core` | `@medforge/api`, server-only secrets, live AI vendor SDKs |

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

- `packages/core/src/boundaries.test.ts` scans package manifests and source imports across `packages/schemas`, `packages/core`, and `packages/providers` to verify zero forbidden dependencies.
- `apps/web/src/security.test.ts` verifies `@medforge/web` does not depend on `@medforge/api` or inject credentials into Vite.
