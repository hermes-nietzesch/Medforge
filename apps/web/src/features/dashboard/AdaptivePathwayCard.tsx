/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {useEffect, useRef, useState} from 'react';
import {AlertCircle, BookOpen, Calendar, Clock, Compass, RefreshCw, ShieldCheck, X} from 'lucide-react';
import {
  AdaptiveRecommendationsResponse,
  AdaptiveStudyPlanResponse,
  createAdaptiveLearnerApi,
  CreatedLearnerSessionResponse,
  deleteAdaptiveLearnerApi,
  fetchAdaptiveRecommendationsApi,
  generateAdaptiveStudyPlanApi,
} from './adaptiveClient';
import {LabApiError} from '../lab/labClient';

export const AdaptivePathwayCard = () => {
  const [goal, setGoal] = useState<
    'foundation-building' | 'exam-preparation' | 'balanced-revision' | 'gap-remediation'
  >('foundation-building');
  const [dailyMinutes, setDailyMinutes] = useState<number>(60);
  const [specialty, setSpecialty] = useState<string>('Cardiology');

  const [session, setSession] = useState<CreatedLearnerSessionResponse | null>(null);
  const [recsData, setRecsData] = useState<AdaptiveRecommendationsResponse | null>(null);
  const [planData, setPlanData] = useState<AdaptiveStudyPlanResponse | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const reqIdRef = useRef(0);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const handleCancel = () => {
    reqIdRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    setIsBusy(false);
  };

  const handleStartPathway = async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const reqId = reqIdRef.current + 1;
    reqIdRef.current = reqId;
    setIsBusy(true);
    setErrorMsg(null);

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
      if (reqIdRef.current !== reqId) return;
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if (err instanceof LabApiError) {
        setErrorMsg(`${err.structured.code}: ${err.structured.message}`);
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to start adaptive pathway.');
      }
    } finally {
      if (reqIdRef.current === reqId) {
        abortRef.current = null;
        setIsBusy(false);
      }
    }
  };

  const handleReset = async () => {
    if (!session) return;
    const current = session;
    setSession(null);
    setRecsData(null);
    setPlanData(null);
    setErrorMsg(null);
    try {
      await deleteAdaptiveLearnerApi(current.learnerId, current.learnerAccessToken);
    } catch {
      // Best-effort cleanup of ephemeral local session
    }
  };

  const nextRec = recsData?.recommendations[0];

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
              Deterministic offline planner • Educational prototype (not clinical competency)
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
          {/* 1. What should I study next? & 2. Why should I study it? */}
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
              <p className="text-[11px] text-amber-200/90">
                <strong className="text-amber-200">Uncertainty:</strong>{' '}
                {nextRec.explanation.uncertaintyNote}
              </p>
            </div>
          )}

          {/* 3. What have I completed? & 4. What needs revision? */}
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-2xl bg-surface-container-lowest border border-white/5 p-3">
              <p className="text-[10px] text-on-surface-variant uppercase">Assessed</p>
              <p className="text-lg font-black text-white">
                {session.snapshot.assessedTopicsCount}/{session.snapshot.totalTrackedTopics}
              </p>
            </div>
            <div className="rounded-2xl bg-surface-container-lowest border border-white/5 p-3">
              <p className="text-[10px] text-on-surface-variant uppercase">Due Reviews</p>
              <p className="text-lg font-black text-primary">
                {recsData?.reviewSchedule.dueCardIds.length ?? 0}
              </p>
            </div>
            <div className="rounded-2xl bg-surface-container-lowest border border-white/5 p-3">
              <p className="text-[10px] text-on-surface-variant uppercase">Pending Grade</p>
              <p className="text-lg font-black text-amber-300">
                {session.snapshot.pendingManualEvaluationsCount}
              </p>
            </div>
          </div>

          {/* 5. How much time will it take? (Personalized Study Schedule) */}
          {planData && (
            <div className="rounded-2xl bg-surface-container-lowest border border-white/5 p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-white flex items-center gap-1">
                  <Calendar size={12} className="text-primary" /> Feasible Study Plan
                </span>
                <span className="text-[11px] text-on-surface-variant">
                  {planData.plan.scheduledStudyMinutes} / {planData.plan.availableStudyMinutes} min
                </span>
              </div>
              <div className="space-y-1.5">
                {planData.plan.sessions.slice(0, 4).map((sess) => (
                  <div
                    key={sess.id}
                    className="flex items-center justify-between text-xs bg-black/30 rounded-xl px-3 py-2"
                  >
                    <span className="text-white font-medium truncate pr-2">{sess.title}</span>
                    <span className="text-[11px] text-on-surface-variant shrink-0">
                      {sess.startTime}–{sess.endTime} ({sess.durationMinutes}m)
                    </span>
                  </div>
                ))}
              </div>
              {planData.plan.unscheduledTasks.length > 0 && (
                <p className="text-[11px] text-amber-200/80">
                  {planData.plan.unscheduledTasks.length} additional task(s) deferred to respect
                  your daily study cap.
                </p>
              )}
            </div>
          )}

          <p className="text-[10px] text-on-surface-variant flex items-center gap-1">
            <ShieldCheck size={12} className="text-primary shrink-0" />
            Clinically Validated: No • Server-isolated learner token active
          </p>
        </div>
      )}
    </section>
  );
};
