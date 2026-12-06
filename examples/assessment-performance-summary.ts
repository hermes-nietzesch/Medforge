/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  computeAssessmentPerformanceSummary,
  createAssessmentAttempt,
  startAssessmentAttempt,
  submitAssessmentAttempt,
} from '@medforge/assessment';
import {
  ASSESSMENT_SCHEMA_VERSION,
  DEFAULT_EDUCATIONAL_DISCLAIMER,
  MCQItemSchema,
} from '@medforge/schemas';

const items = [
  MCQItemSchema.parse({
    id: 'perf-mcq-1',
    schemaVersion: ASSESSMENT_SCHEMA_VERSION,
    itemType: 'mcq',
    specialty: 'Cardiology',
    topicId: 'heart-failure',
    learningObjective: 'Identify loop diuretic effect.',
    intendedDifficulty: 'foundational',
    cognitiveLevel: 'remember',
    maxMarks: 2,
    estimatedMinutes: 1.5,
    contentOrigin: 'synthetic',
    evidenceVerificationStatus: 'unverified',
    reviewStatus: 'review-required',
    medicallyReviewed: false,
    clinicallyValidated: false,
    disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
    stem: 'Which class provides rapid symptomatic relief in acute pulmonary congestion?',
    options: [
      {id: 'opt-a', label: 'A', text: 'Loop diuretics'},
      {id: 'opt-b', label: 'B', text: 'Statins'},
      {id: 'opt-c', label: 'C', text: 'Biguanides'},
    ],
    correctOptionId: 'opt-a',
    correctExplanation: 'Loop diuretics decrease intravascular congestion.',
    distractorExplanations: {},
    evidenceReferences: [],
  }),
  MCQItemSchema.parse({
    id: 'perf-mcq-2',
    schemaVersion: ASSESSMENT_SCHEMA_VERSION,
    itemType: 'mcq',
    specialty: 'Surgery',
    topicId: 'biliary',
    learningObjective: 'Identify Murphy sign.',
    intendedDifficulty: 'intermediate',
    cognitiveLevel: 'understand',
    maxMarks: 2,
    estimatedMinutes: 1.5,
    contentOrigin: 'synthetic',
    evidenceVerificationStatus: 'unverified',
    reviewStatus: 'review-required',
    medicallyReviewed: false,
    clinicallyValidated: false,
    disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
    stem: 'Which finding involves inspiratory arrest on RUQ palpation?',
    options: [
      {id: 'opt-a', label: 'A', text: 'Murphy sign'},
      {id: 'opt-b', label: 'B', text: 'Kehr sign'},
      {id: 'opt-c', label: 'C', text: 'Obturator sign'},
    ],
    correctOptionId: 'opt-a',
    correctExplanation: 'Murphy sign assesses gallbladder inflammation.',
    distractorExplanations: {},
    evidenceReferences: [],
  }),
];

const attempt1 = submitAssessmentAttempt(
  startAssessmentAttempt(createAssessmentAttempt({id: 'att-perf-1', title: 'Run 1', items})),
  [
    {id: 'r1', itemType: 'mcq', itemId: 'perf-mcq-1', selectedOptionId: 'opt-a'},
    {id: 'r2', itemType: 'mcq', itemId: 'perf-mcq-2', selectedOptionId: 'opt-b'},
  ],
);

const summary = computeAssessmentPerformanceSummary([attempt1]);

console.log(
  JSON.stringify(
    {
      example: 'assessment-performance-summary',
      scope: summary.scope,
      attemptCount: summary.attemptCount,
      overallGradedPercent: summary.overallGradedPercent,
      specialties: summary.bySpecialty.map((s) => ({
        specialty: s.key,
        scorePercent: s.scorePercent,
      })),
      medicallyReviewed: summary.medicallyReviewed,
      clinicallyValidated: summary.clinicallyValidated,
    },
    null,
    2,
  ),
);
