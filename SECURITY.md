# Security Policy

## Supported Versions

| Version | Status | Notes |
| --- | --- | --- |
| `0.4.0-dev` (Sprint 2) | Active development (`feat/medical-knowledge-engine`) | Deterministic knowledge engine, server-only PDF ingestion, Sprint 1 controls merged |
| `0.3.0-dev` (`main`) | Merged Sprint 1 baseline (`781c6bc`) | Provider-independent AI integration & security closeout (Apache-2.0) |
| `< 0.3.0` | Unsupported | Earlier prototype milestones |

## Reporting a Vulnerability

If you discover a security vulnerability, credential leak, or unsafe configuration in MedForge AI, **do not open a public GitHub issue** with exploit details or secret values. Report it privately using GitHub Security Advisories:

- <https://github.com/hermes-nietzesch/Medforge/security/advisories/new>

## Enforced Credential & Server-Only Isolation

MedForge enforces structural separation between browser code and live AI provider credentials:

1. **Dedicated Server-Only Packages (`@medforge/providers-server` & `@medforge/knowledge-server`):** Live AI SDKs (`@anthropic-ai/sdk`, `@google/genai`, `openai`) live exclusively in `packages/providers-server`; binary PDF parsing (`pdfjs-dist`) and server enrichment live exclusively in `packages/knowledge-server`. `@medforge/providers` and `@medforge/knowledge` stay credential-free and pure TypeScript.
2. **Bundler Import Guard (`apps/web/vite.config.ts`):** `forbidServerOnlyImports()` checks both `resolveId()` and post-resolution `load()` hooks to fail builds immediately on static, dynamic, side-effect, re-export, alias, or relative imports targeting `@medforge/providers-server`, `@medforge/knowledge-server`, `@medforge/api`, `pdfjs-dist`, `hono`, `@hono/node-server`, or any live AI SDK (verified via real negative Vite build tests in `apps/web/src/security.test.ts`).
3. **Runtime Execution Guards:** `assertServerRuntime()` and `assertKnowledgeServerRuntime()` throw `BROWSER_EXECUTION_FORBIDDEN` if executed when `window` or `document` is defined.
4. **Automated Boundary & CI Checks:**
   - `packages/core/src/boundaries.test.ts` detects static, side-effect, re-export, dynamic `import()`, template `import()`, `require()`, `createRequire()`, `@/` aliases, and relative-path bypasses across all 8 workspaces and `examples/*.ts`.
   - GitHub Actions CI builds `@medforge/web` with sentinel API keys and fails if any sentinel, AI SDK, `pdfjs-dist`, `@medforge/providers-server`, or `@medforge/knowledge-server` identifier appears in `apps/web/dist/`.
5. **No `VITE_*` Secrets & No Credentials in Logs/Responses:** API keys are loaded strictly server-side in `loadProviderConfig()`, raw SDK errors are sanitized by `normalizeProviderSdkError()`, and prompts/context/topicIds/responses/keys are never emitted in routine logs or API responses.

## Backend Execution & Abuse Controls (`@medforge/api` & `@medforge/providers-server`)

- **Explicit Live Gate & Browser Live Disabled:** `ENABLE_LIVE_AI` defaults to `false`; non-`mock` execution fails closed with `403 LIVE_AI_DISABLED`. In `@medforge/web`, browser-based live execution is explicitly disabled until an authenticated user session mechanism exists so administrative tokens never enter browser storage or bundles.
- **Authentication:** Any live server request requires `AI_API_AUTH_TOKEN` (`>= 16` chars) and constant-time verified `Authorization: Bearer <token>`. CORS is a browser policy only and is never treated as authentication.
- **Post-Auth Rate & Global Ceilings:** Authenticated rate-limit buckets are derived only **after** Bearer verification using canonicalized token digests; unauthenticated/mock requests share one `'anonymous-local'` bucket regardless of arbitrary `Authorization` or forwarding headers (`X-Forwarded-For`, `Forwarded`, `X-Real-IP`). `InMemoryRateLimiter` enforces both per-identity and global (`AI_GLOBAL_RATE_LIMIT_MAX_REQUESTS`) caps with bounded bucket capacity and periodic pruning for single-instance development only.
- **Streaming Body-Size & Concurrency Limits:** `POST /api/v1/ai/execute` enforces `Content-Type: application/json`, validates `Content-Length`, and uses a bounded `ReadableStream` reader to cancel chunked or misleadingly labeled oversized bodies before buffering (`413 PAYLOAD_TOO_LARGE`). `ConcurrencyLimiter` holds live execution slots until upstream promises actually settle—including when a non-cooperative provider ignores `AbortSignal`.
- **Hard Execution Deadlines & Expenditure Safety:** `AIOrchestrator` enforces a hard total deadline (`AI_REQUEST_TIMEOUT_MS`) covering all attempts and backoff, disables implicit SDK retries across all 3 SDKs, defaults `AI_MAX_RETRIES=0`, never auto-retries ambiguous timeouts (`408`/`504`/local deadline), and terminates retries whose `Retry-After` exceeds the remaining deadline. Local cancellation cannot guarantee termination of remote billable provider processing once sent.

## Medical Privacy & Safety

See [docs/MEDICAL_PRIVACY_THREAT_MODEL.md](docs/MEDICAL_PRIVACY_THREAT_MODEL.md). MedForge is an educational prototype—never submit identifiable patient data (PHI), never claim HIPAA/GDPR compliance, and never treat heuristic identifier checks (`detectPotentialPatientIdentifiers`) as guaranteed anonymization.

## Dependency Vulnerability Audit

- GitHub Actions CI enforces `npm audit --audit-level=high` and `npm audit --omit=dev --audit-level=high`.
- Sprint 1 dependency audit results (`@anthropic-ai/sdk`, `@google/genai`, `openai` added to `@medforge/providers-server`) are verified locally and in CI.
