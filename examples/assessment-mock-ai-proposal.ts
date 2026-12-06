/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {generateAssessmentWithOrchestrator} from '@medforge/assessment-server';
import {ingestTextDocument} from '@medforge/knowledge';
import {
  createAIOrchestrator,
  createServerProviderRegistry,
  loadProviderConfig,
} from '@medforge/providers-server';

const ingested = ingestTextDocument({
  title: 'Heart Failure Pharmacology Notes',
  specialty: 'Cardiology',
  rawText: [
    '# Heart Failure Pharmacotherapy',
    'Loop diuretics such as furosemide relieve pulmonary congestion and peripheral edema.',
    'ACE inhibitors reduce afterload and attenuate pathological left ventricular remodeling.',
    'Beta-blockers including carvedilol and metoprolol succinate improve long-term survival.',
  ].join('\n\n'),
  chunkOptions: {maxChunkChars: 130, overlapChars: 0},
  ingestedAt: '2026-12-06T00:00:00.000Z',
});

const config = loadProviderConfig({});
const orchestrator = createAIOrchestrator({
  registry: createServerProviderRegistry(config),
  config,
});

const result = await generateAssessmentWithOrchestrator({
  document: ingested.document!,
  chunks: ingested.chunks,
  orchestrator,
  request: {
    itemType: 'mcq',
    count: 2,
    specialty: 'Cardiology',
    topicId: 'heart-failure',
    intendedDifficulty: 'intermediate',
    cognitiveLevel: 'understand',
    seed: 'mock-proposal-ex',
    providerId: 'mock',
  },
});

console.log(
  JSON.stringify(
    {
      example: 'assessment-mock-ai-proposal',
      status: result.status,
      executionMode: result.executionMode,
      simulated: result.simulated,
      generatedCount: result.items.length,
      reviewStatuses: result.items.map((i) => i.reviewStatus),
      medicallyReviewed: result.medicallyReviewed,
      clinicallyValidated: result.clinicallyValidated,
    },
    null,
    2,
  ),
);
