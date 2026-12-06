/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {scoreOsceStation} from '@medforge/assessment';
import {
  ASSESSMENT_SCHEMA_VERSION,
  DEFAULT_EDUCATIONAL_DISCLAIMER,
  OSCEStationSchema,
} from '@medforge/schemas';

const osceStation = OSCEStationSchema.parse({
  id: 'osce-ex-01',
  schemaVersion: ASSESSMENT_SCHEMA_VERSION,
  itemType: 'osce',
  stationType: 'physical-examination',
  specialty: 'Surgery',
  topicId: 'topic-cholecystitis',
  learningObjective: 'Conduct focused right upper quadrant examination safely.',
  intendedDifficulty: 'intermediate',
  cognitiveLevel: 'apply',
  maxMarks: 6,
  estimatedMinutes: 8,
  durationMinutes: 8,
  contentOrigin: 'synthetic',
  evidenceVerificationStatus: 'unverified',
  reviewStatus: 'review-required',
  medicallyReviewed: false,
  clinicallyValidated: false,
  disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
  title: 'Focused RUQ Examination Station',
  candidateInstructions: 'Examine the synthetic patient abdomen smoothly and comfortably.',
  syntheticScenario: 'Simulated 45-year-old with postprandial right upper quadrant discomfort.',
  examinerInstructions: 'Award checklist marks per rubric and record global communication rating.',
  checklist: [
    {
      id: 'chk-hygiene',
      description: 'Performs hand hygiene and explains examination',
      maxMarks: 2,
      required: true,
      evidenceReferences: [],
    },
    {
      id: 'chk-murphy',
      description: 'Assesses subcostal inspiration tenderness safely',
      maxMarks: 2,
      partialCreditMarks: 1,
      required: true,
      evidenceReferences: [],
    },
  ],
  markingRubric: {
    id: 'rubric-osce-ex-01',
    totalMaxPoints: 6,
    criteria: [
      {
        id: 'chk-hygiene',
        description: 'Performs hand hygiene and explains examination',
        maxPoints: 2,
        partialCreditAllowed: false,
        requiredConcepts: [],
        evidenceReferences: [],
      },
      {
        id: 'chk-murphy',
        description: 'Assesses subcostal inspiration tenderness safely',
        maxPoints: 2,
        partialCreditAllowed: true,
        requiredConcepts: [],
        evidenceReferences: [],
      },
      {
        id: 'gr-comm',
        description: 'Global structured communication',
        maxPoints: 2,
        partialCreditAllowed: true,
        requiredConcepts: [],
        evidenceReferences: [],
      },
    ],
  },
  globalRatingCriteria: [
    {
      id: 'gr-comm',
      label: 'Communication',
      description: 'Patient comfort and clear explanation',
      scaleMin: 0,
      scaleMax: 4,
      weightMarks: 2,
    },
  ],
  criticalActionIds: ['chk-murphy'],
});

const scored = scoreOsceStation(osceStation, {
  itemId: osceStation.id,
  itemType: 'osce',
  evaluatorId: 'examiner-osce-01',
  checklistOutcomes: [
    {checklistItemId: 'chk-hygiene', outcome: 'performed-adequately'},
    {checklistItemId: 'chk-murphy', outcome: 'not-performed'},
  ],
  globalRatings: [{criterionId: 'gr-comm', rating: 3}],
});

console.log(
  JSON.stringify(
    {
      example: 'assessment-osce-checklist-score',
      stationId: osceStation.id,
      gradingStatus: scored.gradingStatus,
      marksAwarded: scored.marksAwarded,
      marksAvailable: scored.marksAvailable,
      criticalActionOmissions: scored.criticalActionOmissions,
      clinicallyValidated: osceStation.clinicallyValidated,
    },
    null,
    2,
  ),
);
