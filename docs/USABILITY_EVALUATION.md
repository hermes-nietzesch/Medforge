# MedForge Usability Evaluation & Internal Maintainer Walkthrough

> **Methodological Honesty Notice:** This document records an **internal maintainer end-to-end browser walkthrough** executed locally against `@medforge/web` (`http://localhost:3000/`) and `@medforge/api` (`http://127.0.0.1:3001`, `mode=prototype, liveAi=false`). It is **not** external user testing, **not** a usability study with recruited medical students, and **does not** establish external learner usability or learning efficacy.

## 1. Real Local Browser E2E Verification Summary

Executed via live browser automation against the running local web and API servers:
- **Network & Console Health:** `50` tracked asset and API requests completed with `0` failed requests (`200`/`201`) and `0` console errors.
- **Verified Working Flows:**
  1. **Startup & Framing:** Persistent `DEMO PROTOTYPE` banner and non-clinical educational disclaimer visible across all 5 tabs (`Dashboard`, `Plan`, `Lab`, `Mentor`, `Status`).
  2. **Onboarding & Goal Selection:** Initializing a beginner Cardiology learner (`Foundation Building`, `60 min/day`) via `Start Adaptive Pathway` (`POST /api/v1/adaptive/learners` -> `201`).
  3. **Foundation-First Recommendation:** Confirmed beginner recommendation targets `Basic Cardiac Anatomy` (`±29%` uncertainty) before advanced management topics.
  4. **Study Activity & Completion:** Expanded `Basic Cardiac Anatomy (Synthetic Demo Guide)` and clicked `Mark Study Completed` (`POST .../events` -> `200`), advancing status from `not-introduced` to `introduced` while keeping mastery honestly `Unknown (not 0%)`.
  5. **Inline Practice Check & Mastery Update:** Started inline Practice Check (`POST /api/v1/assessment/attempts` -> `201`), answered MCQ, and submitted (`POST .../submit` -> `200`, `POST .../assessment-evidence` -> `200`), updating topic mastery estimate from `Unknown` to `57% (±27%, insufficient)`.
  6. **Spaced-Repetition Self-Report:** Clicked `Complete Review` (`POST .../reviews` -> `200`), displaying `Next scheduled review` with explicit `(self-reported SM-2 estimate)` labeling.
  7. **Learner Reset / Delete:** Clicked `Reset` (`DELETE /api/v1/adaptive/learners/...` -> `200`), cleanly restoring the initial setup form.
  8. **Assessment Studio (Lab):** Ingested sample source document (`POST /api/v1/knowledge/ingest` -> `200`), ran a 2-item SEQ attempt (`POST /api/v1/assessment/generate`, `POST /api/v1/assessment/attempts`, `POST .../submit`), and verified `Pending Manual Grading`, `Clinically Validated: No`, `Expected Outline`, and verbatim `Source Excerpt` provenance.

## 2. Real Usability Friction & Functional Defects Identified & Closeout Status

The internal walkthrough surfaced four concrete issues:
1. **Fixed Bottom Navigation Occlusion (Resolved in Sprint 5 Closeout):** Added `pb-[calc(7.5rem+env(safe-area-inset-bottom))]` clearance on `AppShell` `<main>` so lower action buttons remain unobstructed on short and mobile viewports.
2. **Assessment Studio Built-in Sample Document & SEQ Deduplication (Resolved in Sprint 5 Closeout):** Expanded the provisional synthetic `Acute Cholecystitis Study Outline` sample with 5 distinct original educational concepts (labeled provisional/educational) so default MCQ generation succeeds out of the box, and hardened `generateAssessmentItemsOffline` to prevent duplicate normalized SEQ prompts and return explicit partial/insufficient fulfillment when source inventory is limited.
3. **Collapsed Inline Practice Check Feedback (Resolved in Sprint 5 Closeout):** Preserved submitted practice check results in `AdaptivePathwayCard` (`adaptive-practice-feedback`) displaying score, explanation, evidence status, and explicit prototype/review limitations alongside the updated next-step recommendation.
4. **No Dedicated Prerequisite Graph / Gaps Visualization (Open Non-Blocking Limitation):** Although `/api/v1/adaptive/learners/:id/recommendations` returns structured `gaps`, the UI currently renders prerequisite rationale as inline text rather than an interactive prerequisite graph (deferred to avoid an unnecessary interface redesign during closeout).

## 3. Next Step Before External Users

External student or educator usability feedback must follow the voluntary, non-clinical [Pilot Testing Protocol](./PILOT_TESTING_PROTOCOL.md) only after the defects above and genuine medical-educator content reviews are addressed.
