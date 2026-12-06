/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {useEffect, useRef, useState} from 'react';
import {
  AssessmentDifficulty,
  AssessmentItem,
  AssessmentResponse,
  CognitiveLevel,
  DocumentChunk,
  KnowledgeObject,
  LearnerVisibleAssessmentItem,
  SourceDocument,
} from '@medforge/schemas';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Loader2,
  Lock,
  Play,
  ShieldAlert,
  Sparkles,
  Square,
} from 'lucide-react';
import {
  AssessmentAttemptResultsResponse,
  createAdministeredAttemptApi,
  generateAdministeredDraftApi,
  generateAuthoringDraftApi,
  ServerLearnerAttemptSnapshot,
  submitAssessmentAttemptApi,
} from './assessmentClient';
import {LabApiError} from './labClient';

export interface AssessmentPanelProps {
  activeDocument: SourceDocument | null;
  chunks: readonly DocumentChunk[];
  knowledgeObject: KnowledgeObject | null;
  isIngesting: boolean;
  onIngestSyntheticSample: () => Promise<void>;
}

function getApiErrorMessage(err: unknown): string {
  if (err instanceof LabApiError) {
    return `${err.structured.code}: ${err.structured.message}`;
  }
  if (err instanceof Error && err.name === 'AbortError') {
    return 'Assessment operation cancelled.';
  }
  return err instanceof Error ? err.message : 'Unexpected assessment request failure.';
}

export const AssessmentPanel = ({
  activeDocument,
  chunks,
  knowledgeObject,
  isIngesting,
  onIngestSyntheticSample,
}: AssessmentPanelProps) => {
  const [workflowMode, setWorkflowMode] = useState<'administered' | 'authoring'>('administered');
  const [specialty, setSpecialty] = useState(activeDocument?.metadata.specialty || 'Surgery');
  const [topicId, setTopicId] = useState('topic-cholecystitis');
  const [itemType, setItemType] = useState<'mcq' | 'seq' | 'osce'>('mcq');
  const [intendedDifficulty, setIntendedDifficulty] =
    useState<AssessmentDifficulty>('intermediate');
  const [cognitiveLevel, setCognitiveLevel] = useState<CognitiveLevel>('understand');
  const [count, setCount] = useState(2);

  // Administered mode holds ONLY opaque server draft references + stripped learner previews (zero answer keys)
  const [serverDraftRef, setServerDraftRef] = useState<{
    draftId: string;
    draftAccessToken: string;
    learnerPreviewItems: LearnerVisibleAssessmentItem[];
  } | null>(null);
  // Authoring/self-study mode holds complete draft items strictly when explicitly selected
  const [authoringItems, setAuthoringItems] = useState<AssessmentItem[]>([]);
  const [authoringDisclosure, setAuthoringDisclosure] = useState<string | null>(null);

  const [generationStatusMsg, setGenerationStatusMsg] = useState<string | null>(null);
  const [attemptSnapshot, setAttemptSnapshot] = useState<ServerLearnerAttemptSnapshot | null>(null);
  const [learnerToken, setLearnerToken] = useState<string | null>(null);
  const [selectedMcqOptions, setSelectedMcqOptions] = useState<Record<string, string>>({});
  const [seqDrafts, setSeqDrafts] = useState<Record<string, string>>({});
  const [osceDrafts, setOsceDrafts] = useState<Record<string, string>>({});
  const [results, setResults] = useState<AssessmentAttemptResultsResponse | null>(null);
  const [isSubmittingAttempt, setIsSubmittingAttempt] = useState(false);

  const [isBusy, setIsBusy] = useState(false);
  const [busyLabel, setBusyLabel] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const activeRequestIdRef = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);

  // Reset stale drafts, attempts, and in-flight requests whenever the source document changes
  useEffect(() => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    activeRequestIdRef.current += 1;
    setIsBusy(false);
    setBusyLabel('');
    setIsSubmittingAttempt(false);
    setServerDraftRef(null);
    setAuthoringItems([]);
    setAuthoringDisclosure(null);
    setAttemptSnapshot(null);
    setLearnerToken(null);
    setResults(null);
    setSelectedMcqOptions({});
    setSeqDrafts({});
    setOsceDrafts({});
    setGenerationStatusMsg(null);
    setErrorMsg(null);
    if (activeDocument?.metadata.specialty) {
      setSpecialty(activeDocument.metadata.specialty);
    }
  }, [activeDocument?.id, activeDocument?.contentHash, activeDocument?.metadata.specialty]);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const beginCancellableRequest = (label: string) => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    activeRequestIdRef.current += 1;
    setIsBusy(true);
    setBusyLabel(label);
    setErrorMsg(null);
    return {
      requestId: activeRequestIdRef.current,
      signal: controller.signal,
    };
  };

  const handleCancelOperation = () => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    activeRequestIdRef.current += 1;
    setIsBusy(false);
    setBusyLabel('');
    setIsSubmittingAttempt(false);
    setGenerationStatusMsg('In-flight assessment request cancelled.');
  };

  const handleSwitchWorkflowMode = (nextMode: 'administered' | 'authoring') => {
    if (nextMode === workflowMode) return;
    handleCancelOperation();
    setWorkflowMode(nextMode);
    setServerDraftRef(null);
    setAuthoringItems([]);
    setAuthoringDisclosure(null);
    setAttemptSnapshot(null);
    setLearnerToken(null);
    setResults(null);
    setGenerationStatusMsg(null);
    setErrorMsg(null);
  };

  const handleGenerateMockDrafts = async () => {
    if (!activeDocument || chunks.length === 0) {
      setErrorMsg('Ingest a document (or load the synthetic sample) before generating items.');
      return;
    }

    const {requestId, signal} = beginCancellableRequest(
      workflowMode === 'administered'
        ? 'Generating server-isolated draft...'
        : 'Generating authoring self-study draft...',
    );

    const reqPayload = {
      document: activeDocument,
      chunks,
      knowledgeObjects: knowledgeObject ? [knowledgeObject] : undefined,
      request: {
        itemType,
        count,
        specialty: specialty.trim() || 'General Medicine',
        topicId: topicId.trim() || 'general-topic',
        intendedDifficulty,
        cognitiveLevel,
        seed: `studio-${itemType}-${count}`,
        providerId: 'mock',
      },
    };

    try {
      if (workflowMode === 'administered') {
        const result = await generateAdministeredDraftApi(reqPayload, signal);
        if (activeRequestIdRef.current !== requestId) return;

        setAuthoringItems([]);
        setAuthoringDisclosure(null);
        setAttemptSnapshot(null);
        setLearnerToken(null);
        setResults(null);
        setSelectedMcqOptions({});
        setSeqDrafts({});
        setOsceDrafts({});

        if (result.status !== 'ok' || !result.draftId || !result.draftAccessToken) {
          setServerDraftRef(null);
          setGenerationStatusMsg(
            `${result.code}: ${result.message} (Fulfillment: ${result.fulfillmentStatus ?? 'insufficient'})`,
          );
          return;
        }

        setServerDraftRef({
          draftId: result.draftId,
          draftAccessToken: result.draftAccessToken,
          learnerPreviewItems: result.learnerPreviewItems,
        });
        const fulfillmentNote =
          result.fulfillmentStatus === 'partial'
            ? ` Partial fulfillment (${result.learnerPreviewItems.length}/${count}).`
            : '';
        setGenerationStatusMsg(
          `${result.message}${fulfillmentNote} Answer keys retained strictly server-side (Medically Reviewed: No; Clinically Validated: No).`,
        );
      } else {
        const result = await generateAuthoringDraftApi(reqPayload, signal);
        if (activeRequestIdRef.current !== requestId) return;

        setServerDraftRef(null);
        setAttemptSnapshot(null);
        setLearnerToken(null);
        setResults(null);
        setAuthoringItems(result.items);
        setAuthoringDisclosure(result.securityDisclosure);
        setGenerationStatusMsg(
          `${result.message} (${result.simulated ? 'Mock / Simulated Output' : 'Server Output'}; Medically Reviewed: No; Clinically Validated: No)`,
        );
      }
    } catch (err) {
      if (activeRequestIdRef.current === requestId) {
        setErrorMsg(getApiErrorMessage(err));
      }
    } finally {
      if (activeRequestIdRef.current === requestId) {
        abortControllerRef.current = null;
        setIsBusy(false);
        setBusyLabel('');
      }
    }
  };

  const handleStartServerAttempt = async () => {
    if (!serverDraftRef) {
      return;
    }

    const {requestId, signal} = beginCancellableRequest('Starting server-administered attempt...');
    try {
      const created = await createAdministeredAttemptApi(
        {
          draftId: serverDraftRef.draftId,
          draftAccessToken: serverDraftRef.draftAccessToken,
          title: `${specialty || 'Medical'} ${itemType.toUpperCase()} Administered Session`,
          releaseExplanationsOnSubmit: true,
          releaseCorrectnessOnSubmit: true,
        },
        signal,
      );

      if (activeRequestIdRef.current !== requestId) {
        return;
      }

      setAttemptSnapshot(created.snapshot);
      setLearnerToken(created.learnerAccessToken);
      setResults(null);
      setSelectedMcqOptions({});
      setSeqDrafts({});
      setOsceDrafts({});
      setGenerationStatusMsg(
        `Server-administered attempt "${created.attemptId}" started from server draft "${serverDraftRef.draftId}". Answer keys never enter browser state prior to submission.`,
      );
    } catch (err) {
      if (activeRequestIdRef.current === requestId) {
        setErrorMsg(getApiErrorMessage(err));
      }
    } finally {
      if (activeRequestIdRef.current === requestId) {
        abortControllerRef.current = null;
        setIsBusy(false);
        setBusyLabel('');
      }
    }
  };

  const handleSubmitAttempt = async () => {
    if (!attemptSnapshot || !learnerToken || isSubmittingAttempt || results) {
      return;
    }

    const responses: AssessmentResponse[] = [];
    for (const item of attemptSnapshot.items) {
      if (item.itemType === 'mcq') {
        const chosen = selectedMcqOptions[item.id];
        if (chosen) {
          responses.push({
            id: `resp-${item.id}`,
            itemType: 'mcq',
            itemId: item.id,
            selectedOptionId: chosen,
          });
        }
      } else if (item.itemType === 'seq') {
        responses.push({
          id: `resp-${item.id}`,
          itemType: 'seq',
          itemId: item.id,
          responseText: seqDrafts[item.id] ?? '',
          subquestionResponses: {},
        });
      } else {
        responses.push({
          id: `resp-${item.id}`,
          itemType: 'osce',
          itemId: item.id,
          candidateNotes: osceDrafts[item.id] ?? '',
        });
      }
    }

    setIsSubmittingAttempt(true);
    const {requestId, signal} = beginCancellableRequest('Submitting responses to server...');
    try {
      const submittedResults = await submitAssessmentAttemptApi(
        attemptSnapshot.id,
        learnerToken,
        responses,
        signal,
      );

      if (activeRequestIdRef.current !== requestId) {
        return;
      }

      setResults(submittedResults);
      setAttemptSnapshot((prev) => (prev ? {...prev, status: submittedResults.status} : null));
      setGenerationStatusMsg(
        `Attempt submitted (${submittedResults.score.gradingStatus}). Explanations released according to server policy.`,
      );
    } catch (err) {
      if (activeRequestIdRef.current === requestId) {
        setErrorMsg(getApiErrorMessage(err));
      }
    } finally {
      if (activeRequestIdRef.current === requestId) {
        abortControllerRef.current = null;
        setIsBusy(false);
        setBusyLabel('');
        setIsSubmittingAttempt(false);
      }
    }
  };

  return (
    <section className="space-y-6" data-testid="assessment-studio-panel">
      <div
        role="note"
        aria-label="Assessment review notice"
        className="rounded-3xl bg-amber-500/10 border border-amber-400/25 p-5 flex items-start gap-3"
      >
        <ShieldAlert size={20} className="text-amber-300 shrink-0 mt-0.5" />
        <div className="text-xs text-on-surface-variant leading-relaxed space-y-1">
          <p>
            <span className="font-bold text-amber-200">Educational Prototype Boundary:</span>{' '}
            Generated items remain <strong className="text-white">Not Medically Reviewed</strong>{' '}
            and <strong className="text-white">Not Clinically Validated</strong>. Not intended for
            high-stakes examinations or clinical care.
          </p>
          <p>
            Difficulty labels indicate{' '}
            <strong className="text-white">author-intended difficulty</strong> only (not
            psychometrically calibrated). Examiner credentials never enter browser storage.
          </p>
        </div>
      </div>

      <div className="bg-surface-container-low/70 rounded-[2.5rem] border border-primary/25 p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-white flex items-center gap-2">
              <ClipboardCheck size={20} className="text-primary" />
              <span>Assessment Studio &amp; Runner</span>
            </h2>
            <p className="text-xs text-on-surface-variant">
              Source:{' '}
              {activeDocument ? (
                <strong className="text-white">
                  {activeDocument.metadata.title} ({chunks.length} chunks)
                </strong>
              ) : (
                <span className="text-amber-300">No source document ingested yet</span>
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Assessment workflow mode"
              className="inline-flex rounded-full bg-surface-container-high p-1 border border-white/10"
            >
              <button
                type="button"
                aria-pressed={workflowMode === 'administered'}
                onClick={() => handleSwitchWorkflowMode('administered')}
                className={`px-3 py-1 rounded-full text-[11px] font-bold transition-colors ${
                  workflowMode === 'administered'
                    ? 'bg-primary text-on-primary'
                    : 'text-on-surface-variant hover:text-white'
                }`}
              >
                Administered Learner Mode
              </button>
              <button
                type="button"
                aria-pressed={workflowMode === 'authoring'}
                onClick={() => handleSwitchWorkflowMode('authoring')}
                className={`px-3 py-1 rounded-full text-[11px] font-bold transition-colors ${
                  workflowMode === 'authoring'
                    ? 'bg-amber-400 text-black'
                    : 'text-on-surface-variant hover:text-white'
                }`}
              >
                Authoring / Self-Study
              </button>
            </div>
            {!activeDocument && (
              <button
                type="button"
                onClick={() => void onIngestSyntheticSample()}
                disabled={isIngesting || isBusy}
                className="px-4 py-2 rounded-full bg-surface-container-high text-xs font-semibold text-primary border border-primary/30 hover:bg-surface-container-highest disabled:opacity-50"
              >
                Load Sample Source Document
              </button>
            )}
          </div>
        </div>

        {workflowMode === 'authoring' && (
          <div
            role="alert"
            className="rounded-2xl bg-amber-500/15 border border-amber-400/30 px-4 py-2.5 text-xs text-amber-200"
          >
            <strong>Authoring / Self-Study Mode:</strong> Returns complete draft items including
            answer keys and explanations for educator inspection. This is{' '}
            <strong>not a secure examination workflow</strong>.
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
          <label className="flex flex-col gap-1 text-xs text-on-surface-variant">
            <span>Specialty</span>
            <input
              type="text"
              aria-label="Assessment specialty"
              value={specialty}
              onChange={(e) => setSpecialty(e.target.value)}
              disabled={isBusy}
              className="rounded-xl bg-surface-container-high border border-white/10 px-3 py-2 text-xs text-white"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs text-on-surface-variant">
            <span>Topic ID</span>
            <input
              type="text"
              aria-label="Assessment topic ID"
              value={topicId}
              onChange={(e) => setTopicId(e.target.value)}
              disabled={isBusy}
              className="rounded-xl bg-surface-container-high border border-white/10 px-3 py-2 text-xs text-white"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs text-on-surface-variant">
            <span>Item Type</span>
            <select
              aria-label="Assessment item type"
              value={itemType}
              onChange={(e) => setItemType(e.target.value as 'mcq' | 'seq' | 'osce')}
              disabled={isBusy}
              className="rounded-xl bg-surface-container-high border border-white/10 px-3 py-2 text-xs text-white"
            >
              <option value="mcq">MCQ (Single Best Option)</option>
              <option value="seq">SEQ (Short Essay Question)</option>
              <option value="osce">OSCE (Checklist &amp; Global Rating)</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs text-on-surface-variant">
            <span>Intended Difficulty (Author-Intended)</span>
            <select
              aria-label="Intended difficulty"
              value={intendedDifficulty}
              onChange={(e) => setIntendedDifficulty(e.target.value as AssessmentDifficulty)}
              disabled={isBusy}
              className="rounded-xl bg-surface-container-high border border-white/10 px-3 py-2 text-xs text-white"
            >
              <option value="foundational">Foundational</option>
              <option value="intermediate">Intermediate</option>
              <option value="advanced">Advanced</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs text-on-surface-variant">
            <span>Cognitive Level</span>
            <select
              aria-label="Cognitive level"
              value={cognitiveLevel}
              onChange={(e) => setCognitiveLevel(e.target.value as CognitiveLevel)}
              disabled={isBusy}
              className="rounded-xl bg-surface-container-high border border-white/10 px-3 py-2 text-xs text-white"
            >
              <option value="remember">Remember</option>
              <option value="understand">Understand</option>
              <option value="apply">Apply</option>
              <option value="analyze">Analyze</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs text-on-surface-variant">
            <span>Draft Count</span>
            <input
              type="number"
              min={1}
              max={10}
              aria-label="Assessment item count"
              value={count}
              onChange={(e) => setCount(Math.max(1, Math.min(10, Number(e.target.value) || 1)))}
              disabled={isBusy}
              className="rounded-xl bg-surface-container-high border border-white/10 px-3 py-2 text-xs text-white"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => void handleGenerateMockDrafts()}
            disabled={isBusy || !activeDocument}
            className="px-5 py-2.5 rounded-full bg-primary text-on-primary text-xs font-bold disabled:opacity-40 flex items-center gap-2"
          >
            {isBusy ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
            <span>Generate Mock Draft Items</span>
          </button>

          {workflowMode === 'administered' && serverDraftRef && !attemptSnapshot && (
            <button
              type="button"
              onClick={() => void handleStartServerAttempt()}
              disabled={isBusy}
              className="px-5 py-2.5 rounded-full bg-secondary-container text-white text-xs font-bold disabled:opacity-40 flex items-center gap-2"
            >
              <Play size={14} />
              <span>
                Start Server-Administered Attempt ({serverDraftRef.learnerPreviewItems.length})
              </span>
            </button>
          )}

          {isBusy && (
            <button
              type="button"
              onClick={handleCancelOperation}
              className="px-4 py-2 rounded-full bg-red-500/15 text-red-200 border border-red-400/30 text-xs font-bold flex items-center gap-1.5"
            >
              <Square size={12} className="fill-current" />
              <span>Cancel ({busyLabel})</span>
            </button>
          )}
        </div>
      </div>

      {generationStatusMsg && (
        <div
          role="status"
          className="rounded-2xl bg-primary/10 border border-primary/25 px-4 py-3 text-xs text-on-surface-variant"
        >
          {generationStatusMsg}
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="rounded-2xl bg-red-500/10 border border-red-400/30 px-4 py-3 text-xs text-red-200 flex items-start gap-2"
        >
          <AlertTriangle size={16} className="shrink-0 mt-0.5 text-red-300" />
          <span>{errorMsg}</span>
        </div>
      )}

      {workflowMode === 'authoring' && authoringItems.length > 0 && (
        <div
          data-testid="authoring-draft-preview"
          className="bg-surface-container-low/80 rounded-3xl border border-amber-400/25 p-6 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-lg font-bold text-white">
              Authoring Self-Study Drafts ({authoringItems.length})
            </h3>
            <span className="px-3 py-1 rounded-full bg-amber-500/15 text-amber-200 text-[11px] font-bold">
              Not a Secure Examination Workflow
            </span>
          </div>
          {authoringDisclosure && (
            <p className="text-xs text-amber-200/90">{authoringDisclosure}</p>
          )}
          <div className="space-y-3">
            {authoringItems.map((item) => (
              <div
                key={item.id}
                className="rounded-2xl bg-black/25 border border-white/10 p-4 text-xs space-y-1.5"
              >
                <div className="font-bold text-primary">
                  {item.id} • {item.itemType.toUpperCase()} • Review: {item.reviewStatus}
                </div>
                {item.itemType === 'mcq' && (
                  <>
                    <p className="text-white font-semibold">{item.stem}</p>
                    <p className="text-on-surface-variant">
                      Key: <strong>{item.correctOptionId}</strong> — {item.correctExplanation}
                    </p>
                  </>
                )}
                {item.itemType === 'seq' && (
                  <>
                    <p className="text-white font-semibold">{item.prompt}</p>
                    <p className="text-on-surface-variant">Outline: {item.expectedAnswerOutline}</p>
                  </>
                )}
                {item.itemType === 'osce' && (
                  <>
                    <p className="text-white font-semibold">{item.title}</p>
                    <p className="text-on-surface-variant">
                      Examiner Notes: {item.examinerInstructions}
                    </p>
                  </>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {attemptSnapshot && !results && (
        <div
          data-testid="assessment-attempt-runner"
          className="bg-surface-container-low/80 rounded-3xl border border-white/10 p-6 space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-lg font-bold text-white">{attemptSnapshot.title}</h3>
              <p className="text-xs text-on-surface-variant">
                Attempt ID: <code>{attemptSnapshot.id}</code> • Status: {attemptSnapshot.status}
              </p>
            </div>
            <span className="px-3 py-1 rounded-full bg-primary/15 text-primary text-[11px] font-bold flex items-center gap-1.5">
              <Lock size={12} />
              <span>Answer Keys Isolated Server-Side</span>
            </span>
          </div>

          <div className="space-y-4">
            {attemptSnapshot.items.map((item, idx) => (
              <div
                key={item.id}
                className="rounded-2xl bg-black/25 border border-white/10 p-4 space-y-3"
              >
                <div className="flex items-center justify-between text-[11px] text-primary font-bold uppercase tracking-wider">
                  <span>
                    Item {idx + 1} • {item.itemType.toUpperCase()} • {item.maxMarks} mark(s)
                  </span>
                  <span>Intended Difficulty: {item.intendedDifficulty}</span>
                </div>

                {item.itemType === 'mcq' && (
                  <div className="space-y-2.5">
                    {item.syntheticVignette && (
                      <p className="text-xs text-on-surface-variant italic">
                        {item.syntheticVignette}
                      </p>
                    )}
                    <p className="text-sm font-semibold text-white">{item.stem}</p>
                    <div className="space-y-2">
                      {item.options.map((opt) => (
                        <label
                          key={opt.id}
                          className="flex items-start gap-2.5 rounded-xl bg-surface-container-high/60 border border-white/5 px-3 py-2 text-xs text-white cursor-pointer"
                        >
                          <input
                            type="radio"
                            name={`mcq-${item.id}`}
                            value={opt.id}
                            checked={selectedMcqOptions[item.id] === opt.id}
                            onChange={() =>
                              setSelectedMcqOptions((prev) => ({...prev, [item.id]: opt.id}))
                            }
                            className="mt-0.5"
                          />
                          <span>
                            <strong>{opt.label}.</strong> {opt.text}
                          </span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}

                {item.itemType === 'seq' && (
                  <div className="space-y-2.5">
                    <p className="text-sm font-semibold text-white">{item.prompt}</p>
                    <textarea
                      rows={4}
                      aria-label={`SEQ response for ${item.id}`}
                      value={seqDrafts[item.id] ?? ''}
                      onChange={(e) => setSeqDrafts((prev) => ({...prev, [item.id]: e.target.value}))}
                      placeholder="Enter structured short-essay response (manually graded by examiner)..."
                      className="w-full rounded-xl bg-surface-container-high border border-white/10 p-3 text-xs text-white"
                    />
                  </div>
                )}

                {item.itemType === 'osce' && (
                  <div className="space-y-2.5">
                    <p className="text-sm font-bold text-white">{item.title}</p>
                    <p className="text-xs text-on-surface-variant">{item.syntheticScenario}</p>
                    <p className="text-xs text-primary">{item.candidateInstructions}</p>
                    <textarea
                      rows={3}
                      aria-label={`OSCE notes for ${item.id}`}
                      value={osceDrafts[item.id] ?? ''}
                      onChange={(e) =>
                        setOsceDrafts((prev) => ({...prev, [item.id]: e.target.value}))
                      }
                      placeholder="Optional candidate station preparation notes..."
                      className="w-full rounded-xl bg-surface-container-high border border-white/10 p-3 text-xs text-white"
                    />
                  </div>
                )}
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={() => void handleSubmitAttempt()}
            disabled={isBusy || isSubmittingAttempt}
            className="px-6 py-2.5 rounded-full bg-primary text-on-primary text-xs font-bold disabled:opacity-40"
          >
            {isSubmittingAttempt ? 'Submitting...' : 'Submit Attempt for Server Scoring'}
          </button>
        </div>
      )}

      {results && (
        <div
          data-testid="assessment-results-panel"
          className="bg-surface-container-low/80 rounded-3xl border border-primary/25 p-6 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-lg font-bold text-white flex items-center gap-2">
              <CheckCircle2 size={18} className="text-primary" />
              <span>Assessment Results &amp; Source Feedback</span>
            </h3>
            <div className="flex flex-wrap gap-2 text-[11px] font-bold">
              <span className="px-3 py-1 rounded-full bg-primary/15 text-primary">
                Score: {results.score.marksAwarded}/{results.score.gradedMarksAvailable} graded
                marks
              </span>
              {results.score.pendingManualGradingCount > 0 && (
                <span className="px-3 py-1 rounded-full bg-amber-500/15 text-amber-200">
                  Pending Manual Grading ({results.score.pendingManualGradingCount} item(s))
                </span>
              )}
              <span className="px-3 py-1 rounded-full bg-surface-container-high text-on-surface-variant">
                Clinically Validated: No
              </span>
            </div>
          </div>

          <div className="space-y-3">
            {results.feedback.factualResults.itemFeedback.map((entry) => {
              const released = results.releasedExplanations.find((r) => r.itemId === entry.itemId);
              return (
                <div
                  key={entry.itemId}
                  className="rounded-2xl bg-black/25 border border-white/10 p-4 text-xs space-y-1.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-white">
                      {entry.itemId} ({entry.itemType.toUpperCase()})
                    </span>
                    <span className="text-primary font-semibold">
                      {entry.gradingStatus === 'pending-manual-grading'
                        ? 'Pending Manual Grading'
                        : `${entry.marksAwarded ?? 0}/${entry.marksAvailable} marks`}
                    </span>
                  </div>
                  {released?.correctExplanation && (
                    <p className="text-on-surface-variant">
                      <strong className="text-white">Explanation:</strong>{' '}
                      {released.correctExplanation}
                    </p>
                  )}
                  {released?.expectedAnswerOutline && (
                    <p className="text-on-surface-variant">
                      <strong className="text-white">Expected Outline:</strong>{' '}
                      {released.expectedAnswerOutline}
                    </p>
                  )}
                  {entry.evidenceExcerpts.length > 0 && (
                    <p className="text-[11px] text-primary/90">
                      Source Excerpt: &ldquo;{entry.evidenceExcerpts[0]!.excerpt}&rdquo;
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
};
