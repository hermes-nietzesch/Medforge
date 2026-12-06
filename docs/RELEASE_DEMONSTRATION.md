# MedForge AI — Reproducible Offline Release Demonstration & Video Script

> **Reproducibility Guarantee:** This entire demonstration runs locally with **zero API keys**, **zero network calls to AI vendors**, and **synthetic learner/educational data only**. No pre-recorded video is fabricated or claimed.

---

## Part 1: Complete Offline Educational Feedback Loop (Foundational Cardiology)

### Prerequisites
```bash
npm ci && npm run build:packages
npm run dev:api   # Terminal 1 -> http://127.0.0.1:3001
npm run dev:web   # Terminal 2 -> http://localhost:3000
```

### Step-by-Step Walkthrough

1. **Beginner Dashboard (`01-beginner-dashboard.png`)**
   - **What you see:** Persistent `DEMO PROTOTYPE` educational disclaimer banner and the `Adaptive Learning Pathway` onboarding form (`Foundation Building`, `60 min/day`, `Cardiology`).
   - **Engine contribution:** Zero automatic API calls on mount; learner state is created only on intentional user action.

   ![Beginner Dashboard](assets/screenshots/01-beginner-dashboard.png)

2. **Foundation-First Learning Pathway (`02-foundation-first-pathway.png`)**
   - **Action:** Click **Start Adaptive Pathway**.
   - **What you see:** Recommended first step is **Basic Cardiac Anatomy** (`prerequisite for Cardiac Output and Ventricular Function`) with `Mastery: Unknown (not 0%)` and `±29%` uncertainty.
   - **Engine contribution:** `@medforge/adaptive` validates the Heart Failure DAG prerequisite graph and routes a zero-history beginner to foundational anatomy instead of jumping directly to advanced management.

   ![Foundation-First Pathway](assets/screenshots/02-foundation-first-pathway.png)

3. **Study Activity & Honest Passive Completion (`03-study-activity-guide.png`)**
   - **Action:** Click **Open Study Activity**, review the synthetic guide, and click **Mark Study Completed**.
   - **Why passive learning does not increase mastery:** Recording a study event transitions topic status from `not-introduced` to `introduced`, but keeps `estimatedMastery: null` (`Unknown`) because passive reading is never equated with tested recall.

   ![Study Activity Guide](assets/screenshots/03-study-activity-guide.png)

4. **Inline Practice Check (`04-inline-practice-check.png`)**
   - **Action:** Click **Start Practice Check**, select Option A (`Mitral (bicuspid) valve`), and click **Submit & Update Mastery**.
   - **Engine contribution:** `@medforge/assessment-server` grades the attempt server-side; `@medforge/adaptive-server` resolves the trusted attempt server-side (`getTrustedAttemptForLearner`) and updates the Beta-Bernoulli posterior.

   ![Inline Practice Check](assets/screenshots/04-inline-practice-check.png)

5. **Preserved Feedback, Updated Recommendation & Spaced Repetition (`05-feedback-recommendation-sm2.png`)**
   - **Action:** Inspect the inline **Practice Check Results & Feedback** card (`Score: 1/1 marks (100%)`, explanation, evidence status, and prototype limitations), observe the updated topic estimate (`57% ±27%, insufficient`), and click **Complete Review** under **Self-Reported Spaced-Repetition Check**.
   - **Engine contribution:** `@medforge/adaptive` applies bounded SM-2 scheduling with explicit `(self-reported SM-2 estimate)` labeling so self-reported recall is never conflated with graded exam mastery.

   ![Inline Feedback and Spaced Repetition](assets/screenshots/05-feedback-recommendation-sm2.png)

6. **AI Lab: Knowledge Ingestion & Source-Grounded Assessment (`06-lab-knowledge-ingestion-bm25.png`, `07-assessment-studio-results.png`)**
   - **Action:** Open **Lab -> Knowledge Engine**, click **Load & Ingest Synthetic Sample** (5 provisional sections -> 5 chunks), search `"Murphy sign"` with BM25 lexical retrieval, then switch to **Assessment Studio**, keep **MCQ**, click **Generate Mock Draft Items**, start the server-administered attempt, and submit.
   - **Engine contribution:** Answer keys remain strictly server-side until submission; results display per-item score, explanation, `Clinically Validated: No`, and verbatim `Source Excerpt` provenance.

   ![AI Lab Knowledge Engine](assets/screenshots/06-lab-knowledge-ingestion-bm25.png)
   ![Assessment Studio Results](assets/screenshots/07-assessment-studio-results.png)

7. **AI Mentor Offline Reference (`08-ai-mentor-mock-demo.png`)**
   - **Action:** Open **Mentor** and submit an educational question to observe `[SIMULATED MOCK OUTPUT]` with prominent medical privacy warnings and browser live-AI disabled.

   ![AI Mentor Mock Demo](assets/screenshots/08-ai-mentor-mock-demo.png)

---

## Part 2: Short Demonstration-Video Script (~2 Minutes, Unrecorded Draft)

> *Note: This is a written narration script for a future recording; no video file has been recorded or uploaded in `v0.1.0-alpha.1`.*

- **0:00–0:20 — Intro & Boundary:** Show `README.md` and the running Dashboard (`http://localhost:3000`). Explain that MedForge AI is an open-source, Apache-2.0, offline-first medical education framework — explicitly an educational prototype, not a clinical device, running with zero API keys.
- **0:20–0:50 — Adaptive Foundation-First Loop:** Click *Start Adaptive Pathway*, highlight `Unknown (not 0%)` mastery and foundation-first routing to *Basic Cardiac Anatomy*. Open *Study Activity*, click *Mark Study Completed*, and point out that passive reading does not inflate mastery.
- **0:50–1:20 — Assessment Evidence & SM-2:** Run *Start Practice Check*, submit Option A, show the preserved *Practice Check Results & Feedback* card, updated Beta-Bernoulli estimate (`57% ±27%, insufficient`), and *Complete Review* scheduling a self-reported SM-2 review date.
- **1:20–1:50 — Source-Grounded Knowledge & Assessment Studio:** Switch to *Lab*, ingest the 5-section provisional sample, run BM25 search, generate server-administered MCQs in *Assessment Studio*, submit, and highlight verbatim *Source Excerpt* provenance.
- **1:50–2:10 — Reproducible Evaluation & Close:** Run `npm run evaluate` in terminal showing `0` billable API calls, `64` provisional cases, `0/64` human educator reviews transparently reported, and invite contributors under Apache-2.0.
