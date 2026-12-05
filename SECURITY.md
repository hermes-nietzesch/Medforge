# Security Policy

## Supported Versions

| Version | Status | Notes |
| --- | --- | --- |
| `0.3.0-dev` (Sprint 1) | Active development (`feat/ai-provider-integration`) | Server-only provider adapters, mock default, authenticated live execution |
| `0.2.0-dev` (`main`) | Merged Sprint 0.2 baseline | Modular monorepo prototype (Apache-2.0) |
| `< 0.2.0` | Unsupported | Earlier prototype milestones |

## Reporting a Vulnerability

If you discover a security vulnerability, credential leak, or unsafe configuration in MedForge AI, **do not open a public GitHub issue** with exploit details or secret values. Report it privately using GitHub Security Advisories:

- <https://github.com/hermes-nietzesch/Medforge/security/advisories/new>

## Enforced Credential & Server-Only Isolation

MedForge enforces structural separation between browser code and live AI provider credentials:

1. **Dedicated Server-Only Package (`@medforge/providers-server`):** All live SDKs (`@anthropic-ai/sdk`, `@google/genai`, `openai`) live exclusively in `packages/providers-server`. `@medforge/providers` contains only shared contracts, `ProviderRegistry`, and the credential-free `MockAIProvider`.
2. **Bundler Import Guard (`apps/web/vite.config.ts`):** `forbidServerOnlyImports()` fails the Vite build immediately if `@medforge/web` attempts to import `@medforge/providers-server`, `@medforge/api`, or any live AI SDK.
3. **Runtime Execution Guard (`assertServerRuntime`):** Server-only constructors, `loadProviderConfig`, `createServerProviderRegistry`, `AIOrchestrator`, and adapter `execute()` methods throw `BROWSER_EXECUTION_FORBIDDEN` if executed when `window` or `document` is defined.
4. **Automated Boundary & CI Checks:**
   - `packages/core/src/boundaries.test.ts` detects static, side-effect, re-export, dynamic `import()`, `require()`, and relative-path import bypasses across all 6 workspaces and `examples/*.ts`.
   - GitHub Actions CI builds `@medforge/web` with sentinel API keys (`GEMINI_API_KEY`, `GOOGLE_API_KEY`, `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`) and fails if any sentinel or server-only SDK identifier appears in `apps/web/dist/`.
5. **No `VITE_*` Secrets & No Credentials in Logs/Responses:** API keys are loaded strictly server-side in `loadProviderConfig()`, raw SDK errors are sanitized by `normalizeProviderSdkError()`, and prompts/responses/keys are never emitted in routine logs or API responses.

## Backend Execution & Abuse Controls (`@medforge/api`)

- **Explicit Live Gate:** `ENABLE_LIVE_AI` defaults to `false`; non-`mock` execution fails closed with `403 LIVE_AI_DISABLED`.
- **Authentication:** Any live request requires server-configured `AI_API_AUTH_TOKEN` (`>= 16` chars) and a constant-time verified `Authorization: Bearer <token>` header. CORS is never treated as authentication.
- **Rate & Concurrency Limits:** `InMemoryRateLimiter` (ignoring spoofed `X-Forwarded-For`/`X-Real-IP` headers) and `ConcurrencyLimiter` protect single-instance development deployments. **Note:** In-memory limits are not distributed across multiple server instances.
- **Clamped Limits:** Server config caps request body bytes, input bytes, `maxTokens`, timeout, and bounded transient retries.

## Medical Privacy & Safety

See [docs/MEDICAL_PRIVACY_THREAT_MODEL.md](docs/MEDICAL_PRIVACY_THREAT_MODEL.md). MedForge is an educational prototype—never submit identifiable patient data (PHI), never claim HIPAA/GDPR compliance, and never treat heuristic identifier checks (`detectPotentialPatientIdentifiers`) as guaranteed anonymization.

## Dependency Vulnerability Audit

- GitHub Actions CI enforces `npm audit --audit-level=high` and `npm audit --omit=dev --audit-level=high`.
- Sprint 1 dependency audit results (`@anthropic-ai/sdk`, `@google/genai`, `openai` added to `@medforge/providers-server`) are verified locally and in CI.
