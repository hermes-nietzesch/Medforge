# Retrieval Methodology and Synthetic Benchmarks (`@medforge/knowledge`)

## Ranking Methodology (`bm25-lexical`)

`retrieveChunks()` implements an offline Okapi BM25 lexical ranker (`k1 = 1.5`, `b = 0.75`) over normalized `DocumentChunk` text and section headings:

- **Medical Tokenization (`tokenizeMedicalText`):** Preserves clinical alphanumeric tokens such as `b12`, `t4`, `hba1c`, `spo2`, and `5-fu` while filtering common English stopwords.
- **Filters & Determinism:** Supports optional `specialty` and `documentIds` filters, respects `limit` (`1..50`), and resolves equal scores deterministically via `(score DESC, matchedTerms.length DESC, documentId ASC, chunkIndex ASC)`.

## Synthetic Retrieval Benchmark (`runSyntheticRetrievalBenchmark`)

**Scope Notice:** All benchmark inputs and measurements represent **synthetic software evaluation only** — never clinical validation or diagnostic accuracy testing on real patient data.

Reproducible corpus and evaluation suite implemented in `packages/knowledge/src/benchmark.ts` and exercised in `packages/knowledge/src/knowledge.test.ts` and `examples/knowledge-bm25-retrieval.ts`:

- **Dataset Size:** `8` synthetic educational documents (`11` chunks) across `6` specialties (`Cardiology`, `Endocrinology`, `Infectious Disease`, `Neurology`, `Pulmonology`, `Surgery`), including two distinct documents with an identical sepsis passage at identical character positions and irrelevant distractor chunks.
- **Evaluated Queries:** `10` queries (`8` with expected relevant chunk sets across direct clinical terms, duplicate multi-source passages, ambiguous lexical queries, negation, and unexpanded abbreviations; `2` out-of-corpus zero-relevant queries).

### Measured Results at `k = 3` (`tsx examples/knowledge-bm25-retrieval.ts`)

| Metric | Measured Value | Notes |
| --- | --- | --- |
| `meanPrecisionAtK` (`Precision@3`) | `0.375` | Computed across the `8` relevant-expectation queries (`truePositives / 3`) |
| `meanRecallAtK` (`Recall@3`) | `0.75` | `6/8` relevant-expectation queries achieved full recall |
| `meanReciprocalRank` (`MRR`) | `0.6875` | Mean reciprocal rank across the `8` relevant-expectation queries |
| `zeroRelevantTrueNegativeRate` | `1` | `2/2` out-of-corpus queries returned `0` false-positive matches |

### Known Lexical Failure Cases (Observed)

1. **`q-negation-no-gallstones` (`"cholecystitis without gallstones"` — `Precision@3 = 0.3333`, `Recall@3 = 1`):** Lexical BM25 promotes a distractor discussing positive ultrasound gallstone findings because token-level scoring does not model negation (`"without"`).
2. **`q-abbreviation-stemi-troponin` (`"STEMI troponin ECG"` — `Precision@3 = 0`, `Recall@3 = 0`):** Misses `"ST-elevation myocardial infarction"` / `"cardiac biomarker"` when medical abbreviations are unexpanded.
3. **`q-abbreviation-dvt-pe` (`"PE DVT CTPA"` — `Precision@3 = 0`, `Recall@3 = 0`):** Misses `"Pulmonary embolism"` / `"Computed tomography pulmonary angiography"` when abbreviations are unexpanded.

## Explicit Limitations

- Synthetic benchmarks verify deterministic software behavior only and are **never** clinical validation.
- Lexical BM25 does not resolve clinical synonyms, abbreviations, or negation semantics, and ranking relevance never implies logical entailment or medical accuracy.
