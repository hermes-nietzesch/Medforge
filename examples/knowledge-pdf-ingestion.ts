/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {createSyntheticPdfBytes, ingestDocumentBuffer} from '@medforge/knowledge-server';

const pdfBytes = createSyntheticPdfBytes([
  'Surgery Study Page 1: Acute cholecystitis involves cystic duct obstruction and RUQ pain.',
  'Surgery Study Page 2: RUQ ultrasound checks wall thickening (> 3 mm) and pericholecystic fluid.',
]);

const result = await ingestDocumentBuffer({
  buffer: pdfBytes,
  fileName: 'synthetic-cholecystitis.pdf',
  declaredMimeType: 'application/pdf',
  title: 'Synthetic Cholecystitis Handout',
  specialty: 'Surgery',
  chunkOptions: {maxChunkChars: 110, overlapChars: 0},
});

console.log(
  JSON.stringify(
    {
      example: 'knowledge-pdf-ingestion',
      status: result.status,
      code: result.code,
      pageCount: result.document?.metadata.pageCount,
      chunkCount: result.chunks.length,
      chunkPages: result.chunks.map((c) => ({id: c.id, pageStart: c.pageStart, pageEnd: c.pageEnd})),
      contentHash: result.document?.contentHash,
    },
    null,
    2,
  ),
);
