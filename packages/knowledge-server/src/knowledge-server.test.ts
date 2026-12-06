/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {randomBytes} from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {
  buildDeterministicKnowledgeObject,
  validateKnowledgeObject,
  verifyEvidenceReference,
} from '@medforge/knowledge';
import {ProviderError} from '@medforge/providers';
import {
  createAIOrchestrator,
  createServerProviderRegistry,
  loadProviderConfig,
} from '@medforge/providers-server';
import {describe, expect, it, vi} from 'vitest';
import {
  createSyntheticPdfBytes,
  enrichKnowledgeWithOrchestrator,
  ExtractionConcurrencyLimiter,
  ingestDocumentBuffer,
} from './index.js';

function createEphemeralTestKey(): string {
  return randomBytes(24).toString('hex');
}

describe('@medforge/knowledge-server document ingestion & optional enrichment', () => {
  it('ingests Markdown and multi-page text-based PDFs in an isolated worker with accurate page 2 and cross-page attribution', async () => {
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
    // Single multi-page chunk spanning page 1 and page 2
    const singleChunkPdfRes = await ingestDocumentBuffer({
      buffer: pdfBytes,
      fileName: 'cholecystitis.pdf',
      declaredMimeType: 'application/pdf',
      specialty: 'Surgery',
      chunkOptions: {maxChunkChars: 500, overlapChars: 0},
    });

    expect(singleChunkPdfRes.status).toBe('ok');
    expect(singleChunkPdfRes.document?.metadata.sourceType).toBe('pdf');
    expect(singleChunkPdfRes.document?.metadata.pageCount).toBe(2);
    expect(singleChunkPdfRes.chunks).toHaveLength(1);
    expect(singleChunkPdfRes.chunks[0].pageStart).toBe(1);
    expect(singleChunkPdfRes.chunks[0].pageEnd).toBe(2);

    // Page-2 quote inside the multi-page chunk MUST attribute page 2, never page 1
    const doc = singleChunkPdfRes.document!;
    const chunk = singleChunkPdfRes.chunks[0];
    const pageTwoQuote = 'Right upper quadrant ultrasound demonstrates gallbladder wall thickening.';
    const pageTwoOffsetInChunk = chunk.text.indexOf(pageTwoQuote);
    expect(pageTwoOffsetInChunk).toBeGreaterThan(0);

    const p2Check = verifyEvidenceReference(
      {
        documentId: doc.id,
        chunkId: chunk.id,
        pageNumber: 2,
        pageStart: 2,
        pageEnd: 2,
        span: {
          startOffset: pageTwoOffsetInChunk,
          endOffset: pageTwoOffsetInChunk + pageTwoQuote.length,
          coordinateSystem: 'utf16-chunk-text',
        },
        excerpt: pageTwoQuote,
      },
      [doc],
      [chunk],
    );
    expect(p2Check.verified).toBe(true);

    // Misattributing that page-2 excerpt to page 1 fails
    const misattributedCheck = verifyEvidenceReference(
      {
        documentId: doc.id,
        chunkId: chunk.id,
        pageNumber: 1,
        span: {
          startOffset: pageTwoOffsetInChunk,
          endOffset: pageTwoOffsetInChunk + pageTwoQuote.length,
          coordinateSystem: 'utf16-chunk-text',
        },
        excerpt: pageTwoQuote,
      },
      [doc],
      [chunk],
    );
    expect(misattributedCheck.verified).toBe(false);
    expect(misattributedCheck.findings[0].code).toBe('INVALID_PAGE_REFERENCE');

    // Cross-page evidence spanning page 1 into page 2 must use pageStart/pageEnd without pageNumber
    const crossExcerpt = doc.normalizedText.slice(60, 140);
    const crossCheck = verifyEvidenceReference(
      {
        documentId: doc.id,
        chunkId: chunk.id,
        pageStart: 1,
        pageEnd: 2,
        span: {
          startOffset: 60,
          endOffset: 140,
          coordinateSystem: 'utf16-document-normalized',
        },
        excerpt: crossExcerpt,
      },
      [doc],
      [chunk],
    );
    expect(crossCheck.verified).toBe(true);

    const ko = buildDeterministicKnowledgeObject({document: doc, chunks: [chunk]});
    expect(validateKnowledgeObject(ko, [doc], [chunk]).allClaimsEvidenceVerified).toBe(true);
  });

  it('preserves hyphenated medical terms across PDF line breaks by default while allowing opt-in dehyphenation', async () => {
    const pdfBytes = createSyntheticPdfBytes(['First-line beta-\nblocker therapy improves survival.']);

    const conservative = await ingestDocumentBuffer({
      buffer: pdfBytes,
      fileName: 'cardio.pdf',
      declaredMimeType: 'application/pdf',
    });
    expect(conservative.status).toBe('ok');
    expect(conservative.document?.normalizedText).toContain('beta-\nblocker');

    const optIn = await ingestDocumentBuffer({
      buffer: pdfBytes,
      fileName: 'cardio.pdf',
      declaredMimeType: 'application/pdf',
      normalizationOptions: {repairPdfLineBreakHyphens: true},
    });
    expect(optIn.status).toBe('ok');
    expect(optIn.document?.normalizedText).toContain('betablocker');
  });

  it('handles Unicode scanned/short/non-Latin/mixed PDFs without false OCR_REQUIRED misclassification', async () => {
    // 1. Genuinely empty image-only PDF -> OCR_REQUIRED
    const imageOnly = await ingestDocumentBuffer({
      buffer: createSyntheticPdfBytes(['ignored'], {imageOnly: true}),
      fileName: 'scan.pdf',
      declaredMimeType: 'application/pdf',
    });
    expect(imageOnly.status).toBe('ocr_required');
    expect(imageOnly.code).toBe('OCR_REQUIRED');

    // 2. Short but valid ASCII text PDF (< 20 alphanumeric chars) -> accepted with warning
    const shortPdf = await ingestDocumentBuffer({
      buffer: createSyntheticPdfBytes(['pH 7.40 Na 140']),
      fileName: 'short-labs.pdf',
      declaredMimeType: 'application/pdf',
    });
    expect(shortPdf.status).toBe('ok');
    expect(shortPdf.document?.normalizedText).toContain('pH 7.40');
    expect(shortPdf.warnings.some((w) => w.toLowerCase().includes('heuristic'))).toBe(true);

    // 3. Non-Latin Unicode PDF (Greek medical phrase via ToUnicode CMap) -> accepted cleanly
    const greekPdf = await ingestDocumentBuffer({
      buffer: createSyntheticPdfBytes(['Χολοκυστίτιδα: σημείο Murphy']),
      fileName: 'greek-note.pdf',
      declaredMimeType: 'application/pdf',
    });
    expect(greekPdf.status).toBe('ok');
    expect(greekPdf.document?.normalizedText).toContain('Χολοκυστίτιδα');

    // 4. Mixed text + empty/scanned page PDF -> accepted with explicit per-page empty warning
    const mixedPdf = await ingestDocumentBuffer({
      buffer: createSyntheticPdfBytes(
        ['Page one clean medical text.', 'Page two image only', 'Page three follow-up notes.'],
        {emptyPageNumbers: [2]},
      ),
      fileName: 'mixed-scan.pdf',
      declaredMimeType: 'application/pdf',
    });
    expect(mixedPdf.status).toBe('ok');
    expect(mixedPdf.document?.pages[1].normalizedText).toBe('');
    expect(mixedPdf.warnings.some((w) => w.includes('page(s) 2'))).toBe(true);
  });

  it('enforces worker termination on timeout, cancellation, excessive extracted text, and bounded concurrency', async () => {
    // 1. Timeout forces termination of a hanging worker script (not just Promise timeout)
    const tmpHangWorker = path.join(os.tmpdir(), `medforge-hang-worker-${Date.now()}.mjs`);
    fs.writeFileSync(
      tmpHangWorker,
      'setInterval(() => {}, 100);\n',
      'utf8',
    );
    try {
      const dummyPdf = createSyntheticPdfBytes(['Test page content.']);
      const timedOut = await ingestDocumentBuffer({
        buffer: dummyPdf,
        fileName: 'hang.pdf',
        declaredMimeType: 'application/pdf',
        limits: {extractionTimeoutMs: 120},
        workerScriptUrl: pathToFileURL(tmpHangWorker),
      });
      expect(timedOut.status).toBe('rejected');
      expect(timedOut.code).toBe('EXTRACTION_TIMEOUT');

      // 2. AbortSignal cancellation terminates worker immediately
      const ac = new AbortController();
      setTimeout(() => ac.abort(), 50);
      const cancelled = await ingestDocumentBuffer({
        buffer: dummyPdf,
        fileName: 'abort.pdf',
        declaredMimeType: 'application/pdf',
        limits: {extractionTimeoutMs: 5000},
        signal: ac.signal,
        workerScriptUrl: pathToFileURL(tmpHangWorker),
      });
      expect(cancelled.status).toBe('rejected');
      expect(cancelled.code).toBe('EXTRACTION_CANCELLED');
    } finally {
      fs.rmSync(tmpHangWorker, {force: true});
    }

    // 3. Excessive extracted text limit across PDF & plain text
    const longPdf = createSyntheticPdfBytes(['Acute cholecystitis note '.repeat(25)]);
    const charLimited = await ingestDocumentBuffer({
      buffer: longPdf,
      fileName: 'long.pdf',
      declaredMimeType: 'application/pdf',
      limits: {maxRawExtractedChars: 60},
    });
    expect(charLimited.status).toBe('rejected');
    expect(charLimited.code).toBe('EXTRACTION_CHAR_LIMIT_EXCEEDED');

    // 4. Bounded concurrency rejects excess overlapping extractions and releases slot cleanly
    const limiter = new ExtractionConcurrencyLimiter(1);
    const acSlow = new AbortController();
    const tmpSlowWorker = path.join(os.tmpdir(), `medforge-slow-worker-${Date.now()}.mjs`);
    fs.writeFileSync(
      tmpSlowWorker,
      'import {parentPort} from "node:worker_threads"; setTimeout(() => { parentPort.postMessage({type:"page", pageNumber:1, rawText:"Delayed text content"}); parentPort.postMessage({type:"done", pageCount:1}); }, 250);\n',
      'utf8',
    );
    try {
      const samplePdf = createSyntheticPdfBytes(['Concurrent sample text.']);
      const firstPromise = ingestDocumentBuffer({
        buffer: samplePdf,
        fileName: 'first.pdf',
        declaredMimeType: 'application/pdf',
        concurrencyLimiter: limiter,
        signal: acSlow.signal,
        workerScriptUrl: pathToFileURL(tmpSlowWorker),
      });

      const secondRejected = await ingestDocumentBuffer({
        buffer: new TextEncoder().encode('# Concurrent markdown'),
        fileName: 'second.md',
        concurrencyLimiter: limiter,
      });
      expect(secondRejected.status).toBe('rejected');
      expect(secondRejected.code).toBe('EXTRACTION_CONCURRENCY_LIMIT_EXCEEDED');

      const firstDone = await firstPromise;
      expect(firstDone.status).toBe('ok');
      expect(limiter.activeCount).toBe(0);
    } finally {
      acSlow.abort();
      fs.rmSync(tmpSlowWorker, {force: true});
    }
  });

  it('rejects corrupt PDFs, encrypted PDFs, spoofed signatures, oversized payloads, and page limits', async () => {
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

  it('executes mocked live AI enrichment strictly against dedicated schema without falling back on malformed responses', async () => {
    const cleanIngested = await ingestDocumentBuffer({
      buffer: new TextEncoder().encode(
        '# Gallbladder Notes\nAcute cholecystitis involves cystic duct obstruction and inflammation.',
      ),
      fileName: 'gb.md',
    });
    const doc = cleanIngested.document!;
    const chunk = cleanIngested.chunks[0];
    const targetExcerpt = 'Acute cholecystitis involves cystic duct obstruction and inflammation.';
    const startOffset = doc.normalizedText.indexOf(targetExcerpt);

    // 1. Valid mocked live provider response using dedicated AIKnowledgeEnrichmentProposal
    const validLiveConfig = loadProviderConfig({
      AI_PROVIDER: 'openai',
      ENABLE_LIVE_AI: 'true',
      OPENAI_API_KEY: createEphemeralTestKey(),
      OPENAI_MODEL: 'gpt-4.1-mini',
    });

    const validProposalJson = JSON.stringify({
      summary: 'Cholecystitis involves cystic duct obstruction.',
      studyObjectives: ['Review gallbladder anatomy.'],
      concepts: [{canonicalName: 'Cystic duct', category: 'anatomy', aliases: []}],
      claims: [
        {
          conceptName: 'Cystic duct',
          category: 'pathophysiology',
          claimText: 'Cystic duct obstruction precipitates acute cholecystitis.',
          proposedEvidence: [
            {
              documentId: doc.id,
              documentHash: doc.contentHash,
              chunkId: chunk.id,
              pageNumber: 1,
              pageStart: 1,
              pageEnd: 1,
              span: {
                startOffset,
                endOffset: startOffset + targetExcerpt.length,
                coordinateSystem: 'utf16-document-normalized',
              },
              excerpt: targetExcerpt,
            },
          ],
        },
        {
          conceptName: 'Unrecognized Concept',
          category: 'complications',
          claimText: 'Secondary claim with no concept match and no citation.',
          proposedEvidence: [],
        },
      ],
      cautions: ['Educational note only.'],
    });

    const liveOrchestrator = createAIOrchestrator({
      registry: createServerProviderRegistry(validLiveConfig, {
        openai: {
          responses: {
            create: vi.fn().mockResolvedValue({output_text: validProposalJson}),
          },
        },
      }),
      config: validLiveConfig,
    });

    const liveResult = await enrichKnowledgeWithOrchestrator({
      document: doc,
      chunks: [chunk],
      orchestrator: liveOrchestrator,
      providerId: 'openai',
    });

    expect(liveResult.executionMode).toBe('live');
    expect(liveResult.simulated).toBe(false);
    expect(liveResult.knowledgeObject.provenance.aiGenerated).toBe(true);
    // AI-generated output NEVER labeled sourceExtracted=true
    expect(liveResult.knowledgeObject.provenance.sourceExtracted).toBe(false);
    // Unmatched concept name stays undefined instead of binding to concepts[0]
    expect(liveResult.knowledgeObject.claims[0].conceptId).toBeDefined();
    expect(liveResult.knowledgeObject.claims[1].conceptId).toBeUndefined();
    // Truthful partial coverage: 1 of 2 verified -> 50%, allClaimsEvidenceVerified=false
    expect(liveResult.validation.evidenceCoverage.verifiedExcerptClaims).toBe(1);
    expect(liveResult.validation.evidenceCoverage.totalClaims).toBe(2);
    expect(liveResult.validation.evidenceCoverage.coveragePercent).toBe(50);
    expect(liveResult.validation.allClaimsEvidenceVerified).toBe(false);
    expect(liveResult.validation.evidenceVerified).toBe(false);
    expect(liveResult.validation.medicallyValidated).toBe(false);
    expect(liveResult.validation.clinicallyValidated).toBe(false);

    // 2. Malformed live proposal fails explicitly with INVALID_KNOWLEDGE_PROPOSAL (NEVER falls back to simulated!)
    const malformedOrchestrator = createAIOrchestrator({
      registry: createServerProviderRegistry(validLiveConfig, {
        openai: {
          responses: {
            create: vi.fn().mockResolvedValue({
              output_text: JSON.stringify({
                summary: 'Generic non-knowledge summary',
                keyPoints: ['Wrong schema'],
                studyQuestions: [],
                cautions: [],
              }),
            }),
          },
        },
      }),
      config: validLiveConfig,
    });
    await expect(
      enrichKnowledgeWithOrchestrator({
        document: doc,
        chunks: [chunk],
        orchestrator: malformedOrchestrator,
        providerId: 'openai',
      }),
    ).rejects.toMatchObject({
      structured: {code: 'INVALID_KNOWLEDGE_PROPOSAL', category: 'provider'},
    });

    // 3. Fabricated citation in mocked live proposal is explicitly marked mismatched and invalidates validation
    const fabricatedCitationOrchestrator = createAIOrchestrator({
      registry: createServerProviderRegistry(validLiveConfig, {
        openai: {
          responses: {
            create: vi.fn().mockResolvedValue({
              output_text: JSON.stringify({
                summary: 'Summary with fabricated quote.',
                studyObjectives: [],
                concepts: [{canonicalName: 'Cystic duct', category: 'anatomy', aliases: []}],
                claims: [
                  {
                    conceptName: 'Cystic duct',
                    category: 'anatomy',
                    claimText: 'Claim citing fabricated source.',
                    proposedEvidence: [
                      {
                        documentId: 'doc-fabricated',
                        chunkId: 'chunk-fabricated',
                        span: {
                          startOffset: 0,
                          endOffset: 5,
                          coordinateSystem: 'utf16-document-normalized',
                        },
                        excerpt: 'Fake.',
                      },
                    ],
                  },
                ],
                cautions: [],
              }),
            }),
          },
        },
      }),
      config: validLiveConfig,
    });

    const badCitationRes = await enrichKnowledgeWithOrchestrator({
      document: doc,
      chunks: [chunk],
      orchestrator: fabricatedCitationOrchestrator,
      providerId: 'openai',
    });
    expect(badCitationRes.validation.valid).toBe(false);
    expect(badCitationRes.knowledgeObject.claims[0].evidenceReferences).toEqual([]);
    expect(badCitationRes.knowledgeObject.claims[0].evidenceVerificationStatus).toBe('mismatched');

    // 4. Tampered source object rejected before AI orchestration
    await expect(
      enrichKnowledgeWithOrchestrator({
        document: {...doc, extractedTextHash: '0'.repeat(64)},
        chunks: [chunk],
        orchestrator: liveOrchestrator,
        providerId: 'openai',
      }),
    ).rejects.toMatchObject({
      structured: {code: 'SOURCE_INTEGRITY_ERROR'},
    });
  });

  it('enforces mock enrichment, PHI blocking, and browser runtime guards', async () => {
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
    expect(enrichment.knowledgeObject.provenance.sourceExtracted).toBe(false);
    expect(enrichment.validation.evidenceVerified).toBe(true);
    expect(enrichment.validation.allClaimsEvidenceVerified).toBe(true);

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
