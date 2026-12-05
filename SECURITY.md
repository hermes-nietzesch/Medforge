# Security Policy

## Supported Versions

| Version | Status | Notes |
| --- | --- | --- |
| `0.2.0-dev` (Sprint 0.2) | Active development (`feat/modular-architecture`) | Modular monorepo prototype; mock AI provider only; no live AI calls |
| `0.1.0` (`main`) | Merged Sprint 0.1 baseline | Single-app frontend prototype (Apache-2.0) |
| `< 0.1.0` | Unsupported | Pre-foundation initial commit |

## Reporting a Vulnerability

If you discover a security vulnerability, credential leak, or unsafe configuration in MedForge AI, **do not open a public GitHub issue** with exploit details or secret values.

Instead, report it privately using GitHub Security Advisories:

- <https://github.com/hermes-nietzesch/Medforge/security/advisories/new>

If private advisories are not yet enabled on the repository, open a minimal issue requesting a private contact channel with the maintainer without disclosing sensitive details publicly.

## Client-Side Bundle Security Rules (`@medforge/web`)

`@medforge/web` is bundled with Vite into static browser JavaScript assets. Anything embedded in the Vite build is public.

Contributors **must enforce** the following rules:

1. **No `define` secret injection:** Never pass API keys or secrets through `apps/web/vite.config.ts` `define` blocks.
2. **No `VITE_*` secrets:** Never prefix API keys, database URLs, or private tokens with `VITE_`. Only non-sensitive public configuration (such as `VITE_APP_NAME` or a public `VITE_API_BASE_URL`) may use `VITE_`.
3. **No committed `.env` files:** Only `.env.example` with placeholder values may be committed. Real `.env`, `.env.local`, and key files (`*.pem`, `*.key`) are ignored by `.gitignore`.
4. **CI verification:** GitHub Actions CI verifies that a sentinel `GEMINI_API_KEY` value set at build time is never emitted into `apps/web/dist/`.

## Server-Side API & Provider Credential Boundaries (`@medforge/api` & `@medforge/providers`)

- `@medforge/api` validates configuration at startup via Zod (`apps/api/src/config.ts`), enforces a restricted CORS allowlist (rejecting `*`), avoids logging raw environment secrets or payloads, and rejects `ENABLE_LIVE_AI=true` during the prototype phase.
- `@medforge/providers` defines `ProviderConfigBoundary` metadata (`serverSideOnly`, `credentialEnvVar`, `allowsClientExecution`). **Important:** `ProviderConfigBoundary` is descriptive metadata only and is **not** an enforced runtime or build-time security mechanism in Sprint 0.2. Currently, `@medforge/providers` contains only the credential-free `MockAIProvider`, and `@medforge/web` is blocked from importing `@medforge/providers` via workspace dependency and boundary tests.

When live AI provider integrations are introduced in Sprint 1+:

1. **Enforceable Server-Only Credential Isolation:** Live provider adapters must reside in a server-only package or explicit server-only subpath export (never imported by `@medforge/web`), backed by build/CI import guards, runtime environment checks (`typeof window === 'undefined'`), and server-only runtime secret injection inside `@medforge/api`.
2. **Backend Orchestration Proxy:** All requests to external or self-hosted AI providers must originate exclusively from `@medforge/api`.
3. **Runtime Secret Injection:** Supply provider keys via runtime environment variables or a secret manager—never baked into frontend bundles or container images.
4. **Least Privilege & Key Rotation:** Scope keys per environment (`development`, `staging`, `production`) with spend/rate caps and rotate immediately upon suspected exposure.
5. **Abuse & Cost Controls:** Enforce authentication, per-user rate limiting, request size caps, and schema validation at the backend boundary.
6. **Medical Privacy & Data Handling:** Never transmit Protected Health Information (PHI) or identifiable patient records to third-party LLM providers, and never include real patient data in fixtures, tests, or logs.

## Dependency Vulnerability Audit

- **Sprint 0.1 (`0.1.0` baseline):** Reported `0` production vulnerabilities and `3` dev-only vulnerabilities (`1 moderate`, `2 critical`) in `vitest@3.2.7` (`@vitest/mocker <=4.1.11` and `tinypool <=2.1.1`).
- **Sprint 0.2 (`0.2.0-dev` remediation & verification):**
  - Updated supported Node.js baseline to `>=22.12.0` (Node 22 LTS) and upgraded `vitest` to `^5.1.2` and `vite` to `^8.4.1` without blindly running `npm audit fix --force`.
  - Both `npm audit` (all workspace dependencies) and `npm audit --omit=dev` (production dependencies) report **`0` vulnerabilities** (`info: 0, low: 0, moderate: 0, high: 0, critical: 0`).
  - GitHub Actions CI (`.github/workflows/ci.yml`) enforces `npm audit --audit-level=high` and `npm audit --omit=dev --audit-level=high` on every push and pull request, failing the workflow if any high or critical vulnerability is present.

## Non-Clinical Prototype Disclaimer

MedForge AI is an educational software prototype. It is not certified for HIPAA, GDPR clinical processing, or medical device safety standards, and must not be used with real patient data or for clinical decision-making.
