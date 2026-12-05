/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  DEFAULT_EDUCATIONAL_DISCLAIMER,
  DocumentChunk,
  KnowledgeCategory,
  KnowledgeClaim,
  KnowledgeClaimSchema,
  KnowledgeObject,
  KnowledgeObjectSchema,
  SourceDocument,
} from '@medforge/schemas';
import {
  classifyEducationalCategory,
  extractConceptsDeterministically,
  normalizeConceptKey,
} from './conceptExtraction.js';
import {sha256Hex} from './hash.js';

export interface BuildKnowledgeObjectInput {
  document: SourceDocument;
  chunks: readonly DocumentChunk[];
  title?: string;
  specialty?: string;
  category?: KnowledgeCategory;
  maxClaims?: number;
}

export interface UnverifiedClaimInput {
  conceptId?: string;
  category: KnowledgeCategory;
  claimText: string;
  contentOrigin?: 'deterministic-derived' | 'ai-generated' | 'synthetic';
}

/**
 * Explicitly constructs an unverified claim (never invents fake citations).
 */
export function createUnverifiedClaim(input: UnverifiedClaimInput): KnowledgeClaim {
  return KnowledgeClaimSchema.parse({
    id: `claim-unverified-${sha256Hex(input.claimText).slice(0, 12)}`,
    conceptId: input.conceptId ?? 'concept-unlinked',
    category: input.category,
    claimText: input.claimText,
    contentOrigin: input.contentOrigin ?? 'deterministic-derived',
    evidenceReferences: [],
    evidenceVerificationStatus: 'unverified',
    schemaValid: true,
    medicallyReviewed: false,
    clinicallyValidated: false,
    disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
  });
}

function extractFirstSubstantiveLine(chunkText: string): {line: string; offsetInChunk: number} {
  const lines = chunkText.split('\n');
  let offset = 0;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (trimmed.length > 0 && !/^#{1,6}\s+/.test(trimmed)) {
      const leadingSpaces = rawLine.indexOf(trimmed);
      return {
        line: trimmed.slice(0, 280),
        offsetInChunk: offset + Math.max(0, leadingSpaces),
      };
    }
    offset += rawLine.length + 1;
  }

  const fallback = chunkText.slice(0, Math.min(chunkText.length, 280)).trim();
  const leading = chunkText.indexOf(fallback);
  return {line: fallback, offsetInChunk: Math.max(0, leading)};
}

/**
 * Deterministically builds a schema-validated, source-grounded KnowledgeObject
 * from an ingested document and its chunks without requiring any AI provider.
 */
export function buildDeterministicKnowledgeObject(
  input: BuildKnowledgeObjectInput,
): KnowledgeObject {
  const {document, chunks} = input;
  const maxClaims = Math.max(1, Math.min(20, input.maxClaims ?? 8));

  const concepts = extractConceptsDeterministically(document, chunks);
  const conceptByKey = new Map(concepts.map((c) => [c.normalizedKey, c]));
  const fallbackConcept = concepts[0];

  const claims: KnowledgeClaim[] = chunks.slice(0, maxClaims).map((chunk, idx) => {
    const {line, offsetInChunk} = extractFirstSubstantiveLine(chunk.text);
    const spanStart = chunk.span.startOffset + offsetInChunk;
    const spanEnd = spanStart + line.length;

    const headingKey = chunk.sectionHeading
      ? normalizeConceptKey(chunk.sectionHeading)
      : '';
    const linkedConcept =
      conceptByKey.get(headingKey) ?? fallbackConcept;

    return KnowledgeClaimSchema.parse({
      id: `claim-${idx}-${sha256Hex(`${chunk.id}:${line}`).slice(0, 12)}`,
      conceptId: linkedConcept?.id ?? 'concept-default',
      category: classifyEducationalCategory(line, input.category ?? 'definition'),
      claimText: line,
      contentOrigin: 'source-extracted',
      evidenceReferences: [
        {
          documentId: document.id,
          documentHash: document.contentHash,
          chunkId: chunk.id,
          pageNumber: chunk.pageStart,
          span: {
            startOffset: spanStart,
            endOffset: spanEnd,
            coordinateSystem: 'utf16-document-normalized',
          },
          excerpt: line,
        },
      ],
      evidenceVerificationStatus: 'verified-excerpt',
      schemaValid: true,
      medicallyReviewed: false,
      clinicallyValidated: false,
      disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
    });
  });

  if (claims.length === 0) {
    claims.push(
      createUnverifiedClaim({
        category: input.category ?? 'definition',
        claimText: `No extractable chunks available in "${document.metadata.title}".`,
      }),
    );
  }

  const hasVerified = claims.some((c) => c.evidenceVerificationStatus === 'verified-excerpt');

  return KnowledgeObjectSchema.parse({
    id: `ko-${document.contentHash.slice(0, 16)}`,
    title: input.title?.trim() || document.metadata.title,
    specialty: input.specialty?.trim() || document.metadata.specialty,
    category: input.category ?? concepts[0]?.category ?? 'definition',
    summary: `Deterministically derived educational summary from "${document.metadata.title}" (${chunks.length} chunk(s), ${document.metadata.pageCount} page(s)).`,
    concepts,
    claims,
    sourceDocumentIds: [document.id],
    contentOrigin: 'deterministic-derived',
    validationStatus: 'schema-valid',
    provenance: {
      schemaValid: true,
      sourceExtracted: hasVerified,
      deterministicallyDerived: true,
      aiGenerated: false,
      evidenceSupported: hasVerified,
      medicallyReviewed: false,
      clinicallyValidated: false,
    },
    metadata: {
      educationalUseOnly: true,
      clinicallyValidated: false,
      contentOrigin: 'user-supplied',
      disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
    },
  });
}
