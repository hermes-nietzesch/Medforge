# Medical Privacy Threat Model (Sprint 1)

## 1. System Scope & Disclaimer

MedForge AI is an **educational software prototype** (`educationalUseOnly: true`, `clinicallyValidated: false`). It is **not** a clinical decision-support system, medical device, or HIPAA/GDPR-certified clinical environment.

## 2. Assets & Trust Boundaries

1. **API Credentials (`ANTHROPIC_API_KEY`, `GOOGLE_API_KEY`, `OPENAI_API_KEY`, `AI_API_AUTH_TOKEN`):** Must exist strictly in server memory (`@medforge/api` / `@medforge/providers-server`), never in `@medforge/web`, git history, logs, or API responses.
2. **Educational User Prompts:** Treated as untrusted input that could accidentally contain patient identifiers (PHI) or prompt-injection attempts.
3. **Model Responses:** Treated as untrusted output requiring strict JSON schema validation before display and explicit non-clinical disclaimers.

## 3. Threats & Mitigations

| Threat | Mitigation in Sprint 1 | Residual Limitation |
| --- | --- | --- |
| **Accidental PHI submission to external LLMs** | Prominent privacy + external-transmission warning in `MentorScreen`; strict `TopicIdSchema` (lowercase kebab-case internal IDs only, max 64 chars / 20 items); input byte limits and heuristic PHI checks (`detectPotentialPatientIdentifiers`) applied across ALL externally transmitted user fields (`prompt`, `contextText`, and `topicIds`); browser live execution disabled until user sessions exist. | Regex heuristics cannot catch all free-text identifiers and **never guarantee de-identification or HIPAA/GDPR compliance**. |
| **Credential leakage into browser bundle** | Dedicated server-only `@medforge/providers-server` package; `forbidServerOnlyImports()` (`resolveId` + `load`) in `apps/web/vite.config.ts` with negative Vite build tests; `assertServerRuntime()` runtime check; CI grep sentinel & SDK exclusion gate. | Developers must still follow `.env.example` rules and avoid `VITE_*` prefixes for secrets. |
| **Unauthorized or runaway billable AI calls** | `ENABLE_LIVE_AI=false` default; browser live execution disabled; server-side `AI_API_AUTH_TOKEN` Bearer auth (`timingSafeEqual`); post-auth canonical rate-limit buckets + global rate ceiling + bounded memory pruning; streaming `ReadableStream` body-size enforcement (`Content-Length` verified, chunked streams cancelled early); implicit SDK retries disabled and `AI_MAX_RETRIES=0` default; no auto-retry on timeouts; `ConcurrencyLimiter` holds slots until non-cooperative upstream promises settle. | In-memory rate/concurrency limits do not coordinate across multiple server replicas, and local cancellation/timeout cannot guarantee termination of remote billable processing once sent. |
| **Prompt injection / unsafe model actions** | System instruction treats user text as untrusted data; no tool-calling, shell execution, or database write tools exposed to models; strict `StructuredEducationalContentSchema` JSON parsing; explicit provenance (`medicallyReviewed: false`, `clinicallyValidated: false`). | Schema validation never implies medical accuracy; human review against accredited guidelines remains mandatory. |
| **Sensitive data in application logs** | Server config validation reports field names only; error normalization strips raw SDK messages/headers; orchestrator and HTTP handlers are regression-tested to emit zero raw prompts, context text, uploaded documents, or payloads in console logs. | Hosting platform/reverse-proxy access logs are outside application scope. |
| **Malicious, oversized, or script-bearing uploads** | Content signature verification (`%PDF-`, rejecting `MZ`/`ELF`/`PK`/image magic bytes); streaming request cap (`3 MiB`), `maxFileBytes` (`2 MiB`), `maxPages` (`30`), `maxExtractedChars` (`250,000`), hard timeout (`10s`); `pdfjs-dist` run with `disableAutoFetch`, `disableRange`, `disableStream`; zero disk persistence or remote fetches. | PDF.js parser complexity remains an external dependency surface; keep `pdfjs-dist` updated via `npm audit`. |
| **Document prompt injection / accidental PHI enrichment** | Optional AI enrichment wraps excerpts in `<UNTRUSTED_SOURCE_DOCUMENT>` delimiters, enforces `detectPotentialPatientIdentifiers` BEFORE orchestrator calls, checks all proposed citations deterministically (`verifyEvidenceReference`), and never triggers automatic enrichment on upload. | Heuristic PHI checks never guarantee de-identification or HIPAA/GDPR compliance; human de-identification remains mandatory before any upload. |

## 4. Source Licensing & Attribution Requirements

- Fixtures, synthetic PDFs, and sample notes in this repository are authored under `Apache-2.0` for educational software testing only and contain zero real patient records.
- External adopters ingesting third-party medical textbooks or guidelines must retain accurate `DocumentMetadata.license` and `DocumentMetadata.attribution` fields and verify copyright permissions prior to ingestion or distribution.
