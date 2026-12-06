# MedForge Educational Pathway & Sequencing Evaluation

## 1. Automated Sequencing Checks (`packages/evaluation/src/educationalEvaluation.ts`)

`evaluateEducationalSequencing()` audits MedForge's `@medforge/adaptive` prerequisite graph and study-planning engine on the demonstration Heart Failure pathway:
1. **DAG validity & topological order:** Confirms the learning graph has zero cycles and valid prerequisite references.
2. **Foundation-first routing:** Verifies a brand-new beginner learner starts at foundational `node-cardiac-anatomy` rather than jumping straight to advanced management.
3. **Prerequisite deferral:** Verifies dependent clinical nodes remain deferred while prerequisites have unknown or insufficient mastery.
4. **Schedule feasibility:** Confirms generated study blocks fit strictly within the learner's configured daily time budget.

## 2. Honest Curriculum Gap Audit (Heart Failure Demonstration Pathway)

Rather than claiming comprehensive cardiology curriculum coverage, `evaluateEducationalSequencing()` explicitly audits and reports missing foundational concepts in the demonstration graph, including:
- Renal sodium/water handling and RAAS neurohormonal physiology
- Pulmonary capillary hemodynamics and Starling forces underlying pulmonary edema
- Basic electrocardiography and arrhythmia recognition in heart failure
- Valvular heart disease and ischemic cardiomyopathy etiology distinctions

## 3. Boundary

`provesLearningEfficacy` is hardcoded to `false`. Deterministic graph routing proves software logic only — never real student exam improvement or long-term retention.
