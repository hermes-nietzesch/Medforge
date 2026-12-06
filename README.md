<p align="center">
  <img src="docs/assets/medforge-logo.svg" alt="MedForge AI Logo" width="420" />
</p>

<h1 align="center">MedForge AI</h1>

<p align="center">
  <strong>An open-source, offline-first, provider-independent medical education framework combining source-grounded knowledge processing, structured assessments, explainable adaptive learning, and reproducible evaluation.</strong>
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-Apache_2.0-blue.svg" alt="Apache 2.0 License" /></a>
  <a href="https://github.com/hermes-nietzesch/Medforge/actions/workflows/ci.yml"><img src="https://github.com/hermes-nietzesch/Medforge/actions/workflows/ci.yml/badge.svg" alt="CI Status" /></a>
  <img src="https://img.shields.io/badge/Release-v0.1.0--alpha.1-emerald.svg" alt="Release v0.1.0-alpha.1" />
</p>

---

> ### Educational Software Prototype Warning
>
> **MedForge AI (`v0.1.0-alpha.1`) is an early-stage, open-source educational software framework.**
> - It is **NOT** a medical device, clinical decision-support system, diagnostic tool, or treatment recommendation system.
> - It is **NOT** clinically validated, **NOT** medically reviewed by independent external educators (`0/64` provisional evaluation cases reviewed), and **NOT** validated for high-stakes summative examinations.
> - It has **NOT** established human learning efficacy (`humanLearningEfficacyProven: false`).
> - **Never** use MedForge for patient care and **never** enter real patient records or Protected Health Information (PHI).

---

## The Problem MedForge Addresses

Medical education tools powered by AI frequently suffer from four structural weaknesses:
1. **Ungrounded outputs and fabricated citations** that cannot be audited back to source documents.
2. **Opaque black-box mastery scores** that blur passive reading with tested recall or silently leak assessment answer keys to browser clients.
3. **Single-vendor lock-in** that requires live API keys just to run local development, tests, or reproducible evaluations.
4. **Conflated validation claims** that present passing software tests as proof of medical accuracy or human learning efficacy.

## What Makes MedForge Different

- **Offline-first & credential-free by default:** Every package, test suite, developer example (`45` offline scripts), evaluation runner (`npm run evaluate`), and the full local reference web/API demo run with **zero API keys** and **zero billable requests**.
- **Strict source grounding & provenance:** Deterministic UTF-16 span slicing, SHA-256 content identity hashing, page-range resolution, and fabricated-citation rejection (`@medforge/knowledge`).
- **Server-side answer-key & credential isolation:** Administered assessment drafts and answer keys stay strictly server-side (`@medforge/assessment-server`), while live AI vendor SDKs (`@anthropic-ai/sdk`, `@google/genai`, `openai`) live exclusively in `@medforge/providers-server` and are blocked from browser bundles by Vite plugins, AST boundary tests, and CI bundle scans.
- **Explainable adaptive learning:** Weighted Beta-Bernoulli mastery estimation with explicit epistemic uncertainty ($\sigma$), `null` cold-start scores (never fake `0%`), DAG prerequisite routing, bounded SM-2 spaced repetition, and deterministic append-only replay (`@medforge/adaptive`).
- **Honest 11-level validation taxonomy:** Explicitly separates software verification from logical entailment, medical factual accuracy, psychometric validity, clinical validation, and human learning efficacy (`@medforge/evaluation`).

## Key Capabilities

| Domain | Packages | Highlights |
| --- | --- | --- |
| **Contracts & Core** | `@medforge/schemas`, `@medforge/core` | Shared Zod schemas, study-time scheduling, PHI heuristic friction checks |
| **Knowledge Engine** | `@medforge/knowledge`, `@medforge/knowledge-server` | Conservative medical normalization, isolated `pdfjs-dist` worker ingestion, BM25 lexical retrieval, exact excerpt/page verification |
| **Assessment Engine** | `@medforge/assessment`, `@medforge/assessment-server` | Source-grounded MCQ/SEQ/OSCE validation & offline generation, seeded blueprints, workflow-bound drafts, learner/examiner role isolation |
| **Adaptive Learning** | `@medforge/adaptive`, `@medforge/adaptive-server` | Beta-Bernoulli mastery + uncertainty, DAG prerequisites, 8-category gap detection, bounded SM-2, authenticated learner store |
| **AI Providers** | `@medforge/providers`, `@medforge/providers-server` | Credential-free `MockAIProvider` + `ProviderRegistry`; server-only Anthropic, OpenAI, and Gemini adapters with `AIOrchestrator` hard deadlines |
| **Reproducible Evaluation** | `@medforge/evaluation` | 12-source candidate registry, 64 provisional cases, 10-category hallucination fixtures, role-gated/fingerprint-bound review workflow, JSON/MD/CSV reports |
| **Reference Apps** | `@medforge/api`, `@medforge/web` | Hono HTTP API (`127.0.0.1:3001`) + modular React 19 / Vite 8 / Tailwind v4 reference UI (`localhost:3000`) |

## Genuine Application Screenshots

Captured locally against the running `@medforge/web` + `@medforge/api` prototype using synthetic educational data only (zero live AI credentials):

| Adaptive Learning Pathway & Inline Feedback | Source-Grounded Assessment Studio |
| --- | --- |
| ![Adaptive Learning Feedback and Spaced Repetition](docs/assets/screenshots/05-feedback-recommendation-sm2.png) | ![Source-Grounded Assessment Results and Excerpt](docs/assets/screenshots/07-assessment-studio-results.png) |

Additional genuine screenshots (Beginner Dashboard, Study Activity, Knowledge Engine BM25 Retrieval, and Offline AI Mentor) are in [`docs/assets/screenshots/`](docs/assets/screenshots/) and walked through in [docs/RELEASE_DEMONSTRATION.md](docs/RELEASE_DEMONSTRATION.md).

## Architecture Overview

```text
                       ┌─────────────────────┐
                       │  @medforge/schemas  │
                       └──────────┬──────────┘
                                  │
        ┌─────────────────────────┼─────────────────────────┐
        ▼                         ▼                         ▼
┌──────────────┐        ┌───────────────────┐     ┌────────────────────┐
│@medforge/core│        │@medforge/providers│     │@medforge/knowledge │
└──────┬───────┘        └─────────┬─────────┘     └─────────┬──────────┘
       │                          │                         │
       ├──────────┐               ▼                         ▼
       │          │   ┌──────────────────────────┐  ┌──────────────────────┐
       │          │   │@medforge/providers-server│  │ @medforge/assessment │
       │          │   └───────────┬──────────────┘  └──────────┬───────────┘
       ▼          │               │                            │
┌─────────────┐   │     ┌─────────┴──────────┐                 ▼
│@medforge/web│   │     ▼                    ▼      ┌──────────────────────┐
└─────────────┘   │ ┌──────────────────┐ ┌────────┐ │  @medforge/adaptive  │
 (Browser-safe,   │ │knowledge-server  │ │assess- │ └──────────┬───────────┘
  zero SDKs)      │ │(pdfjs-dist worker)│ │ment-   │            │
                  │ └────────┬─────────┘ │server  │            ▼
                  │          │           └───┬────┘ ┌──────────────────────┐
                  │          │               │      │@medforge/adaptive-   │
                  │          ▼               ▼      │server                │
                  │    ┌─────────────────────────┐  └──────────┬───────────┘
                  └───►│      @medforge/api      │◄────────────┘
                       └─────────────────────────┘

  Offline Evaluation: @medforge/evaluation (pure packages only, 0 server/SDK deps)
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/PACKAGE_BOUNDARIES.md](docs/PACKAGE_BOUNDARIES.md), and [docs/INDEX.md](docs/INDEX.md) for full details.

## Five-Minute Quickstart (Zero API Keys Required)

### Prerequisites
- **Node.js `>=22.13.0`** (Node 22 LTS recommended) and **npm**

### Install & Start Locally

```bash
git clone https://github.com/hermes-nietzesch/Medforge.git
cd Medforge
npm ci
npm run build:packages
```

Start the local API server (`http://127.0.0.1:3001`) in Terminal 1:
```bash
npm run dev:api
```

Start the local web application (`http://localhost:3000`) in Terminal 2:
```bash
npm run dev:web
```

Open **http://localhost:3000** in your browser. No `.env` file or API key is required.

## Offline Demonstration

Once http://localhost:3000 is open, try the complete offline cardiology feedback loop:
1. Click **Start Adaptive Pathway** on the Dashboard (defaults to beginner Foundation Building, 60 min/day, Cardiology).
2. Observe the foundation-first recommendation (**Basic Cardiac Anatomy**) with explicit uncertainty (`±29%`).
3. Click **Open Study Activity** -> **Mark Study Completed** (passive study marks the topic `introduced` without inflating mastery above `Unknown`).
4. Click **Start Practice Check**, answer the MCQ, and click **Submit & Update Mastery** to see inline feedback, explanation, and updated Beta-Bernoulli mastery (`57% ±27%, insufficient`).
5. Click **Complete Review** under **Self-Reported Spaced-Repetition Check** to schedule the next SM-2 review date.
6. Switch to **Lab -> Assessment Studio**, click **Load Sample Source Document**, and click **Generate Mock Draft Items** to run a server-administered, source-grounded MCQ attempt.

For the full guided walkthrough and script, see [docs/RELEASE_DEMONSTRATION.md](docs/RELEASE_DEMONSTRATION.md).

## Optional AI Provider Configuration

Live AI execution is **disabled by default** (`AI_PROVIDER=mock`, `ENABLE_LIVE_AI=false`, `AI_MAX_RETRIES=0`). Browser-based live AI execution is explicitly disabled in `@medforge/web`.

Server-side adapters for **Anthropic (`@anthropic-ai/sdk`)**, **OpenAI (`openai`)**, and **Google Gemini (`@google/genai`)** live strictly in `@medforge/providers-server` and require explicit operator opt-in (`ENABLE_LIVE_AI=true`, `AI_API_AUTH_TOKEN`, provider key + model). See [docs/AI_PROVIDER_GUIDE.md](docs/AI_PROVIDER_GUIDE.md) and `.env.example`.

## Developer Examples

Run all **45 offline standalone examples** with zero credentials:

```bash
npm run examples
```

Browse the full catalog in [examples/README.md](examples/README.md).

## Evaluation Results and Limitations

Run the reproducible offline evaluation suite (zero network calls, zero billable AI requests):

```bash
npm run evaluate
```

| Evaluation Dimension | Current Verified Result (`v0.1.0-alpha.1`) |
| --- | --- |
| **Automated Test Suites** | `173` tests passing across all `13` workspaces (`npm test`) — see [docs/RELEASE_EVALUATION_REPORT.md](docs/RELEASE_EVALUATION_REPORT.md) |
| **Synthetic Knowledge Retrieval Benchmark** | `8` synthetic docs (`11` chunks), `10` queries: Precision@3 `37.5%`, Recall@3 `75%`, MRR `68.75%`, Zero-relevance true negative rate `100%` (known lexical BM25 limitations on medical abbreviations, synonyms, and negation) |
| **Synthetic Assessment Quality Benchmark** | `36/36` synthetic quality & isolation cases passing (`@medforge/assessment`) |
| **Synthetic Adaptive Learning Benchmark** | `33/33` synthetic learner profiles & invariant cases passing (`@medforge/adaptive`) |
| **Offline Adversarial Hallucination & Sequencing Checks** | `13/13` deterministic checks passing (`10` hallucination fixtures + `3` sequencing checks) |
| **Reference Medical Evaluation Dataset** | `64` original synthetic cases across `6` specialties (`provisional-unverified`, structurally verified) |
| **Candidate Medical Source Registry** | `12` reputable candidate reference entries (metadata/license only, `0` copyrighted redistribution) |
| **Independently Verified Human Medical Reviews** | **`0 / 64`** (`rate: null` — never fabricated) |
| **Live AI Provider Comparative Benchmarks** | **`Not Run`** (`anthropic`, `openai`, `gemini` explicitly `not-run` in offline CI; `0` billable calls) |
| **Clinical Validation & Human Learning Efficacy** | **`False`** (`clinicallyValidated: false`, `humanLearningEfficacyProven: false`) |

Full report and machine-readable artifacts: [docs/RELEASE_EVALUATION_REPORT.md](docs/RELEASE_EVALUATION_REPORT.md) and [docs/VALIDATION_LIMITATIONS.md](docs/VALIDATION_LIMITATIONS.md).

## Contributing

Contributions are welcome across engineering, documentation, openly licensed educational fixtures, accessibility tests, and independent medical-educator reviews.

- Read [CONTRIBUTING.md](CONTRIBUTING.md) and [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)
- Browse beginner-friendly tasks in [docs/GOOD_FIRST_ISSUES.md](docs/GOOD_FIRST_ISSUES.md)
- See [SUPPORT.md](SUPPORT.md) for troubleshooting

## Roadmap

See [docs/ROADMAP.md](docs/ROADMAP.md) for completed milestones (Sprints 0–5) and planned post-alpha work (persistent storage, authenticated user sessions, independent educator reviews, budgeted live-provider evaluations, and voluntary non-clinical pilot studies).

## Security and Responsible Disclosure

MedForge enforces strict browser/server boundary isolation, answer-key isolation, bearer-authenticated live endpoints, and automated secret/dependency scanning. Report vulnerabilities privately via [GitHub Security Advisories](https://github.com/hermes-nietzesch/Medforge/security/advisories/new). See [SECURITY.md](SECURITY.md) and [docs/MEDICAL_PRIVACY_THREAT_MODEL.md](docs/MEDICAL_PRIVACY_THREAT_MODEL.md).

## License

MedForge AI software is licensed under the **Apache License 2.0** ([LICENSE](LICENSE)). Third-party dependencies and educational source licensing boundaries are documented in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and [docs/MEDICAL_SOURCE_POLICY.md](docs/MEDICAL_SOURCE_POLICY.md).
