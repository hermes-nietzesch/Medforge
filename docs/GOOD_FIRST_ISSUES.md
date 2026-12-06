# Beginner-Friendly Contribution Opportunities (`Good First Issues`)

These are genuine, self-contained contribution opportunities for new contributors. They are documented here rather than created as artificial repository issues.

> **Reminder:** Never submit real patient records (PHI), copyrighted medical textbooks, or API secrets.

## 1. Improve Beginner Onboarding Documentation
- **Scope:** `docs/DEVELOPER_QUICKSTART.md`, `docs/RELEASE_DEMONSTRATION.md`
- **Task:** Verify the 5-minute quickstart on macOS or Linux, note any platform-specific friction, and add concise troubleshooting tips.
- **Verification:** Run `npm ci && npm run build:packages && npm run evaluate`.

## 2. Expand Openly Licensed Educational Fixtures
- **Scope:** `examples/fixtures/`, `packages/evaluation/src/sourceRegistry.ts`
- **Task:** Author original, clearly labeled provisional synthetic educational outlines grounded in openly licensed sources (e.g., OpenStax CC BY 4.0) with accurate license attribution.
- **Verification:** Run `npm test -w @medforge/knowledge` and `npm test -w @medforge/evaluation`.

## 3. Expand Lexical BM25 Retrieval Evaluation Cases
- **Scope:** `packages/knowledge/src/benchmark.ts`
- **Task:** Add synthetic medical synonym, abbreviation, and negation edge cases to `SYNTHETIC_BENCHMARK_QUERIES` while preserving deterministic offline execution.
- **Verification:** Run `npm test -w @medforge/knowledge`.

## 4. Add Frontend Accessibility Tests
- **Scope:** `apps/web/src/App.test.tsx`
- **Task:** Add keyboard navigation, ARIA landmark, and contrast/focus-order tests covering `BottomNav`, `AdaptivePathwayCard`, and `AssessmentPanel`.
- **Verification:** Run `npm test -w @medforge/web`.

## 5. Independent Medical Educator Review of Provisional Evaluation Cases
- **Scope:** `packages/evaluation/src/dataset.ts`, `docs/MEDICAL_REVIEW_GUIDELINES.md`
- **Task:** Qualified medical educators can review one or more of the 64 provisional cases using the blank educator review template in [Medical Review Guidelines](./MEDICAL_REVIEW_GUIDELINES.md) and report corrections via the Medical Content Correction template.

## 6. Improve Provider Adapter Documentation
- **Scope:** `docs/AI_PROVIDER_GUIDE.md`, `docs/PROVIDER_IMPLEMENTATION_GUIDE.md`
- **Task:** Add clear configuration examples for local self-hosted or custom server-side `AIProvider` adapters while preserving strict `@medforge/providers-server` isolation.

## 7. Add Deterministic Adaptive Scheduling Edge-Case Tests
- **Scope:** `packages/adaptive/src/adaptive.test.ts`
- **Task:** Add unit tests covering overlapping clinical shifts, zero-minute available windows, and multi-day spaced-repetition due-card prioritization.
- **Verification:** Run `npm test -w @medforge/adaptive`.
