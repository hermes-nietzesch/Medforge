# Package Boundaries

MedForge enforces strict dependency boundaries across all eight workspaces and developer examples.

## Dependency Matrix

| Workspace | Allowed Internal Dependencies | Forbidden Dependencies / Specifiers |
| --- | --- | --- |
| `@medforge/schemas` | None | `react`, `react-dom`, `hono`, `@hono/node-server`, `@medforge/*`, `pdfjs-dist`, live AI SDKs |
| `@medforge/core` | `@medforge/schemas` | `react`, `react-dom`, `hono`, `@hono/node-server`, `@medforge/knowledge*`, `@medforge/providers*`, `@medforge/web`, `@medforge/api`, `pdfjs-dist`, live AI SDKs |
| `@medforge/knowledge` | `@medforge/schemas`, `@medforge/core` | `react`, `react-dom`, `hono`, `@hono/node-server`, `@medforge/knowledge-server`, `@medforge/providers-server`, `@medforge/web`, `@medforge/api`, `pdfjs-dist`, live AI SDKs |
| `@medforge/knowledge-server` | `@medforge/schemas`, `@medforge/core`, `@medforge/knowledge`, `@medforge/providers`, `@medforge/providers-server` | `react`, `react-dom`, `hono`, `@hono/node-server`, `@medforge/web`, `@medforge/api` |
| `@medforge/providers` | `@medforge/schemas` | `react`, `react-dom`, `hono`, `@hono/node-server`, `@medforge/*-server`, `@medforge/web`, `@medforge/api`, `pdfjs-dist`, live AI SDKs |
| `@medforge/providers-server` | `@medforge/schemas`, `@medforge/core`, `@medforge/providers` | `react`, `react-dom`, `hono`, `@hono/node-server`, `@medforge/knowledge-server`, `@medforge/web`, `@medforge/api`, `pdfjs-dist` |
| `@medforge/api` | `@medforge/schemas`, `@medforge/core`, `@medforge/knowledge`, `@medforge/knowledge-server`, `@medforge/providers`, `@medforge/providers-server` | `react`, `react-dom`, `@medforge/web`, direct live AI SDKs |
| `@medforge/web` | `@medforge/schemas`, `@medforge/core` | `@medforge/api`, `@medforge/providers`, `@medforge/providers-server`, `@medforge/knowledge-server`, `hono`, `@hono/node-server`, `pdfjs-dist`, live AI SDKs |

## Enforceable Server-Only Isolation Mechanisms

MedForge enforces isolation structurally across all server-only modules (`@medforge/providers-server`, `@medforge/knowledge-server`, AI vendor SDKs, and `pdfjs-dist`):

1. **Package Split:** Live AI SDKs live in `@medforge/providers-server`; binary PDF parsing (`pdfjs-dist`) and server enrichment live in `@medforge/knowledge-server`.
2. **Vite Bundler Restriction:** `forbidServerOnlyImports()` in `apps/web/vite.config.ts` checks both `resolveId()` and post-resolution `load()` hooks to fail builds if `@medforge/web` attempts to import `@medforge/providers-server`, `@medforge/knowledge-server`, `@medforge/api`, `pdfjs-dist`, `hono`, `@hono/node-server`, `@anthropic-ai/sdk`, `@google/genai`, or `openai` via static imports, dynamic `import()`, side-effect imports, re-exports, aliases, or relative paths. Verified by real negative Vite `build()` tests in `apps/web/src/security.test.ts`.
3. **Runtime Guards:** `assertServerRuntime()` and `assertKnowledgeServerRuntime()` throw `BROWSER_EXECUTION_FORBIDDEN` if browser globals (`window` or `document`) exist.
4. **Multi-Form Import Boundary Tests:** `packages/core/src/boundaries.test.ts` inspects package manifests and source files across all 8 workspaces and `examples/*.ts`.
5. **CI Bundle Sentinel & SDK Scan:** `.github/workflows/ci.yml` injects sentinel API keys during `@medforge/web` build and fails if any sentinel, AI SDK identifier, `@medforge/providers-server`, `@medforge/knowledge-server`, or `pdfjs-dist` appears in `apps/web/dist/`.

## Public Package Exports

- **`@medforge/schemas`:** All 13 Sprint 0.2/1 core/provider contracts plus 15 Sprint 2 knowledge contracts (`DocumentMetadataSchema`, `ExtractedPageSchema`, `TextSpanSchema`, `SourceDocumentSchema`, `DocumentChunkSchema`, `EvidenceReferenceSchema`, `EvidenceCoverageSchema`, `MedicalConceptSchema`, `KnowledgeClaimSchema`, `KnowledgeObjectSchema`, `KnowledgeCollectionSchema`, `RetrievalQuerySchema`, `RetrievalResultSchema`, `IngestionResultSchema`, `KnowledgeValidationResultSchema`, `AIKnowledgeEnrichmentProposalSchema`, `KnowledgeEnrichmentOutputSchema`).
- **`@medforge/core`:** `normalizeStudyTopics`, `parseTimeToMinutes`, `formatMinutesToTime`, `createStudySession`, `calculateAvailableStudyTime`, `calculateAssessmentScore`, `deriveSpecialtyStatus`, `aggregateProgressBySpecialty`, `detectPotentialPatientIdentifiers`.
- **`@medforge/knowledge`:** `sha256Hex`, `normalizeEducationalText`, `resolveSpanPageRange`, `buildEvidencePageFields`, `validateSourceIntegrity`, `assertSourceIntegrity`, `SourceIntegrityError`, `chunkSourceDocument`, `ingestTextDocument`, `computeEvidenceCoverage`, `verifyEvidenceReference`, `validateKnowledgeObject`, `EVIDENCE_VALIDATION_NOTE`, `classifyEducationalCategory`, `extractConceptsDeterministically`, `normalizeConceptKey`, `buildDeterministicKnowledgeObject`, `createUnverifiedClaim`, `retrieveChunks`, `tokenizeMedicalText`, `deduplicateChunks`, `deduplicateDocuments`, `detectDuplicateConcepts`, `runSyntheticRetrievalBenchmark`.
- **`@medforge/knowledge-server`:** `assertKnowledgeServerRuntime`, `ExtractionConcurrencyLimiter`, `ingestDocumentBuffer`, `DEFAULT_INGESTION_LIMITS`, `enrichKnowledgeWithOrchestrator`, `createSyntheticPdfBytes` (plus isolated worker `pdfWorker.mjs`).
- **`@medforge/providers`:** `AIProvider`, `ProviderIdentity`, `ProviderCapabilities`, `ProviderConfigBoundary`, `ProviderExecutionOptions`, `ProviderError`, `MockAIProvider`, `createMockProvider`, `ProviderRegistry`, `createDefaultRegistry`, `ProviderMetadataSummary`.
- **`@medforge/providers-server`:** `assertServerRuntime`, `loadProviderConfig`, `buildEducationalSystemInstruction`, `buildEducationalUserPrompt`, `parseStructuredEducationalOutput`, `parseTaskStructuredOutput`, `normalizeProviderSdkError`, `parseRetryAfterSeconds`, `AnthropicProvider`, `GeminiProvider`, `OpenAIProvider`, `createServerProviderRegistry`, `describeProviderAvailability`, `AIOrchestrator`, `createAIOrchestrator`.
