# Security Policy

## Supported Versions

| Version | Status | Notes |
| --- | --- | --- |
| `0.1.x` | Active development | Frontend prototype (no live AI backend, no user authentication) |
| `< 0.1.0` | Unsupported | Pre-foundation initial commit |

## Reporting a Vulnerability

If you discover a security vulnerability, credential leak, or unsafe configuration in MedForge AI, **do not open a public GitHub issue** with exploit details or secret values.

Instead, report it privately using GitHub Security Advisories:

- <https://github.com/hermes-nietzesch/Medforge/security/advisories/new>

If private advisories are not yet enabled on the repository, open a minimal issue requesting a private contact channel with the maintainer without disclosing sensitive details publicly.

## Client-Side Bundle Security Rules

MedForge AI is built with Vite, which bundles frontend code into static JavaScript assets served to the user's browser. Anything embedded in the Vite build is public.

Contributors **must enforce** the following rules:

1. **No `define` secret injection:** Never pass API keys or secrets through `vite.config.ts` `define` blocks.
2. **No `VITE_*` secrets:** Never prefix API keys, database URLs, or private tokens with `VITE_`. Only non-sensitive public configuration (such as `VITE_APP_NAME` or a public `VITE_API_BASE_URL`) may use `VITE_`.
3. **No committed `.env` files:** Only `.env.example` with placeholder values may be committed. Real `.env`, `.env.local`, and key files (`*.pem`, `*.key`) are ignored by `.gitignore`.
4. **CI verification:** GitHub Actions CI verifies that a sentinel `GEMINI_API_KEY` value set at build time is never emitted into `dist/`.

## Future Server-Side AI Provider Credential Management

When live AI provider integrations are introduced in future sprints, credentials **must** be managed exclusively on the server side:

1. **Backend Orchestration Proxy:**
   - All requests to external or self-hosted AI providers (e.g., Anthropic, Google, OpenAI, or local inference servers) must originate from a dedicated backend service—never directly from browser JavaScript.
2. **Runtime Secret Injection:**
   - Provider API keys (`AI_PROVIDER_API_KEY`, provider-specific tokens) must be supplied to the backend via runtime environment variables or a secret manager (such as cloud secret stores, Vault, or CI/CD encrypted secrets), never baked into frontend bundles or container images.
3. **Least Privilege & Key Rotation:**
   - Use scoped API keys with spend/rate limits per environment (`development`, `staging`, `production`) and rotate keys immediately upon suspected exposure.
4. **Abuse & Cost Controls:**
   - Enforce authentication, per-user rate limiting, request size caps, and payload validation at the backend boundary before forwarding requests to any AI provider.
5. **Medical Privacy & Data Handling:**
   - Do not transmit Protected Health Information (PHI) or identifiable patient records to third-party LLM providers. Sanitize inputs and avoid logging raw prompt payloads containing sensitive data.

## Dependency Vulnerability Audit (`v0.1.0`)

- **Production dependencies (`npm audit --omit=dev`):** `0` known vulnerabilities.
- **Development/test dependencies (`npm audit`):** `3` dev-only vulnerabilities (`1 moderate, 2 critical`) inside the `vitest@3.2.7` dependency tree:
  - `@vitest/mocker <=4.1.11` (`moderate`: GHSA-82fw-gwwq-j7x9, GHSA-qxg6-89mg-rqv8)
  - `tinypool <=2.1.1` (`critical`: GHSA-5gmw-xhrv-c9v3, GHSA-85c8-ppgw-ccpr)
- **Risk assessment & recommended remediation:** These packages are strictly development/test-runner dependencies and are **not** bundled into production `dist/` output. `npm audit fix --force` recommends upgrading to `vitest@5.1.2`, which drops Node 20 LTS support (`engines.node: ^22.12.0 || ^24.0.0 || >=26.0.0`). Do **not** blindly run `npm audit fix --force`; instead, schedule a coordinated Node/Vite/Vitest baseline review and upgrade in Sprint 0.2.

## Non-Clinical Prototype Disclaimer

MedForge AI is an educational software prototype. It is not certified for HIPAA, GDPR clinical processing, or medical device safety standards, and must not be used with real patient data or for clinical decision-making.
