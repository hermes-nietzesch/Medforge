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
                chunks: [],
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
});
