/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {useEffect, useRef, useState} from 'react';
import {detectPotentialPatientIdentifiers} from '@medforge/core';
import {AIProviderResponse} from '@medforge/schemas';
import {motion} from 'motion/react';
import {
  AlertTriangle,
  ArrowUp,
  BrainCircuit,
  Loader2,
  Plus,
  RefreshCw,
  ShieldAlert,
  Square,
} from 'lucide-react';
import {MENTOR_DEMO_CHIPS, MENTOR_DEMO_PROMPT} from '../../fixtures/prototypeFixtures';
import {
  ApiProviderSummary,
  executeMentorRequest,
  fetchAvailableProviders,
  MentorApiError,
} from './mentorClient';

const DEFAULT_PROVIDERS: ApiProviderSummary[] = [
  {
    id: 'mock',
    displayName: 'MedForge Deterministic Mock Provider',
    mode: 'mock',
    configured: true,
    enabled: true,
    requiresCredentials: false,
    model: 'medforge-mock-v1',
  },
  {
    id: 'anthropic',
    displayName: 'Anthropic Claude',
    mode: 'live',
    configured: false,
    enabled: false,
    requiresCredentials: true,
    model: null,
  },
  {
    id: 'gemini',
    displayName: 'Google Gemini',
    mode: 'live',
    configured: false,
    enabled: false,
    requiresCredentials: true,
    model: null,
  },
  {
    id: 'openai',
    displayName: 'OpenAI',
    mode: 'live',
    configured: false,
    enabled: false,
    requiresCredentials: true,
    model: null,
  },
];

export const MentorScreen = () => {
  const [providers, setProviders] = useState<ApiProviderSummary[]>(DEFAULT_PROVIDERS);
  const [selectedProviderId, setSelectedProviderId] = useState<string>('mock');
  const [inFlightProviderId, setInFlightProviderId] = useState<string | null>(null);
  const [promptInput, setPromptInput] = useState<string>('');
  const [submittedPrompt, setSubmittedPrompt] = useState<string | null>(null);
  const [response, setResponse] = useState<AIProviderResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isCheckingProviders, setIsCheckingProviders] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);
  const providersAbortRef = useRef<AbortController | null>(null);
  const activeRequestSeqRef = useRef<number>(0);
  const activeProvidersSeqRef = useRef<number>(0);

  useEffect(() => {
    return () => {
      activeRequestSeqRef.current += 1;
      activeProvidersSeqRef.current += 1;
      abortControllerRef.current?.abort();
      providersAbortRef.current?.abort();
      abortControllerRef.current = null;
      providersAbortRef.current = null;
    };
  }, []);

  const selectedProvider =
    providers.find((p) => p.id === selectedProviderId) ?? providers[0];
  const isLiveSelected = selectedProvider?.mode === 'live';

  const handleRefreshProviders = async () => {
    const seq = activeProvidersSeqRef.current + 1;
    activeProvidersSeqRef.current = seq;
    providersAbortRef.current?.abort();
    const controller = new AbortController();
    providersAbortRef.current = controller;

    setIsCheckingProviders(true);
    setErrorMessage(null);
    setStatusNotice(null);
    try {
      const data = await fetchAvailableProviders(controller.signal);
      if (activeProvidersSeqRef.current !== seq) {
        return;
      }
      setProviders(data.providers);
      setStatusNotice(
        data.liveAiEnabled
          ? 'Provider availability refreshed from API (server live mode configured; browser live execution remains disabled without user sessions).'
          : 'Provider availability refreshed from API (live AI disabled; mock mode active).',
      );
    } catch (err) {
      if (activeProvidersSeqRef.current !== seq) {
        return;
      }
      if ((err as {name?: string})?.name === 'AbortError') {
        return;
      }
      setErrorMessage(
        err instanceof MentorApiError
          ? `${err.structured.code}: ${err.structured.message}`
          : err instanceof Error
            ? err.message
            : 'Unable to reach API provider status endpoint.',
      );
    } finally {
      if (activeProvidersSeqRef.current === seq) {
        providersAbortRef.current = null;
        setIsCheckingProviders(false);
      }
    }
  };

  const handleCancel = () => {
    activeRequestSeqRef.current += 1;
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setIsLoading(false);
    setInFlightProviderId(null);
    setErrorMessage(null);
    setStatusNotice('Request cancelled.');
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = promptInput.trim();
    if (!trimmed || isLoading) {
      return;
    }

    setErrorMessage(null);
    setStatusNotice(null);
    setResponse(null);

    if (isLiveSelected) {
      setErrorMessage(
        'LIVE_BROWSER_DISABLED: Browser-based live AI execution is disabled until an authenticated user session mechanism exists. Use mock mode in the browser or run live requests from the server.',
      );
      return;
    }

    const phiCheck = detectPotentialPatientIdentifiers(trimmed);
    if (phiCheck.hasPotentialIdentifiers) {
      setErrorMessage(
        `Potential patient identifier detected (${phiCheck.matchedCategories.join(', ')}). Remove identifiable data before submitting.`,
      );
      return;
    }

    const seq = activeRequestSeqRef.current + 1;
    activeRequestSeqRef.current = seq;
    const requestId = `mentor-${seq}-${Date.now()}`;
    const targetProviderId = selectedProviderId;

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    setIsLoading(true);
    setInFlightProviderId(targetProviderId);
    setSubmittedPrompt(trimmed);

    try {
      const result = await executeMentorRequest(
        {
          requestId,
          providerId: targetProviderId,
          task: 'mentor-guidance',
          prompt: trimmed,
          topicIds: [],
        },
        controller.signal,
      );
      if (activeRequestSeqRef.current !== seq) {
        return;
      }
      setResponse(result);
    } catch (err) {
      if (activeRequestSeqRef.current !== seq) {
        return;
      }
      if ((err as {name?: string})?.name === 'AbortError') {
        setStatusNotice('Request cancelled.');
      } else if (err instanceof MentorApiError) {
        setErrorMessage(`${err.structured.code}: ${err.structured.message}`);
      } else {
        setErrorMessage('Request failed while contacting the backend API.');
      }
    } finally {
      if (activeRequestSeqRef.current === seq) {
        abortControllerRef.current = null;
        setIsLoading(false);
        setInFlightProviderId(null);
      }
    }
  };

  return (
    <motion.div
      initial={{opacity: 0}}
      animate={{opacity: 1}}
      exit={{opacity: 0}}
      className="flex flex-col min-h-screen pb-56"
    >
      <header className="px-6 py-4 bg-surface-container-low/50 backdrop-blur-md sticky top-[72px] z-40 border-b border-white/5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="font-sans font-bold text-lg tracking-tight text-white">
            AI Mentor — Reference Execution
          </h1>
          <div className="flex items-center gap-2">
            <span
              data-testid="mentor-mode-indicator"
              className={`px-3 py-1 rounded-full text-xs font-bold border ${
                isLiveSelected
                  ? 'bg-amber-500/15 text-amber-300 border-amber-400/30'
                  : 'bg-primary/15 text-primary border-primary/30'
              }`}
            >
              {isLiveSelected ? 'Live Mode (Disabled in Browser)' : 'Mock Mode (Simulated)'}
            </span>
            <button
              type="button"
              onClick={handleRefreshProviders}
              disabled={isCheckingProviders || isLoading}
              className="px-3 py-1 rounded-full bg-surface-container-high text-xs font-medium text-on-surface-variant hover:text-white border border-white/10 flex items-center gap-1.5 disabled:opacity-50"
            >
              <RefreshCw size={12} className={isCheckingProviders ? 'animate-spin' : ''} />
              <span>Check Providers</span>
            </button>
          </div>
        </div>

        <div className="flex gap-2 overflow-x-auto hide-scrollbar">
          {providers.map((provider) => {
            const isSelected = provider.id === selectedProviderId;
            return (
              <button
                key={provider.id}
                type="button"
                disabled={isLoading}
                onClick={() => setSelectedProviderId(provider.id)}
                className={`flex-none px-4 py-1.5 rounded-full text-xs font-medium border transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                  isSelected
                    ? 'bg-surface-container-highest text-primary border-primary/40'
                    : 'bg-surface-container-high text-on-surface-variant border-white/5 hover:text-white'
                }`}
              >
                {provider.id} (
                {provider.mode === 'mock'
                  ? 'simulated'
                  : 'server-only'}
                )
              </button>
            );
          })}
        </div>
      </header>

      <div className="flex-grow px-4 py-6 flex flex-col gap-6 max-w-3xl mx-auto w-full">
        <div
          role="alert"
          aria-label="Medical privacy warning"
          className="rounded-2xl bg-amber-500/10 border border-amber-400/25 p-4 flex items-start gap-3"
        >
          <ShieldAlert size={18} className="text-amber-300 shrink-0 mt-0.5" />
          <p className="text-xs text-on-surface-variant leading-relaxed">
            <span className="font-bold text-amber-200">Medical Privacy Warning:</span> Do not
            enter patient names, MRNs, dates of birth, or identifiable patient information. Live AI
            providers transmit submitted input to external AI services. MedForge is an educational
            prototype only — not HIPAA/GDPR compliant or clinically validated.
          </p>
        </div>

        {isLiveSelected && (
          <div
            data-testid="live-browser-disabled-notice"
            role="status"
            className="rounded-2xl bg-surface-container-high border border-amber-400/30 p-4 text-xs text-on-surface-variant space-y-1.5"
          >
            <p className="font-bold text-amber-200">
              Browser Live Execution Disabled (Server-Side Only)
            </p>
            <p>
              Administrative Bearer tokens and live provider API keys are never stored in browser
              storage or frontend bundles. Live execution in the browser stays disabled until an
              authenticated user session mechanism exists. Use <span className="text-primary font-semibold">mock</span> mode
              for interactive UI verification, or run server-side live examples via{' '}
              <code>examples/provider-live-server-execution.ts</code>.
            </p>
          </div>
        )}

        {statusNotice && (
          <div
            role="status"
            className="rounded-2xl bg-primary/10 border border-primary/25 px-4 py-3 text-xs text-on-surface-variant"
          >
            {statusNotice}
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="rounded-2xl bg-red-500/10 border border-red-400/30 px-4 py-3 text-xs text-red-200 flex items-start gap-2.5"
          >
            <AlertTriangle size={16} className="text-red-300 shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        {!response && !isLoading && (
          <>
            <div className="text-center">
              <span className="text-[10px] font-bold uppercase tracking-widest text-on-surface-variant bg-surface-container-low px-3 py-1 rounded-full border border-white/5">
                Sample Conversation (Demonstration Data)
              </span>
            </div>

            <div className="flex flex-col items-end w-full">
              <div className="max-w-[85%] bg-surface-container-high text-on-surface px-6 py-4 rounded-t-3xl rounded-bl-3xl shadow-sm">
                <p className="text-[15px] leading-relaxed">{MENTOR_DEMO_PROMPT}</p>
              </div>
              <span className="text-[10px] text-on-surface-variant mt-2 mr-2 font-sans tracking-widest uppercase">
                Sample Prompt • Demo Data
              </span>
            </div>

            <div className="flex flex-col items-start w-full gap-4">
              <div className="flex items-center gap-2 mb-1">
                <div className="w-8 h-8 rounded-full bg-primary/20 flex items-center justify-center">
                  <BrainCircuit size={16} className="text-primary" />
                </div>
                <span className="text-xs font-bold text-primary tracking-widest uppercase">
                  Sample Mentor Output
                </span>
              </div>
              <div className="max-w-[90%] bg-surface-container-low/80 backdrop-blur-xl px-6 py-5 rounded-tr-3xl rounded-b-3xl border border-white/5 space-y-3">
                <span className="px-2 py-0.5 rounded bg-primary/10 text-primary text-[10px] font-bold tracking-tighter uppercase">
                  Simulated Preview — Submit a Prompt Below
                </span>
                <p className="text-[15px] leading-relaxed text-on-surface/90">
                  You&apos;ve shown strong grasp of surgical anatomy, but we need to sharpen your
                  management of{' '}
                  <span className="text-primary font-semibold">acute cholecystitis</span> and{' '}
                  <span className="text-primary font-semibold">mesenteric ischemia</span>.
                </p>
              </div>
            </div>
          </>
        )}

        {submittedPrompt && (isLoading || response) && (
          <div className="flex flex-col items-end w-full">
            <div className="max-w-[85%] bg-surface-container-high text-on-surface px-6 py-4 rounded-t-3xl rounded-bl-3xl shadow-sm">
              <p className="text-[15px] leading-relaxed">{submittedPrompt}</p>
            </div>
            <span className="text-[10px] text-on-surface-variant mt-2 mr-2 font-sans tracking-widest uppercase">
              Submitted Educational Prompt
            </span>
          </div>
        )}

        {isLoading && (
          <div
            role="status"
            className="bg-surface border border-primary/30 p-5 rounded-3xl flex items-center justify-between gap-4"
          >
            <div className="flex items-center gap-3">
              <Loader2 size={20} className="text-primary animate-spin" />
              <div>
                <p className="text-sm font-bold text-white">
                  Executing {inFlightProviderId ?? selectedProvider.id} request...
                </p>
                <p className="text-xs text-on-surface-variant">
                  Waiting for backend validation and structured response
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleCancel}
              className="px-4 py-2 rounded-full bg-red-500/15 text-red-200 border border-red-400/30 text-xs font-bold flex items-center gap-1.5"
            >
              <Square size={12} className="fill-current" />
              <span>Cancel</span>
            </button>
          </div>
        )}

        {response && !isLoading && (
          <div className="flex flex-col items-start w-full gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <div className="w-8 h-8 rounded-full bg-primary/20 flex items-center justify-center">
                <BrainCircuit size={16} className="text-primary" />
              </div>
              <span className="text-xs font-bold text-primary tracking-widest uppercase">
                {response.providerId} ({response.modelId})
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-primary/10 text-primary text-[10px] font-bold uppercase">
                {response.simulated ? 'Simulated Mock Output' : 'Live AI-Generated (Unverified)'}
              </span>
            </div>

            <div className="w-full bg-surface-container-low/80 backdrop-blur-xl px-6 py-5 rounded-tr-3xl rounded-b-3xl border border-white/10 space-y-4">
              <p className="text-[15px] leading-relaxed text-white">
                {response.structuredContent.summary}
              </p>

              {response.structuredContent.keyPoints.length > 0 && (
                <div>
                  <h2 className="text-xs font-bold uppercase tracking-wider text-primary mb-2">
                    Key Study Points
                  </h2>
                  <ul className="space-y-1.5 text-sm text-on-surface-variant list-disc pl-5">
                    {response.structuredContent.keyPoints.map((pt, idx) => (
                      <li key={idx}>{pt}</li>
                    ))}
                  </ul>
                </div>
              )}

              {response.structuredContent.studyQuestions.length > 0 && (
                <div>
                  <h2 className="text-xs font-bold uppercase tracking-wider text-primary mb-2">
                    Self-Test Questions
                  </h2>
                  <ul className="space-y-1.5 text-sm text-on-surface-variant list-disc pl-5">
                    {response.structuredContent.studyQuestions.map((q, idx) => (
                      <li key={idx}>{q}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="pt-3 border-t border-white/5 flex flex-wrap gap-4 text-[11px] text-on-surface-variant">
                <span>Mode: {response.executionMode}</span>
                <span>Duration: {response.durationMs}ms</span>
                {response.usage?.totalTokens !== undefined && (
                  <span>Tokens: {response.usage.totalTokens}</span>
                )}
                <span>Clinically Validated: No</span>
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="fixed bottom-24 left-0 w-full z-40 flex flex-col">
        <div className="px-4 pb-3 flex gap-2 overflow-x-auto hide-scrollbar">
          {MENTOR_DEMO_CHIPS.map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => setPromptInput(`${chip}: acute cholecystitis`)}
              className="flex-none px-5 py-2 rounded-full bg-surface-container-high/90 backdrop-blur-md text-on-surface text-xs font-medium border border-white/5 hover:bg-surface-container-highest transition-all active:scale-95 whitespace-nowrap"
            >
              {chip}
            </button>
          ))}
        </div>
        <form
          onSubmit={handleSubmit}
          className="bg-background/85 backdrop-blur-xl px-4 pt-3 pb-6 border-t border-primary/10"
        >
          <div className="flex items-center gap-3 bg-surface-container-low rounded-full px-4 py-2 border border-white/10 focus-within:border-primary/40 transition-all max-w-3xl mx-auto">
            <button
              type="button"
              disabled
              aria-label="File attachments unavailable in Sprint 1"
              className="w-10 h-10 flex items-center justify-center rounded-full text-on-surface-variant/50 cursor-not-allowed"
            >
              <Plus size={20} />
            </button>
            <input
              value={promptInput}
              onChange={(e) => setPromptInput(e.target.value)}
              disabled={isLoading}
              aria-label="Educational prompt input"
              className="bg-transparent border-none focus:ring-0 flex-grow text-on-surface placeholder:text-on-surface-variant/60 text-[15px] py-3"
              placeholder="Ask an educational study question (no patient identifiers)..."
              type="text"
            />
            <button
              type="submit"
              disabled={isLoading || isLiveSelected || !promptInput.trim()}
              aria-label="Submit educational prompt"
              className="w-10 h-10 flex items-center justify-center rounded-full bg-primary text-on-primary disabled:opacity-40 disabled:cursor-not-allowed active:scale-95 transition-transform"
            >
              <ArrowUp size={20} />
            </button>
          </div>
        </form>
      </div>
    </motion.div>
  );
};
