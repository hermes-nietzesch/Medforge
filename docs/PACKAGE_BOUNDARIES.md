# Package Boundaries

MedForge enforces strict dependency boundaries across all ten workspaces and developer examples.

## Dependency Matrix

| Workspace | Allowed Internal Dependencies | Forbidden Dependencies / Specifiers |
| --- | --- | --- |
| `@medforge/schemas` | None | `react`, `react-dom`, `hono`, `@hono/node-server`, `@medforge/*`, `pdfjs-dist`, live AI SDKs |
| `@medforge/core` | `@medforge/schemas` | `react`, `react-dom`, `hono`, `@hono/node-server`, `@medforge/knowledge*`, `@medforge/assessment*`, `@medforge/providers*`, `@medforge/web`, `@medforge/api`, `pdfjs-dist`, live AI SDKs |
| `@medforge/knowledge` | `@medforge/schemas`, `@medforge/core` | `react`, `react-dom`, `hono`, `@hono/node-server`, `@medforge/knowledge-server`, `@medforge/assessment*`, `@medforge/providers-server`, `@medforge/web`, `@medforge/api`, `pdfjs-dist`, live AI SDKs |
| `@medforge/assessment` | `@medforge/schemas`, `@medforge/core`, `@medforge/knowledge` | `react`, `react-dom`, `hono`, `@hono/node-server`, `@medforge/*-server`, `@medforge/providers*`, `@medforge/web`, `@medforge/api`, `node:fs`, `node:http`, `node:https`, `node:child_process`, `pdfjs-dist`, live AI SDKs |
| `@medforge/knowledge-server` | `@medforge/schemas`, `@medforge/core`, `@medforge/knowledge`, `@medforge/providers`, `@medforge/providers-server` | `react`, `react-dom`, `hono`, `@hono/node-server`, `@medforge/assessment-server`, `@medforge/web`, `@medforge/api` |
| `@medforge/assessment-server` | `@medforge/schemas`, `@medforge/core`, `@medforge/knowledge`, `@medforge/assessment`, `@medforge/providers`, `@medforge/providers-server` | `react`, `react-dom`, `hono`, `@hono/node-server`, `@medforge/knowledge-server`, `pdfjs-dist`, `@medforge/web`, `@medforge/api` |
| `@medforge/providers` | `@medforge/schemas` | `react`, `react-dom`, `hono`, `@hono/node-server`, `@medforge/*-server`, `@medforge/web`, `@medforge/api`, `pdfjs-dist`, live AI SDKs |
| `@medforge/providers-server` | `@medforge/schemas`, `@medforge/core`, `@medforge/providers` | `react`, `react-dom`, `hono`, `@hono/node-server`, `@medforge/knowledge-server`, `@medforge/assessment-server`, `@medforge/web`, `@medforge/api`, `pdfjs-dist` |
| `@medforge/api` | `@medforge/schemas`, `@medforge/core`, `@medforge/knowledge`, `@medforge/knowledge-server`, `@medforge/assessment`, `@medforge/assessment-server`, `@medforge/providers`, `@medforge/providers-server` | `react`, `react-dom`, `@medforge/web`, direct live AI SDKs |
| `@medforge/web` | `@medforge/schemas`, `@medforge/core` | `@medforge/api`, `@medforge/providers`, `@medforge/providers-server`, `@medforge/knowledge-server`, `@medforge/assessment-server`, `hono`, `@hono/node-server`, `pdfjs-dist`, live AI SDKs |

## Enforceable Server-Only Isolation Mechanisms

1. **Package Split:** Live AI SDKs live in `@medforge/providers-server`; PDF parsing lives in `@medforge/knowledge-server`; AI assessment generation, server-held assessment drafts (`InMemoryAssessmentDraftStore`), and answer-key isolated attempt stores (`InMemoryAssessmentAttemptStore`) live in `@medforge/assessment-server`.
2. **Vite Bundler Restriction:** `forbidServerOnlyImports()` in `apps/web/vite.config.ts` inspects both `resolveId()` and post-resolution `load()` hooks to reject `@medforge/providers-server`, `@medforge/knowledge-server`, `@medforge/assessment-server`, `@medforge/api`, `pdfjs-dist`, `hono`, `@hono/node-server`, `@anthropic-ai/sdk`, `@google/genai`, or `openai` across static, dynamic, side-effect, re-export, alias, and relative imports (verified in `apps/web/src/security.test.ts`).
3. **Runtime Guards:** `assertServerRuntime()`, `assertKnowledgeServerRuntime()`, and `assertAssessmentServerRuntime()` throw `BROWSER_EXECUTION_FORBIDDEN` if browser globals exist.
4. **Multi-Form Import Boundary Tests:** `packages/core/src/boundaries.test.ts` audits all 10 workspaces and all 22 offline examples.
5. **CI Bundle Sentinel & SDK Scan:** `.github/workflows/ci.yml` injects sentinel keys during `@medforge/web` builds and scans `apps/web/dist/` to block any secret or server-only package leakage.
