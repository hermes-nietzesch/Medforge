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

  it('executes intentional Mentor mock request, distinguishes mock vs live badges, and handles cancellation/failure', async () => {
    let rejectInFlight!: (err: unknown) => void;
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            requestId: 'req-ui-1',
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
        ),
      )
      .mockImplementationOnce(
        (_url, init) =>
          new Promise<Response>((_resolve, reject) => {
            rejectInFlight = reject;
            init?.signal?.addEventListener('abort', () => {
              const abortErr = new Error('Aborted');
              abortErr.name = 'AbortError';
              reject(abortErr);
            });
          }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: {
              code: 'LIVE_AI_DISABLED',
              message: 'Live AI execution is disabled on this server.',
              category: 'configuration',
              retryable: false,
            },
          }),
          {status: 403, headers: {'Content-Type': 'application/json'}},
        ),
      );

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

      // Switch mode badge to live (without triggering network request) and test Cancel
      await user.click(screen.getByRole('button', {name: /openai \(disabled\)/i}));
      expect(screen.getByTestId('mentor-mode-indicator')).toHaveTextContent(
        'Live Mode (Server-Auth)',
      );

      await user.clear(input);
      await user.type(input, 'Compare mesenteric ischemia');
      await user.click(screen.getByRole('button', {name: /Submit educational prompt/i}));
      const cancelBtn = await screen.findByRole('button', {name: /Cancel/i});
      await user.click(cancelBtn);
      expect(await screen.findByText('Request cancelled.')).toBeInTheDocument();

      // Failure state rendering
      await user.click(screen.getByRole('button', {name: /Submit educational prompt/i}));
      expect(await screen.findByText(/LIVE_AI_DISABLED/i)).toBeInTheDocument();
      expect(rejectInFlight).toBeDefined();
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
