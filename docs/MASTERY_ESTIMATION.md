# Mastery Estimation Model

> **Prototype Heuristic Warning:** MedForge's mastery estimation uses a transparent, bounded weighted Beta-Bernoulli update (`algorithmVersion: '1.0.0-beta-bernoulli-sm2'`). It is **not** psychometrically calibrated (no IRT item discrimination/difficulty calibration on real student cohorts) and **must not** be interpreted as a validated measure of clinical competence or exam pass probability.

## 1. Mathematical Formulation

For each topic $t$ (and concept $c$), MedForge maintains a Beta distribution posterior $\text{Beta}(\alpha_t, \beta_t)$ initialized with a uniform prior:

$$\alpha_0 = 1, \quad \beta_0 = 1$$

Given a set of active (non-superseded, non-duplicate) evidence observations $\{(s_i, w_i)\}_{i=1}^n$ where normalized score $s_i \in [0, 1]$ and bounded effective weight $w_i > 0$:

$$\alpha_t = \alpha_0 + \sum_{i=1}^n w_i s_i, \qquad \beta_t = \beta_0 + \sum_{i=1}^n w_i (1 - s_i)$$

- **Posterior Mean (Mastery Estimate):**
  - If $n = 0$ (no active evidence): `masteryScore = null` (never fabricated).
  - If $n > 0$:
    $$\hat{m}_t = \frac{\alpha_t}{\alpha_t + \beta_t} \in (0, 1)$$
- **Posterior Standard Deviation (Uncertainty):**
  $$\sigma_t = \sqrt{\frac{\alpha_t \beta_t}{(\alpha_t + \beta_t)^2 (\alpha_t + \beta_t + 1)}}$$
  At $n = 0$ with $\alpha_0 = \beta_0 = 1$, $\sigma_0 = \sqrt{1 / 12} \approx 0.289$. As effective evidence weight $\sum w_i$ grows, $\sigma_t$ decreases smoothly.

## 2. Effective Weight Computation & Anti-Gaming Controls

Each evidence observation's effective weight $w_i$ is computed deterministically from four transparent multipliers in `AdaptiveLearningPolicy`:

$$w_i = w_{\text{itemType}} \times w_{\text{mode}} \times w_{\text{origin}} \times w_{\text{repeat}}$$

| Factor | Default Values | Rationale |
| --- | --- | --- |
| **Item Type (`itemTypeWeights`)** | `mcq: 1.0`, `seq: 1.5`, `osce: 2.0` | Structured constructed responses and checklists provide richer signal than single-best-answer MCQs. |
| **Attempt Mode (`modeWeights`)** | `administered: 1.0`, `practice: 0.5` | Administered attempts carry stronger weight than self-paced practice attempts. |
| **Content Provenance (`originWeights`)** | `educator-reviewed-prototype: 1.0`, `review-required: 0.65`, `synthetic: 0.60`, `ai-generated: 0.50` | Unreviewed, synthetic, or AI-drafted items are explicitly discounted. |
| **Repeated Item Decay (`repeatedItemDecayFactor`, `maxCountedExposuresPerItem`)** | Decay `0.35^(k-1)`, cap `k <= 2` | Repeating the exact same `itemId` decays rapidly and stops contributing after 2 counted exposures (`w = 0` for $k > 2$), preventing memorization gaming. |

## 3. Evidence Integrity, Unanswered Items, Revisions & Content Identity

1. **Examination Marks vs. Evidence of Knowledge (Unanswered Items):**
   - In `@medforge/assessment`, an unanswered MCQ earns `0` examination marks.
   - In `@medforge/adaptive`, **absence of a response is not evidence of incorrect knowledge**. Unanswered MCQs (missing response or deliberate omission) and missing SEQ/OSCE responses are excluded from mastery estimation and tracked separately in `unansweredCount` / `deliberateOmissionCount` and `unansweredItemKeys`.
   - Invalid score denominators (`marksAvailable <= 0` or non-finite marks) are rejected.
2. **Monotonic Revision Handling (`revisionSequence`):**
   - Every evidence record carries an explicit `revisionSequence` (`0` for initial, `1, 2, ...` for subsequent revisions), immutable original `observedAt`, and separate `revisedAt`.
   - Delivering revisions in order (`0, 1, 2`) or out of order (`2, 0, 1`) converges to the exact same active revision and mastery score: stale revisions (`rev < maxExistingRev`) are ignored, conflicting records with identical `revisionSequence` throw an error, and stale pending-grade snapshots can never restore an already-resolved item's pending count.
3. **Stable Item Content Version & Exposure Identity (`itemIdentity.ts`):**
   - `itemContentVersion` (`cv-<sha256>`) fingerprints question text, options, answer key, and rubric/checklist semantics — distinct from `itemSchemaVersion`.
   - `exposureGroupKey` (`eg-<sha256>`) hashes normalized core question/answer semantics independent of `item.id` and superficial metadata so renaming an item ID cannot trivially reset repeated-item exposure counts.
   - Distractor misconceptions namespace `(itemContentVersion, optionId)` via `distractorIdentityKey` so two unrelated MCQs both using `opt-b` never collide.
4. **Effective Observation Diversity & Anti-Inflation:**
   - `observationCount` tracks all recorded active observations; `effectiveObservationCount` tracks only observations with `effectiveWeight > 0`; `distinctItemCount` tracks distinct `exposureGroupKey`s among meaningful observations; `lastAssessedAt` tracks the last meaningful (`effectiveWeight > 0`) assessment separately from `lastAttemptedAt`.
   - `evidenceSufficiency === 'sufficient'` requires **both** `effectiveObservationWeight >= sufficientObservationThreshold` (default `3`) **and** `distinctItemCount >= minDistinctItemsForSufficient` (default `2`), preventing either zero-weight repeats or a single heavily weighted item from establishing `strong-observed-performance`.
   - Zero-weight observations are excluded from `consistently-weak`, `conflicting-observations`, and `repeated-misconception` inferences.

## 4. Assumptions, Alternatives & Limitations

- **Why Beta-Bernoulli over BKT / IRT / Deep Knowledge Tracing (DKT)?**
  - **IRT (1PL/2PL/3PL)** requires calibrated item difficulty/discrimination parameters estimated from large learner cohorts, which MedForge does not yet possess.
  - **BKT** requires empirical slip/guess/transition probabilities per skill; uncalibrated BKT parameters can produce overconfident jumps.
  - **DKT / Neural KT** sacrifices explainability and requires training data.
  - **Beta-Bernoulli** is closed-form, auditable, explicitly represents epistemic uncertainty ($\sigma$), handles fractional rubric scores ($s_i \in [0, 1]$), and gracefully upgrades to calibrated models once educator-validated datasets exist.
- **Limitations:** Assumes conditional independence across items given topic mastery, does not yet model continuous time-decay of mastery outside spaced repetition overdue flags, and uses heuristic uncalibrated weights.
