/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {render, screen, within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {describe, expect, it, vi} from 'vitest';
import App from './App';

describe('@medforge/web prototype smoke tests', () => {
  it('renders application shell, local SVG avatar, prototype disclaimer, and dashboard demo data', () => {
    render(<App />);

    expect(screen.getByText('MedForge AI')).toBeInTheDocument();
    expect(screen.getByText('Demo Prototype')).toBeInTheDocument();
    expect(screen.getByRole('img', {name: /MedForge prototype user avatar/i})).toBeInTheDocument();
    expect(screen.queryByRole('img', {name: /User Profile/i})).not.toBeInTheDocument();
    expect(screen.getByRole('note', {name: /prototype disclaimer/i})).toHaveTextContent(
      /not a clinically validated decision-support system/i,
    );
    expect(screen.getByText(/Confidence \(Sample\)/i)).toBeInTheDocument();
    expect(screen.getByText('42%')).toBeInTheDocument();
    expect(screen.getByText('DEMO DATA')).toBeInTheDocument();
  });

  it('navigates cleanly across all five screens via BottomNav', async () => {
    const user = userEvent.setup();
    render(<App />);
    const nav = screen.getByRole('navigation', {name: /primary navigation/i});

    await user.click(within(nav).getByRole('button', {name: /^plan$/i}));
    expect(await screen.findByRole('heading', {name: /Today's Plan/i})).toBeInTheDocument();
    expect(screen.getByText('Sample Timetable')).toBeInTheDocument();
    expect(screen.getByText(/Deterministic core calculation/i)).toBeInTheDocument();

    await user.click(within(nav).getByRole('button', {name: /^lab$/i}));
    expect(await screen.findByRole('heading', {name: /AI Lab/i})).toBeInTheDocument();
    expect(screen.getByText('Sample Analysis Output')).toBeInTheDocument();

    await user.click(within(nav).getByRole('button', {name: /^mentor$/i}));
    expect(
      await screen.findByRole('heading', {name: /AI Mentor — Prototype Preview/i}),
    ).toBeInTheDocument();
    expect(screen.getByText(/Sample Conversation \(Demonstration Data\)/i)).toBeInTheDocument();

    await user.click(within(nav).getByRole('button', {name: /^status$/i}));
    expect(
      await screen.findByRole('heading', {name: /System Confidence Heatmap/i}),
    ).toBeInTheDocument();
    expect(screen.getByText(/Sample Weekly Insights \(Demo Data\)/i)).toBeInTheDocument();

    await user.click(within(nav).getByRole('button', {name: /^dashboard$/i}));
    expect(await screen.findByText(/Today's Timetable/i)).toBeInTheDocument();
  });

  it('does not claim unrequested external AI models processed data in Lab or Mentor', async () => {
    const user = userEvent.setup();
    render(<App />);
    const nav = screen.getByRole('navigation', {name: /primary navigation/i});

    await user.click(within(nav).getByRole('button', {name: /^lab$/i}));
    await screen.findByRole('heading', {name: /AI Lab/i});
    expect(screen.queryByText(/Claude is analysing/i)).not.toBeInTheDocument();
    expect(screen.getByText(/no live AI processing/i)).toBeInTheDocument();

    await user.click(within(nav).getByRole('button', {name: /^mentor$/i}));
    await screen.findByRole('heading', {name: /AI Mentor — Prototype Preview/i});
    expect(screen.queryByText(/Claude 3\.5 Sonnet/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/GPT-4o/i)).not.toBeInTheDocument();
    expect(screen.getByText('No Live AI Model Connected')).toBeInTheDocument();
    expect(
      screen.getByPlaceholderText(/Live AI chat is not connected/i),
    ).toBeDisabled();
  });

  it('shows offline demonstration notice on Plan preview action', async () => {
    const user = userEvent.setup();
    render(<App />);
    const nav = screen.getByRole('navigation', {name: /primary navigation/i});

    await user.click(within(nav).getByRole('button', {name: /^plan$/i}));
    const previewButton = await screen.findByRole('button', {
      name: /Preview Sample Timetable \(AI Offline\)/i,
    });
    await user.click(previewButton);

    expect(screen.getByRole('status')).toHaveTextContent(
      /no live AI model request was made/i,
    );
  });

  it('makes zero external fetch requests across full app navigation and interactions', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    try {
      const user = userEvent.setup();
      render(<App />);
      const nav = screen.getByRole('navigation', {name: /primary navigation/i});

      await user.click(within(nav).getByRole('button', {name: /^plan$/i}));
      const previewButton = await screen.findByRole('button', {
        name: /Preview Sample Timetable \(AI Offline\)/i,
      });
      await user.click(previewButton);

      await user.click(within(nav).getByRole('button', {name: /^lab$/i}));
      await screen.findByRole('heading', {name: /AI Lab/i});

      await user.click(within(nav).getByRole('button', {name: /^mentor$/i}));
      await screen.findByRole('heading', {name: /AI Mentor — Prototype Preview/i});

      await user.click(within(nav).getByRole('button', {name: /^status$/i}));
      await screen.findByRole('heading', {name: /System Confidence Heatmap/i});

      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
