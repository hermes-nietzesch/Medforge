/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {chunkSourceDocument, ingestTextDocument, normalizeEducationalText} from '@medforge/knowledge';

const messyRaw =
  'Acute chole-\r\ncystitis   note   (0.5 mg/kg IV, ≤ 37.5 °C)\r\n\r\n##   \r\n\r\nCalot triangle anatomy and cystic artery identification.';

const normalized = normalizeEducationalText(messyRaw);
const ingested = ingestTextDocument({
  rawText: normalized.normalizedText,
  sourceType: 'markdown',
  title: 'Normalized Surgical Outline',
});

const chunks = chunkSourceDocument(ingested.document!, {maxChunkChars: 100, overlapChars: 20});

console.log(
  JSON.stringify(
    {
      example: 'knowledge-normalize-and-chunk',
      normalizedText: normalized.normalizedText,
      transformationsApplied: normalized.transformationsApplied,
      exactRawMappingPreserved: normalized.exactRawMappingPreserved,
      chunkCount: chunks.length,
      allSpansSliceExact: chunks.every(
        (c) => ingested.document!.normalizedText.slice(c.span.startOffset, c.span.endOffset) === c.text,
      ),
    },
    null,
    2,
  ),
);
