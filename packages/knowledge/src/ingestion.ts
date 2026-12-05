/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {detectPotentialPatientIdentifiers} from '@medforge/core';
import {
  DEFAULT_EDUCATIONAL_DISCLAIMER,
  IngestionResult,
  IngestionResultSchema,
  SourceDocument,
  SourceDocumentSchema,
} from '@medforge/schemas';
import {ChunkingOptions, chunkSourceDocument} from './chunking.js';
import {sha256Hex} from './hash.js';
import {normalizeEducationalText} from './normalization.js';

export interface TextIngestionInput {
  rawText: string;
  sourceType?: 'plain-text' | 'markdown';
  title?: string;
  fileName?: string;
  specialty?: string;
  license?: string;
  attribution?: string;
  maxBytes?: number;
  chunkOptions?: ChunkingOptions;
  ingestedAt?: string;
}

const DEFAULT_MAX_TEXT_BYTES = 512 * 1024;

function inferTitleFromMarkdown(text: string, fallback: string): string {
  const match = /^#{1,6}\s+(.+)$/m.exec(text);
  return match ? match[1].trim() : fallback;
}

/**
 * Ingests a plain text or Markdown educational document offline into a verified
 * SourceDocument + deterministic DocumentChunks, preserving SHA-256 identity and
 * best-effort PHI friction flags.
 */
export function ingestTextDocument(input: TextIngestionInput): IngestionResult {
  const sourceType = input.sourceType ?? 'markdown';
  const maxBytes = input.maxBytes ?? DEFAULT_MAX_TEXT_BYTES;
  const byteLength = new TextEncoder().encode(input.rawText).byteLength;

  if (byteLength > maxBytes) {
    return IngestionResultSchema.parse({
      status: 'rejected',
      code: 'FILE_TOO_LARGE',
      message: `Document exceeds maximum allowed ${maxBytes} bytes (${byteLength} bytes provided).`,
      chunks: [],
      deduplicated: false,
      warnings: [],
      privacyFlags: [],
    });
  }

  if (input.rawText.includes('\0')) {
    return IngestionResultSchema.parse({
      status: 'rejected',
      code: 'UNSUPPORTED_BINARY_TEXT',
      message: 'Text document contains NUL binary bytes and was rejected.',
      chunks: [],
      deduplicated: false,
      warnings: [],
      privacyFlags: [],
    });
  }

  const normalized = normalizeEducationalText(input.rawText);
  if (!normalized.normalizedText) {
    return IngestionResultSchema.parse({
      status: 'rejected',
      code: 'EMPTY_DOCUMENT',
      message: 'Document contains no extractable text after normalization.',
      chunks: [],
      deduplicated: false,
      warnings: [],
      privacyFlags: [],
    });
  }

  const contentHash = sha256Hex(input.rawText);
  const title =
    input.title?.trim() ||
    inferTitleFromMarkdown(normalized.normalizedText, input.fileName?.trim() || 'Untitled Study Note');

  const phiCheck = detectPotentialPatientIdentifiers(normalized.normalizedText);
  const privacyFlags = phiCheck.hasPotentialIdentifiers
    ? phiCheck.matchedCategories.map((cat) => `potential-${cat}`)
    : [];

  const warnings: string[] = [...normalized.mappingLimitations];
  if (privacyFlags.length > 0) {
    warnings.push(
      `Heuristic check flagged potential identifier patterns (${phiCheck.matchedCategories.join(', ')}). Remove any identifiable data before external transmission. Note: heuristic checks do not guarantee anonymization.`,
    );
  }

  const doc: SourceDocument = SourceDocumentSchema.parse({
    id: `doc-${contentHash.slice(0, 16)}`,
    contentHash,
    metadata: {
      title,
      sourceType,
      mimeType: sourceType === 'markdown' ? 'text/markdown' : 'text/plain',
      fileName: input.fileName?.trim() || undefined,
      byteLength,
      pageCount: 1,
      specialty: input.specialty?.trim() || undefined,
      license: input.license?.trim() || undefined,
      attribution: input.attribution?.trim() || undefined,
      ingestedAt: input.ingestedAt ?? new Date().toISOString(),
      extractionMethod: sourceType === 'markdown' ? 'markdown' : 'plain-text',
    },
    rawText: input.rawText,
    normalizedText: normalized.normalizedText,
    pages: [
      {
        pageNumber: 1,
        rawText: input.rawText,
        normalizedText: normalized.normalizedText,
        startOffset: 0,
        endOffset: normalized.normalizedText.length,
        coordinateSystem: 'utf16-document-normalized',
      },
    ],
    extractionWarnings: warnings,
    educationalMetadata: {
      educationalUseOnly: true,
      clinicallyValidated: false,
      contentOrigin: 'user-supplied',
      disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
    },
  });

  const chunks = chunkSourceDocument(doc, input.chunkOptions);

  return IngestionResultSchema.parse({
    status: 'ok',
    code: 'INGESTED_OK',
    message: `Ingested "${doc.metadata.title}" into ${chunks.length} deterministic chunk(s).`,
    document: doc,
    chunks,
    deduplicated: false,
    warnings,
    privacyFlags,
  });
}
