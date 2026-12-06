# Personalized Study Planning

> **Educational Scheduling Aid:** `generateAdaptiveStudyPlan` (`packages/adaptive/src/scheduling.ts`) creates realistic, time-bounded daily study schedules respecting clinical postings, fixed commitments, and breaks. It does not guarantee exam completion or clinical readiness.

## 1. Reuse of `@medforge/core` Time Availability

Rather than duplicating calendar math, `generateAdaptiveStudyPlan` delegates free-slot computation to `@medforge/core`'s `calculateAvailableStudyTime`:

- Accepts `dayStart`, `dayEnd`, fixed `commitments` (including `clinicalPostingStart`/`clinicalPostingEnd` from `LearnerPreferences` and any additional lectures/shifts), and `minimumBlockMinutes`.
- Computes deterministic conflict-free `availableSlots` and `availableStudyMinutes`.

## 2. Realistic Session Packing & Constraints

1. **Locked Sessions Preserved:** Any `lockedSessions` supplied by the learner (e.g., an already scheduled review block or group seminar) are preserved verbatim and subtracted from available time before new recommendations are placed.
2. **Maximum Session Duration & Mandatory Breaks:** No generated study session exceeds `preferences.maxSessionMinutes` (default `45` min), and consecutive sessions are separated by at least `preferences.minBreakMinutes` (default `10` min).
3. **Daily Budget Cap:** Total scheduled study minutes never exceed `min(availableStudyMinutes, preferences.dailyAvailableMinutes)`.
4. **Honest Overflow Reporting:** Any recommendation that does not fit within the day's remaining capacity is explicitly placed in `unscheduledTasks` with a clear `reason` (e.g., daily budget reached or no remaining contiguous slot), accompanied by `tradeOffExplanations` explaining what was prioritized and why.
5. **Beginner & Busy-Day Behavior:** On heavy clinical posting days (e.g., 08:00–17:00 posting with only 45–60 minutes available), the planner produces a focused, sustainable micro-plan instead of an impossible 6-hour cram list.
