# Retrieval Methodology and Synthetic Benchmarks (`@medforge/knowledge`)

## Ranking Methodology (`bm25-lexical`)

`retrieveChunks()` implements an offline Okapi BM25 lexical ranker (`k1 = 1.5`, `b = 0.75`) over normalized `DocumentChunk` text and section headings:

- **Medical Tokenization (`tokenizeMedicalText`):** Preserves clinical alphanumeric tokens such as `b12`, `t4`, `hba1c`, `spo2`, and `5-fu` while filtering common English stopwords.
- **Filters & Determinism:** Supports optional `specialty` and `documentIds` filters, respects `limit` (`1..50`), and resolves equal scores deterministically via `(score DESC, matchedTerms.length DESC, documentId ASC, chunkIndex ASC)`.

## Synthetic Retrieval Benchmark Summary

Automated regression coverage in `packages/knowledge/src/knowledge.test.ts` and `examples/knowledge-bm25-retrieval.ts` benchmarks multi-document lexical queries across distinct synthetic domains (e.g., Surgery biliary tract notes vs. Cardiology STEMI vs. Nephrology ATN):

- Relevant surgical chunks (`Murphy sign`, `ultrasound`, `cholecystitis`) consistently rank `#1` while unrelated Cardiology/Nephrology documents score `0` and are excluded.
- Specialty filter isolation accurately restricts candidate sets before IDF/TF scoring.

## Explicit Limitations

- Synthetic benchmarks validate deterministic software behavior only and are **never** clinical validation or retrieval accuracy benchmarks on real patient cohorts.
- Lexical BM25 does not resolve synonyms (`MI` vs. `myocardial infarction`) or negation semantics (`no cholecystitis`).
