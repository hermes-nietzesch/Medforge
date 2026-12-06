/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {DEFAULT_EDUCATIONAL_DISCLAIMER} from '@medforge/schemas';
import {render, screen, within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {describe, expect, it, vi} from 'vitest';
import App from './App';

describe('@medforge/web prototype smoke & Mentor integration tests', () => {
  it('renders application shell, local SVG avatar, prototype disclaimer, and dashboard demo data', () => {
    render(<App />);

    expect(screen.getByText('MedForge AI')).toBeInTheDocument();
    expect(screen.getByText('Demo Prototype')).toBeInTheDocument();
    expect(screen.getByRole('img', {name: /MedForge prototype user avatar/i})).toBeInTheDocument();
    expect(screen.getByRole('note', {name: /prototype disclaimer/i})).toHaveTextContent(
      /not a clinically validated decision-support system/i,
    );
    expect(screen.getByText(/Confidence \(Sample\)/i)).toBeInTheDocument();
    expect(screen.getByText('42%')).toBeInTheDocument();
    expect(screen.getByText('DEMO DATA')).toBeInTheDocument();
  });

  it('navigates cleanly across all five screens via BottomNav with zero automatic fetch calls', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    try {
      const user = userEvent.setup();
      render(<App />);
      const nav = screen.getByRole('navigation', {name: /primary navigation/i});

      await user.click(within(nav).getByRole('button', {name: /^plan$/i}));
      expect(await screen.findByRole('heading', {name: /Today's Plan/i})).toBeInTheDocument();

      await user.click(within(nav).getByRole('button', {name: /^lab$/i}));
      expect(await screen.findByRole('heading', {name: /AI Lab/i})).toBeInTheDocument();

      await user.click(within(nav).getByRole('button', {name: /^mentor$/i}));
      expect(
        await screen.findByRole('heading', {name: /AI Mentor — Reference Execution/i}),
      ).toBeInTheDocument();
      expect(screen.getByTestId('mentor-mode-indicator')).toHaveTextContent(
        'Mock Mode (Simulated)',
      );
      expect(screen.getByRole('alert', {name: /Medical privacy warning/i})).toBeInTheDocument();

      await user.click(within(nav).getByRole('button', {name: /^status$/i}));
      expect(
        await screen.findByRole('heading', {name: /System Confidence Heatmap/i}),
      ).toBeInTheDocument();

      await user.click(within(nav).getByRole('button', {name: /^dashboard$/i}));
      expect(await screen.findByText(/Today's Timetable/i)).toBeInTheDocument();

      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('blocks obvious patient identifiers in Mentor before making any API request', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    try {
      const user = userEvent.setup();
      render(<App />);
      const nav = screen.getByRole('navigation', {name: /primary navigation/i});

      await user.click(within(nav).getByRole('button', {name: /^mentor$/i}));
      const input = await screen.findByLabelText(/Educational prompt input/i);
      await user.type(input, 'Patient Name: John Doe MRN: 123456');
      await user.click(screen.getByRole('button', {name: /Submit educational prompt/i}));

      expect(await screen.findByText(/Potential patient identifier detected/i)).toBeInTheDocument();
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('executes intentional Mentor mock request cleanly and disables browser-based live execution without credentials', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      const reqBody = JSON.parse(String(init?.body ?? '{}')) as {requestId?: string};
      return new Response(
        JSON.stringify({
          requestId: reqBody.requestId ?? 'fallback-id',
          providerId: 'mock',
          modelId: 'medforge-mock-v1',
          executionMode: 'mock',
          simulated: true,
          outputText: 'Simulated Socratic response.',
          structuredContent: {
            summary: 'Simulated Socratic response.',
            keyPoints: ['Review Calot triangle boundaries.'],
            studyQuestions: ['What artery crosses near the cystic duct?'],
            cautions: ['Demonstration output only.'],
          },
          usage: {inputTokens: 12, outputTokens: 20, totalTokens: 32},
          durationMs: 4,
          validationStatus: 'schema-valid',
          provenance: {
            schemaValid: true,
            aiGenerated: false,
            sourceGrounded: false,
            medicallyReviewed: false,
            clinicallyValidated: false,
          },
          sourceReferences: [],
          metadata: {
            educationalUseOnly: true,
            clinicallyValidated: false,
            contentOrigin: 'synthetic',
            disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
          },
        }),
        {status: 200, headers: {'Content-Type': 'application/json'}},
      );
    });

    try {
      const user = userEvent.setup();
      render(<App />);
      const nav = screen.getByRole('navigation', {name: /primary navigation/i});

      await user.click(within(nav).getByRole('button', {name: /^mentor$/i}));
      const input = await screen.findByLabelText(/Educational prompt input/i);

      await user.type(input, 'Explain acute cholecystitis');
      await user.click(screen.getByRole('button', {name: /Submit educational prompt/i}));

      expect(await screen.findByText('Simulated Socratic response.')).toBeInTheDocument();
      expect(screen.getByText('Simulated Mock Output')).toBeInTheDocument();
      expect(screen.getByText('Tokens: 32')).toBeInTheDocument();
      expect(fetchSpy).toHaveBeenCalledTimes(1);

      // Selecting live provider disables browser live execution and emits zero fetch calls
      await user.click(screen.getByRole('button', {name: /openai \(server-only\)/i}));
      expect(screen.getByTestId('mentor-mode-indicator')).toHaveTextContent(
        'Live Mode (Disabled in Browser)',
      );
      expect(screen.getByTestId('live-browser-disabled-notice')).toBeInTheDocument();
      expect(screen.getByRole('button', {name: /Submit educational prompt/i})).toBeDisabled();
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('prevents cancellation races, clears stale responses, locks provider buttons in flight, and handles navigation unmount', async () => {
    const capturedSignals: AbortSignal[] = [];
    let resolveDeferredRequest!: (res: Response) => void;
    let callNum = 0;

    const makeValidResponse = (requestId: string, summary: string) =>
      new Response(
        JSON.stringify({
          requestId,
          providerId: 'mock',
          modelId: 'medforge-mock-v1',
          executionMode: 'mock',
          simulated: true,
          outputText: summary,
          structuredContent: {
            summary,
            keyPoints: [],
            studyQuestions: [],
            cautions: ['Demonstration output only.'],
          },
          durationMs: 2,
          validationStatus: 'schema-valid',
          provenance: {
            schemaValid: true,
            aiGenerated: false,
            sourceGrounded: false,
            medicallyReviewed: false,
            clinicallyValidated: false,
          },
          sourceReferences: [],
          metadata: {
            educationalUseOnly: true,
            clinicallyValidated: false,
            contentOrigin: 'synthetic',
            disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
          },
        }),
        {status: 200, headers: {'Content-Type': 'application/json'}},
      );

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((_url, init) => {
      callNum += 1;
      const body = JSON.parse(String(init?.body ?? '{}')) as {requestId: string};
      if (init?.signal) {
        capturedSignals.push(init.signal);
      }
      if (callNum === 1) {
        return Promise.resolve(makeValidResponse(body.requestId, 'First response summary.'));
      }
      if (callNum === 2) {
        // Deliberately ignores AbortSignal and resolves late after cancel + newer request
        return new Promise<Response>((resolve) => {
          resolveDeferredRequest = resolve;
        });
      }
      if (callNum === 3) {
        return Promise.resolve(makeValidResponse(body.requestId, 'Third response summary.'));
      }
      // Call 4 stays pending until unmount aborts its signal
      return new Promise<Response>(() => {});
    });

    try {
      const user = userEvent.setup();
      render(<App />);
      const nav = screen.getByRole('navigation', {name: /primary navigation/i});
      await user.click(within(nav).getByRole('button', {name: /^mentor$/i}));

      const input = await screen.findByLabelText(/Educational prompt input/i);

      // Request 1 succeeds
      await user.type(input, 'Prompt one');
      await user.click(screen.getByRole('button', {name: /Submit educational prompt/i}));
      expect(await screen.findByText('First response summary.')).toBeInTheDocument();

      // Request 2 clears stale Response 1 immediately, locks provider buttons, and is cancelled
      await user.clear(input);
      await user.type(input, 'Prompt two');
      await user.click(screen.getByRole('button', {name: /Submit educational prompt/i}));
      expect(screen.queryByText('First response summary.')).not.toBeInTheDocument();
      expect(screen.getByRole('button', {name: /openai \(server-only\)/i})).toBeDisabled();

      await user.click(await screen.findByRole('button', {name: /Cancel/i}));
      expect(await screen.findByText('Request cancelled.')).toBeInTheDocument();

      // Request 3 completes, and late resolution of Request 2 NEVER overwrites Request 3
      await user.clear(input);
      await user.type(input, 'Prompt three');
      await user.click(screen.getByRole('button', {name: /Submit educational prompt/i}));
      expect(await screen.findByText('Third response summary.')).toBeInTheDocument();

      resolveDeferredRequest(makeValidResponse('mentor-2-stale', 'STALE_REQUEST_TWO_RESPONSE'));
      await new Promise((r) => setTimeout(r, 10));
      expect(screen.queryByText('STALE_REQUEST_TWO_RESPONSE')).not.toBeInTheDocument();
      expect(screen.getByText('Third response summary.')).toBeInTheDocument();

      // Request 4 starts, then user navigates away -> AbortSignal aborts cleanly on unmount
      await user.clear(input);
      await user.type(input, 'Prompt four');
      await user.click(screen.getByRole('button', {name: /Submit educational prompt/i}));
      expect(capturedSignals[3]?.aborted).toBe(false);

      await user.click(within(nav).getByRole('button', {name: /^dashboard$/i}));
      expect(await screen.findByText(/Today's Timetable/i)).toBeInTheDocument();
      expect(capturedSignals[3]?.aborted).toBe(true);
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('handles malformed non-JSON and schema-invalid API responses safely without uncaught errors', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response('<html><body>502 Bad Gateway</body></html>', {
          status: 502,
          headers: {'Content-Type': 'text/html'},
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({unexpected: 'shape'}), {
          status: 200,
          headers: {'Content-Type': 'application/json'},
        }),
      )
      .mockResolvedValueOnce(
        new Response('not-json', {
          status: 200,
          headers: {'Content-Type': 'application/json'},
        }),
      );

    try {
      const user = userEvent.setup();
      render(<App />);
      const nav = screen.getByRole('navigation', {name: /primary navigation/i});
      await user.click(within(nav).getByRole('button', {name: /^mentor$/i}));

      const input = await screen.findByLabelText(/Educational prompt input/i);
      await user.type(input, 'Test malformed HTML error');
      await user.click(screen.getByRole('button', {name: /Submit educational prompt/i}));
      expect(await screen.findByText(/API_REQUEST_FAILED/i)).toBeInTheDocument();

      await user.click(screen.getByRole('button', {name: /Submit educational prompt/i}));
      expect(await screen.findByText(/MALFORMED_API_RESPONSE/i)).toBeInTheDocument();

      await user.click(screen.getByRole('button', {name: /Check Providers/i}));
      expect(await screen.findByText(/MALFORMED_API_RESPONSE/i)).toBeInTheDocument();
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('supports intentional Lab document ingestion, BM25 search with page refs, dedicated enrich endpoint, stale/cancel guards, and OCR_REQUIRED', async () => {
    const sampleDoc = {
      id: 'doc-abcdef0123456789',
      contentHash: 'a'.repeat(64),
      extractedTextHash: 'c'.repeat(64),
      metadata: {
        title: 'Acute Cholecystitis Study Outline',
        sourceType: 'markdown' as const,
        mimeType: 'text/markdown',
        fileName: 'acute-cholecystitis-note.md',
        byteLength: 160,
        pageCount: 1,
        specialty: 'Surgery',
        ingestedAt: '2026-12-05T23:55:00.000Z',
        extractionMethod: 'markdown' as const,
      },
      rawText: '# Acute Cholecystitis\nMurphy sign indicates focal RUQ tenderness on palpation.',
      normalizedText: 'Murphy sign indicates focal RUQ tenderness on palpation.',
      pages: [
        {
          pageNumber: 1,
          rawText: 'Murphy sign indicates focal RUQ tenderness on palpation.',
          normalizedText: 'Murphy sign indicates focal RUQ tenderness on palpation.',
          startOffset: 0,
          endOffset: 56,
          coordinateSystem: 'utf16-document-normalized' as const,
        },
      ],
      extractionWarnings: [],
      educationalMetadata: {
        educationalUseOnly: true as const,
        clinicallyValidated: false as const,
        contentOrigin: 'user-supplied' as const,
        disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
      },
    };
    const sampleChunk = {
      id: 'chunk-deadbeef1234-0-123456abcdef',
      documentId: sampleDoc.id,
      documentHash: sampleDoc.contentHash,
      chunkHash: 'b'.repeat(64),
      chunkIndex: 0,
      text: 'Murphy sign indicates focal RUQ tenderness on palpation.',
      span: {
        startOffset: 0,
        endOffset: 56,
        coordinateSystem: 'utf16-document-normalized' as const,
      },
      pageStart: 1,
      pageEnd: 1,
      sectionHeading: 'Clinical Presentation',
      tokenCount: 8,
      specialty: 'Surgery',
    };
    const sampleEvidenceRef = {
      documentId: sampleDoc.id,
      documentHash: sampleDoc.contentHash,
      chunkId: sampleChunk.id,
      pageNumber: 1,
      pageStart: 1,
      pageEnd: 1,
      span: sampleChunk.span,
      excerpt: sampleChunk.text,
    };
    const fullCoverage = {
      totalClaims: 1,
      verifiedExcerptClaims: 1,
      unsupportedClaims: 0,
      mismatchedClaims: 0,
      missingSourceClaims: 0,
      coveragePercent: 100,
      allClaimsEvidenceVerified: true,
      coverageStatus: 'complete' as const,
    };
    const deterministicKo = {
      id: 'ko-123456',
      title: sampleDoc.metadata.title,
      specialty: 'Surgery',
      category: 'clinical-presentation' as const,
      summary: 'Deterministic summary.',
      concepts: [],
      claims: [
        {
          id: 'claim-0',
          conceptId: 'concept-1',
          category: 'clinical-presentation' as const,
          claimText: sampleChunk.text,
          contentOrigin: 'source-extracted' as const,
          evidenceReferences: [sampleEvidenceRef],
          evidenceVerificationStatus: 'verified-excerpt' as const,
          schemaValid: true,
          medicallyReviewed: false as const,
          clinicallyValidated: false as const,
          disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
        },
      ],
      sourceDocumentIds: [sampleDoc.id],
      contentOrigin: 'deterministic-derived' as const,
      validationStatus: 'schema-valid' as const,
      provenance: {
        schemaValid: true,
        sourceExtracted: true,
        deterministicallyDerived: true,
        aiGenerated: false,
        allClaimsEvidenceVerified: true,
        hasVerifiedExcerpts: true,
        evidenceCoverage: fullCoverage,
        medicallyReviewed: false as const,
        clinicallyValidated: false as const,
      },
      metadata: sampleDoc.educationalMetadata,
    };
    const validReport = {
      valid: true,
      schemaValid: true,
      evidenceVerified: true,
      allClaimsEvidenceVerified: true,
      evidenceCoverage: fullCoverage,
      medicallyValidated: false as const,
      clinicallyValidated: false as const,
      note: 'Text match only.',
      findings: [],
    };

    const capturedSignals: AbortSignal[] = [];
    let ingestCallNum = 0;
    let enrichCallNum = 0;
    let resolveDeferredEnrich!: (res: Response) => void;

    const makeMockEnrichResponse = (summary: string) =>
      new Response(
        JSON.stringify({
          proposal: {
            summary,
            studyObjectives: ['Cross-check citations.'],
            concepts: [
              {
                canonicalName: 'Clinical Presentation',
                category: 'clinical-presentation',
                aliases: [],
              },
            ],
            claims: [
              {
                conceptName: 'Clinical Presentation',
                category: 'clinical-presentation',
                claimText: sampleChunk.text,
                proposedEvidence: [sampleEvidenceRef],
              },
            ],
            cautions: ['Simulated mock enrichment only.'],
          },
          knowledgeObject: {
            ...deterministicKo,
            id: 'ko-enrich-123',
            title: `${sampleDoc.metadata.title} — Mock Enrichment`,
            summary,
            contentOrigin: 'synthetic',
            provenance: {
              schemaValid: true,
              sourceExtracted: false,
              deterministicallyDerived: false,
              aiGenerated: false,
              allClaimsEvidenceVerified: true,
              hasVerifiedExcerpts: true,
              evidenceCoverage: fullCoverage,
              medicallyReviewed: false,
              clinicallyValidated: false,
            },
            claims: [
              {
                ...deterministicKo.claims[0],
                id: 'claim-ai-0',
                contentOrigin: 'synthetic',
              },
            ],
            metadata: {
              ...sampleDoc.educationalMetadata,
              contentOrigin: 'synthetic',
            },
          },
          validation: validReport,
          executionMode: 'mock',
          simulated: true,
          providerId: 'mock',
          modelId: 'medforge-mock-v1',
          task: 'knowledge-extraction',
        }),
        {status: 200, headers: {'Content-Type': 'application/json'}},
      );

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      if (init?.signal) capturedSignals.push(init.signal);

      if (String(url).includes('/api/v1/knowledge/ingest')) {
        ingestCallNum += 1;
        if (ingestCallNum === 1) {
          return new Response(
            JSON.stringify({
              ingestion: {
                status: 'ok',
                code: 'INGESTED_OK',
                message: 'Ingested cleanly.',
                document: sampleDoc,
                chunks: [sampleChunk],
                deduplicated: false,
                warnings: [],
                privacyFlags: [],
              },
              knowledgeObject: deterministicKo,
              validation: validReport,
            }),
            {status: 200, headers: {'Content-Type': 'application/json'}},
          );
        }
        if (ingestCallNum === 2) {
          return new Response(
            JSON.stringify({
              ingestion: {
                status: 'ocr_required',
                code: 'OCR_REQUIRED',
                message: 'Scanned PDF detected; OCR required.',
                chunks: [
                {
                  id: 'chunk-malformed-1',
                  documentId: 'doc-malformed-test',
                  documentHash: 'd'.repeat(64),
                  chunkHash: 'f'.repeat(64),
                  chunkIndex: 0,
                  text: 'Murphy sign indicates focal RUQ tenderness.',
                  span: {
                    startOffset: 0,
                    endOffset: 43,
                    coordinateSystem: 'utf16-document-normalized',
                  },
                  pageStart: 1,
                  pageEnd: 1,
                  tokenCount: 6,
                  specialty: 'Surgery',
                },
              ],
                deduplicated: false,
                warnings: [],
                privacyFlags: [],
              },
            }),
            {status: 422, headers: {'Content-Type': 'application/json'}},
          );
        }
        return await new Promise<Response>(() => {});
      }

      if (String(url).includes('/api/v1/knowledge/retrieve')) {
        return new Response(
          JSON.stringify({
            query: 'Murphy sign ultrasound',
            rankingMethod: 'bm25-lexical',
            totalCandidateChunks: 1,
            returnedCount: 1,
            matches: [
              {
                rank: 1,
                chunk: sampleChunk,
                documentTitle: sampleDoc.metadata.title,
                score: 1.85,
                matchedTerms: ['murphy', 'sign'],
                evidenceReference: sampleEvidenceRef,
              },
            ],
            limitations: ['Lexical matching only.'],
          }),
          {status: 200, headers: {'Content-Type': 'application/json'}},
        );
      }

      expect(String(url)).toContain('/api/v1/knowledge/enrich');
      enrichCallNum += 1;
      const body = JSON.parse(String(init?.body ?? '{}')) as {providerId: string};
      expect(body.providerId).toBe('mock');

      if (enrichCallNum === 1) {
        return makeMockEnrichResponse('Simulated mock enrichment output.');
      }

      // Second enrich call hangs to test Cancel + stale-result discard
      return new Promise<Response>((resolve) => {
        resolveDeferredEnrich = resolve;
      });
    });

    try {
      const user = userEvent.setup();
      render(<App />);
      const nav = screen.getByRole('navigation', {name: /primary navigation/i});
      await user.click(within(nav).getByRole('button', {name: /^lab$/i}));

      // 1. Intentional synthetic ingestion & coverage provenance display
      await user.click(screen.getByRole('button', {name: /Load & Ingest Synthetic Sample/i}));
      expect(await screen.findByTestId('ingested-knowledge-workspace')).toBeInTheDocument();
      expect(screen.getByText('All Claims Verified: Yes (Text Match)')).toBeInTheDocument();
      expect(screen.getByText('Coverage: 1/1 (100%)')).toBeInTheDocument();
      expect(screen.getByText('Clinically Validated: No')).toBeInTheDocument();

      // 2. BM25 retrieval displays ranked match + page reference
      await user.click(screen.getByRole('button', {name: /^Search$/i}));
      const retrievalEl = await screen.findByTestId('retrieval-results');
      expect(retrievalEl).toHaveTextContent('Rank #1 • Page 1');

      // 3. Mock enrichment routes through /api/v1/knowledge/enrich strictly with providerId='mock'
      await user.click(screen.getByRole('button', {name: /Run Mock Enrichment/i}));
      const enrichCard = await screen.findByTestId('mock-enrichment-card');
      expect(enrichCard).toHaveTextContent('Simulated mock enrichment output.');
      expect(enrichCard).toHaveTextContent('Coverage: 1/1 (100%)');

      // 4. Starting a second mock enrichment and cancelling discards any late stale response
      await user.click(screen.getByRole('button', {name: /Run Mock Enrichment/i}));
      await user.click(await screen.findByRole('button', {name: /Cancel Enrichment/i}));
      expect(await screen.findByText('Mock enrichment cancelled.')).toBeInTheDocument();
      resolveDeferredEnrich(makeMockEnrichResponse('STALE_ENRICH_RESPONSE_SHOULD_NOT_RENDER'));
      await new Promise((r) => setTimeout(r, 10));
      expect(
        screen.queryByText('STALE_ENRICH_RESPONSE_SHOULD_NOT_RENDER'),
      ).not.toBeInTheDocument();

      // 5. Rejects unsupported file extension client-side without network call
      const fileInput = screen.getByLabelText(/Select educational document/i) as HTMLInputElement;
      const badFile = new File(['MZ'], 'payload.exe', {type: 'application/octet-stream'});
      const unrestrictedUser = userEvent.setup({applyAccept: false});
      await unrestrictedUser.upload(fileInput, badFile);
      expect(await screen.findByText(/Unsupported file "payload.exe"/i)).toBeInTheDocument();

      // 6. File upload triggers OCR_REQUIRED structured display on 422 response
      const fakeScanPdf = new File(['%PDF-1.4\nscan'], 'scanned.pdf', {type: 'application/pdf'});
      await user.upload(fileInput, fakeScanPdf);
      await user.click(screen.getByRole('button', {name: /Ingest Selected Document/i}));
      expect(await screen.findByText(/OCR_REQUIRED/i)).toBeInTheDocument();

      // 7. Navigating away during pending ingestion aborts the active signal cleanly
      await user.click(screen.getByRole('button', {name: /Load & Ingest Synthetic Sample/i}));
      const pendingSignal = capturedSignals[capturedSignals.length - 1];
      expect(pendingSignal?.aborted).toBe(false);

      await user.click(within(nav).getByRole('button', {name: /^dashboard$/i}));
      expect(await screen.findByText(/Today's Timetable/i)).toBeInTheDocument();
      expect(pendingSignal?.aborted).toBe(true);
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('runs Lab Assessment Studio workflow with server-side answer-key isolation and pending manual grading display', async () => {
    const mockDoc = {
      id: 'doc-assess-lab',
      contentHash: 'c'.repeat(64),
      extractedTextHash: 'd'.repeat(64),
      metadata: {
        title: 'Acute Cholecystitis Study Outline',
        sourceType: 'markdown' as const,
        mimeType: 'text/markdown',
        fileName: 'acute-cholecystitis-note.md',
        byteLength: 57,
        pageCount: 1,
        specialty: 'Surgery',
        ingestedAt: '2026-12-06T06:00:00.000Z',
        extractionMethod: 'markdown' as const,
      },
      rawText: 'Murphy sign presents with right upper quadrant tenderness.',
      normalizedText: 'Murphy sign presents with right upper quadrant tenderness.',
      pages: [
        {
          pageNumber: 1,
          rawText: 'Murphy sign presents with right upper quadrant tenderness.',
          normalizedText: 'Murphy sign presents with right upper quadrant tenderness.',
          startOffset: 0,
          endOffset: 57,
          coordinateSystem: 'utf16-document-normalized' as const,
        },
      ],
      extractionWarnings: [],
      educationalMetadata: {
        educationalUseOnly: true as const,
        clinicallyValidated: false as const,
        contentOrigin: 'synthetic' as const,
        disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
      },
    };
    const mockChunk = {
      id: 'chunk-assess-1',
      documentId: 'doc-assess-lab',
      documentHash: 'c'.repeat(64),
      chunkHash: 'e'.repeat(64),
      chunkIndex: 0,
      text: 'Murphy sign presents with right upper quadrant tenderness.',
      span: {coordinateSystem: 'utf16-document-normalized' as const, startOffset: 0, endOffset: 57},
      pageStart: 1,
      pageEnd: 1,
      sectionHeading: 'Clinical Presentation',
      tokenCount: 8,
      specialty: 'Surgery',
    };

    const generatedMcq = {
      id: 'mcq-lab-1',
      schemaVersion: '1.0.0',
      itemType: 'mcq',
      specialty: 'Surgery',
      topicId: 'topic-cholecystitis',
      conceptIds: [],
      learningObjective: 'Recognize Murphy sign.',
      objectiveIds: [],
      intendedDifficulty: 'intermediate',
      cognitiveLevel: 'understand',
      maxMarks: 1,
      estimatedMinutes: 1.5,
      evidenceReferences: [
        {
          documentId: 'doc-assess-lab',
          documentHash: 'c'.repeat(64),
          chunkId: 'chunk-assess-1',
          excerpt: 'Murphy sign presents with right upper quadrant tenderness.',
          span: {coordinateSystem: 'utf16-document-normalized', startOffset: 0, endOffset: 57},
          pageStart: 1,
          pageEnd: 1,
        },
      ],
      sourceReferences: [],
      contentOrigin: 'synthetic',
      evidenceVerificationStatus: 'verified-excerpt',
      reviewStatus: 'review-required',
      medicallyReviewed: false,
      clinicallyValidated: false,
      disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
      stem: 'Which sign involves inspiratory arrest on palpation?',
      options: [
        {id: 'opt-a', label: 'A', text: 'Murphy sign'},
        {id: 'opt-b', label: 'B', text: 'Psoas sign'},
        {id: 'opt-c', label: 'C', text: 'Rovsing sign'},
      ],
      correctOptionId: 'opt-a',
      correctExplanation: 'HIDDEN_SERVER_EXPLANATION_UNTIL_SUBMIT',
      distractorExplanations: {},
    };

    const learnerSessionToken = 'learner-session-runtime-token';
    const draftSessionToken = 'draft-session-runtime-token';
    const capturedSignals: AbortSignal[] = [];

    const learnerPreviewMcq = {
      id: 'mcq-lab-1',
      schemaVersion: '1.0.0',
      itemType: 'mcq',
      specialty: 'Surgery',
      topicId: 'topic-cholecystitis',
      conceptIds: [],
      learningObjective: 'Recognize Murphy sign.',
      objectiveIds: [],
      intendedDifficulty: 'intermediate',
      cognitiveLevel: 'understand',
      maxMarks: 1,
      estimatedMinutes: 1.5,
      contentOrigin: 'synthetic',
      reviewStatus: 'review-required',
      medicallyReviewed: false,
      clinicallyValidated: false,
      disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
      stem: 'Which sign involves inspiratory arrest on palpation?',
      options: [
        {id: 'opt-a', label: 'A', text: 'Murphy sign'},
        {id: 'opt-b', label: 'B', text: 'Psoas sign'},
        {id: 'opt-c', label: 'C', text: 'Rovsing sign'},
      ],
    };

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      if (init?.signal) capturedSignals.push(init.signal);
      const urlStr = String(url);

      if (urlStr.includes('/api/v1/knowledge/ingest')) {
        return new Response(
          JSON.stringify({
            ingestion: {
              status: 'ok',
              code: 'INGESTED_OK',
              message: 'Ingested cleanly.',
              document: mockDoc,
              chunks: [mockChunk],
              deduplicated: false,
              warnings: [],
              privacyFlags: [],
            },
          }),
          {status: 200, headers: {'Content-Type': 'application/json'}},
        );
      }

      if (urlStr.includes('/api/v1/assessment/generate')) {
        const parsedReq = JSON.parse(String(init?.body ?? '{}')) as {
          mode?: string;
          request: {providerId?: string};
        };
        expect(parsedReq.request.providerId).toBe('mock');
        expect(parsedReq.mode).toBe('administered');
        return new Response(
          JSON.stringify({
            status: 'ok',
            code: 'GENERATED_OFFLINE_OK',
            message: 'Generated 1 simulated draft MCQ item.',
            mode: 'administered',
            answerKeysRetainedServerSide: true,
            executionMode: 'mock',
            simulated: true,
            draftId: 'draft-lab-1',
            draftAccessToken: draftSessionToken,
            expiresAt: '2026-12-06T08:00:00.000Z',
            learnerPreviewItems: [learnerPreviewMcq],
            validations: [],
            warnings: [],
            medicallyReviewed: false,
            clinicallyValidated: false,
          }),
          {status: 200, headers: {'Content-Type': 'application/json'}},
        );
      }

      if (urlStr.endsWith('/api/v1/assessment/attempts')) {
        const headers = init?.headers as Record<string, string>;
        expect(headers['X-Draft-Token']).toBe(draftSessionToken);
        const body = JSON.parse(String(init?.body ?? '{}')) as {
          mode?: string;
          draftId?: string;
          items?: unknown;
        };
        expect(body.mode).toBe('administered');
        expect(body.draftId).toBe('draft-lab-1');
        expect(body.items).toBeUndefined();
        return new Response(
          JSON.stringify({
            attemptId: 'attempt-lab-1',
            learnerAccessToken: learnerSessionToken,
            expiresAt: '2026-12-06T08:00:00.000Z',
            snapshot: {
              id: 'attempt-lab-1',
              title: 'Surgery MCQ Practice Session',
              status: 'in-progress',
              items: [
                learnerPreviewMcq,
                {
                  id: 'seq-lab-1',
                  schemaVersion: '1.0.0',
                  itemType: 'seq',
                  specialty: 'Surgery',
                  topicId: 'topic-cholecystitis',
                  conceptIds: [],
                  learningObjective: 'Describe ultrasound signs.',
                  objectiveIds: [],
                  intendedDifficulty: 'intermediate',
                  cognitiveLevel: 'understand',
                  maxMarks: 2,
                  estimatedMinutes: 4,
                  contentOrigin: 'synthetic',
                  reviewStatus: 'review-required',
                  medicallyReviewed: false,
                  clinicallyValidated: false,
                  disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
                  prompt: 'List one gallbladder ultrasound finding.',
                  subquestions: [],
                },
              ],
              responses: [],
              createdAt: '2026-12-06T07:00:00.000Z',
              startedAt: '2026-12-06T07:00:00.000Z',
              medicallyReviewed: false,
              clinicallyValidated: false,
              disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
            },
          }),
          {status: 201, headers: {'Content-Type': 'application/json'}},
        );
      }

      expect(urlStr).toContain('/api/v1/assessment/attempts/attempt-lab-1/submit');
      const headers = init?.headers as Record<string, string>;
      expect(headers['X-Attempt-Token']).toBe(learnerSessionToken);
      return new Response(
        JSON.stringify({
          attemptId: 'attempt-lab-1',
          status: 'submitted',
          role: 'learner',
          correctnessReleased: true,
          explanationsReleased: true,
          score: {
            gradingStatus: 'partially-graded',
            totalItems: 2,
            answeredCount: 2,
            unansweredCount: 0,
            autoGradedCorrectCount: 1,
            autoGradedIncorrectCount: 0,
            pendingManualGradingCount: 1,
            marksAwarded: 1,
            gradedMarksAvailable: 1,
            totalMarksAvailable: 3,
            gradedItemsPercent: 100,
            finalScorePercent: null,
            roundingPrecision: 2,
            negativeMarkingApplied: false,
            itemScores: [],
          },
          feedback: {
            attemptId: 'attempt-lab-1',
            factualResults: {
              gradingStatus: 'partially-graded',
              marksAwarded: 1,
              totalMarksAvailable: 3,
              finalScorePercent: null,
              itemFeedback: [
                {
                  itemId: 'mcq-lab-1',
                  itemType: 'mcq',
                  specialty: 'Surgery',
                  topicId: 'topic-cholecystitis',
                  gradingStatus: 'auto-graded',
                  marksAwarded: 1,
                  marksAvailable: 1,
                  explanationReleased: true,
                  correctAnswerId: 'opt-a',
                  correctExplanation: 'HIDDEN_SERVER_EXPLANATION_UNTIL_SUBMIT',
                  evidenceExcerpts: [
                    {
                      documentId: 'doc-assess-lab',
                      documentHash: 'c'.repeat(64),
                      chunkId: 'chunk-assess-1',
                      excerpt: 'Murphy sign presents with right upper quadrant tenderness.',
                      span: {
                        coordinateSystem: 'utf16-document-normalized',
                        startOffset: 0,
                        endOffset: 57,
                      },
                    },
                  ],
                  criterionFeedback: [],
                  criticalActionOmissions: [],
                },
                {
                  itemId: 'seq-lab-1',
                  itemType: 'seq',
                  specialty: 'Surgery',
                  topicId: 'topic-cholecystitis',
                  gradingStatus: 'pending-manual-grading',
                  marksAwarded: null,
                  marksAvailable: 2,
                  explanationReleased: true,
                  evidenceExcerpts: [],
                  criterionFeedback: [],
                  criticalActionOmissions: [],
                },
              ],
              missedObjectiveIds: [],
              specialtySummaries: [],
            },
            heuristicStudyRecommendations: [],
            warnings: [],
            medicallyReviewed: false,
            clinicallyValidated: false,
            disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
          },
          releasedExplanations: [
            {
              itemId: 'mcq-lab-1',
              itemType: 'mcq',
              correctOptionId: 'opt-a',
              correctExplanation: 'HIDDEN_SERVER_EXPLANATION_UNTIL_SUBMIT',
            },
          ],
        }),
        {status: 200, headers: {'Content-Type': 'application/json'}},
      );
    });

    try {
      const user = userEvent.setup();
      render(<App />);
      const nav = screen.getByRole('navigation', {name: /primary navigation/i});
      await user.click(within(nav).getByRole('button', {name: /^lab$/i}));

      await user.click(screen.getByRole('tab', {name: /Assessment Studio/i}));
      expect(await screen.findByTestId('assessment-studio-panel')).toBeInTheDocument();

      // Load sample source document from studio, generate mock items, start isolated attempt
      await user.click(screen.getByRole('button', {name: /Load Sample Source Document/i}));
      expect(await screen.findByText(/Acute Cholecystitis Study Outline/i)).toBeInTheDocument();
      await user.click(screen.getByRole('button', {name: /Generate Mock Draft Items/i}));
      await user.click(
        await screen.findByRole('button', {name: /Start Server-Administered Attempt/i}),
      );

      const runner = await screen.findByTestId('assessment-attempt-runner');
      expect(runner).toHaveTextContent('Answer Keys Isolated Server-Side');
      // Answer key explanation MUST NOT exist in DOM before submission
      expect(screen.queryByText(/HIDDEN_SERVER_EXPLANATION_UNTIL_SUBMIT/i)).not.toBeInTheDocument();

      await user.click(screen.getByLabelText(/A\.\s*Murphy sign/i));
      await user.type(screen.getByLabelText(/SEQ response for seq-lab-1/i), 'Wall thickening');
      await user.click(screen.getByRole('button', {name: /Submit Attempt for Server Scoring/i}));

      const resultsPanel = await screen.findByTestId('assessment-results-panel');
      expect(resultsPanel).toHaveTextContent('Score: 1/1 graded marks');
      expect(resultsPanel).toHaveTextContent('Pending Manual Grading (1 item(s))');
      expect(resultsPanel).toHaveTextContent('HIDDEN_SERVER_EXPLANATION_UNTIL_SUBMIT');
      expect(resultsPanel).toHaveTextContent('Clinically Validated: No');
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('rejects malformed assessment API responses and displays Authoring Mode disclosure when toggled', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      const urlStr = String(url);
      if (urlStr.includes('/api/v1/knowledge/ingest')) {
        return new Response(
          JSON.stringify({
            ingestion: {
              status: 'ok',
              code: 'INGESTED_OK',
              message: 'Ingested cleanly.',
              document: {
                id: 'doc-malformed-test',
                contentHash: 'd'.repeat(64),
                extractedTextHash: 'e'.repeat(64),
                metadata: {
                  title: 'Malformed Response Test Doc',
                  sourceType: 'markdown',
                  mimeType: 'text/markdown',
                  fileName: 'test.md',
                  byteLength: 80,
                  pageCount: 1,
                  specialty: 'Surgery',
                  ingestedAt: '2026-12-06T07:00:00.000Z',
                  extractionMethod: 'markdown',
                },
                rawText: 'Murphy sign indicates focal RUQ tenderness.',
                normalizedText: 'Murphy sign indicates focal RUQ tenderness.',
                pages: [
                  {
                    pageNumber: 1,
                    rawText: 'Murphy sign indicates focal RUQ tenderness.',
                    normalizedText: 'Murphy sign indicates focal RUQ tenderness.',
                    startOffset: 0,
                    endOffset: 43,
                    coordinateSystem: 'utf16-document-normalized',
                  },
                ],
                extractionWarnings: [],
                educationalMetadata: {
                  educationalUseOnly: true,
                  clinicallyValidated: false,
                  contentOrigin: 'user-supplied',
                  disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
                },
              },
              chunks: [
                {
                  id: 'chunk-malformed-1',
                  documentId: 'doc-malformed-test',
                  documentHash: 'd'.repeat(64),
                  chunkHash: 'f'.repeat(64),
                  chunkIndex: 0,
                  text: 'Murphy sign indicates focal RUQ tenderness.',
                  span: {
                    startOffset: 0,
                    endOffset: 43,
                    coordinateSystem: 'utf16-document-normalized',
                  },
                  pageStart: 1,
                  pageEnd: 1,
                  tokenCount: 6,
                  specialty: 'Surgery',
                },
              ],
              deduplicated: false,
              warnings: [],
              privacyFlags: [],
            },
          }),
          {status: 200, headers: {'Content-Type': 'application/json'}},
        );
      }
      // Return a malformed payload missing required draftId/draftAccessToken
      return new Response(JSON.stringify({status: 'ok', mode: 'administered'}), {
        status: 200,
        headers: {'Content-Type': 'application/json'},
      });
    });

    try {
      const user = userEvent.setup();
      render(<App />);
      const nav = screen.getByRole('navigation', {name: /primary navigation/i});
      await user.click(within(nav).getByRole('button', {name: /^lab$/i}));
      await user.click(screen.getByRole('tab', {name: /Assessment Studio/i}));

      // Toggle Authoring Mode and verify explicit security disclosure banner
      await user.click(screen.getByRole('button', {name: /Authoring \/ Self-Study/i}));
      expect(await screen.findByText(/not a secure examination workflow/i)).toBeInTheDocument();

      // Switch back to Administered Mode and trigger malformed payload check
      await user.click(screen.getByRole('button', {name: /Administered Learner Mode/i}));
      await user.click(screen.getByRole('button', {name: /Load Sample Source Document/i}));
      expect(await screen.findByText(/Malformed Response Test Doc/i)).toBeInTheDocument();
      await user.click(screen.getByRole('button', {name: /Generate Mock Draft Items/i}));
      expect(
        await screen.findByText(/failed runtime schema validation/i),
      ).toBeInTheDocument();
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('supports Sprint 4 Dashboard adaptive onboarding workflow and displays foundation-first next action with uncertainty and feasible study plan', async () => {
    const learnerToken = 'ephemeral-adaptive-test-token';
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      const urlStr = String(url);
      if (urlStr.endsWith('/api/v1/adaptive/learners')) {
        return new Response(
          JSON.stringify({
            learnerId: 'learner-ui-1',
            learnerAccessToken: learnerToken,
            expiresAt: '2026-12-06T15:00:00.000Z',
            state: {
              learnerId: 'learner-ui-1',
              schemaVersion: '1.0.0',
              algorithmVersion: '1.0.0-beta-bernoulli-sm2',
              profile: {
                id: 'learner-ui-1',
                schemaVersion: '1.0.0',
                displayLabel: 'Medical Learner',
                trainingStage: 'pre-clinical',
                targetSpecialties: ['Cardiology'],
                preferences: {
                  dailyAvailableMinutes: 60,
                  maxSessionMinutes: 45,
                  minBreakMinutes: 10,
                  preferredStudyWindows: [],
                  topicImportanceOverrides: {},
                  examTargets: [],
                  allowPrerequisiteSkipOverrides: true,
                  preferredGoal: 'foundation-building',
                },
                createdAt: '2026-12-06T14:00:00.000Z',
                updatedAt: '2026-12-06T14:00:00.000Z',
                educationalUseOnly: true,
                clinicallyValidated: false,
                disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
              },
              policy: {
                schemaVersion: '1.0.0',
                algorithmVersion: '1.0.0-beta-bernoulli-sm2',
                priorAlpha: 1,
                priorBeta: 1,
                sufficientObservationThreshold: 3,
                emergingObservationThreshold: 1,
                itemTypeWeights: {mcq: 1, seq: 1.5, osce: 2},
                modeWeights: {administered: 1, practice: 0.5},
                originWeights: {
                  'educator-reviewed-prototype': 1,
                  'review-required': 0.65,
                  synthetic: 0.6,
                  'ai-generated': 0.5,
                },
                repeatedItemDecayFactor: 0.35,
                maxCountedExposuresPerItem: 2,
                minReviewIntervalDays: 1,
                maxReviewIntervalDays: 180,
                prerequisiteReadinessThreshold: 0.65,
                maxPrerequisiteChainDepth: 4,
                priorityWeights: {
                  knowledgeGap: 0.3,
                  prerequisiteImportance: 0.2,
                  examUrgency: 0.15,
                  overdueReview: 0.15,
                  learnerImportance: 0.1,
                  evidenceNeed: 0.1,
                },
                clinicallyValidated: false,
                disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
              },
              topicStates: {},
              conceptStates: {},
              reviewStates: {},
              evidenceRecords: [],
              masteryUpdates: [],
              events: [],
              pendingManualEvaluationKeys: [],
              prerequisiteOverrideNodeIds: [],
              updatedAt: '2026-12-06T14:00:00.000Z',
              educationalUseOnly: true,
              clinicallyValidated: false,
              disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
            },
            snapshot: {
              learnerId: 'learner-ui-1',
              capturedAt: '2026-12-06T14:00:00.000Z',
              algorithmVersion: '1.0.0-beta-bernoulli-sm2',
              totalTrackedTopics: 2,
              assessedTopicsCount: 0,
              unassessedTopicsCount: 2,
              sufficientEvidenceTopicsCount: 0,
              pendingManualEvaluationsCount: 0,
              dueReviewsCount: 0,
              overdueReviewsCount: 0,
              totalValidEvidenceCount: 0,
              administeredEvidenceCount: 0,
              practiceEvidenceCount: 0,
              topicStatusCounts: {
                unknown: 0,
                'not-introduced': 2,
                introduced: 0,
                developing: 0,
                strengthening: 0,
                'review-recommended': 0,
                'strong-observed-performance': 0,
              },
              clinicallyValidated: false,
              disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
            },
          }),
          {status: 201, headers: {'Content-Type': 'application/json'}},
        );
      }

      if (urlStr.includes('/recommendations')) {
        return new Response(
          JSON.stringify({
            recommendations: [
              {
                id: 'rec-anat',
                actionType: 'study-missing-prerequisite',
                targetKind: 'topic',
                targetId: 'cardiac-anatomy',
                specialty: 'Cardiology',
                title: 'Build foundation: Basic Cardiac Anatomy',
                priority: 0.81,
                supportingObservationIds: [],
                availableResourceIds: [],
                estimatedDurationMinutes: 20,
                explanation: {
                  summary: 'Foundation-first starting topic.',
                  reasons: ['Start with Basic Cardiac Anatomy before Heart Failure Management.'],
                  evidenceBasis: 'No assessment observations recorded yet (status: unknown).',
                  uncertaintyNote: 'High uncertainty (±29%) due to no prior evidence.',
                },
                evidenceSufficiency: 'none',
                uncertainty: 0.2887,
                overrideEligible: true,
                algorithmVersion: '1.0.0-beta-bernoulli-sm2',
                medicallyReviewed: false,
                clinicallyValidated: false,
                disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
              },
            ],
            gaps: [],
            priorities: [],
            reviewSchedule: {
              asOf: '2026-12-06T14:00:00.000Z',
              algorithmVersion: '1.0.0-sm2-deterministic',
              dueCardIds: [],
              overdueCardIds: [],
              upcomingCards: [],
              limitations: ['Heuristic scheduler only.'],
            },
          }),
          {status: 200, headers: {'Content-Type': 'application/json'}},
        );
      }

      return new Response(
        JSON.stringify({
          plan: {
            id: 'plan-ui-1',
            schemaVersion: '1.0.0',
            learnerId: 'learner-ui-1',
            planDate: '2026-12-06',
            availableStudyMinutes: 60,
            scheduledStudyMinutes: 20,
            scheduledBreakMinutes: 0,
            sessions: [
              {
                id: 'sess-1',
                topicId: 'cardiac-anatomy',
                conceptIds: [],
                title: 'Build foundation: Basic Cardiac Anatomy',
                sessionType: 'foundational-learning',
                startTime: '15:00',
                endTime: '15:20',
                durationMinutes: 20,
                locked: false,
                rationale: 'Foundation-first starting block.',
              },
            ],
            unscheduledTasks: [],
            tradeOffExplanations: [],
            algorithmVersion: '1.0.0-beta-bernoulli-sm2',
            generatedAt: '2026-12-06T14:00:00.000Z',
            clinicallyValidated: false,
            disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
          },
        }),
        {status: 200, headers: {'Content-Type': 'application/json'}},
      );
    });

    try {
      const user = userEvent.setup();
      render(<App />);
      expect(screen.getByTestId('adaptive-onboarding-form')).toBeInTheDocument();
      await user.click(screen.getByRole('button', {name: /Start Adaptive Pathway/i}));

      const active = await screen.findByTestId('adaptive-pathway-active');
      expect(active).toHaveTextContent('Build foundation: Basic Cardiac Anatomy');
      expect(active).toHaveTextContent('No assessment observations recorded yet');
      expect(active).toHaveTextContent('20 / 60 min');
      expect(active).toHaveTextContent('Clinically Validated: No');
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('completes the full end-to-end adaptive learner workflow and preserves learner identity across navigation', async () => {
    const baseTopicState = {
      topicId: 'cardiac-anatomy',
      specialty: 'Cardiology',
      status: 'unknown',
      estimatedMastery: null as number | null,
      uncertainty: 0.2887,
      alpha: 1,
      beta: 1,
      observationCount: 0,
      effectiveObservationCount: 0,
      distinctItemCount: 0,
      effectiveObservationWeight: 0,
      correctCount: 0,
      incorrectCount: 0,
      partialCreditCount: 0,
      unansweredCount: 0,
      deliberateOmissionCount: 0,
      pendingEvaluationCount: 0,
      administeredObservationCount: 0,
      practiceObservationCount: 0,
      evidenceSufficiency: 'none',
      reviewPriority: 0,
      conceptIds: [],
      evidenceIds: [],
      medicallyValidated: false,
      clinicallyValidated: false,
    };

    const makeState = (topicOverride: Partial<typeof baseTopicState> = {}, reviewStates: Record<string, unknown> = {}) => ({
      learnerId: 'learner-e2e-web',
      schemaVersion: '1.0.0',
      algorithmVersion: '1.0.0-beta-bernoulli-sm2',
      profile: {
        id: 'learner-e2e-web',
        schemaVersion: '1.0.0',
        displayLabel: 'Medical Learner',
        trainingStage: 'pre-clinical',
        targetSpecialties: ['Cardiology'],
        preferences: {
          dailyAvailableMinutes: 60,
          maxSessionMinutes: 45,
          minBreakMinutes: 10,
          preferredStudyWindows: [],
          topicImportanceOverrides: {},
          examTargets: [],
          allowPrerequisiteSkipOverrides: true,
          preferredGoal: 'foundation-building',
        },
        createdAt: '2026-12-06T14:00:00.000Z',
        updatedAt: '2026-12-06T14:00:00.000Z',
        educationalUseOnly: true,
        clinicallyValidated: false,
        disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
      },
      policy: {
        schemaVersion: '1.0.0',
        algorithmVersion: '1.0.0-beta-bernoulli-sm2',
        priorAlpha: 1,
        priorBeta: 1,
        sufficientObservationThreshold: 3,
        emergingObservationThreshold: 1,
        minDistinctItemsForSufficient: 2,
        itemTypeWeights: {mcq: 1, seq: 1.5, osce: 2},
        modeWeights: {administered: 1, practice: 0.5},
        originWeights: {
          'educator-reviewed-prototype': 1,
          'review-required': 0.65,
          synthetic: 0.6,
          'ai-generated': 0.5,
        },
        repeatedItemDecayFactor: 0.35,
        maxCountedExposuresPerItem: 2,
        minReviewIntervalDays: 1,
        maxReviewIntervalDays: 180,
        prerequisiteReadinessThreshold: 0.65,
        maxPrerequisiteChainDepth: 4,
        priorityWeights: {
          knowledgeGap: 0.3,
          prerequisiteImportance: 0.2,
          examUrgency: 0.15,
          overdueReview: 0.15,
          learnerImportance: 0.1,
          evidenceNeed: 0.1,
        },
        clinicallyValidated: false,
        disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
      },
      topicStates: {'cardiac-anatomy': {...baseTopicState, ...topicOverride}},
      conceptStates: {},
      reviewCards: {},
      reviewStates,
      evidenceRecords: [],
      importedPracticeEvidenceRecords: [],
      masteryUpdates: [],
      events: [],
      pendingManualEvaluationKeys: [],
      unansweredItemKeys: [],
      prerequisiteOverrideNodeIds: [],
      updatedAt: '2026-12-06T14:00:00.000Z',
      educationalUseOnly: true,
      clinicallyValidated: false,
      disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
    });

    const baseSnapshot = {
      learnerId: 'learner-e2e-web',
      capturedAt: '2026-12-06T14:00:00.000Z',
      algorithmVersion: '1.0.0-beta-bernoulli-sm2',
      totalTrackedTopics: 1,
      assessedTopicsCount: 0,
      unassessedTopicsCount: 1,
      sufficientEvidenceTopicsCount: 0,
      pendingManualEvaluationsCount: 0,
      dueReviewsCount: 0,
      overdueReviewsCount: 0,
      totalValidEvidenceCount: 0,
      administeredEvidenceCount: 0,
      practiceEvidenceCount: 0,
      topicStatusCounts: {
        unknown: 1,
        'not-introduced': 0,
        introduced: 0,
        developing: 0,
        strengthening: 0,
        'review-recommended': 0,
        'strong-observed-performance': 0,
      },
      clinicallyValidated: false,
      disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
    };

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      const u = String(url);
      if (u.endsWith('/api/v1/adaptive/learners') && init?.method === 'POST') {
        return new Response(
          JSON.stringify({
            learnerId: 'learner-e2e-web',
            learnerAccessToken: 'tok-e2e-web',
            state: makeState(),
            snapshot: baseSnapshot,
            expiresAt: '2026-12-06T15:00:00.000Z',
          }),
          {status: 201, headers: {'Content-Type': 'application/json'}},
        );
      }
      if (u.includes('/recommendations')) {
        return new Response(
          JSON.stringify({
            recommendations: [
              {
                id: 'rec-study-cardiac-anatomy',
                actionType: 'study-missing-prerequisite',
                targetKind: 'topic',
                targetId: 'cardiac-anatomy',
                specialty: 'Cardiology',
                title: 'Build foundation: Basic Cardiac Anatomy',
                priority: 0.72,
                supportingObservationIds: [],
                availableResourceIds: [],
                estimatedDurationMinutes: 20,
                explanation: {
                  summary: 'Foundation-first starting topic.',
                  reasons: ['Start with basic cardiac anatomy.'],
                  evidenceBasis: 'No assessment observations recorded yet.',
                  uncertaintyNote: 'High uncertainty.',
                },
                evidenceSufficiency: 'none',
                uncertainty: 0.2887,
                overrideEligible: true,
                readinessStatus: 'ready',
                blockedByPrerequisiteIds: [],
                resourceAvailability: 'unknown',
                algorithmVersion: '1.0.0-beta-bernoulli-sm2',
                medicallyReviewed: false,
                clinicallyValidated: false,
                disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
              },
            ],
            gaps: [],
            priorities: [],
            reviewSchedule: {
              asOf: '2026-12-06T14:00:00.000Z',
              algorithmVersion: '1.0.0-sm2-deterministic',
              dueCardIds: [],
              overdueCardIds: [],
              upcomingCards: [],
              limitations: ['Heuristic SM-2 spacing only.'],
            },
          }),
          {status: 200, headers: {'Content-Type': 'application/json'}},
        );
      }
      if (u.includes('/study-plan')) {
        return new Response(
          JSON.stringify({
            plan: {
              id: 'plan-e2e',
              schemaVersion: '1.0.0',
              learnerId: 'learner-e2e-web',
              planDate: '2026-12-06',
              availableStudyMinutes: 60,
              scheduledStudyMinutes: 20,
              scheduledBreakMinutes: 0,
              sessions: [],
              unscheduledTasks: [],
              tradeOffExplanations: [],
              feasible: true,
              feasibilityIssues: [],
              unfinishedTaskPortions: [],
              algorithmVersion: '1.0.0-beta-bernoulli-sm2',
              generatedAt: '2026-12-06T14:00:00.000Z',
              clinicallyValidated: false,
              disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
            },
          }),
          {status: 200, headers: {'Content-Type': 'application/json'}},
        );
      }
      if (u.includes('/events')) {
        return new Response(
          JSON.stringify({
            state: makeState({status: 'introduced', estimatedMastery: null}),
            snapshot: baseSnapshot,
          }),
          {status: 200, headers: {'Content-Type': 'application/json'}},
        );
      }
      if (u.endsWith('/api/v1/assessment/attempts') && init?.method === 'POST') {
        return new Response(
          JSON.stringify({
            attemptId: 'att-e2e-web',
            mode: 'practice',
            learnerAccessToken: 'att-tok-e2e',
            expiresAt: '2026-12-06T15:00:00.000Z',
            snapshot: {
              id: 'att-e2e-web',
              title: 'Practice Check: cardiac-anatomy',
              status: 'in-progress',
              responses: [],
              createdAt: '2026-12-06T14:00:00.000Z',
              startedAt: '2026-12-06T14:00:00.000Z',
              medicallyReviewed: false,
              clinicallyValidated: false,
              disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
              items: [
                {
                  id: 'demo-mcq-cardiac-anatomy',
                  schemaVersion: '1.0.0',
                  itemType: 'mcq',
                  specialty: 'Cardiology',
                  topicId: 'cardiac-anatomy',
                  conceptIds: ['concept-cardiac-anatomy'],
                  learningObjective: 'Identify foundational valve anatomy.',
                  objectiveIds: ['obj-cardiac-anatomy'],
                  intendedDifficulty: 'foundational',
                  cognitiveLevel: 'understand',
                  maxMarks: 1,
                  estimatedMinutes: 2,
                  contentOrigin: 'synthetic',
                  reviewStatus: 'review-required',
                  medicallyReviewed: false,
                  clinicallyValidated: false,
                  disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
                  stem: 'Which valve separates the left atrium from the left ventricle?',
                  options: [
                    {id: 'opt-a', label: 'A', text: 'Mitral (bicuspid) valve'},
                    {id: 'opt-b', label: 'B', text: 'Tricuspid valve'},
                    {id: 'opt-c', label: 'C', text: 'Pulmonary semilunar valve'},
                  ],
                },
              ],
            },
          }),
          {status: 201, headers: {'Content-Type': 'application/json'}},
        );
      }
      if (u.includes('/submit')) {
        return new Response(
          JSON.stringify({
            attemptId: 'att-e2e-web',
            role: 'learner',
            status: 'submitted',
            score: {
              gradingStatus: 'complete',
              totalItems: 1,
              answeredCount: 1,
              unansweredCount: 0,
              autoGradedCorrectCount: 1,
              autoGradedIncorrectCount: 0,
              pendingManualGradingCount: 0,
              totalMarksAvailable: 1,
              gradedMarksAvailable: 1,
              marksAwarded: 1,
              gradedItemsPercent: 100,
              finalScorePercent: 100,
              roundingPrecision: 2,
              itemScores: [],
              negativeMarkingApplied: false,
            },
            feedback: {
              attemptId: 'att-e2e-web',
              factualResults: {
                gradingStatus: 'complete',
                marksAwarded: 1,
                totalMarksAvailable: 1,
                finalScorePercent: 100,
                itemFeedback: [],
                missedObjectiveIds: [],
                specialtySummaries: [],
              },
              heuristicStudyRecommendations: [],
              warnings: [],
              medicallyReviewed: false,
              clinicallyValidated: false,
              disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
            },
            explanationsReleased: true,
            releasedExplanations: [],
          }),
          {status: 200, headers: {'Content-Type': 'application/json'}},
        );
      }
      if (u.includes('/assessment-evidence')) {
        return new Response(
          JSON.stringify({
            state: makeState({
              status: 'developing',
              estimatedMastery: 0.5652,
              uncertainty: 0.27,
              observationCount: 1,
              effectiveObservationCount: 1,
              distinctItemCount: 1,
              effectiveObservationWeight: 0.3,
              evidenceSufficiency: 'insufficient',
            }),
            snapshot: {...baseSnapshot, assessedTopicsCount: 1, unassessedTopicsCount: 0},
          }),
          {status: 200, headers: {'Content-Type': 'application/json'}},
        );
      }
      if (u.includes('/reviews')) {
        return new Response(
          JSON.stringify({
            state: makeState(
              {
                status: 'developing',
                estimatedMastery: 0.5652,
                uncertainty: 0.27,
                observationCount: 1,
                effectiveObservationCount: 1,
                distinctItemCount: 1,
                effectiveObservationWeight: 0.3,
                evidenceSufficiency: 'insufficient',
              },
              {
                'card-demo-cardiac-anatomy': {
                  cardId: 'card-demo-cardiac-anatomy',
                  topicId: 'cardiac-anatomy',
                  algorithmVersion: '1.0.0-sm2-deterministic',
                  repetitions: 1,
                  easeFactor: 2.5,
                  intervalDays: 1,
                  lastReviewedAt: '2026-12-06T14:00:00.000Z',
                  nextReviewAt: '2026-12-07T14:00:00.000Z',
                  lastOutcomeOrigin: 'self-reported-recall',
                  processedEventIds: ['rev-1'],
                  history: [],
                },
              },
            ),
            schedule: {
              asOf: '2026-12-06T14:00:00.000Z',
              algorithmVersion: '1.0.0-sm2-deterministic',
              dueCardIds: [],
              overdueCardIds: [],
              upcomingCards: [],
              limitations: ['Heuristic SM-2 spacing only.'],
            },
          }),
          {status: 200, headers: {'Content-Type': 'application/json'}},
        );
      }
      return new Response(JSON.stringify({deleted: true}), {
        status: 200,
        headers: {'Content-Type': 'application/json'},
      });
    });

    try {
      const user = userEvent.setup();
      render(<App />);

      // 1-3. Create learner & receive foundation-first recommendation
      await user.click(screen.getByRole('button', {name: /Start Adaptive Pathway/i}));
      expect(await screen.findByTestId('adaptive-pathway-active')).toBeInTheDocument();

      // 4-5. Open study activity & mark completed (mastery remains Unknown, not 0%)
      await user.click(screen.getByRole('button', {name: /Open Study Activity/i}));
      expect(screen.getByTestId('adaptive-study-activity')).toBeInTheDocument();
      await user.click(screen.getByRole('button', {name: /Mark Study Completed/i}));
      expect(await screen.findByTestId('adaptive-mastery-summary')).toHaveTextContent(
        /Mastery: Unknown \(not 0%\)/i,
      );

      // 6-10. Start practice check, submit response, recalculate mastery
      await user.click(screen.getByRole('button', {name: /Start Practice Check/i}));
      const practiceBox = await screen.findByTestId('adaptive-practice-check');
      await user.click(within(practiceBox).getByLabelText(/Mitral \(bicuspid\) valve/i));
      await user.click(screen.getByRole('button', {name: /Submit & Update Mastery/i}));
      expect(await screen.findByText(/Estimated mastery: 57%/i)).toBeInTheDocument();

      // 11-12. Complete self-reported review & display updated next review date
      await user.click(screen.getByRole('button', {name: /Complete Review/i}));
      expect(await screen.findByTestId('adaptive-next-review-date')).toHaveTextContent(
        /Next scheduled review: 2026-12-07/i,
      );

      // Navigate away to Planner and back to Dashboard — learner session must be preserved!
      const nav = screen.getByRole('navigation', {name: /primary navigation/i});
      await user.click(within(nav).getByRole('button', {name: /^plan$/i}));
      await user.click(within(nav).getByRole('button', {name: /^dashboard$/i}));
      expect(await screen.findByTestId('adaptive-pathway-active')).toBeInTheDocument();
      expect(screen.getByTestId('adaptive-next-review-date')).toHaveTextContent('2026-12-07');
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
