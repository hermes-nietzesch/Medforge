/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {ingestTextDocument} from '@medforge/knowledge';
import {enrichKnowledgeWithOrchestrator} from '@medforge/knowledge-server';
import {
  createAIOrchestrator,
  createServerProviderRegistry,
  loadProviderConfig,
} from '@medforge/providers-server';

const ingested = ingestTextDocument({
  rawText:
    '# Calot Triangle Review\nCalot triangle boundaries include the cystic duct, common hepatic duct, and inferior liver border.',
  specialty: 'Surgery',
});

const config = loadProviderConfig({});
const orchestrator = createAIOrchestrator({
  registry: createServerProviderRegistry(config),
  config,
});

const enrichment = await enrichKnowledgeWithOrchestrator({
  document: ingested.document!,
  chunks: ingested.chunks,
  orchestrator,
});

console.log(
  JSON.stringify(
    {
      example: 'knowledge-mock-enrichment',
      executionMode: enrichment.executionMode,
      simulated: enrichment.simulated,
      sourceExtracted: enrichment.knowledgeObject.provenance.sourceExtracted,
      evidenceVerified: enrichment.validation.evidenceVerified,
      allClaimsEvidenceVerified: enrichment.validation.allClaimsEvidenceVerified,
      evidenceCoverage: enrichment.validation.evidenceCoverage,
      medicallyValidated: enrichment.validation.medicallyValidated,
      clinicallyValidated: enrichment.validation.clinicallyValidated,
      summary: enrichment.knowledgeObject.summary,
    },
    null,
    2,
  ),
);
