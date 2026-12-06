/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {createHash} from 'node:crypto';
import {describe, expect, it} from 'vitest';
import {
  buildDeterministicKnowledgeObject,
  buildEvidencePageFields,
  chunkSourceDocument,
  createUnverifiedClaim,
  deduplicateChunks,
  deduplicateDocuments,
  detectDuplicateConcepts,
  ingestTextDocument,
  normalizeEducationalText,
  resolveSpanPageRange,
  retrieveChunks,
  runSyntheticRetrievalBenchmark,
  sha256Hex,
  SourceIntegrityError,
  validateKnowledgeObject,
  validateSourceIntegrity,
  verifyEvidenceReference,
} from './index.js';

describe('@medforge/knowledge deterministic engine', () => {
  it('computes SHA-256 hashes identically to Node crypto', () => {
    const sample = 'Calot triangle anatomy & 0.9% NaCl 500 mL';
    expect(sha256Hex(sample)).toBe(createHash('sha256').update(sample, 'utf8').digest('hex'));
  });

  it('conservatively normalizes medical text, preserves hyphens/numbers/units by default, and supports opt-in PDF dehyphenation', () => {
    const raw =
      'Cafe\u0301   acute   beta-\r\nblocker   note\r\n\r\n##   \r\n\r\nAdminister 0.5 mg/kg IV q6h (≤ 4.0 g/day, 50 µg/mL, pH 7.35, delta -5.2 ± 0.1) for T-cell, COVID-19 & 5-FU review at 37.5 °C (≥ 36.0 °C).';

    const conservative = normalizeEducationalText(raw);
    expect(conservative.normalizedText).toContain('Café');
    // Preserves hyphenated line break by default
    expect(conservative.normalizedText).toContain('beta-\nblocker');
    expect(conservative.normalizedText).toContain(
      '0.5 mg/kg IV q6h (≤ 4.0 g/day, 50 µg/mL, pH 7.35, delta -5.2 ± 0.1)',
    );
    expect(conservative.normalizedText).toContain('T-cell, COVID-19 & 5-FU');
    expect(conservative.normalizedText).toContain('37.5 °C (≥ 36.0 °C)');
    expect(conservative.normalizedText).not.toContain('##   ');
    expect(conservative.transformationsApplied).toEqual(
      expect.arrayContaining([
        'unicode-nfc',
        'normalize-line-endings',
        'remove-empty-headings',
        'collapse-whitespace-and-blank-sections',
      ]),
    );
    expect(conservative.transformationsApplied).not.toContain('repair-pdf-line-break-hyphenation');
    expect(conservative.exactRawMappingPreserved).toBe(false);
    expect(conservative.mappingLimitations.length).toBeGreaterThan(0);

    // Explicit opt-in joins lowercase line-break hyphenation while warning about limitations
    const dehyphenated = normalizeEducationalText('chole-\ncystitis and beta-\nblocker', {
      repairPdfLineBreakHyphens: true,
    });
    expect(dehyphenated.normalizedText).toBe('cholecystitis and betablocker');
    expect(dehyphenated.transformationsApplied).toContain('repair-pdf-line-break-hyphenation');
    expect(dehyphenated.exactRawMappingPreserved).toBe(false);
    expect(dehyphenated.mappingLimitations[0]).toContain('Opt-in PDF line-break dehyphenation');
  });

  it('chunks deterministically within size caps, handles huge paragraphs, and preserves exact normalized offsets and page ranges', () => {
    const p1 = '## Anatomy\nCalot triangle contains the cystic artery. See e.g. 0.5 cm margin vs. variant anatomy.';
    const p2 = 'A'.repeat(250) + ' ' + 'B'.repeat(250);
    const fullNormalized = `${p1}\n\n${p2}`;

    const multiPageDoc = {
      id: 'doc-multipage-1',
      contentHash: sha256Hex(fullNormalized),
      extractedTextHash: sha256Hex(fullNormalized),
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

  it('generates globally unique chunk IDs across distinct documents with identical passages while keeping identical chunkHashes', () => {
    const sharedText = '# Sepsis Guideline\nAdminister early isotonic crystalloid resuscitation.';
    const first = ingestTextDocument({rawText: sharedText, title: 'Hospital A Note'});
    const second = ingestTextDocument({rawText: sharedText, title: 'Hospital B Note'});

    const docA = first.document!;
    const docB = {...second.document!, id: 'doc-distinct-copy-b'};
    const chunksA = chunkSourceDocument(docA);
    const chunksB = chunkSourceDocument(docB);

    expect(chunksA[0].id).not.toBe(chunksB[0].id);
    expect(chunksA[0].chunkHash).toBe(chunksB[0].chunkHash);
    expect(chunksA[0].documentId).toBe(docA.id);
    expect(chunksB[0].documentId).toBe(docB.id);

    // Identical repeated ingestion retains deterministic chunk IDs
    expect(chunkSourceDocument(docA)[0].id).toBe(chunksA[0].id);

    const chunkDedup = deduplicateChunks([...chunksA, ...chunksB]);
    expect(chunkDedup).toHaveLength(1);
    expect(chunkDedup[0].sources.map((s) => s.chunkId)).toEqual([chunksA[0].id, chunksB[0].id]);
    expect(chunkDedup[0].sources.map((s) => s.documentId)).toEqual([docA.id, docB.id]);
  });

  it('resolves exact multi-page evidence spans, converts chunk-local offsets, and rejects misattributed pages', () => {
    const p1 = 'Page one introductory anatomy text.';
    const p2 = ''; // Empty scanned/blank middle page
    const p3 = 'Page three confirmatory ultrasound finding is definitive.';
    const fullNormalized = `${p1}\n\n${p3}`;
    const p3Start = p1.length + 2;

    const multiDoc = {
      id: 'doc-3page-attribution',
      contentHash: sha256Hex(fullNormalized),
      extractedTextHash: sha256Hex(fullNormalized),
      metadata: {
        title: 'Three-Page Study Note',
        sourceType: 'pdf' as const,
        mimeType: 'application/pdf',
        byteLength: fullNormalized.length,
        pageCount: 3,
        specialty: 'Surgery',
        ingestedAt: '2026-12-06T00:00:00.000Z',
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
          normalizedText: '',
          startOffset: p1.length,
          endOffset: p1.length,
          coordinateSystem: 'utf16-document-normalized' as const,
        },
        {
          pageNumber: 3,
          rawText: p3,
          normalizedText: p3,
          startOffset: p3Start,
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

    // Single chunk spans page 1 through page 3
    const chunks = chunkSourceDocument(multiDoc, {maxChunkChars: 400, overlapChars: 0});
    expect(chunks).toHaveLength(1);
    expect(chunks[0].pageStart).toBe(1);
    expect(chunks[0].pageEnd).toBe(3);

    // Chunk-local offset for page 3 sentence must resolve to page 3, NOT page 1
    const excerptP3 = 'confirmatory ultrasound finding';
    const localStart = chunks[0].text.indexOf(excerptP3);
    expect(localStart).toBeGreaterThan(p1.length);

    const localValid = verifyEvidenceReference(
      {
        documentId: multiDoc.id,
        chunkId: chunks[0].id,
        pageNumber: 3,
        pageStart: 3,
        pageEnd: 3,
        span: {
          startOffset: localStart,
          endOffset: localStart + excerptP3.length,
          coordinateSystem: 'utf16-chunk-text',
        },
        excerpt: excerptP3,
      },
      [multiDoc],
      chunks,
    );
    expect(localValid.verified).toBe(true);

    // Misattributing page 3 quote as pageNumber: 1 (old bug) fails verification
    const wrongSinglePage = verifyEvidenceReference(
      {
        documentId: multiDoc.id,
        chunkId: chunks[0].id,
        pageNumber: 1,
        span: {
          startOffset: localStart,
          endOffset: localStart + excerptP3.length,
          coordinateSystem: 'utf16-chunk-text',
        },
        excerpt: excerptP3,
      },
      [multiDoc],
      chunks,
    );
    expect(wrongSinglePage.verified).toBe(false);
    expect(wrongSinglePage.findings[0].code).toBe('INVALID_PAGE_REFERENCE');

    // Cross-page range resolved accurately with pageStart/pageEnd and omitted pageNumber
    const crossRange = resolveSpanPageRange(multiDoc.pages, 5, fullNormalized.length - 5)!;
    expect(crossRange).toEqual({pageStart: 1, pageEnd: 3});
    expect(buildEvidencePageFields(crossRange)).toEqual({pageStart: 1, pageEnd: 3});

    const crossPageValid = verifyEvidenceReference(
      {
        documentId: multiDoc.id,
        chunkId: chunks[0].id,
        pageStart: 1,
        pageEnd: 3,
        span: {
          startOffset: 0,
          endOffset: fullNormalized.length,
          coordinateSystem: 'utf16-document-normalized',
        },
        excerpt: fullNormalized,
      },
      [multiDoc],
      chunks,
    );
    expect(crossPageValid.verified).toBe(true);

    // KnowledgeObject claim originating on page 3 attributes page 3 automatically
    const ko = buildDeterministicKnowledgeObject({document: multiDoc, chunks});
    const koValidation = validateKnowledgeObject(ko, [multiDoc], chunks);
    expect(koValidation.valid).toBe(true);
    expect(koValidation.allClaimsEvidenceVerified).toBe(true);
  });

  it('rejects altered chunk text, mismatched hashes, duplicate IDs, fabricated docs, and unrelated evidence', () => {
    const ingested = ingestTextDocument({
      rawText: '# Acute Cholecystitis\nMurphy sign indicates inspiratory arrest on RUQ palpation.',
      specialty: 'Surgery',
    });
    const doc = ingested.document!;
    const chunk = ingested.chunks[0];

    expect(validateSourceIntegrity([doc], [chunk]).valid).toBe(true);

    // Altered chunk text
    const alteredChunk = {...chunk, text: chunk.text.replace('RUQ', 'LUQ')};
    expect(validateSourceIntegrity([doc], [alteredChunk]).findings.map((f) => f.code)).toEqual(
      expect.arrayContaining(['CHUNK_HASH_MISMATCH', 'CHUNK_TEXT_MISMATCH']),
    );
    expect(() => retrieveChunks([alteredChunk], [doc], {query: 'Murphy'})).toThrow(
      SourceIntegrityError,
    );

    // Tampered extractedTextHash
    const tamperedHashDoc = {...doc, extractedTextHash: 'f'.repeat(64)};
    expect(validateSourceIntegrity([tamperedHashDoc], [chunk]).findings[0].code).toBe(
      'DOCUMENT_EXTRACTED_TEXT_HASH_MISMATCH',
    );

    // Duplicate document IDs and duplicate chunk IDs
    expect(validateSourceIntegrity([doc, doc], [chunk]).findings[0].code).toBe(
      'DUPLICATE_DOCUMENT_ID',
    );
    expect(validateSourceIntegrity([doc], [chunk, chunk]).findings[0].code).toBe(
      'DUPLICATE_CHUNK_ID',
    );

    // Partial coverage vs complete coverage reporting
    const ko = buildDeterministicKnowledgeObject({document: doc, chunks: [chunk]});
    const unverified = createUnverifiedClaim({
      category: 'management-principles',
      claimText: 'Supplemental educator note without source quote.',
    });
    const partialKo = {
      ...ko,
      claims: [...ko.claims, unverified],
      provenance: {
        ...ko.provenance,
        allClaimsEvidenceVerified: false,
        hasVerifiedExcerpts: true,
        evidenceCoverage: {
          totalClaims: 2,
          verifiedExcerptClaims: 1,
          unsupportedClaims: 1,
          mismatchedClaims: 0,
          missingSourceClaims: 0,
          coveragePercent: 50,
          allClaimsEvidenceVerified: false,
          coverageStatus: 'partial' as const,
        },
      },
    };
    const partialReport = validateKnowledgeObject(partialKo, [doc], [chunk]);
    expect(partialReport.valid).toBe(true);
    expect(partialReport.allClaimsEvidenceVerified).toBe(false);
    expect(partialReport.evidenceVerified).toBe(false);
    expect(partialReport.evidenceCoverage.coveragePercent).toBe(50);
    expect(partialReport.evidenceCoverage.coverageStatus).toBe('partial');

    // Invalid concept reference on claim
    const badConceptKo = {
      ...ko,
      claims: [{...ko.claims[0], conceptId: 'concept-does-not-exist'}],
    };
    const badConceptReport = validateKnowledgeObject(badConceptKo, [doc], [chunk]);
    expect(badConceptReport.valid).toBe(false);
    expect(badConceptReport.findings.some((f) => f.code === 'INVALID_CONCEPT_REFERENCE')).toBe(true);

    // Unrelated evidence doc outside KnowledgeObject.sourceDocumentIds
    const otherDocRes = ingestTextDocument({
      rawText: '# Other Topic\nSplenic flexure blood supply is a watershed zone.',
      title: 'Other',
    });
    const otherDoc = otherDocRes.document!;
    const otherChunk = otherDocRes.chunks[0];
    const unrelatedKo = {
      ...ko,
      claims: [
        {
          ...ko.claims[0],
          evidenceReferences: [
            {
              documentId: otherDoc.id,
              documentHash: otherDoc.contentHash,
              chunkId: otherChunk.id,
              pageNumber: 1,
              pageStart: 1,
              pageEnd: 1,
              span: otherChunk.span,
              excerpt: otherChunk.text,
            },
          ],
        },
      ],
    };
    const unrelatedReport = validateKnowledgeObject(
      unrelatedKo,
      [doc, otherDoc],
      [chunk, otherChunk],
    );
    expect(unrelatedReport.valid).toBe(false);
    expect(unrelatedReport.findings.some((f) => f.code === 'UNDECLARED_EVIDENCE_DOCUMENT')).toBe(
      true,
    );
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
    expect(validReport.allClaimsEvidenceVerified).toBe(true);
    expect(validReport.medicallyValidated).toBe(false);
    expect(validReport.clinicallyValidated).toBe(false);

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

    // Rejects NUL bytes & excessive text limits
    const badBinary = ingestTextDocument({rawText: 'bad\0text', sourceType: 'plain-text'});
    expect(badBinary.status).toBe('rejected');
    expect(badBinary.code).toBe('UNSUPPORTED_BINARY_TEXT');

    const tooManyChars = ingestTextDocument({
      rawText: 'A'.repeat(200),
      sourceType: 'plain-text',
      maxExtractedChars: 100,
    });
    expect(tooManyChars.status).toBe('rejected');
    expect(tooManyChars.code).toBe('EXTRACTION_CHAR_LIMIT_EXCEEDED');

    const phiFlagged = ingestTextDocument({
      rawText: 'Patient Name: John Doe\nMRN: 882211\nGallbladder ultrasound review.',
      sourceType: 'plain-text',
    });
    expect(phiFlagged.status).toBe('ok');
    expect(phiFlagged.privacyFlags).toEqual(
      expect.arrayContaining(['potential-patient-name-label', 'potential-mrn']),
    );
  });

  it('retrieves relevant medical chunks deterministically via BM25 and runs reproducible synthetic benchmark reporting known failures', () => {
    const report1 = runSyntheticRetrievalBenchmark(3);
    const report2 = runSyntheticRetrievalBenchmark(3);

    expect(report1).toEqual(report2);
    expect(report1.evaluationScope).toBe('synthetic-software-evaluation-not-clinical-validation');
    expect(report1.queryCount).toBe(10);
    expect(report1.datasetSize.documentCount).toBe(8);
    expect(report1.datasetSize.specialtyCount).toBeGreaterThanOrEqual(5);
    expect(report1.zeroRelevantQueryCount).toBe(2);
    expect(report1.metrics.zeroRelevantTrueNegativeRate).toBe(1);
    expect(report1.metrics.meanReciprocalRank).toBeGreaterThan(0);
    expect(report1.knownFailureCases.length).toBeGreaterThan(0);
    expect(report1.knownFailureCases.some((f) => f.category === 'abbreviation-limitation')).toBe(
      true,
    );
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
    const chunksA = chunkSourceDocument(docA);
    const chunksB = chunkSourceDocument(docB);

    const docDedup = deduplicateDocuments([docA, docB]);
    expect(docDedup.uniqueDocuments).toHaveLength(1);
    expect(docDedup.duplicateGroups[0].duplicateDocumentIds).toEqual(['doc-copy-b']);

    const chunkDedup = deduplicateChunks([chunksA[0], chunksB[0]]);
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
