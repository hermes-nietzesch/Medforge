/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  DocumentChunk,
  MedicalConcept,
  SourceDocument,
  TextSpan,
} from '@medforge/schemas';
import {normalizeConceptKey} from './conceptExtraction.js';

export interface DocumentDeduplicationResult {
  uniqueDocuments: SourceDocument[];
  duplicateGroups: Array<{
    contentHash: string;
    canonicalDocumentId: string;
    duplicateDocumentIds: string[];
  }>;
}

export interface ChunkProvenanceOrigin {
  documentId: string;
  chunkId: string;
  pageStart: number;
  pageEnd: number;
  span: TextSpan;
}

export interface DeduplicatedChunkRecord {
  chunkHash: string;
  representativeChunk: DocumentChunk;
  sources: ChunkProvenanceOrigin[];
}

export interface DuplicateConceptGroup {
  normalizedKey: string;
  canonicalConceptId: string;
  duplicateConceptIds: string[];
  mergedNames: string[];
}

/**
 * Deduplicates SourceDocuments strictly by identical SHA-256 contentHash.
 */
export function deduplicateDocuments(
  documents: readonly SourceDocument[],
): DocumentDeduplicationResult {
  const canonicalByHash = new Map<string, SourceDocument>();
  const duplicatesByHash = new Map<string, string[]>();

  for (const doc of documents) {
    const existing = canonicalByHash.get(doc.contentHash);
    if (!existing) {
      canonicalByHash.set(doc.contentHash, doc);
      continue;
    }
    const list = duplicatesByHash.get(doc.contentHash) ?? [];
    list.push(doc.id);
    duplicatesByHash.set(doc.contentHash, list);
  }

  const duplicateGroups = Array.from(duplicatesByHash.entries()).map(([contentHash, dupIds]) => ({
    contentHash,
    canonicalDocumentId: canonicalByHash.get(contentHash)!.id,
    duplicateDocumentIds: dupIds,
  }));

  return {
    uniqueDocuments: Array.from(canonicalByHash.values()),
    duplicateGroups,
  };
}

/**
 * Deduplicates exact DocumentChunks by `chunkHash` while retaining every source
 * document/page/span provenance pointer so no source attribution is lost.
 */
export function deduplicateChunks(chunks: readonly DocumentChunk[]): DeduplicatedChunkRecord[] {
  const byHash = new Map<string, DeduplicatedChunkRecord>();

  for (const chunk of chunks) {
    const origin: ChunkProvenanceOrigin = {
      documentId: chunk.documentId,
      chunkId: chunk.id,
      pageStart: chunk.pageStart,
      pageEnd: chunk.pageEnd,
      span: chunk.span,
    };

    const existing = byHash.get(chunk.chunkHash);
    if (!existing) {
      byHash.set(chunk.chunkHash, {
        chunkHash: chunk.chunkHash,
        representativeChunk: chunk,
        sources: [origin],
      });
    } else {
      existing.sources.push(origin);
    }
  }

  return Array.from(byHash.values());
}

/**
 * Detects duplicate concepts using conservative case/punctuation/whitespace normalization ONLY.
 * Never fuzzy-merges distinct medical concepts with similar spellings (e.g., hypoglycemia vs
 * hyperglycemia, ileum vs ilium, cholecystitis vs cholangitis).
 */
export function detectDuplicateConcepts(
  concepts: readonly MedicalConcept[],
): DuplicateConceptGroup[] {
  const byKey = new Map<string, MedicalConcept[]>();

  for (const concept of concepts) {
    const key = normalizeConceptKey(concept.canonicalName || concept.normalizedKey);
    if (!key) continue;
    const list = byKey.get(key) ?? [];
    list.push(concept);
    byKey.set(key, list);
  }

  const groups: DuplicateConceptGroup[] = [];
  for (const [normalizedKey, list] of byKey.entries()) {
    if (list.length > 1) {
      groups.push({
        normalizedKey,
        canonicalConceptId: list[0].id,
        duplicateConceptIds: list.slice(1).map((c) => c.id),
        mergedNames: Array.from(new Set(list.map((c) => c.canonicalName))),
      });
    }
  }

  return groups;
}
