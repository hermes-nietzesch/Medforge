# MedForge Assessment Quality & Rubric Evaluation

## 1. Scope

`packages/evaluation/src/assessmentEvaluation.ts` (`evaluateAssessmentQuality`) wraps `@medforge/assessment`'s `validateAssessmentItem` and adds deterministic educational quality heuristics across **MCQ**, **SEQ**, and **OSCE** items:

- **MCQ checks:** Schema and evidence grounding verification, short-stem warning (`< 20` chars), unintended length-clue imbalance (`> 2.2x` average distractor length), terse option warning (`< 3` chars), and absolute-wording cue screening (`always`, `never`, `all of the above`, `none of the above`, `exclusively`).
- **SEQ checks:** Marking rubric criterion sum alignment (`totalMaxPoints === maxMarks`), subquestion mark sum alignment, and partial-credit consistency.
- **OSCE checks:** Checklist + global rating criterion mark consistency, `criticalActionIds` validity, and scenario/instruction completeness.

## 2. Explicit Non-Claims

Every `AssessmentQualityEvaluationResult` hardcodes:
- `requiresHumanMedicalReview: true`
- `establishesSingleMedicallyCorrectAnswer: false`
- `establishesClinicalCompetency: false`

Automated structural and heuristic checks cannot establish whether an MCQ has a single unambiguously best clinical answer, whether distractors are clinically plausible, or whether an OSCE station measures real clinical competency.

## 3. Reproducible Example

```bash
npx tsx examples/eval-assessment-structure.ts
```
