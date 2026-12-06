# Spaced Repetition Scheduler

> **Non-Clinical Heuristic Disclaimer:** MedForge uses a deterministic SM-2-inspired review scheduler (`SPACED_REPETITION_ALGORITHM_VERSION = '1.0.0-sm2-deterministic'`). It does **not** claim empirically validated human memory retention probabilities or medical exam score guarantees.

## 1. Deterministic SM-2 Interval Rules

Each `ReviewCard` has a corresponding `ReviewState` initialized by `createInitialReviewState(card, now)`:

- Initial values: `repetitionCount = 0`, `easeFactor = 2.5`, `intervalDays = 0`, `lapses = 0`, `dueAt = now`.
- Quality ratings follow standard `0..5` recall grades (`0`: complete blackout, `3`: difficult recall, `4`: good recall, `5`: effortless recall).
- On `recordReviewEvent(state, event, policy)`:
  - **Failed recall (`quality < 3`):**
    - `repetitionCount` resets to `0`.
    - `lapses` increments by `1`.
    - `intervalDays` resets to `policy.minReviewIntervalDays` (default `1` day).
    - `easeFactor` decreases by `0.2`, clamped to `[1.3, 3.0]`.
  - **Successful recall (`quality >= 3`):**
    - `repetitionCount` increments by `1`.
    - Interval progression:
      - Repetition 1 -> `1` day
      - Repetition 2 -> `6` days
      - Repetition $\ge 3$ -> `round(previousIntervalDays * easeFactor)`
    - Ease factor update:
      $$EF' = \text{clamp}\!\left(EF + (0.1 - (5 - q)(0.08 + (5 - q) \cdot 0.02)),\; 1.3,\; 3.0\right)$$
  - **Strict Interval Bounds:** Every resulting `intervalDays` is clamped to `[policy.minReviewIntervalDays, policy.maxReviewIntervalDays]` (defaults `[1, 180]` days).

## 2. Safeguards & Integrity Controls

1. **Duplicate Event Protection:** `recordReviewEvent` tracks `processedReviewEventIds`. Re-submitting an event with the same `id` is idempotently ignored so intervals cannot be artificially inflated by double-clicks or replay bugs.
2. **Outcome Origin Separation:** `ReviewEvent.outcomeOrigin` distinguishes `'self-rated-review'` from `'assessed-retrieval'` so self-rated flashcard clicks never silently masquerade as administered exam performance.
3. **Deterministic Replay:** `replayReviewHistory(card, events, policy)` sorts events by timestamp + ID and reproduces the exact `ReviewState`.
4. **Due & Overdue Classification:** `buildReviewSchedule(states, now)` partitions cards into `overdue`, `dueToday`, and `upcoming`, ordered deterministically by `dueAt` and `cardId`.

## 3. Limitations

- Fixed SM-2 ease parameters are not personalized per learner or calibrated to FSRS memory stability curves.
- Self-rated recall quality is subjective; MedForge therefore keeps review schedules complementary to (and lower-authority than) administered assessment evidence.
