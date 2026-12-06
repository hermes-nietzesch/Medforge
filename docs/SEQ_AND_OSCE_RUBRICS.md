# SEQ and OSCE Rubrics

MedForge distinguishes automatically scored closed-response items (MCQs) from open-ended written items (**Short Essay Questions — SEQs**) and structured clinical/simulation station checklists (**Objective Structured Clinical Examinations — OSCEs**).

## Short Essay Questions (`SEQItem`)

Each `SEQItem` enforces:
- `markingRubric`: a `MarkingRubric` containing uniquely identified `RubricCriterion` entries whose `maxPoints` sum must match `totalMaxPoints` **and** `SEQItem.maxMarks` within floating-point tolerance (`1e-6`).
- Optional `subquestions`: when present, individual `subquestion.maxMarks` must also sum to `SEQItem.maxMarks`.
- `expectedAnswerOutline` & `requiredConcepts`: hidden from learner snapshots (`LearnerVisibleSEQItem`) until permitted release.

### Formative Keyword Hints vs. Authoritative Grading

[`analyzeSeqFormativeKeywords`](../packages/assessment/src/scoring.ts) performs a strictly **formative substring check** comparing learner free text against `requiredConcepts`. Because substring presence never proves clinical accuracy, reasoning quality, or absence of dangerous errors:
- [`scoreSeqItem`](../packages/assessment/src/scoring.ts) **never** auto-awards marks from keyword overlap alone.
- Un-evaluated SEQ responses remain in `gradingStatus: 'pending-manual-grading'` with `marksAwarded: null`.
- Authoritative scores come exclusively from examiner-submitted `ManualEvaluationInput` entries.

## OSCE Stations (`OSCEStation`)

Each `OSCEStation` models:
- `stationType`: `'history-taking' | 'physical-examination' | 'investigation-interpretation' | 'clinical-communication' | 'procedural-knowledge' | 'clinical-reasoning'`.
- `checklist`: ordered steps with `maxMarks`, optional `partialCreditMarks`, `required` flag, and optional grounded `evidenceReferences`.
- `globalRatingCriteria`: weighted domain ratings (`scaleMin`, `scaleMax`, `weightMarks`). Colliding criterion IDs across `checklist` and `globalRatingCriteria` are rejected at schema and scoring layers.
- `criticalActionIds`: checklist IDs representing essential safety/action steps; any `'not-performed'` outcome is recorded in `criticalActionOmissions` even when overall marks are positive.
- Invariant: `sum(checklist.maxMarks) + sum(globalRatingCriteria.weightMarks) === markingRubric.totalMaxPoints === OSCEStation.maxMarks`.
- Manual evaluation enforces strict outcome-to-score consistency (`not-performed` -> `0`, `performed-adequately` -> `maxMarks`, `partially-performed` -> `partialCreditMarks` or strictly within `(0, maxMarks)`), requires all checklist items and all global rating criteria, and validates weighted global rating scores against the linear formula unless permitted by the authoritative rubric (`allowScoreOverride: true`) or server attempt policy (`allowOsceGlobalRatingOverride: true`) with an explicit `overrideReason` (recorded with server-generated timestamps in `attempt.scoreOverrides`).

Learner views receive only `LearnerVisibleOSCEStation` (`title`, `candidateInstructions`, `syntheticScenario`, and `durationMinutes`). In **administered mode** (default), `checklistPreview` is omitted entirely alongside `examinerInstructions`, checklist point values, and `criticalActionIds` so learners cannot infer the scoring checklist prior to submission.
