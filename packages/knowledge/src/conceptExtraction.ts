/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  DocumentChunk,
  EvidenceReference,
  KnowledgeCategory,
  MedicalConcept,
  MedicalConceptSchema,
  SourceDocument,
} from '@medforge/schemas';
import {sha256Hex} from './hash.js';
import {buildEvidencePageFields, resolveSpanPageRange} from './pageRange.js';

const CATEGORY_KEYWORDS: Array<{category: KnowledgeCategory; keywords: string[]}> = [
  {category: 'anatomy', keywords: ['triangle', 'duct', 'artery', 'border', 'anatomy', 'nerve', 'vein']},
  {
    category: 'pathophysiology',
    keywords: ['obstruction', 'ischemia', 'inflammation', 'edema', 'pathophysiology', 'necrosis'],
  },
  {
    category: 'clinical-presentation',
    keywords: ['murphy', 'pain', 'fever', 'tenderness', 'symptom', 'presentation', 'sign', 'jaundice'],
  },
  {
    category: 'investigation-principles',
    keywords: ['ultrasound', 'ct', 'imaging', 'lab', 'leukocytosis', 'bilirubin', 'workup', 'criteria'],
  },
  {
    category: 'management-principles',
    keywords: ['cholecystectomy', 'antibiotic', 'fluid', 'resuscitation', 'surgery', 'management', 'therapy'],
  },
  {
    category: 'complications',
    keywords: ['perforation', 'empyema', 'gangrene', 'sepsis', 'abscess', 'complication', 'fistula'],
  },
  {
    category: 'educational-comparison',
    keywords: ['versus', 'vs', 'unlike', 'differentiates', 'contrast', 'distinguish'],
  },
  {category: 'physiology', keywords: ['secretion', 'bile', 'flow', 'contraction', 'regulation']},
];

export function classifyEducationalCategory(text: string, fallback: KnowledgeCategory = 'definition'): KnowledgeCategory {
  const lower = text.toLowerCase();
  for (const entry of CATEGORY_KEYWORDS) {
    if (entry.keywords.some((kw) => lower.includes(kw))) {
      return entry.category;
    }
  }
  return fallback;
}

export function normalizeConceptKey(name: string): string {
  return name
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

/**
 * Deterministically derives candidate educational concepts from section headings
 * and chunk metadata without external AI models.
 */
export function extractConceptsDeterministically(
  document: SourceDocument,
  chunks: readonly DocumentChunk[],
): MedicalConcept[] {
  const conceptsByKey = new Map<string, MedicalConcept>();

  for (const chunk of chunks) {
    const rawCandidate =
      chunk.sectionHeading?.replace(/^#{1,6}\s+/, '').trim() ||
      chunk.text.split(/[.:\n]/)[0]?.trim() ||
      document.metadata.title;

    const canonicalName = rawCandidate.slice(0, 80).trim();
    const normalizedKey = normalizeConceptKey(canonicalName);
    if (!normalizedKey) {
      continue;
    }

    const rawSlice = chunk.text.slice(0, Math.min(chunk.text.length, 220));
    const trimmedStartDelta = rawSlice.length - rawSlice.trimStart().length;
    const excerpt = rawSlice.trim();
    if (!excerpt) {
      continue;
    }
    const spanStart = chunk.span.startOffset + trimmedStartDelta;
    const spanEnd = spanStart + excerpt.length;
    const pageRange = resolveSpanPageRange(document.pages, spanStart, spanEnd) ?? {
      pageStart: chunk.pageStart,
      pageEnd: chunk.pageEnd,
    };

    const ref: EvidenceReference = {
      documentId: document.id,
      documentHash: document.contentHash,
      chunkId: chunk.id,
      ...buildEvidencePageFields(pageRange),
      span: {
        startOffset: spanStart,
        endOffset: spanEnd,
        coordinateSystem: 'utf16-document-normalized',
      },
      excerpt,
    };

    const existing = conceptsByKey.get(normalizedKey);
    if (existing) {
      if (!existing.evidenceReferences.some((r) => r.chunkId === ref.chunkId)) {
        existing.evidenceReferences.push(ref);
      }
      continue;
    }

    conceptsByKey.set(
      normalizedKey,
      MedicalConceptSchema.parse({
        id: `concept-${sha256Hex(normalizedKey).slice(0, 12)}`,
        canonicalName,
        normalizedKey,
        aliases: [],
        category: classifyEducationalCategory(`${canonicalName} ${excerpt}`),
        sourceDocumentIds: [document.id],
        evidenceReferences: [ref],
        contentOrigin: 'source-extracted',
      }),
    );
  }

  return Array.from(conceptsByKey.values());
}
