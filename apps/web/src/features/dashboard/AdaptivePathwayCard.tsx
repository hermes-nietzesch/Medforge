/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {useEffect, useRef, useState} from 'react';
import {
  AlertCircle,
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Compass,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import {ASSESSMENT_SCHEMA_VERSION, DEFAULT_EDUCATIONAL_DISCLAIMER, MCQItem} from '@medforge/schemas';
import {
  AssessmentAttemptResultsResponse,
  createPracticeAttemptApi,
  CreatedServerAttemptResponse,
  submitAssessmentAttemptApi,
} from '../lab/assessmentClient';
import {LabApiError} from '../lab/labClient';
import {useAdaptiveSession} from './AdaptiveSessionContext';
import {
  createAdaptiveLearnerApi,
  deleteAdaptiveLearnerApi,
  fetchAdaptiveRecommendationsApi,
  generateAdaptiveStudyPlanApi,
  ingestAdaptiveAssessmentEvidenceApi,
  recordSelfReportedReviewApi,
  recordStudyCompletionApi,
} from './adaptiveClient';

const SYNTHETIC_DEMO_STUDY_GUIDE: Record<string, {title: string; summary: string; keyPoints: string[]}> = {
  'cardiac-anatomy': {
    title: 'Basic Cardiac Anatomy (Synthetic Demo Guide)',
    summary:
      'Synthetic educational overview of the four cardiac chambers, atrioventricular and semilunar valves, and systemic vs pulmonary circulation.',
    keyPoints: [
      'Right atrium -> tricuspid valve -> right ventricle -> pulmonary valve -> pulmonary artery.',
      'Left atrium -> mitral (bicuspid) valve -> left ventricle -> aortic valve -> aorta.',
      'Left ventricular myocardium is thicker than right ventricular myocardium due to higher systemic vascular resistance.',
    ],
  },
};

function buildSyntheticPracticeMcq(topicId: string): MCQItem {
  return {
    id: `demo-mcq-${topicId}`,
    schemaVersion: ASSESSMENT_SCHEMA_VERSION,
    itemType: 'mcq',
    specialty: 'Cardiology',
    topicId,
    conceptIds: [`concept-${topicId}`],
    learningObjective: 'Identify foundational valve anatomy in the synthetic demonstration curriculum.',
    objectiveIds: [`obj-${topicId}`],
    intendedDifficulty: 'foundational',
    cognitiveLevel: 'understand',
    maxMarks: 1,
    estimatedMinutes: 2,
    evidenceReferences: [],
    sourceReferences: [],
    contentOrigin: 'synthetic',
    evidenceVerificationStatus: 'unverified',
    reviewStatus: 'review-required',
    medicallyReviewed: false,
    clinicallyValidated: false,
    disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
    stem: 'Which valve separates the left atrium from the left ventricle? (Synthetic demo check)',
    options: [
      {id: 'opt-a', label: 'A', text: 'Mitral (bicuspid) valve'},
      {id: 'opt-b', label: 'B', text: 'Tricuspid valve'},
      {id: 'opt-c', label: 'C', text: 'Pulmonary semilunar valve'},
    ],
    correctOptionId: 'opt-a',
    correctExplanation: 'The mitral (bicuspid) valve separates the left atrium and left ventricle.',
    distractorExplanations: {
      'opt-b': 'The tricuspid valve separates the right atrium and right ventricle.',
      'opt-c': 'The pulmonary valve lies between the right ventricle and pulmonary artery.',
    },
  };
}

export const AdaptivePathwayCard = () => {
  const {
    session,
    setSession,
    recsData,
    setRecsData,
    planData,
    setPlanData,
    studyCompletedTopics,
    markStudyCompleted,
    lastNextReviewAt,
    setLastNextReviewAt,
    clearSession,
  } = useAdaptiveSession();

  const [goal, setGoal] = useState<
    'foundation-building' | 'exam-preparation' | 'balanced-revision' | 'gap-remediation'
  >('foundation-building');
  const [dailyMinutes, setDailyMinutes] = useState<number>(60);
  const [specialty, setSpecialty] = useState<string>('Cardiology');

  const [isBusy, setIsBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showStudyActivity, setShowStudyActivity] = useState(false);

  const [activeAttempt, setActiveAttempt] = useState<CreatedServerAttemptResponse | null>(null);
  const [selectedOptionId, setSelectedOptionId] = useState<string>('');
  const [lastPracticeResult, setLastPracticeResult] =
    useState<AssessmentAttemptResultsResponse | null>(null);
  const [reviewQuality, setReviewQuality] = useState<number>(4);

  const abortRef = useRef<AbortController | null>(null);
  const reqIdRef = useRef(0);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const beginRequest = () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const reqId = reqIdRef.current + 1;
    reqIdRef.current = reqId;
    setIsBusy(true);
    setErrorMsg(null);
    return {controller, reqId};
  };

  const finishRequest = (reqId: number) => {
    if (reqIdRef.current === reqId) {
      abortRef.current = null;
      setIsBusy(false);
    }
  };

  const handleRequestError = (err: unknown, reqId: number, fallback: string) => {
    if (reqIdRef.current !== reqId) return;
    if (err instanceof DOMException && err.name === 'AbortError') return;
    if (err instanceof LabApiError) {
      setErrorMsg(`${err.structured.code}: ${err.structured.message}`);
    } else {
      setErrorMsg(err instanceof Error ? err.message : fallback);
    }
  };

  const handleCancel = () => {
    reqIdRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    setIsBusy(false);
  };

  const handleStartPathway = async () => {
    const {controller, reqId} = beginRequest();
    try {
      const created = await createAdaptiveLearnerApi(
        {
          displayLabel: 'Medical Learner',
          trainingStage: 'pre-clinical',
          targetSpecialties: [specialty],
          preferences: {
            dailyAvailableMinutes: dailyMinutes,
            preferredGoal: goal,
          },
          initialTopics: [
            {topicId: 'cardiac-anatomy', specialty: 'Cardiology'},
            {topicId: 'hf-management', specialty: 'Cardiology'},
          ],
        },
        controller.signal,
      );
      if (reqIdRef.current !== reqId) return;

      const todayIso = new Date().toISOString().slice(0, 10);
      const [recs, plan] = await Promise.all([
        fetchAdaptiveRecommendationsApi(
          created.learnerId,
          created.learnerAccessToken,
          controller.signal,
        ),
        generateAdaptiveStudyPlanApi(
          created.learnerId,
          created.learnerAccessToken,
          todayIso,
          controller.signal,
        ),
      ]);
      if (reqIdRef.current !== reqId) return;

      setSession(created);
      setRecsData(recs);
      setPlanData(plan);
    } catch (err) {
      handleRequestError(err, reqId, 'Unable to start adaptive pathway.');
    } finally {
      finishRequest(reqId);
    }
  };

  const handleCompleteStudyActivity = async (topicId: string, recId?: string) => {
    if (!session) return;
    const {controller, reqId} = beginRequest();
    try {
      const updated = await recordStudyCompletionApi(
        session.learnerId,
        session.learnerAccessToken,
        {
          eventType: 'study-session-completed',
          topicId,
          specialty,
          recommendationId: recId,
        },
        controller.signal,
      );
      if (reqIdRef.current !== reqId) return;

      setSession({...session, state: updated.state, snapshot: updated.snapshot});
      markStudyCompleted(topicId);
      setShowStudyActivity(false);
    } catch (err) {
      handleRequestError(err, reqId, 'Unable to record study completion.');
    } finally {
      finishRequest(reqId);
    }
  };

  const handleStartPracticeCheck = async (topicId: string) => {
    if (!session) return;
    const {controller, reqId} = beginRequest();
    try {
      const practiceItem = buildSyntheticPracticeMcq(topicId);
      const createdAttempt = await createPracticeAttemptApi(
        {
          title: `Practice Check: ${topicId}`,
          items: [practiceItem],
        },
        controller.signal,
      );
      if (reqIdRef.current !== reqId) return;
      setActiveAttempt(createdAttempt);
      setSelectedOptionId('');
      setLastPracticeResult(null);
    } catch (err) {
      handleRequestError(err, reqId, 'Unable to start practice check.');
    } finally {
      finishRequest(reqId);
    }
  };

  const handleSubmitPracticeCheck = async () => {
    if (!session || !activeAttempt || !selectedOptionId) return;
    const item = activeAttempt.snapshot.items[0];
    if (!item) return;

    const {controller, reqId} = beginRequest();
    try {
      const submittedResults = await submitAssessmentAttemptApi(
        activeAttempt.attemptId,
        activeAttempt.learnerAccessToken,
        [
          {
            id: `resp-${activeAttempt.attemptId}`,
            itemType: 'mcq',
            itemId: item.id,
            selectedOptionId,
          },
        ],
        controller.signal,
      );
      if (reqIdRef.current !== reqId) return;

      const updated = await ingestAdaptiveAssessmentEvidenceApi(
        session.learnerId,
        session.learnerAccessToken,
        activeAttempt.attemptId,
        activeAttempt.learnerAccessToken,
        controller.signal,
      );
      if (reqIdRef.current !== reqId) return;

      const refreshedRecs = await fetchAdaptiveRecommendationsApi(
        session.learnerId,
        session.learnerAccessToken,
        controller.signal,
      );
      if (reqIdRef.current !== reqId) return;

      setSession({...session, state: updated.state, snapshot: updated.snapshot});
      setRecsData(refreshedRecs);
      setLastPracticeResult(submittedResults);
      setActiveAttempt(null);
      setSelectedOptionId('');
    } catch (err) {
      handleRequestError(err, reqId, 'Unable to submit practice check and update mastery.');
    } finally {
      finishRequest(reqId);
    }
  };

  const handleRecordSelfReview = async (topicId: string) => {
    if (!session) return;
    const {controller, reqId} = beginRequest();
    try {
      const nowIso = new Date().toISOString();
      const cardId = `card-demo-${topicId}`;
      const res = await recordSelfReportedReviewApi(
        session.learnerId,
        session.learnerAccessToken,
        {
          card: {
            id: cardId,
            schemaVersion: '1.0.0',
            topicId,
            specialty,
            promptSummary: `Recall foundational structures for ${topicId} (synthetic demo card).`,
            sourceDocumentIds: [],
            evidenceReferences: [],
            estimatedMinutes: 5,
            createdAt: nowIso,
            medicallyReviewed: false,
            clinicallyValidated: false,
          },
          event: {
            eventId: `rev-${Date.now()}`,
            cardId,
            quality: reviewQuality,
            outcomeOrigin: 'self-reported-recall',
            reviewedAt: nowIso,
          },
        },
        controller.signal,
      );
      if (reqIdRef.current !== reqId) return;

      const refreshedRecs = await fetchAdaptiveRecommendationsApi(
        session.learnerId,
        session.learnerAccessToken,
        controller.signal,
      );
      if (reqIdRef.current !== reqId) return;

      setSession({...session, state: res.state});
      setRecsData(refreshedRecs);
      const nextDue = res.state.reviewStates[cardId]?.nextReviewAt ?? null;
      setLastNextReviewAt(nextDue);
    } catch (err) {
      handleRequestError(err, reqId, 'Unable to record spaced-repetition review.');
    } finally {
      finishRequest(reqId);
    }
  };

  const handleReset = async () => {
    if (!session) return;
    const current = session;
    setActiveAttempt(null);
    setLastPracticeResult(null);
    setShowStudyActivity(false);
    clearSession();
    setErrorMsg(null);
    try {
      await deleteAdaptiveLearnerApi(current.learnerId, current.learnerAccessToken);
    } catch {
      // Best-effort cleanup of ephemeral session-scoped state
    }
  };

  const nextRec = recsData?.recommendations[0];
  const activeTopicId = nextRec?.targetId ?? 'cardiac-anatomy';
  const activeTopicState = session?.state.topicStates[activeTopicId];
  const hasCompletedStudy = studyCompletedTopics.includes(activeTopicId);
  const studyGuide =
    SYNTHETIC_DEMO_STUDY_GUIDE[activeTopicId] ?? SYNTHETIC_DEMO_STUDY_GUIDE['cardiac-anatomy']!;

  return (
    <section
      data-testid="adaptive-pathway-card"
      className="bg-surface border border-primary/25 rounded-3xl p-6 space-y-4"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <Compass size={18} className="text-primary" />
          <div>
            <h2 className="text-sm font-bold text-white uppercase tracking-wider">
              Adaptive Learning Pathway
            </h2>
            <p className="text-[11px] text-on-surface-variant">
              Synthetic demonstration curriculum • Educational prototype (not clinical competency)
            </p>
          </div>
        </div>
        {session && (
          <button
            type="button"
            onClick={() => void handleReset()}
            className="text-[11px] text-on-surface-variant hover:text-white flex items-center gap-1"
          >
            <RefreshCw size={12} /> Reset
          </button>
        )}
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-2xl bg-red-500/15 border border-red-400/30 p-3 text-xs text-red-200 flex items-start gap-2"
        >
          <AlertCircle size={15} className="shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {!session ? (
        <div className="space-y-3" data-testid="adaptive-onboarding-form">
          <p className="text-xs text-on-surface-variant leading-relaxed">
            New to a topic? Configure your goal and daily study time to generate a{' '}
            <strong className="text-white">foundation-first starting pathway</strong> with clear
            explanations and realistic time blocks.
          </p>

          <div className="grid grid-cols-1 gap-3">
            <label className="flex flex-col gap-1 text-xs text-on-surface-variant">
              <span>Learning Goal</span>
              <select
                aria-label="Adaptive learning goal"
                value={goal}
                onChange={(e) =>
                  setGoal(
                    e.target.value as
                      | 'foundation-building'
                      | 'exam-preparation'
                      | 'balanced-revision'
                      | 'gap-remediation',
                  )
                }
                className="rounded-xl bg-surface-container-high border border-white/10 px-3 py-2 text-xs text-white"
              >
                <option value="foundation-building">Foundation Building (Start from basics)</option>
                <option value="exam-preparation">Exam Preparation</option>
                <option value="balanced-revision">Balanced Revision</option>
                <option value="gap-remediation">Gap Remediation</option>
              </select>
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1 text-xs text-on-surface-variant">
                <span>Daily Study Time (min)</span>
                <input
                  type="number"
                  aria-label="Daily study minutes"
                  min={15}
                  max={480}
                  value={dailyMinutes}
                  onChange={(e) => setDailyMinutes(Number(e.target.value) || 60)}
                  className="rounded-xl bg-surface-container-high border border-white/10 px-3 py-2 text-xs text-white"
                />
              </label>

              <label className="flex flex-col gap-1 text-xs text-on-surface-variant">
                <span>Focus Specialty</span>
                <input
                  type="text"
                  aria-label="Focus specialty"
                  value={specialty}
                  onChange={(e) => setSpecialty(e.target.value)}
                  className="rounded-xl bg-surface-container-high border border-white/10 px-3 py-2 text-xs text-white"
                />
              </label>
            </div>
          </div>

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void handleStartPathway()}
              className="flex-1 bg-primary hover:bg-primary/90 disabled:opacity-50 text-on-primary font-bold py-2.5 px-4 rounded-2xl text-xs transition-colors"
            >
              {isBusy ? 'Building Pathway...' : 'Start Adaptive Pathway'}
            </button>
            {isBusy && (
              <button
                type="button"
                onClick={handleCancel}
                className="px-3 py-2.5 rounded-2xl bg-surface-container-high text-xs text-on-surface-variant hover:text-white flex items-center gap-1"
              >
                <X size={14} /> Cancel
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4" data-testid="adaptive-pathway-active">
          {/* Recommended Next Action */}
          {nextRec && (
            <div className="rounded-2xl bg-primary/10 border border-primary/25 p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-primary flex items-center gap-1">
                  <BookOpen size={12} /> Recommended Next Action
                </span>
                <span className="text-[11px] font-semibold text-white flex items-center gap-1">
                  <Clock size={12} /> {nextRec.estimatedDurationMinutes ?? 25} min
                </span>
              </div>
              <p className="text-sm font-bold text-white">{nextRec.title}</p>
              <p className="text-xs text-on-surface-variant">{nextRec.explanation.reasons[0]}</p>
              <p className="text-[11px] text-on-surface-variant">
                <strong className="text-white">Evidence basis:</strong>{' '}
                {nextRec.explanation.evidenceBasis}
              </p>
              <p className="text-[11px] text-on-surface-variant">
                <strong className="text-white">Uncertainty:</strong>{' '}
                {nextRec.explanation.uncertaintyNote}
              </p>

              {/* Step 4 & 5: Open available educational activity + record passive study completion */}
              <div className="pt-2 flex flex-wrap gap-2">
                {!showStudyActivity && !hasCompletedStudy && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => setShowStudyActivity(true)}
                    className="bg-primary text-on-primary font-bold py-2 px-3 rounded-xl text-xs"
                  >
                    Open Study Activity
                  </button>
                )}
                {hasCompletedStudy && !activeAttempt && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleStartPracticeCheck(activeTopicId)}
                    className="bg-primary text-on-primary font-bold py-2 px-3 rounded-xl text-xs flex items-center gap-1.5"
                  >
                    <ClipboardCheck size={14} /> Start Practice Check
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Synthetic Study Activity Drawer */}
          {showStudyActivity && (
            <div
              data-testid="adaptive-study-activity"
              className="rounded-2xl bg-surface-container-high border border-white/10 p-4 space-y-2"
            >
              <p className="text-xs font-bold text-white">{studyGuide.title}</p>
              <p className="text-xs text-on-surface-variant">{studyGuide.summary}</p>
              <ul className="list-disc pl-4 space-y-1 text-[11px] text-on-surface-variant">
                {studyGuide.keyPoints.map((pt, idx) => (
                  <li key={idx}>{pt}</li>
                ))}
              </ul>
              <p className="text-[10px] text-on-surface-variant italic">
                Completing passive study records topic introduction without increasing mastery.
              </p>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleCompleteStudyActivity(activeTopicId, nextRec?.id)}
                className="bg-primary text-on-primary font-bold py-2 px-3 rounded-xl text-xs flex items-center gap-1.5"
              >
                <CheckCircle2 size={14} /> Mark Study Completed
              </button>
            </div>
          )}

          {/* Step 6-9: Eligible Practice Assessment Check */}
          {activeAttempt && activeAttempt.snapshot.items[0]?.itemType === 'mcq' && (
            <div
              data-testid="adaptive-practice-check"
              className="rounded-2xl bg-surface-container-high border border-primary/30 p-4 space-y-3"
            >
              <p className="text-[10px] font-bold uppercase tracking-wider text-primary">
                Practice Check (Server-Graded Evidence)
              </p>
              <p className="text-xs font-semibold text-white">
                {activeAttempt.snapshot.items[0].stem}
              </p>
              <div className="space-y-1.5">
                {activeAttempt.snapshot.items[0].options.map((opt) => (
                  <label
                    key={opt.id}
                    className="flex items-center gap-2 text-xs text-on-surface-variant cursor-pointer"
                  >
                    <input
                      type="radio"
                      name="adaptive-practice-option"
                      value={opt.id}
                      checked={selectedOptionId === opt.id}
                      onChange={() => setSelectedOptionId(opt.id)}
                    />
                    <span>
                      {opt.label}. {opt.text}
                    </span>
                  </label>
                ))}
              </div>
              <button
                type="button"
                disabled={isBusy || !selectedOptionId}
                onClick={() => void handleSubmitPracticeCheck()}
                className="bg-primary disabled:opacity-50 text-on-primary font-bold py-2 px-3 rounded-xl text-xs"
              >
                Submit & Update Mastery
              </button>
            </div>
          )}

          {/* Preserved Inline Practice Check Feedback */}
          {lastPracticeResult && !activeAttempt && (
            <div
              data-testid="adaptive-practice-feedback"
              className="rounded-2xl bg-surface-container-high border border-emerald-500/30 p-4 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                  Practice Check Results &amp; Feedback
                </p>
                <button
                  type="button"
                  onClick={() => setLastPracticeResult(null)}
                  className="text-[11px] text-on-surface-variant hover:text-white"
                  aria-label="Dismiss practice check feedback"
                >
                  Dismiss
                </button>
              </div>
              <p className="text-xs font-semibold text-white">
                Score: {lastPracticeResult.score.marksAwarded ?? 0}/
                {lastPracticeResult.score.totalMarksAvailable} marks
                {lastPracticeResult.score.finalScorePercent !== null
                  ? ` (${Math.round(lastPracticeResult.score.finalScorePercent)}%)`
                  : ''}
              </p>
              {lastPracticeResult.releasedExplanations[0]?.correctExplanation && (
                <p className="text-xs text-on-surface-variant">
                  <span className="font-semibold text-white">Explanation: </span>
                  {lastPracticeResult.releasedExplanations[0].correctExplanation}
                </p>
              )}
              {lastPracticeResult.feedback.factualResults.itemFeedback[0]?.evidenceExcerpts &&
              lastPracticeResult.feedback.factualResults.itemFeedback[0].evidenceExcerpts.length >
                0 ? (
                <p className="text-[11px] text-emerald-200">
                  Source Excerpt:{' '}
                  {
                    lastPracticeResult.feedback.factualResults.itemFeedback[0].evidenceExcerpts[0]
                      .excerpt
                  }
                </p>
              ) : (
                <p className="text-[11px] text-amber-200">
                  Evidence Status: Synthetic demo check (no external source excerpt attached).
                </p>
              )}
              <p className="text-[10px] text-on-surface-variant italic">
                Provisional educational demo — medicallyReviewed: false, clinicallyValidated: false.
                Review the updated recommendation above for your next learning step.
              </p>
            </div>
          )}

          {/* Mastery & Progress Summary */}
          <div
            data-testid="adaptive-mastery-summary"
            className="rounded-2xl bg-surface-container-lowest border border-white/10 p-3 space-y-1"
          >
            <p className="text-[10px] font-bold uppercase tracking-wider text-on-surface-variant">
              Topic Estimate ({activeTopicId})
            </p>
            <p className="text-xs text-white">
              {activeTopicState?.estimatedMastery !== null &&
              activeTopicState?.estimatedMastery !== undefined
                ? `Estimated mastery: ${Math.round(activeTopicState.estimatedMastery * 100)}% (±${Math.round(activeTopicState.uncertainty * 100)}%, ${activeTopicState.evidenceSufficiency})`
                : `Mastery: Unknown (not 0%) • Status: ${activeTopicState?.status ?? 'unknown'}`}
            </p>
            {session.snapshot.pendingManualEvaluationsCount > 0 && (
              <p className="text-[11px] text-amber-300">
                Pending manual evaluations: {session.snapshot.pendingManualEvaluationsCount}{' '}
                (excluded from mastery)
              </p>
            )}
          </div>

          {/* Step 11 & 12: Self-Reported Spaced-Repetition Review */}
          <div
            data-testid="adaptive-review-box"
            className="rounded-2xl bg-surface-container-lowest border border-white/10 p-3 space-y-2"
          >
            <p className="text-[10px] font-bold uppercase tracking-wider text-on-surface-variant">
              Self-Reported Spaced-Repetition Check
            </p>
            <div className="flex items-center gap-2">
              <select
                aria-label="Self-reported recall quality"
                value={reviewQuality}
                onChange={(e) => setReviewQuality(Number(e.target.value))}
                className="rounded-xl bg-surface-container-high border border-white/10 px-2.5 py-1.5 text-xs text-white"
              >
                <option value={5}>5 — Clear recall</option>
                <option value={4}>4 — Good recall</option>
                <option value={3}>3 — Recalled with effort</option>
                <option value={1}>1 — Need re-study</option>
              </select>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleRecordSelfReview(activeTopicId)}
                className="bg-surface-container-high hover:bg-white/10 border border-white/15 text-white font-semibold py-1.5 px-3 rounded-xl text-xs"
              >
                Complete Review
              </button>
            </div>
            {lastNextReviewAt && (
              <p className="text-[11px] text-primary" data-testid="adaptive-next-review-date">
                Next scheduled review: {lastNextReviewAt.slice(0, 10)} (self-reported SM-2 estimate)
              </p>
            )}
          </div>

          {/* Study Plan Snapshot */}
          {planData && (
            <div className="rounded-2xl bg-surface-container-lowest border border-white/10 p-3 space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-bold text-white flex items-center gap-1">
                  <Calendar size={12} className="text-primary" /> Today&apos;s Realistic Plan
                </span>
                <span className="text-on-surface-variant">
                  {planData.plan.scheduledStudyMinutes} / {planData.plan.availableStudyMinutes} min
                </span>
              </div>
              {planData.plan.sessions.slice(0, 3).map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between text-[11px] text-on-surface-variant"
                >
                  <span className="truncate pr-2 text-white">{s.title}</span>
                  <span className="shrink-0 font-mono">
                    {s.startTime}–{s.endTime}
                  </span>
                </div>
              ))}
            </div>
          )}

          <p className="text-[10px] text-on-surface-variant flex items-center gap-1.5">
            <ShieldCheck size={12} className="text-primary shrink-0" />
            Session-scoped learner state • Offline deterministic rules • Clinically Validated: No
          </p>
        </div>
      )}
    </section>
  );
};
