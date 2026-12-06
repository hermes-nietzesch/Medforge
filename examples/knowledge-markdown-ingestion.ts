/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import fs from 'node:fs';
import path from 'node:path';
import {ingestTextDocument} from '@medforge/knowledge';

const fixturePath = path.resolve('examples/fixtures/acute-cholecystitis-note.md');
const markdown = fs.readFileSync(fixturePath, 'utf8');

const result = ingestTextDocument({
  rawText: markdown,
  sourceType: 'markdown',
  fileName: 'acute-cholecystitis-note.md',
  specialty: 'Surgery',
  license: 'Apache-2.0',
  attribution: 'MedForge Synthetic Educational Fixture',
});

console.log(
  JSON.stringify(
    {
      example: 'knowledge-markdown-ingestion',
      status: result.status,
      documentId: result.document?.id,
      contentHash: result.document?.contentHash,
      chunkCount: result.chunks.length,
      privacyFlags: result.privacyFlags,
      clinicallyValidated: result.document?.educationalMetadata.clinicallyValidated,
    },
    null,
    2,
  ),
);
