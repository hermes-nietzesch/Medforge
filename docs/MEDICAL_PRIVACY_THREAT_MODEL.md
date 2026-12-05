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
| **Accidental PHI submission to external LLMs** | Prominent privacy warning in `MentorScreen`; client + server heuristic detection (`detectPotentialPatientIdentifiers` in `@medforge/core`) rejects obvious SSN/MRN/DOB/name-label/email/phone patterns; no auto-submission on navigation. | Regex heuristics cannot catch all free-text identifiers and **never guarantee anonymization or HIPAA/GDPR compliance**. |
| **Credential leakage into browser bundle** | Dedicated server-only `@medforge/providers-server` package; `forbidServerOnlyImports()` plugin in `apps/web/vite.config.ts`; `assertServerRuntime()` runtime check; CI grep sentinel & SDK exclusion gate. | Developers must still follow `.env.example` rules and avoid `VITE_*` prefixes for secrets. |
| **Unauthorized billable AI calls** | `ENABLE_LIVE_AI=false` default; `AI_API_AUTH_TOKEN` Bearer auth (`timingSafeEqual`) required for any live request; body size, token ceiling, timeout, rate limit, and concurrency limits. | Single-instance in-memory rate/concurrency limits do not coordinate across multiple server replicas. |
| **Prompt injection / unsafe model actions** | System instruction treats user text as untrusted data; no tool-calling, shell execution, or database write tools exposed to models; strict `StructuredEducationalContentSchema` JSON parsing. | Model text could still contain inaccurate educational assertions; human review against accredited guidelines remains mandatory. |
| **Sensitive data in application logs** | Server config validation reports field names only; error normalization strips raw SDK messages/headers; orchestrator does not log raw prompts or response bodies. | Hosting platform/reverse-proxy access logs are outside application scope. |
