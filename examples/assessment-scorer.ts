/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {calculateAssessmentScore} from '@medforge/core';
import {
  AssessmentQuestionSchema,
  DEFAULT_EDUCATIONAL_DISCLAIMER,
  LearnerResponseSchema,
} from '@medforge/schemas';

const syntheticMetadata = {
  educationalUseOnly: true as const,
  clinicallyValidated: false as const,
  contentOrigin: 'synthetic' as const,
  disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
};

const rawQuestions = [
  {
    id: 'demo-q-1',
    topicId: 'topic-surgery-acute-cholecystitis',
    stem: "Which structures define Calot's (hepatobiliary) triangle?",
    options: [
      {id: 'opt-a', label: 'A', text: 'Cystic duct, common hepatic duct, and inferior liver border'},
      {id: 'opt-b', label: 'B', text: 'Portal vein, splenic vein, and superior mesenteric artery'},
      {id: 'opt-c', label: 'C', text: 'Common bile duct, duodenum, and pancreatic head'},
    ],
    correctOptionId: 'opt-a',
    explanation: 'Calot triangle is bounded by the cystic duct, common hepatic duct, and liver.',
    sourceReferences: [],
    metadata: syntheticMetadata,
  },
  {
    id: 'demo-q-2',
    topicId: 'topic-surgery-acute-cholecystitis',
    stem: "What does Moynihan's hump refer to during cholecystectomy?",
    options: [
      {id: 'opt-a', label: 'A', text: 'An accessory left gastric vein'},
      {id: 'opt-b', label: 'B', text: 'A tortuous right hepatic artery near the cystic duct'},
    ],
    correctOptionId: 'opt-b',
    explanation: "Moynihan's hump is a tortuous right hepatic artery at risk of misidentification.",
    sourceReferences: [],
    metadata: syntheticMetadata,
  },
];

const rawResponses = [
  {id: 'resp-1', questionId: 'demo-q-1', selectedOptionId: 'opt-a', timeSpentSeconds: 28},
  {id: 'resp-2', questionId: 'demo-q-2', selectedOptionId: 'opt-a', timeSpentSeconds: 41},
];

const validatedQuestions = rawQuestions.map((q) => AssessmentQuestionSchema.parse(q));
const validatedResponses = rawResponses.map((r) => LearnerResponseSchema.parse(r));

const result = calculateAssessmentScore(validatedQuestions, validatedResponses);

console.log(
  JSON.stringify(
    {
      example: 'assessment-scorer',
      educationalUseOnly: true,
      clinicallyValidated: false,
      ...result,
    },
    null,
    2,
  ),
);
