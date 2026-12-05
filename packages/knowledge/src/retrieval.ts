/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  DocumentChunk,
  RetrievalMatch,
  RetrievalQuery,
  RetrievalQuerySchema,
  RetrievalResult,
  RetrievalResultSchema,
  SourceDocument,
} from '@medforge/schemas';
import {assertSourceIntegrity} from './integrity.js';
import {buildEvidencePageFields} from './pageRange.js';

const STOPWORDS = new Set([
  'a',
  'an',
  'and',
  'are',
  'as',
  'at',
  'be',
  'by',
  'for',
  'from',
  'in',
  'is',
  'it',
  'of',
  'on',
  'or',
  'that',
  'the',
  'to',
  'with',
]);

const BM25_K1 = 1.5;
const BM25_B = 0.75;

/**
 * Tokenizes medical educational text deterministically while preserving alphanumeric
 * clinical identifiers (e.g., b12, hba1c, spo2, t4, 5-fu).
 */
export function tokenizeMedicalText(text: string): string[] {
  const matches = text.toLowerCase().match(/[a-z0-9]+(?:-[a-z0-9]+)*/g) ?? [];
  return matches.filter((tok) => tok.length > 0 && !STOPWORDS.has(tok));
}

/**
 * Executes explainable offline lexical BM25 retrieval over ingested DocumentChunks
 * with optional specialty/document filters and deterministic tie-breaking.
 */
export function retrieveChunks(
  chunks: readonly DocumentChunk[],
  documents: readonly SourceDocument[],
  rawQuery: RetrievalQuery,
): RetrievalResult {
  assertSourceIntegrity(documents, chunks);
  const query = RetrievalQuerySchema.parse(rawQuery);
  const queryTerms = Array.from(new Set(tokenizeMedicalText(query.query)));

  const docById = new Map(documents.map((doc) => [doc.id, doc]));
  const allowedDocIds = query.documentIds ? new Set(query.documentIds) : undefined;
  const specialtyFilter = query.specialty?.trim().toLowerCase();

  const candidates = chunks.filter((chunk) => {
    if (allowedDocIds && !allowedDocIds.has(chunk.documentId)) {
      return false;
    }
    if (specialtyFilter) {
      const chunkSpec = (chunk.specialty ?? docById.get(chunk.documentId)?.metadata.specialty ?? '').toLowerCase();
      if (chunkSpec !== specialtyFilter) {
        return false;
      }
    }
    return true;
  });

  const limitations = [
    'Explainable lexical BM25 matching only; does not interpret clinical semantics, synonyms, or abbreviations unless explicitly present.',
    'Retrieval ranking scores lexical relevance, not medical correctness or guideline priority.',
  ];

  if (candidates.length === 0 || queryTerms.length === 0) {
    return RetrievalResultSchema.parse({
      query: query.query,
      rankingMethod: 'bm25-lexical',
      totalCandidateChunks: candidates.length,
      returnedCount: 0,
      matches: [],
      limitations,
    });
  }

  const tokenizedDocs = candidates.map((chunk) => {
    const tokens = tokenizeMedicalText(`${chunk.sectionHeading ?? ''} ${chunk.text}`);
    const freq = new Map<string, number>();
    for (const tok of tokens) {
      freq.set(tok, (freq.get(tok) ?? 0) + 1);
    }
    return {chunk, length: Math.max(1, tokens.length), freq};
  });

  const avgDocLength =
    tokenizedDocs.reduce((acc, item) => acc + item.length, 0) / tokenizedDocs.length;

  const docFreq = new Map<string, number>();
  for (const term of queryTerms) {
    let df = 0;
    for (const item of tokenizedDocs) {
      if ((item.freq.get(term) ?? 0) > 0) {
        df += 1;
      }
    }
    docFreq.set(term, df);
  }

  const scored: Array<{
    chunk: DocumentChunk;
    documentTitle: string;
    score: number;
    matchedTerms: string[];
  }> = [];

  const n = tokenizedDocs.length;
  for (const item of tokenizedDocs) {
    let score = 0;
    const matchedTerms: string[] = [];

    for (const term of queryTerms) {
      const tf = item.freq.get(term) ?? 0;
      if (tf === 0) continue;

      matchedTerms.push(term);
      const df = docFreq.get(term) ?? 0;
      const idf = Math.log(1 + (n - df + 0.5) / (df + 0.5));
      const tfNorm =
        (tf * (BM25_K1 + 1)) /
        (tf + BM25_K1 * (1 - BM25_B + BM25_B * (item.length / avgDocLength)));
      score += idf * tfNorm;
    }

    if (matchedTerms.length > 0 && score > 0) {
      const docTitle = docById.get(item.chunk.documentId)?.metadata.title ?? item.chunk.documentId;
      scored.push({
        chunk: item.chunk,
        documentTitle: docTitle,
        score: Number(score.toFixed(6)),
        matchedTerms,
      });
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.matchedTerms.length !== a.matchedTerms.length) {
      return b.matchedTerms.length - a.matchedTerms.length;
    }
    const docCmp = a.chunk.documentId.localeCompare(b.chunk.documentId);
    if (docCmp !== 0) return docCmp;
    return a.chunk.chunkIndex - b.chunk.chunkIndex;
  });

  const topMatches: RetrievalMatch[] = scored.slice(0, query.limit).map((item, idx) => ({
    rank: idx + 1,
    chunk: item.chunk,
    documentTitle: item.documentTitle,
    score: item.score,
    matchedTerms: item.matchedTerms,
    evidenceReference: {
      documentId: item.chunk.documentId,
      documentHash: item.chunk.documentHash,
      chunkId: item.chunk.id,
      ...buildEvidencePageFields({
        pageStart: item.chunk.pageStart,
        pageEnd: item.chunk.pageEnd,
      }),
      span: item.chunk.span,
      excerpt: item.chunk.text,
    },
  }));

  return RetrievalResultSchema.parse({
    query: query.query,
    rankingMethod: 'bm25-lexical',
    totalCandidateChunks: candidates.length,
    returnedCount: topMatches.length,
    matches: topMatches,
    limitations,
  });
}
