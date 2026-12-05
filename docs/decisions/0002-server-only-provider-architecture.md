# ADR 0002: Server-Only Provider Package & Credential Isolation

- **Status:** Accepted (Sprint 1)
- **Date:** 2026-12-05
- **Context:** Sprint 0.2 noted that `ProviderConfigBoundary` in `@medforge/providers` is descriptive metadata only and cannot structurally prevent browser code or bundlers from importing live AI SDKs or leaking credentials. Sprint 1 introduces live adapters for Anthropic (`@anthropic-ai/sdk`), Google Gemini (`@google/genai`), and OpenAI (`openai`).

## Decision

Split provider abstractions from live vendor SDK integrations across two packages:

1. **`@medforge/providers`:** Remains lightweight, credential-free, and safe to inspect/test anywhere. Contains `AIProvider`, `ProviderError`, `ProviderRegistry`, and `MockAIProvider`.
2. **`@medforge/providers-server`:** Dedicated server-only package holding `AnthropicProvider`, `GeminiProvider`, `OpenAIProvider`, `loadProviderConfig`, `createServerProviderRegistry`, and `AIOrchestrator`.

Enforce isolation with four defense-in-depth layers:

1. **Workspace manifest separation:** `@medforge/web` does not depend on `@medforge/providers-server` or vendor SDKs.
2. **Bundler enforcement:** `apps/web/vite.config.ts` runs `forbidServerOnlyImports()` to fail the build on any static, dynamic, or relative import of `@medforge/providers-server`, `@medforge/api`, or vendor SDKs.
3. **Runtime guard:** `assertServerRuntime()` throws `BROWSER_EXECUTION_FORBIDDEN` if executed when `window` or `document` exists.
4. **Automated tests & CI:** `packages/core/src/boundaries.test.ts` scans static, dynamic, re-export, `require`, and relative imports across all 6 workspaces, and CI scans `apps/web/dist/` for credential sentinels and SDK identifiers.

## Consequences

- Shared contracts and mock testing stay decoupled from vendor SDKs.
- Browser builds cannot accidentally bundle server adapters or credentials.
- Any new live vendor adapter in future sprints must be added to `@medforge/providers-server` and wired through `@medforge/api`.
