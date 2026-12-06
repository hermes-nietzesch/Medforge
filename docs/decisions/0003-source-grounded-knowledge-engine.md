# ADR 0003: Source-Grounded Knowledge Engine Architecture

## Status
Accepted (Sprint 2 — `feat/medical-knowledge-engine`)

## Context
MedForge requires source-grounded ingestion, chunking, retrieval, evidence verification, and knowledge object representation that work offline without paid AI APIs, vector databases, or exposing PDF parsing libraries to browser bundles.

## Decision
1. Split knowledge capabilities into `@medforge/knowledge` (pure deterministic TypeScript using `@medforge/schemas` and `@medforge/core` only) and `@medforge/knowledge-server` (`pdfjs-dist/legacy/build/pdf.mjs`, Buffer ingestion, and optional `AIOrchestrator` enrichment).
2. Enforce server-only isolation of `@medforge/knowledge-server` and `pdfjs-dist` identically to `@medforge/providers-server` via `apps/web/vite.config.ts` (`forbidServerOnlyImports()`), `assertKnowledgeServerRuntime()`, `boundaries.test.ts`, negative Vite `build()` tests, and CI bundle scans.
3. Process uploaded files strictly in memory on `@medforge/api` (`POST /api/v1/knowledge/ingest`, `/retrieve`, `/validate`) without persistent storage or multi-tenant document databases in Sprint 2.
4. Anchor every extracted/enriched claim to exact `utf16-document-normalized` or `utf16-chunk-text` spans and require explicit `OCR_REQUIRED` rejection on scanned PDFs rather than pretending partial image extraction succeeded.

## Consequences
- Zero external API keys or paid infrastructure are needed to test, build, or run all deterministic knowledge workflows.
- Multi-document persistent libraries, OCR, and educator approval workflows remain cleanly deferred to future sprints.
