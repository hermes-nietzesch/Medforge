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

## 3. Evidence Integrity Rules

1. **Idempotent Deduplication:** Every evidence record has a deterministic `dedupeKey` (e.g., `attemptId:itemId:revision`). Re-ingesting the same attempt is a no-op (`skippedDuplicateIds`).
2. **Excluded States:** Cancelled attempts, unsubmitted drafts, and pending manual evaluations (`gradingStatus === 'pending-manual-review'`) **never** produce mastery evidence.
3. **Deterministic Revision Superseding:** When an examiner revises a manual SEQ/OSCE evaluation, the newer revision supersedes the prior evidence record (`supersededByEvidenceId`), and mastery is recomputed cleanly from active evidence only.
4. **Evidence Sufficiency & Non-Clinical Labels:**
   - `none`: $n = 0$ (`masteryScore: null`, status `unknown` or `not-introduced`)
   - `insufficient`: $0 < \sum w_i < 1$ (`insufficient-evidence`)
   - `emerging`: $1 \le \sum w_i < 3$ (`needs-foundation` if $\hat{m}_t < 0.55$, else `developing`)
   - `sufficient`: $\sum w_i \ge 3$ (`proficient-estimate` if $\hat{m}_t \ge 0.75$ and no overdue review, `needs-review` if overdue, `developing` if $0.55 \le \hat{m}_t < 0.75$, `needs-foundation` if $\hat{m}_t < 0.55$)

## 4. Assumptions, Alternatives & Limitations

- **Why Beta-Bernoulli over BKT / IRT / Deep Knowledge Tracing (DKT)?**
  - **IRT (1PL/2PL/3PL)** requires calibrated item difficulty/discrimination parameters estimated from large learner cohorts, which MedForge does not yet possess.
  - **BKT** requires empirical slip/guess/transition probabilities per skill; uncalibrated BKT parameters can produce overconfident jumps.
  - **DKT / Neural KT** sacrifices explainability and requires training data.
  - **Beta-Bernoulli** is closed-form, auditable, explicitly represents epistemic uncertainty ($\sigma$), handles fractional rubric scores ($s_i \in [0, 1]$), and gracefully upgrades to calibrated models once educator-validated datasets exist.
- **Limitations:** Assumes conditional independence across items given topic mastery, does not yet model continuous time-decay of mastery outside spaced repetition overdue flags, and uses heuristic uncalibrated weights.
