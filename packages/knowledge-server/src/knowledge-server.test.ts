/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {createAIOrchestrator, createServerProviderRegistry, loadProviderConfig} from '@medforge/providers-server';
import {ProviderError} from '@medforge/providers';
import {describe, expect, it} from 'vitest';
import {
  createSyntheticPdfBytes,
  enrichKnowledgeWithOrchestrator,
  ingestDocumentBuffer,
} from './index.js';

describe('@medforge/knowledge-server document ingestion & optional enrichment', () => {
  it('ingests Markdown and multi-page text-based synthetic PDFs purely in memory with exact page attribution', async () => {
    const mdBytes = new TextEncoder().encode(
      '# Mesenteric Ischemia\n\nSevere abdominal pain out of proportion to physical exam raises concern for acute mesenteric ischemia.',
    );
    const mdRes = await ingestDocumentBuffer({
      buffer: mdBytes,
      fileName: 'mesenteric-ischemia.md',
      declaredMimeType: 'text/markdown',
      specialty: 'Surgery',
    });
    expect(mdRes.status).toBe('ok');
    expect(mdRes.document?.metadata.sourceType).toBe('markdown');
    expect(mdRes.chunks.length).toBeGreaterThanOrEqual(1);

    const pdfBytes = createSyntheticPdfBytes([
      'Acute Cholecystitis Page One: Murphy sign and RUQ tenderness indicate biliary inflammation.',
      'Acute Cholecystitis Page Two: Right upper quadrant ultrasound demonstrates gallbladder wall thickening.',
    ]);
    const pdfRes = await ingestDocumentBuffer({
      buffer: pdfBytes,
      fileName: 'cholecystitis.pdf',
      declaredMimeType: 'application/pdf',
      specialty: 'Surgery',
      chunkOptions: {maxChunkChars: 120, overlapChars: 0},
    });

    expect(pdfRes.status).toBe('ok');
    expect(pdfRes.document?.metadata.sourceType).toBe('pdf');
    expect(pdfRes.document?.metadata.pageCount).toBe(2);
    expect(pdfRes.chunks.length).toBeGreaterThanOrEqual(2);
    expect(pdfRes.chunks[0].pageStart).toBe(1);
    expect(pdfRes.chunks[pdfRes.chunks.length - 1].pageEnd).toBe(2);
    expect(pdfRes.document?.normalizedText).toContain('Murphy sign');
    expect(pdfRes.document?.normalizedText).toContain('ultrasound');
  });

  it('rejects corrupt PDFs, encrypted PDFs, spoofed signatures, oversized payloads, resource limits, and flags OCR_REQUIRED scanned PDFs', async () => {
    const corrupt = await ingestDocumentBuffer({
      buffer: new TextEncoder().encode('%PDF-1.4\nthis is not valid xref/object data'),
      fileName: 'corrupt.pdf',
      declaredMimeType: 'application/pdf',
    });
    expect(corrupt.status).toBe('rejected');
    expect(corrupt.code).toBe('CORRUPT_PDF');

    const encrypted = await ingestDocumentBuffer({
      buffer: createSyntheticPdfBytes(['Locked content'], {encrypted: true}),
      fileName: 'encrypted.pdf',
      declaredMimeType: 'application/pdf',
    });
    expect(encrypted.status).toBe('rejected');
    expect(encrypted.code).toBe('PDF_ENCRYPTED');

    const imageOnly = await ingestDocumentBuffer({
      buffer: createSyntheticPdfBytes(['ignored'], {imageOnly: true}),
      fileName: 'scan.pdf',
      declaredMimeType: 'application/pdf',
    });
    expect(imageOnly.status).toBe('ocr_required');
    expect(imageOnly.code).toBe('OCR_REQUIRED');

    const spoofedPngAsPdf = await ingestDocumentBuffer({
      buffer: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]),
      fileName: 'fake.pdf',
      declaredMimeType: 'application/pdf',
    });
    expect(spoofedPngAsPdf.status).toBe('rejected');
    expect(spoofedPngAsPdf.code).toBe('UNSUPPORTED_FILE_SIGNATURE');

    const oversized = await ingestDocumentBuffer({
      buffer: new TextEncoder().encode('A'.repeat(2000)),
      fileName: 'big.txt',
      limits: {maxFileBytes: 512},
    });
    expect(oversized.status).toBe('rejected');
    expect(oversized.code).toBe('FILE_TOO_LARGE');

    const threePagePdf = createSyntheticPdfBytes([
      'Page one educational surgery concept text.',
      'Page two educational surgery concept text.',
      'Page three educational surgery concept text.',
    ]);
    const pageLimited = await ingestDocumentBuffer({
      buffer: threePagePdf,
      fileName: 'three-pages.pdf',
      limits: {maxPages: 2},
    });
    expect(pageLimited.status).toBe('rejected');
    expect(pageLimited.code).toBe('PDF_PAGE_LIMIT_EXCEEDED');
  });

  it('blocks browser execution and enforces mock-provider evidence verification + PHI safety during enrichment', async () => {
    const config = loadProviderConfig({});
    const orchestrator = createAIOrchestrator({
      registry: createServerProviderRegistry(config),
      config,
    });

    const cleanIngested = await ingestDocumentBuffer({
      buffer: new TextEncoder().encode(
        '# Gallbladder Notes\nAcute cholecystitis involves cystic duct obstruction and inflammation.',
      ),
      fileName: 'gb.md',
    });
    const enrichment = await enrichKnowledgeWithOrchestrator({
      document: cleanIngested.document!,
      chunks: cleanIngested.chunks,
      orchestrator,
    });

    expect(enrichment.executionMode).toBe('mock');
    expect(enrichment.simulated).toBe(true);
    expect(enrichment.validation.evidenceVerified).toBe(true);
    expect(enrichment.validation.medicallyValidated).toBe(false);
    expect(enrichment.validation.clinicallyValidated).toBe(false);

    // AI proposal citing nonexistent chunk is explicitly downgraded/flagged
    const badCitationEnrichment = await enrichKnowledgeWithOrchestrator({
      document: cleanIngested.document!,
      chunks: cleanIngested.chunks,
      orchestrator,
      customProposalOverride: {
        summary: 'Proposed enrichment with fabricated citation.',
        studyObjectives: [],
        concepts: [{canonicalName: 'Cystic duct', category: 'anatomy', aliases: []}],
        claims: [
          {
            conceptName: 'Cystic duct',
            category: 'anatomy',
            claimText: 'Unverified external statement.',
            proposedEvidence: [
              {
                documentId: 'doc-fabricated',
                chunkId: 'chunk-fabricated',
                span: {startOffset: 0, endOffset: 5, coordinateSystem: 'utf16-document-normalized'},
                excerpt: 'Fake.',
              },
            ],
          },
        ],
        cautions: [],
      },
    });
    expect(badCitationEnrichment.validation.valid).toBe(false);
    expect(badCitationEnrichment.knowledgeObject.claims[0].evidenceReferences).toEqual([]);
    expect(badCitationEnrichment.knowledgeObject.claims[0].evidenceVerificationStatus).toBe(
      'mismatched',
    );

    // Blocks enrichment if extracted document text triggers PHI heuristic
    const phiIngested = await ingestDocumentBuffer({
      buffer: new TextEncoder().encode('Patient Name: Jane Doe\nMRN: 123456\nReview note.'),
      fileName: 'phi.txt',
    });
    await expect(
      enrichKnowledgeWithOrchestrator({
        document: phiIngested.document!,
        chunks: phiIngested.chunks,
        orchestrator,
      }),
    ).rejects.toMatchObject({
      structured: {code: 'POTENTIAL_PHI_DETECTED'},
    });

    // Browser runtime guard check
    const g = globalThis as Record<string, unknown>;
    const hadWindow = Object.prototype.hasOwnProperty.call(g, 'window');
    const prevWindow = g.window;
    g.window = {};
    try {
      await expect(
        ingestDocumentBuffer({buffer: new TextEncoder().encode('Hello')}),
      ).rejects.toBeInstanceOf(ProviderError);
    } finally {
      if (hadWindow) g.window = prevWindow;
      else delete g.window;
    }
  });
});
