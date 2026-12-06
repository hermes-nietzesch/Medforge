# Security Policy

## Supported Versions

| Version | Status | Notes |
| --- | --- | --- |
| `0.7.0-dev` (Sprint 5) | Active development (`feat/medical-educational-validation`) | Reproducible offline evaluation engine, role-gated human review & non-fabrication invariants |
| `0.6.0-dev` (`main`) | Merged Sprint 4 baseline (`c7c986a`) | Explainable adaptive learning engine, learner token isolation & server-resolved evidence |
| `< 0.6.0` | Unsupported | Earlier prototype milestones |

## Reporting a Vulnerability

If you discover a security vulnerability, credential leak, or unsafe configuration in MedForge AI, **do not open a public GitHub issue** with exploit details or secret values. Report it privately using GitHub Security Advisories:

- <https://github.com/hermes-nietzesch/Medforge/security/advisories/new>

## Enforced Credential & Server-Only Isolation

MedForge enforces structural separation between browser code and live AI provider credentials:

1. **Dedicated Server-Only Packages (`@medforge/providers-server`, `@medforge/knowledge-server`, `@medforge/assessment-server`, & `@medforge/adaptive-server`):** Live AI SDKs (`@anthropic-ai/sdk`, `@google/genai`, `openai`) live in `packages/providers-server`; binary PDF parsing (`pdfjs-dist`) and knowledge enrichment live in `packages/knowledge-server`; server-only AI assessment generation and answer-key isolated draft/attempt stores live in `packages/assessment-server`; authenticated server-side learner state and trusted evidence ingestion live in `packages/adaptive-server`. Client-safe packages (`@medforge/providers`, `@medforge/knowledge`, `@medforge/assessment`, `@medforge/adaptive`) remain credential-free.
2. **Bundler Import Guard (`apps/web/vite.config.ts`):** `forbidServerOnlyImports()` checks both `resolveId()` and post-resolution `load()` hooks to fail builds immediately on static, dynamic, side-effect, re-export, alias, or relative imports targeting `@medforge/providers-server`, `@medforge/knowledge-server`, `@medforge/assessment-server`, `@medforge/adaptive-server`, `@medforge/api`, `pdfjs-dist`, `hono`, `@hono/node-server`, or any live AI SDK (verified via real negative Vite build tests in `apps/web/src/security.test.ts`).
3. **Runtime Execution Guards:** `assertServerRuntime()`, `assertKnowledgeServerRuntime()`, `assertAssessmentServerRuntime()`, and `assertAdaptiveServerRuntime()` throw `BROWSER_EXECUTION_FORBIDDEN` if executed when `window` or `document` is defined.
4. **Automated Boundary & CI Checks:**
   - `packages/core/src/boundaries.test.ts` detects static, side-effect, re-export, dynamic `import()`, template `import()`, `require()`, `createRequire()`, `@/` aliases, and relative-path bypasses across all 12 workspaces and `examples/*.ts`.
   - GitHub Actions CI builds `@medforge/web` with sentinel API keys and fails if any sentinel, AI SDK, `pdfjs-dist`, `ASSESSMENT_EXAMINER_TOKEN`, `ASSESSMENT_AUTHOR_TOKEN`, `@medforge/providers-server`, `@medforge/knowledge-server`, `@medforge/assessment-server`, or `@medforge/adaptive-server` appears in `apps/web/dist/`.
5. **Answer-Key Isolation, Learner Isolation & Adaptive Integrity (`@medforge/assessment-server`, `@medforge/adaptive-server`, & `@medforge/api`):** Administered mode (default) retains complete generated items server-side in `InMemoryAssessmentDraftStore` (transmitting zero answer keys, rubrics, or OSCE checklists to browsers). Attempt creation strips answer keys and OSCE checklist previews (`LearnerVisibleAssessmentItem`) and returns only `learnerAccessToken` (never disclosing examiner credentials). Manual evaluation (`/evaluate`) and examiner result views (`?view=examiner`) fail closed (`403 EXAMINER_AUTHORIZATION_NOT_CONFIGURED`) unless server-configured `ASSESSMENT_EXAMINER_TOKEN` matches `X-Examiner-Token` via SHA-256 + `crypto.timingSafeEqual`. Adaptive learner endpoints (`/api/v1/adaptive/learners/*`) isolate state behind SHA-256 hashed 192-bit `X-Learner-Token` credentials, reject client-supplied mastery scores, resolve assessment evidence strictly server-side from `@medforge/assessment-server`, downgrade imported histories to `practice` origin, and enforce bounded capacity/TTL/deletion. See [docs/ASSESSMENT_SECURITY.md](docs/ASSESSMENT_SECURITY.md) and [docs/LEARNER_DATA_SECURITY.md](docs/LEARNER_DATA_SECURITY.md).
6. **No `VITE_*` Secrets & No Credentials in Logs/Responses:** API keys are loaded strictly server-side in `loadProviderConfig()`, raw SDK errors are sanitized by `normalizeProviderSdkError()`, and prompts/context/topicIds/responses/keys are never emitted in routine logs or API responses.

## Backend Execution & Abuse Controls (`@medforge/api` & `@medforge/providers-server`)

- **Explicit Live Gate & Browser Live Disabled:** `ENABLE_LIVE_AI` defaults to `false`; non-`mock` execution fails closed with `403 LIVE_AI_DISABLED`. In `@medforge/web`, browser-based live execution is explicitly disabled until an authenticated user session mechanism exists so administrative tokens never enter browser storage or bundles.
- **Authentication:** Any live server request requires `AI_API_AUTH_TOKEN` (`>= 16` chars) and constant-time verified `Authorization: Bearer <token>`. CORS is a browser policy only and is never treated as authentication.
- **Post-Auth Rate & Global Ceilings:** Authenticated rate-limit buckets are derived only **after** Bearer verification using canonicalized token digests; unauthenticated/mock requests share one `'anonymous-local'` bucket regardless of arbitrary `Authorization` or forwarding headers (`X-Forwarded-For`, `Forwarded`, `X-Real-IP`). `InMemoryRateLimiter` enforces both per-identity and global (`AI_GLOBAL_RATE_LIMIT_MAX_REQUESTS`) caps with bounded bucket capacity and periodic pruning for single-instance development only.
- **Streaming Body-Size, Document Extraction & Concurrency Limits:** `POST /api/v1/ai/execute` and `/api/v1/knowledge/*` enforce `Content-Type: application/json`, validate `Content-Length`, and use a bounded `ReadableStream` reader (`413 PAYLOAD_TOO_LARGE`). PDF parsing executes inside an isolated `node:worker_threads` worker (`pdfWorker.mjs`) with V8 heap `resourceLimits`, hard `worker.terminate()` on timeout or `AbortSignal`, bounded `ExtractionConcurrencyLimiter` (`429 EXTRACTION_CONCURRENCY_LIMIT_EXCEEDED`), and explicit document/chunk count limits. For multi-tenant internet deployment, additional OS-level container/seccomp sandboxing is required beyond Node worker threads.
- **Stateless Knowledge Endpoint Trust Boundary & Integrity:** Knowledge endpoints reject inconsistent client-supplied source objects upfront via `validateSourceIntegrity` (`400 SOURCE_INTEGRITY_ERROR`). In stateless requests, internal consistency verifies that supplied chunks, hashes, pages, and normalized text match each other — it does **not** cryptographically authenticate original third-party files. Outside local development (`NODE_ENV=production`), `/api/v1/knowledge/*` endpoints fail closed (`403 KNOWLEDGE_ENDPOINT_RESTRICTED`) unless `AI_API_AUTH_TOKEN` Bearer auth is verified.
- **Hard Execution Deadlines & Expenditure Safety:** `AIOrchestrator` enforces a hard total deadline (`AI_REQUEST_TIMEOUT_MS`) covering all attempts and backoff, disables implicit SDK retries across all 3 SDKs, defaults `AI_MAX_RETRIES=0`, never auto-retries ambiguous timeouts (`408`/`504`/local deadline), terminates retries whose `Retry-After` exceeds the remaining deadline, and rejects malformed live `knowledge-extraction` outputs (`INVALID_KNOWLEDGE_PROPOSAL`) without falling back to simulated output.

## Provenance & Claim Boundaries

MedForge explicitly distinguishes **content identity** (SHA-256 byte/text hashes), **internal source consistency** (`validateSourceIntegrity`), **original-source authenticity** (not cryptographically established for third-party uploads), **exact excerpt verification** (verbatim normalized substring + resolved page range), **logical entailment** (not verified), **medical accuracy** (`medicallyReviewed: false`), and **clinical validation** (`clinicallyValidated: false`).

## Medical Privacy & Safety

See [docs/MEDICAL_PRIVACY_THREAT_MODEL.md](docs/MEDICAL_PRIVACY_THREAT_MODEL.md). MedForge is an educational prototype—never submit identifiable patient data (PHI), never claim HIPAA/GDPR compliance, and never treat heuristic identifier checks (`detectPotentialPatientIdentifiers`) as guaranteed anonymization.

## Dependency Vulnerability Audit & Secret Scanning

- GitHub Actions CI enforces `npm audit --audit-level=high` and `npm audit --omit=dev --audit-level=high` across the workspace lockfile.
- Working-tree and full Git history secret scans are executed with `gitleaks`. Historical GitGuardian incident `#42764020` in `apps/api/src/app.test.ts` (commit `ea42f98`) was verified as a synthetic test token and replaced with runtime-generated tokens via `node:crypto` (`randomBytes`) without rewriting history.
