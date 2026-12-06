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
- `globalRatingCriteria`: weighted domain ratings (`scaleMin`, `scaleMax`, `weightMarks`).
- `criticalActionIds`: checklist IDs representing essential safety/action steps; any `'not-performed'` outcome is recorded in `criticalActionOmissions` even when overall marks are positive.
- Invariant: `sum(checklist.maxMarks) + sum(globalRatingCriteria.weightMarks) === markingRubric.totalMaxPoints === OSCEStation.maxMarks`.

Learner views receive only `LearnerVisibleOSCEStation` (`title`, `candidateInstructions`, `syntheticScenario`, `durationMinutes`, and `checklistPreview` descriptions — **no** `examinerInstructions`, checklist point values, or `criticalActionIds`).
