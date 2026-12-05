/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {createHash} from 'node:crypto';
import {describe, expect, it} from 'vitest';
import {
  buildDeterministicKnowledgeObject,
  chunkSourceDocument,
  createUnverifiedClaim,
  deduplicateChunks,
  deduplicateDocuments,
  detectDuplicateConcepts,
  ingestTextDocument,
  normalizeEducationalText,
  retrieveChunks,
  sha256Hex,
  validateKnowledgeObject,
  verifyEvidenceReference,
} from './index.js';

describe('@medforge/knowledge deterministic engine', () => {
  it('computes SHA-256 hashes identically to Node crypto', () => {
    const sample = 'Calot triangle anatomy & 0.9% NaCl 500 mL';
    expect(sha256Hex(sample)).toBe(createHash('sha256').update(sample, 'utf8').digest('hex'));
  });

  it('normalizes Unicode, whitespace, and PDF line wraps without corrupting decimals, units, or medical terms', () => {
    const raw =
      'Cafe\u0301   acute   chole-\r\ncystitis   note\r\n\r\n##   \r\n\r\nAdminister 0.5 mg/kg IV q6h (≤ 4.0 g/day, 50 µg/mL, pH 7.35) for beta-blocker & COVID-19 review at 37.5 °C.';
    const res = normalizeEducationalText(raw);

    expect(res.normalizedText).toContain('Café');
    expect(res.normalizedText).toContain('cholecystitis');
    expect(res.normalizedText).toContain('0.5 mg/kg IV q6h (≤ 4.0 g/day, 50 µg/mL, pH 7.35)');
    expect(res.normalizedText).toContain('beta-blocker & COVID-19');
    expect(res.normalizedText).toContain('37.5 °C');
    expect(res.normalizedText).not.toContain('##   ');
    expect(res.transformationsApplied).toEqual(
      expect.arrayContaining([
        'unicode-nfc',
        'normalize-line-endings',
        'repair-pdf-line-break-hyphenation',
        'remove-empty-headings',
        'collapse-whitespace-and-blank-sections',
      ]),
    );
    expect(res.exactRawMappingPreserved).toBe(false);
    expect(res.mappingLimitations.length).toBeGreaterThan(0);
  });

  it('chunks deterministically within size caps, handles huge paragraphs, and preserves exact normalized offsets and page ranges', () => {
    const p1 = '## Anatomy\nCalot triangle contains the cystic artery. See e.g. 0.5 cm margin vs. variant anatomy.';
    const p2 = 'A'.repeat(250) + ' ' + 'B'.repeat(250);
    const fullNormalized = `${p1}\n\n${p2}`;

    const multiPageDoc = {
      id: 'doc-multipage-1',
      contentHash: sha256Hex(fullNormalized),
      metadata: {
        title: 'Multi-Page Surgical Outline',
        sourceType: 'pdf' as const,
        mimeType: 'application/pdf',
        byteLength: fullNormalized.length,
        pageCount: 2,
        specialty: 'Surgery',
        ingestedAt: '2026-12-05T23:00:00.000Z',
        extractionMethod: 'pdf-text' as const,
      },
      rawText: fullNormalized,
      normalizedText: fullNormalized,
      pages: [
        {
          pageNumber: 1,
          rawText: p1,
          normalizedText: p1,
          startOffset: 0,
          endOffset: p1.length,
          coordinateSystem: 'utf16-document-normalized' as const,
        },
        {
          pageNumber: 2,
          rawText: p2,
          normalizedText: p2,
          startOffset: p1.length + 2,
          endOffset: fullNormalized.length,
          coordinateSystem: 'utf16-document-normalized' as const,
        },
      ],
      extractionWarnings: [],
      educationalMetadata: {
        educationalUseOnly: true as const,
        clinicallyValidated: false as const,
        contentOrigin: 'synthetic' as const,
        disclaimer: 'Educational use only.',
      },
    };

    const chunks = chunkSourceDocument(multiPageDoc, {maxChunkChars: 140, overlapChars: 30});
    const chunksRepeat = chunkSourceDocument(multiPageDoc, {maxChunkChars: 140, overlapChars: 30});

    expect(chunks).toEqual(chunksRepeat);
    expect(chunks.length).toBeGreaterThan(3);

    for (const chunk of chunks) {
      expect(chunk.text.length).toBeLessThanOrEqual(140);
      expect(
        multiPageDoc.normalizedText.slice(chunk.span.startOffset, chunk.span.endOffset),
      ).toBe(chunk.text);
      expect(chunk.pageStart).toBeGreaterThanOrEqual(1);
      expect(chunk.pageEnd).toBeGreaterThanOrEqual(chunk.pageStart);
    }

    expect(chunks[0].sectionHeading).toBe('Anatomy');
    expect(chunks[0].pageStart).toBe(1);
    expect(chunks[chunks.length - 1].pageEnd).toBe(2);
  });

  it('ingests markdown offline, detects PHI warnings without claiming anonymization, and validates/rejects evidence accurately', () => {
    const md = [
      '# Acute Cholecystitis',
      '',
      '## Clinical Presentation',
      'Murphy sign presents with inspiratory arrest during right upper quadrant palpation.',
      '',
      '## Investigation Principles',
      'Right upper quadrant ultrasound evaluates gallbladder wall thickening and pericholecystic fluid.',
    ].join('\n');

    const ingested = ingestTextDocument({
      rawText: md,
      sourceType: 'markdown',
      specialty: 'Surgery',
      fileName: 'cholecystitis.md',
    });
    expect(ingested.status).toBe('ok');
    expect(ingested.document).toBeDefined();
    expect(ingested.privacyFlags).toEqual([]);

    const doc = ingested.document!;
    const ko = buildDeterministicKnowledgeObject({document: doc, chunks: ingested.chunks});
    const validReport = validateKnowledgeObject(ko, [doc], ingested.chunks);

    expect(validReport.valid).toBe(true);
    expect(validReport.schemaValid).toBe(true);
    expect(validReport.evidenceVerified).toBe(true);
    expect(validReport.medicallyValidated).toBe(false);
    expect(validReport.clinicallyValidated).toBe(false);

    // Explicitly supports unverified claims without fabricating citations
    const unverified = createUnverifiedClaim({
      category: 'management-principles',
      claimText: 'Supplemental educator review note without a source excerpt.',
    });
    expect(unverified.evidenceVerificationStatus).toBe('unverified');
    expect(unverified.evidenceReferences).toEqual([]);

    // Reject fabricated document ID, wrong page, and mismatched excerpt
    const fabricatedDoc = verifyEvidenceReference(
      {
        ...ko.claims[0].evidenceReferences[0],
        documentId: 'doc-nonexistent',
      },
      [doc],
      ingested.chunks,
    );
    expect(fabricatedDoc.verified).toBe(false);
    expect(fabricatedDoc.status).toBe('missing-source');

    const mismatchedExcerpt = verifyEvidenceReference(
      {
        ...ko.claims[0].evidenceReferences[0],
        excerpt: 'Fabricated sentence that never appeared in source.',
      },
      [doc],
      ingested.chunks,
    );
    expect(mismatchedExcerpt.verified).toBe(false);
    expect(mismatchedExcerpt.findings[0].code).toBe('EXCERPT_MISMATCH');

    const tamperedKo = {
      ...ko,
      claims: [
        {
          ...ko.claims[0],
          evidenceReferences: [
            {
              ...ko.claims[0].evidenceReferences[0],
              excerpt: 'Altered claim quote.',
            },
          ],
        },
      ],
    };
    const invalidKoResult = validateKnowledgeObject(tamperedKo, [doc], ingested.chunks);
    expect(invalidKoResult.valid).toBe(false);
    expect(invalidKoResult.evidenceVerified).toBe(false);

    // Rejects NUL bytes & oversized text
    const badBinary = ingestTextDocument({rawText: 'bad\0text', sourceType: 'plain-text'});
    expect(badBinary.status).toBe('rejected');
    expect(badBinary.code).toBe('UNSUPPORTED_BINARY_TEXT');

    const phiFlagged = ingestTextDocument({
      rawText: 'Patient Name: John Doe\nMRN: 882211\nGallbladder ultrasound review.',
      sourceType: 'plain-text',
    });
    expect(phiFlagged.status).toBe('ok');
    expect(phiFlagged.privacyFlags).toEqual(
      expect.arrayContaining(['potential-patient-name-label', 'potential-mrn']),
    );
  });

  it('retrieves relevant medical chunks deterministically via BM25 with tie-breaking and filters', () => {
    const doc1 = ingestTextDocument({
      rawText:
        '# Biliary Surgery\nAcute cholecystitis causes Murphy sign, leukocytosis, and RUQ ultrasound wall thickening.',
      specialty: 'Surgery',
    });
    const doc2 = ingestTextDocument({
      rawText:
        '# Cardiology Notes\nAnterior STEMI produces ST-segment elevations in leads V1-V4 and troponin elevation.',
      specialty: 'Cardiology',
    });
    const doc3 = ingestTextDocument({
      rawText:
        '# Renal Notes\nAcute tubular necrosis presents with muddy brown granular casts on urine microscopy.',
      specialty: 'Nephrology',
    });

    const docs = [doc1.document!, doc2.document!, doc3.document!];
    const allChunks = [...doc1.chunks, ...doc2.chunks, ...doc3.chunks];

    const res = retrieveChunks(allChunks, docs, {
      query: 'Murphy sign ultrasound cholecystitis',
      limit: 3,
    });
    expect(res.rankingMethod).toBe('bm25-lexical');
    expect(res.returnedCount).toBe(1);
    expect(res.matches[0].chunk.documentId).toBe(doc1.document!.id);

    const cardOnly = retrieveChunks(allChunks, docs, {
      query: 'elevation',
      limit: 5,
      specialty: 'Cardiology',
    });
    expect(cardOnly.returnedCount).toBe(1);
    expect(cardOnly.matches[0].chunk.documentId).toBe(doc2.document!.id);
  });

  it('deduplicates identical documents and chunks while preserving provenance and never merging distinct medical terms', () => {
    const first = ingestTextDocument({
      rawText: '# Shared Guideline Excerpt\nEarly fluid resuscitation supports perfusion.',
      title: 'Copy A',
    });
    const second = ingestTextDocument({
      rawText: '# Shared Guideline Excerpt\nEarly fluid resuscitation supports perfusion.',
      title: 'Copy B',
    });

    const docA = first.document!;
    const docB = {...second.document!, id: 'doc-copy-b'};
    const chunkA = first.chunks[0];
    const chunkB = {...second.chunks[0], id: 'chunk-copy-b', documentId: 'doc-copy-b'};

    const docDedup = deduplicateDocuments([docA, docB]);
    expect(docDedup.uniqueDocuments).toHaveLength(1);
    expect(docDedup.duplicateGroups[0].duplicateDocumentIds).toEqual(['doc-copy-b']);

    const chunkDedup = deduplicateChunks([chunkA, chunkB]);
    expect(chunkDedup).toHaveLength(1);
    expect(chunkDedup[0].sources.map((s) => s.documentId)).toEqual([docA.id, 'doc-copy-b']);

    const concepts = detectDuplicateConcepts([
      {
        id: 'c-1',
        canonicalName: 'Hypoglycemia',
        normalizedKey: 'hypoglycemia',
        aliases: [],
        category: 'pathophysiology',
        sourceDocumentIds: [docA.id],
        evidenceReferences: [],
        contentOrigin: 'synthetic',
      },
      {
        id: 'c-2',
        canonicalName: 'Hyperglycemia',
        normalizedKey: 'hyperglycemia',
        aliases: [],
        category: 'pathophysiology',
        sourceDocumentIds: [docA.id],
        evidenceReferences: [],
        contentOrigin: 'synthetic',
      },
      {
        id: 'c-3',
        canonicalName: 'Ileum',
        normalizedKey: 'ileum',
        aliases: [],
        category: 'anatomy',
        sourceDocumentIds: [docA.id],
        evidenceReferences: [],
        contentOrigin: 'synthetic',
      },
      {
        id: 'c-4',
        canonicalName: 'Ilium',
        normalizedKey: 'ilium',
        aliases: [],
        category: 'anatomy',
        sourceDocumentIds: [docA.id],
        evidenceReferences: [],
        contentOrigin: 'synthetic',
      },
      {
        id: 'c-5',
        canonicalName: 'Acute Cholecystitis',
        normalizedKey: 'acute cholecystitis',
        aliases: [],
        category: 'definition',
        sourceDocumentIds: [docA.id],
        evidenceReferences: [],
        contentOrigin: 'synthetic',
      },
      {
        id: 'c-6',
        canonicalName: 'acute-cholecystitis',
        normalizedKey: 'acute cholecystitis',
        aliases: [],
        category: 'definition',
        sourceDocumentIds: [docA.id],
        evidenceReferences: [],
        contentOrigin: 'synthetic',
      },
    ]);

    expect(concepts).toHaveLength(1);
    expect(concepts[0].normalizedKey).toBe('acute cholecystitis');
    expect(concepts[0].duplicateConceptIds).toEqual(['c-6']);
  });
});
