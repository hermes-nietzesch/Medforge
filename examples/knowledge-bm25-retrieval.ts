/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {ingestTextDocument, retrieveChunks} from '@medforge/knowledge';

const biliary = ingestTextDocument({
  rawText:
    '# Biliary Surgery\nMurphy sign and RUQ ultrasound findings support evaluation of acute cholecystitis.',
  specialty: 'Surgery',
});
const cardio = ingestTextDocument({
  rawText:
    '# Cardiology\nST-segment elevation in anterior precordial leads warrants urgent ECG correlation.',
  specialty: 'Cardiology',
});

const docs = [biliary.document!, cardio.document!];
const chunks = [...biliary.chunks, ...cardio.chunks];

const retrieval = retrieveChunks(chunks, docs, {
  query: 'Murphy sign ultrasound cholecystitis',
  limit: 3,
});

console.log(
  JSON.stringify(
    {
      example: 'knowledge-bm25-retrieval',
      rankingMethod: retrieval.rankingMethod,
      totalCandidateChunks: retrieval.totalCandidateChunks,
      returnedCount: retrieval.returnedCount,
      topMatchTitle: retrieval.matches[0]?.documentTitle,
      topMatchScore: retrieval.matches[0]?.score,
      clinicallyValidated: false,
    },
    null,
    2,
  ),
);
