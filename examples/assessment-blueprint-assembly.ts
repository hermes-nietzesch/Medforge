/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {assembleAssessmentFromBlueprint} from '@medforge/assessment';
import {
  ASSESSMENT_SCHEMA_VERSION,
  AssessmentBlueprintSchema,
  AssessmentItem,
  DEFAULT_EDUCATIONAL_DISCLAIMER,
  MCQItemSchema,
} from '@medforge/schemas';

function buildBankMcq(id: string, specialty: string, difficulty: 'foundational' | 'intermediate'): MCQItemSchema['_output'] {
  return MCQItemSchema.parse({
    id,
    schemaVersion: ASSESSMENT_SCHEMA_VERSION,
    itemType: 'mcq',
    specialty,
    topicId: `topic-${specialty.toLowerCase()}`,
    learningObjective: `Review core ${specialty} concept (${id}).`,
    objectiveIds: [`obj-${specialty.toLowerCase()}`],
    intendedDifficulty: difficulty,
    cognitiveLevel: 'understand',
    maxMarks: 2,
    estimatedMinutes: 2,
    contentOrigin: 'synthetic',
    evidenceVerificationStatus: 'unverified',
    reviewStatus: 'review-required',
    medicallyReviewed: false,
    clinicallyValidated: false,
    disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
    stem: `Synthetic educational question stem for item ${id}.`,
    options: [
      {id: 'opt-a', label: 'A', text: 'First educational statement'},
      {id: 'opt-b', label: 'B', text: 'Second educational statement'},
      {id: 'opt-c', label: 'C', text: 'Third educational statement'},
    ],
    correctOptionId: 'opt-a',
    correctExplanation: 'Synthetic blueprint demonstration key.',
    distractorExplanations: {},
    evidenceReferences: [],
  });
}

const bank: AssessmentItem[] = [
  buildBankMcq('q-surg-1', 'Surgery', 'foundational'),
  buildBankMcq('q-surg-2', 'Surgery', 'intermediate'),
  buildBankMcq('q-card-1', 'Cardiology', 'foundational'),
  buildBankMcq('q-card-2', 'Cardiology', 'intermediate'),
];

const blueprint = AssessmentBlueprintSchema.parse({
  id: 'bp-mixed-block',
  title: 'Mixed Block Blueprint',
  specialtyQuotas: {Surgery: 1, Cardiology: 1},
  difficultyQuotas: {foundational: 1, intermediate: 1},
  totalItems: 2,
  totalMarks: 4,
  requiredObjectiveIds: ['obj-surgery', 'obj-cardiology'],
});

const assembled = assembleAssessmentFromBlueprint(bank, blueprint, {seed: 'bp-seed-1'});
const impossible = assembleAssessmentFromBlueprint(bank, {
  ...blueprint,
  id: 'bp-neurology-missing',
  specialtyQuotas: {Neurology: 2},
  requiredObjectiveIds: [],
});

console.log(
  JSON.stringify(
    {
      example: 'assessment-blueprint-assembly',
      satisfied: assembled.satisfied,
      selectedItemIds: assembled.selectedItems.map((i) => i.id),
      totalMarks: assembled.totalMarks,
      impossibleSatisfied: impossible.satisfied,
      impossibleUnmetConstraints: impossible.unmetConstraints,
    },
    null,
    2,
  ),
);
