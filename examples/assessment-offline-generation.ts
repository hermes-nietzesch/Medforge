/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {generateAssessmentItemsOffline} from '@medforge/assessment';
import {buildDeterministicKnowledgeObject, ingestTextDocument} from '@medforge/knowledge';

const md = [
  '# Cardiology Study Outline',
  '',
  '## Loop Diuretics',
  'Loop diuretics such as furosemide relieve pulmonary congestion in volume overload.',
  '',
  '## ACE Inhibitors',
  'ACE inhibitors reduce afterload and limit maladaptive ventricular remodeling.',
  '',
  '## Beta Blockers',
  'Beta blockers improve long-term survival in stabilized chronic heart failure.',
].join('\n');

const ingested = ingestTextDocument({
  title: 'Cardiology Study Outline',
  specialty: 'Cardiology',
  rawText: md,
  chunkOptions: {maxChunkChars: 130, overlapChars: 0},
  ingestedAt: '2026-12-06T00:00:00.000Z',
});

const doc = ingested.document!;
const ko = buildDeterministicKnowledgeObject({
  document: doc,
  chunks: ingested.chunks,
});

const generated = generateAssessmentItemsOffline({
  itemType: 'mcq',
  documents: [doc],
  chunks: ingested.chunks,
  knowledgeObjects: [ko],
  specialty: 'Cardiology',
  topicId: 'heart-failure',
  intendedDifficulty: 'foundational',
  cognitiveLevel: 'remember',
  count: 2,
  seed: 'offline-demo-1',
});

console.log(
  JSON.stringify(
    {
      example: 'assessment-offline-generation',
      status: generated.status,
      generatedCount: generated.items.length,
      contentOrigins: generated.items.map((i) => i.contentOrigin),
      reviewStatuses: generated.items.map((i) => i.reviewStatus),
      medicallyReviewed: generated.medicallyReviewed,
      clinicallyValidated: generated.clinicallyValidated,
    },
    null,
    2,
  ),
);
