# MedForge AI — Release Evaluation Report (`v0.1.0-alpha.1`)

> **Validation Boundary:** This report records actual automated software verification, synthetic benchmark results, and offline evaluation metadata for release candidate `v0.1.0-alpha.1`. Passing automated checks **never** establishes logical entailment, medical factual accuracy, psychometric validity, clinical validation, or human learning efficacy.

## 1. Execution Metadata

| Field | Value |
| --- | --- |
| **Release Version** | `v0.1.0-alpha.1` (alpha pre-release) |
| **Evaluated Application Source Commit (`main`)** | `15fd92c7d9b22811f514058631f3e447ef6e7afa` (subsequent commits on `feat/open-source-release` are documentation, templates, branding, and release-evidence artifacts only) |
| **Workspace Count** | `13` (`2` apps + `11` packages) |
| **Machine-Readable Reports** | [`v0.1.0-alpha.1-evaluation-report.json`](./reports/v0.1.0-alpha.1-evaluation-report.json) · [`v0.1.0-alpha.1-evaluation-report.csv`](./reports/v0.1.0-alpha.1-evaluation-report.csv) · [`v0.1.0-alpha.1-evaluation-report.md`](./reports/v0.1.0-alpha.1-evaluation-report.md) |
| **Medically Reviewed** | `false` (`0 / 64` cases independently reviewed) |
| **Clinically Validated** | `false` |
| **Human Learning Efficacy Proven** | `false` |
| **Live Billable AI Requests Made** | `0` |

## 2. Automated Test Counts by Workspace (`173` Total Tests Passing)

| Workspace | Tests Passed | Status |
| --- | ---: | --- |
| `@medforge/schemas` | 19 | Passed |
| `@medforge/core` (includes workspace boundary & 45-example tests) | 38 | Passed |
| `@medforge/knowledge` | 9 | Passed |
| `@medforge/knowledge-server` | 7 | Passed |
| `@medforge/assessment` | 7 | Passed |
| `@medforge/assessment-server` | 10 | Passed |
| `@medforge/adaptive` | 8 | Passed |
| `@medforge/adaptive-server` | 3 | Passed |
| `@medforge/providers` | 5 | Passed |
| `@medforge/providers-server` | 18 | Passed |
| `@medforge/evaluation` | 14 | Passed |
| `@medforge/api` | 20 | Passed |
| `@medforge/web` | 15 | Passed |
| **Total (`13` workspaces)** | **173** | **Passed** |

## 3. Synthetic Software Benchmarks & Offline Evaluation Results

> *Note: Unrelated automated metrics are reported separately and NEVER blended into an overall medical accuracy percentage.*

| Suite | Result | Scope & Non-Claim |
| --- | --- | --- |
| **Knowledge Retrieval Benchmark (`@medforge/knowledge`)** | `8` synthetic docs (`11` chunks), `10` evaluated queries: Precision@3 `37.5%`, Recall@3 `75%`, MRR `68.75%`, Zero-relevance true negative rate `100%` | Lexical BM25 retrieval benchmark only; known failure modes on medical abbreviations, synonyms, and negation |
| **Assessment Quality Benchmark (`@medforge/assessment`)** | `36 / 36` synthetic cases passing | Schema, evidence verification, scoring, and answer-key isolation only |
| **Adaptive Learning Benchmark (`@medforge/adaptive`)** | `33 / 33` synthetic cases passing | Deterministic Beta-Bernoulli mastery, DAG routing, SM-2, and replay only |
| **Source Registry Structural Integrity (`@medforge/evaluation`)** | `12 / 12` candidate sources valid | Metadata & non-redistribution check only (`0` copyrighted textbooks) |
| **Reference Dataset Structural Integrity (`@medforge/evaluation`)** | `64 / 64` provisional cases structurally valid across `6` specialties, `5` splits, `8` task types | Duplicate/source-ID/PHI/schema check only — **not** medical accuracy |
| **Offline Deterministic Checks (`@medforge/evaluation`)** | `13 / 13` passed (`10` adversarial hallucination fixtures + `3` adaptive sequencing checks), `0` failed, `0` skipped | Synthetic fixtures & demonstration graph checks only |
| **Offline Provider Contract Check (`MockAIProvider`)** | `64 / 64` valid structured outputs (`evidenceVerifiedCount: null`, `appropriateAbstentions: null`, cost `$0.0000`) | Generic Zod contract check only — **not** medical accuracy |
| **Live AI Providers (`anthropic`, `openai`, `gemini`)** | **`Not Run`** (`3` providers, `0` live calls, `null` latency/tokens/cost) | Requires separate budgeted live evaluation |
| **Independently Verified Human Medical Reviews** | **`0 / 64`** (`rate: null`, `missingOrUnevaluatedCount: 64`) | Awaits external qualified medical educators |

## 4. Known Failed, Unevaluated & Limited Items

- **Unevaluated Cases:** All `64` provisional dataset cases await independent human medical-educator review; all `3` live AI providers (`anthropic`, `openai`, `gemini`) are `not-run`.
- **Heart Failure Pathway Curriculum Gaps Audited:** Renal sodium/water handling & RAAS physiology, pulmonary capillary hemodynamics/Starling forces, basic ECG/arrhythmia recognition, and valvular/ischemic cardiomyopathy distinctions are explicitly audited as missing from the demonstration graph.
- **Known UI/Demo Limitations:** Interactive prerequisite graph visualization is deferred post-alpha; deterministic offline MCQ generation on long prose truncates option text around ~200 characters.
- **Security & Dependency Gates:** `npm audit --audit-level=high` and `--omit=dev` = `0` vulnerabilities; `gitleaks v8.30.1` working-tree and git-history scans = `0` leaks; `305` locked dependencies contain `0` GPL/AGPL/LGPL copyleft packages.
