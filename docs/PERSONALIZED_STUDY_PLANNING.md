# Personalized Study Planning

> **Educational Scheduling Aid:** `generateAdaptiveStudyPlan` (`packages/adaptive/src/scheduling.ts`) creates realistic, time-bounded daily study schedules respecting clinical postings, fixed commitments, and breaks. It does not guarantee exam completion or clinical readiness.

## 1. Reuse of `@medforge/core` Time Availability

Rather than duplicating calendar math, `generateAdaptiveStudyPlan` delegates free-slot computation to `@medforge/core`'s `calculateAvailableStudyTime`:

- Accepts `dayStart`, `dayEnd`, fixed `commitments` (including `clinicalPostingStart`/`clinicalPostingEnd` from `LearnerPreferences` and any additional lectures/shifts), and `minimumBlockMinutes`.
- Computes deterministic conflict-free `availableSlots` and `availableStudyMinutes`.

## 2. Realistic Session Packing, Validation & Feasibility Constraints

1. **Window & Posting Validation:** Reversed/zero-length `preferredStudyWindows` and `clinicalPosting` intervals are rejected; overlapping `preferredStudyWindows` are deterministically merged with an explicit trade-off note to prevent double-scheduling.
2. **Locked Session Validation & Budget Accounting:** `lockedSessions` are validated for unique IDs, exact duration bounds, zero overlap, and zero conflict with clinical postings. Locked `break` sessions are included in `scheduledBreakMinutes`, and `minBreakMinutes` buffers are respected adjacent to locked study sessions. If locked study sessions exceed `dailyAvailableMinutes`, the plan is explicitly marked `feasible: false` with `feasibilityIssues` rather than returning a misleading feasible plan.
3. **Maximum Session Duration, Breaks & Unfinished Portions:** No generated study session exceeds `preferences.maxSessionMinutes` (default `45` min), consecutive sessions include `minBreakMinutes` recovery breaks, and any task shortened to fit remaining budget/cap records its remainder in `unfinishedTaskPortions`.
4. **Honest Overflow Reporting & Independent Post-Validation:** Tasks that do not fit are listed in `unscheduledTasks` with `tradeOffExplanations`, and every generated plan is independently verified by `validateAdaptiveStudyPlan(plan)` for zero overlaps, exact durations, and capacity consistency.
