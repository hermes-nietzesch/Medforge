/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  calculateAvailableStudyTime,
  formatMinutesToTime,
  parseTimeToMinutes,
} from '@medforge/core';
import {
  ADAPTIVE_ALGORITHM_VERSION,
  ADAPTIVE_EDUCATIONAL_DISCLAIMER,
  AdaptiveStudyPlan,
  AdaptiveStudyPlanSchema,
  AdaptiveStudySession,
  AdaptiveStudySessionSchema,
  LearnerKnowledgeState,
  LearningGraph,
  LearningRecommendation,
} from '@medforge/schemas';
import {topologicalSortLearningGraph} from './learningGraph.js';
import {generateLearningRecommendations} from './recommendations.js';

export interface GenerateAdaptiveStudyPlanOptions {
  planDate: string;
  recommendations?: readonly LearningRecommendation[];
  graph?: LearningGraph;
  lockedSessions?: readonly AdaptiveStudySession[];
  now?: () => Date;
}

export interface StudyPlanValidationConstraints {
  maxSessionMinutes?: number;
  minBreakMinutes?: number;
  permittedWindows?: ReadonlyArray<{start: number; end: number}>;
}

function mapActionToSessionType(
  actionType: LearningRecommendation['actionType'],
): AdaptiveStudySession['sessionType'] {
  switch (actionType) {
    case 'introduce-foundational-material':
    case 'study-missing-prerequisite':
    case 'complete-source-material':
      return 'foundational-learning';
    case 'review-existing-topic':
      return 'spaced-repetition';
    case 'attempt-mcq-set':
    case 'complete-seq':
    case 'practice-osce-checklist':
    case 'reassess-weak-topic':
      return 'targeted-assessment';
    default:
      return 'review';
  }
}

interface TimeInterval {
  start: number;
  end: number;
}

function mergeOverlappingIntervals(intervals: readonly TimeInterval[]): {
  merged: TimeInterval[];
  hadOverlap: boolean;
} {
  if (intervals.length === 0) return {merged: [], hadOverlap: false};
  const sorted = [...intervals].sort((a, b) =>
    a.start === b.start ? a.end - b.end : a.start - b.start,
  );
  const merged: TimeInterval[] = [{...sorted[0]!}];
  let hadOverlap = false;

  for (let i = 1; i < sorted.length; i += 1) {
    const curr = sorted[i]!;
    const last = merged[merged.length - 1]!;
    if (curr.start < last.end) {
      hadOverlap = true;
      last.end = Math.max(last.end, curr.end);
    } else if (curr.start === last.end) {
      last.end = Math.max(last.end, curr.end);
    } else {
      merged.push({...curr});
    }
  }
  return {merged, hadOverlap};
}

function subtractIntervals(
  windows: readonly TimeInterval[],
  blocked: readonly TimeInterval[],
): TimeInterval[] {
  let result = windows.map((w) => ({...w}));
  for (const b of blocked) {
    const next: TimeInterval[] = [];
    for (const w of result) {
      if (b.end <= w.start || b.start >= w.end) {
        next.push(w);
      } else {
        if (b.start > w.start) next.push({start: w.start, end: b.start});
        if (b.end < w.end) next.push({start: b.end, end: w.end});
      }
    }
    result = next;
  }
  return result.filter((w) => w.end - w.start >= 5).sort((a, b) => a.start - b.start);
}

function isContainedInWindows(
  interval: TimeInterval,
  windows: readonly TimeInterval[],
): boolean {
  return windows.some((w) => interval.start >= w.start && interval.end <= w.end);
}

/**
 * Independently validates a generated AdaptiveStudyPlan for:
 * - Unique session IDs and exact duration boundaries.
 * - Zero overlapping sessions.
 * - Exact `scheduledStudyMinutes` and `scheduledBreakMinutes` accounting.
 * - When `plan.feasible === true`: study budget ceiling, `maxSessionMinutes`,
 *   `minBreakMinutes` between adjacent study sessions, and containment within
 *   `permittedWindows`. Never allows an invalid locked schedule to be silently
 *   classified as feasible.
 */
export function validateAdaptiveStudyPlan(
  plan: AdaptiveStudyPlan,
  constraints: StudyPlanValidationConstraints = {},
): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];
  const seenIds = new Set<string>();
  const sorted = [...plan.sessions].sort(
    (a, b) => parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime),
  );

  let studySum = 0;
  let breakSum = 0;
  let prevStudySession: {id: string; end: number} | null = null;

  for (let i = 0; i < sorted.length; i += 1) {
    const s = sorted[i]!;
    if (seenIds.has(s.id)) {
      errors.push(`Duplicate session ID "${s.id}" in study plan.`);
    }
    seenIds.add(s.id);

    const start = parseTimeToMinutes(s.startTime);
    const end = parseTimeToMinutes(s.endTime);
    if (end <= start) {
      errors.push(
        `Session "${s.id}" has reversed or zero-length interval (${s.startTime}-${s.endTime}).`,
      );
    }
    if (end - start !== s.durationMinutes) {
      errors.push(
        `Session "${s.id}" durationMinutes (${s.durationMinutes}) does not match interval (${end - start}).`,
      );
    }

    if (s.sessionType === 'break') {
      breakSum += s.durationMinutes;
    } else {
      studySum += s.durationMinutes;
      if (plan.feasible) {
        if (
          constraints.maxSessionMinutes !== undefined &&
          s.durationMinutes > constraints.maxSessionMinutes
        ) {
          errors.push(
            `Plan marked feasible=true but study session "${s.id}" (${s.durationMinutes} min) exceeds maxSessionMinutes (${constraints.maxSessionMinutes} min).`,
          );
        }
        if (
          constraints.permittedWindows &&
          constraints.permittedWindows.length > 0 &&
          !isContainedInWindows({start, end}, constraints.permittedWindows)
        ) {
          errors.push(
            `Plan marked feasible=true but study session "${s.id}" (${s.startTime}-${s.endTime}) lies outside permitted study windows.`,
          );
        }
        if (
          prevStudySession !== null &&
          constraints.minBreakMinutes !== undefined &&
          start - prevStudySession.end < constraints.minBreakMinutes
        ) {
          errors.push(
            `Plan marked feasible=true but gap between "${prevStudySession.id}" and "${s.id}" (${start - prevStudySession.end} min) is below minBreakMinutes (${constraints.minBreakMinutes} min).`,
          );
        }
      }
      prevStudySession = {id: s.id, end};
    }

    if (i > 0) {
      const prev = sorted[i - 1]!;
      const prevEnd = parseTimeToMinutes(prev.endTime);
      if (start < prevEnd) {
        errors.push(`Session "${s.id}" overlaps with previous session "${prev.id}".`);
      }
    }
  }

  if (studySum !== plan.scheduledStudyMinutes) {
    errors.push(
      `scheduledStudyMinutes (${plan.scheduledStudyMinutes}) does not match sum of study sessions (${studySum}).`,
    );
  }
  if (breakSum !== plan.scheduledBreakMinutes) {
    errors.push(
      `scheduledBreakMinutes (${plan.scheduledBreakMinutes}) does not match sum of break sessions (${breakSum}).`,
    );
  }
  if (plan.feasible && plan.scheduledStudyMinutes > plan.availableStudyMinutes) {
    errors.push(
      `Plan marked feasible=true but scheduledStudyMinutes (${plan.scheduledStudyMinutes}) exceeds availableStudyMinutes (${plan.availableStudyMinutes}).`,
    );
  }

  return {valid: errors.length === 0, errors};
}

/**
 * Generates a feasible, non-overlapping personalized AdaptiveStudyPlan extending
 * `@medforge/core`'s `calculateAvailableStudyTime` engine.
 * - Validates preferred study windows (rejecting reversed/invalid intervals, merging overlaps).
 * - Validates clinical posting intervals.
 * - Validates locked sessions structurally (unique IDs, valid duration, zero overlap, zero
 *   conflict with clinical postings) AND checks locked feasibility against permitted study
 *   windows, `maxSessionMinutes`, `minBreakMinutes`, and `dailyAvailableMinutes` — preserving
 *   conflicting locked sessions for learner intervention while marking `feasible: false` with
 *   explicit `feasibilityIssues`.
 * - Explicitly reports blocked, unavailable, and unfinished activities.
 * - Independently validates the final plan before returning.
 */
export function generateAdaptiveStudyPlan(
  state: LearnerKnowledgeState,
  options: GenerateAdaptiveStudyPlanOptions,
): AdaptiveStudyPlan {
  const nowDate = (options.now ?? (() => new Date()))();
  const prefs = state.profile.preferences;
  const tradeOffExplanations: string[] = [];
  const feasibilityIssues: string[] = [];
  const unfinishedTaskPortions: AdaptiveStudyPlan['unfinishedTaskPortions'] = [];

  // 1. Validate clinical posting interval
  if (
    (prefs.clinicalPostingStart && !prefs.clinicalPostingEnd) ||
    (!prefs.clinicalPostingStart && prefs.clinicalPostingEnd)
  ) {
    throw new Error(
      'Both clinicalPostingStart and clinicalPostingEnd must be provided together.',
    );
  }
  let postingInterval: TimeInterval | undefined;
  if (prefs.clinicalPostingStart && prefs.clinicalPostingEnd) {
    const pStart = parseTimeToMinutes(prefs.clinicalPostingStart);
    const pEnd = parseTimeToMinutes(prefs.clinicalPostingEnd);
    if (pEnd <= pStart) {
      throw new Error(
        `Invalid clinical posting interval: end (${prefs.clinicalPostingEnd}) must be after start (${prefs.clinicalPostingStart}).`,
      );
    }
    postingInterval = {start: pStart, end: pEnd};
  }

  // 2. Validate & merge preferred study windows
  let rawWindows: TimeInterval[];
  if (prefs.preferredStudyWindows.length > 0) {
    const parsedPreferred: TimeInterval[] = prefs.preferredStudyWindows.map((w, idx) => {
      const start = parseTimeToMinutes(w.startTime);
      const end = parseTimeToMinutes(w.endTime);
      if (end <= start) {
        throw new Error(
          `Invalid preferred study window #${idx + 1}: endTime (${w.endTime}) must be after startTime (${w.startTime}).`,
        );
      }
      return {start, end};
    });
    const {merged, hadOverlap} = mergeOverlappingIntervals(parsedPreferred);
    if (hadOverlap) {
      tradeOffExplanations.push(
        'Overlapping preferred study windows were merged into non-overlapping intervals to prevent double-scheduling.',
      );
    }
    rawWindows = postingInterval ? subtractIntervals(merged, [postingInterval]) : merged;
  } else {
    const postingStart = prefs.clinicalPostingStart ?? '08:00';
    const postingEnd = prefs.clinicalPostingEnd ?? '15:00';
    const coreAvailability = calculateAvailableStudyTime({
      dayStart: '07:00',
      dayEnd: '21:30',
      commitments: [{label: 'Clinical Posting', startTime: postingStart, endTime: postingEnd}],
      minimumBlockMinutes: 15,
    });
    rawWindows = coreAvailability.availableSlots.map((b) => ({
      start: parseTimeToMinutes(b.startTime),
      end: parseTimeToMinutes(b.endTime),
    }));
  }

  // 3. Validate locked sessions strictly for structural errors (duplicates, reversed, overlap, clinical posting conflict)
  const locked: AdaptiveStudySession[] = [];
  const lockedIds = new Set<string>();
  for (const rawLocked of options.lockedSessions ?? []) {
    const sess = AdaptiveStudySessionSchema.parse({...rawLocked, locked: true});
    if (lockedIds.has(sess.id)) {
      throw new Error(`Duplicate locked session identifier "${sess.id}".`);
    }
    lockedIds.add(sess.id);

    const start = parseTimeToMinutes(sess.startTime);
    const end = parseTimeToMinutes(sess.endTime);
    if (end <= start) {
      throw new Error(
        `Locked session "${sess.id}" has reversed or zero-length interval (${sess.startTime}-${sess.endTime}).`,
      );
    }
    if (end - start !== sess.durationMinutes) {
      throw new Error(
        `Locked session "${sess.id}" durationMinutes (${sess.durationMinutes}) does not match time boundaries (${end - start}).`,
      );
    }
    if (postingInterval && start < postingInterval.end && end > postingInterval.start) {
      throw new Error(
        `Locked session "${sess.id}" (${sess.startTime}-${sess.endTime}) conflicts with clinical posting (${prefs.clinicalPostingStart}-${prefs.clinicalPostingEnd}).`,
      );
    }
    locked.push(sess);
  }

  // Reject overlapping locked sessions
  const sortedLocked = [...locked].sort(
    (a, b) => parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime),
  );
  for (let i = 1; i < sortedLocked.length; i += 1) {
    const prev = sortedLocked[i - 1]!;
    const curr = sortedLocked[i]!;
    if (parseTimeToMinutes(curr.startTime) < parseTimeToMinutes(prev.endTime)) {
      throw new Error(
        `Locked session "${curr.id}" (${curr.startTime}-${curr.endTime}) overlaps with locked session "${prev.id}" (${prev.startTime}-${prev.endTime}).`,
      );
    }
  }

  // 4. Check locked-session feasibility (preserving locked sessions for learner intervention while marking feasible=false)
  let feasible = true;
  const recordFeasibilityIssue = (msg: string) => {
    feasible = false;
    feasibilityIssues.push(msg);
    tradeOffExplanations.push(msg);
  };

  let prevLockedStudy: {id: string; end: number} | null = null;
  for (const s of sortedLocked) {
    if (s.sessionType === 'break') continue;
    const start = parseTimeToMinutes(s.startTime);
    const end = parseTimeToMinutes(s.endTime);

    if (!isContainedInWindows({start, end}, rawWindows)) {
      recordFeasibilityIssue(
        `Locked study session "${s.id}" (${s.startTime}-${s.endTime}) falls outside permitted study windows; adjust your window or locked session.`,
      );
    }
    if (s.durationMinutes > prefs.maxSessionMinutes) {
      recordFeasibilityIssue(
        `Locked study session "${s.id}" (${s.durationMinutes} min) exceeds maxSessionMinutes (${prefs.maxSessionMinutes} min).`,
      );
    }
    if (prevLockedStudy !== null && start - prevLockedStudy.end < prefs.minBreakMinutes) {
      recordFeasibilityIssue(
        `Locked study sessions "${prevLockedStudy.id}" and "${s.id}" have only ${start - prevLockedStudy.end} min rest, below minBreakMinutes (${prefs.minBreakMinutes} min).`,
      );
    }
    prevLockedStudy = {id: s.id, end};
  }

  // Subtract locked intervals (and buffer adjacent to locked study sessions for mandatory breaks)
  const blockedForNewSessions: TimeInterval[] = sortedLocked.map((s) => {
    const start = parseTimeToMinutes(s.startTime);
    const end = parseTimeToMinutes(s.endTime);
    if (s.sessionType === 'break') {
      return {start, end};
    }
    return {
      start: Math.max(0, start - prefs.minBreakMinutes),
      end: Math.min(24 * 60 - 1, end + prefs.minBreakMinutes),
    };
  });
  const freeWindows = subtractIntervals(rawWindows, blockedForNewSessions);

  const lockedStudyMinutes = sortedLocked
    .filter((s) => s.sessionType !== 'break')
    .reduce((acc, s) => acc + s.durationMinutes, 0);
  const lockedBreakMinutes = sortedLocked
    .filter((s) => s.sessionType === 'break')
    .reduce((acc, s) => acc + s.durationMinutes, 0);

  const maxStudyBudget = Math.max(0, prefs.dailyAvailableMinutes);
  let remainingStudyBudget = Math.max(0, maxStudyBudget - lockedStudyMinutes);

  if (lockedStudyMinutes > maxStudyBudget) {
    recordFeasibilityIssue(
      `Locked study sessions (${lockedStudyMinutes} min) exceed the daily available study budget (${maxStudyBudget} min) by ${lockedStudyMinutes - maxStudyBudget} min.`,
    );
  }

  const recommendations =
    options.recommendations ??
    generateLearningRecommendations(state, {graph: options.graph, now: () => nowDate});

  const unscheduledTasks: AdaptiveStudyPlan['unscheduledTasks'] = [];

  // Explicitly report blocked, resource-unavailable, and awaiting-grading activities
  const schedulableRecs: LearningRecommendation[] = [];
  for (const rec of recommendations) {
    if (rec.readinessStatus === 'blocked-by-prerequisite') {
      unscheduledTasks.push({
        recommendationId: rec.id,
        targetId: rec.targetId,
        title: rec.title,
        estimatedDurationMinutes: Math.max(15, rec.estimatedDurationMinutes ?? 25),
        reason: `Blocked by unmet prerequisite(s): ${rec.blockedByPrerequisiteIds.join(', ') || 'foundational prerequisite required'}.`,
      });
    } else if (rec.actionType === 'request-additional-sources') {
      unscheduledTasks.push({
        recommendationId: rec.id,
        targetId: rec.targetId,
        title: rec.title,
        estimatedDurationMinutes: Math.max(15, rec.estimatedDurationMinutes ?? 25),
        reason: 'Educational source materials or assessment items are unavailable for this topic.',
      });
    } else if (rec.actionType === 'wait-for-manual-evaluation') {
      unscheduledTasks.push({
        recommendationId: rec.id,
        targetId: rec.targetId,
        title: rec.title,
        estimatedDurationMinutes: Math.max(15, rec.estimatedDurationMinutes ?? 25),
        reason: 'Awaiting examiner manual evaluation before scheduling follow-up remediation.',
      });
    } else {
      schedulableRecs.push(rec);
    }
  }

  // Order tasks: overdue reviews first, then prerequisite topological order, then priority desc
  const topoRank = new Map<string, number>();
  if (options.graph) {
    const sortedNodes = topologicalSortLearningGraph(options.graph);
    sortedNodes.forEach((n, idx) => {
      if (n.topicId) topoRank.set(n.topicId, idx);
    });
  }

  const orderedRecs = [...schedulableRecs].sort((a, b) => {
    const aReview = a.actionType === 'review-existing-topic' ? 0 : 1;
    const bReview = b.actionType === 'review-existing-topic' ? 0 : 1;
    if (aReview !== bReview) return aReview - bReview;
    const aTopo = topoRank.get(a.targetId);
    const bTopo = topoRank.get(b.targetId);
    if (aTopo !== undefined && bTopo !== undefined && aTopo !== bTopo) {
      return aTopo - bTopo;
    }
    return b.priority === a.priority ? a.id.localeCompare(b.id) : b.priority - a.priority;
  });

  const sessions: AdaptiveStudySession[] = [...sortedLocked];

  let windowIdx = 0;
  let cursor = freeWindows[0]?.start ?? 0;
  let scheduledStudyMinutes = lockedStudyMinutes;
  let scheduledBreakMinutes = lockedBreakMinutes;
  let seqNum = 1;

  for (const rec of orderedRecs) {
    const rawEstimated = Math.max(15, rec.estimatedDurationMinutes ?? 25);
    const desiredMinutes = Math.min(prefs.maxSessionMinutes, rawEstimated);

    if (!feasible || remainingStudyBudget < 15) {
      unscheduledTasks.push({
        recommendationId: rec.id,
        targetId: rec.targetId,
        title: rec.title,
        estimatedDurationMinutes: rawEstimated,
        reason: !feasible
          ? 'Existing locked session conflicts require learner adjustment before scheduling new tasks.'
          : `Daily available study budget (${maxStudyBudget} min) reached; rest and sleep windows preserved.`,
      });
      continue;
    }

    const allocatedMinutes = Math.min(desiredMinutes, remainingStudyBudget);

    let placed = false;
    while (windowIdx < freeWindows.length) {
      const win = freeWindows[windowIdx]!;
      if (cursor < win.start) cursor = win.start;
      if (cursor + allocatedMinutes <= win.end) {
        const startTime = formatMinutesToTime(cursor);
        const endTime = formatMinutesToTime(cursor + allocatedMinutes);
        sessions.push({
          id: `sess-${options.planDate}-${seqNum++}`,
          recommendationId: rec.id,
          topicId: rec.targetId,
          conceptIds: [],
          title: rec.title,
          sessionType: mapActionToSessionType(rec.actionType),
          startTime,
          endTime,
          durationMinutes: allocatedMinutes,
          locked: false,
          rationale: rec.explanation.summary,
        });
        cursor += allocatedMinutes;
        scheduledStudyMinutes += allocatedMinutes;
        remainingStudyBudget -= allocatedMinutes;
        placed = true;

        if (allocatedMinutes < rawEstimated) {
          unfinishedTaskPortions.push({
            recommendationId: rec.id,
            targetId: rec.targetId,
            title: rec.title,
            scheduledMinutes: allocatedMinutes,
            remainingMinutes: rawEstimated - allocatedMinutes,
            reason:
              allocatedMinutes < desiredMinutes
                ? `Shortened to fit remaining daily budget (${allocatedMinutes}/${rawEstimated} min scheduled).`
                : `Capped by maxSessionMinutes (${prefs.maxSessionMinutes} min); schedule remaining ${rawEstimated - allocatedMinutes} min in a follow-up block.`,
          });
        }

        if (remainingStudyBudget >= 15 && cursor + prefs.minBreakMinutes + 15 <= win.end) {
          const breakStart = formatMinutesToTime(cursor);
          const breakEnd = formatMinutesToTime(cursor + prefs.minBreakMinutes);
          sessions.push({
            id: `break-${options.planDate}-${seqNum++}`,
            topicId: rec.targetId,
            conceptIds: [],
            title: 'Scheduled Rest & Recovery Break',
            sessionType: 'break',
            startTime: breakStart,
            endTime: breakEnd,
            durationMinutes: prefs.minBreakMinutes,
            locked: false,
            rationale: `Mandatory ${prefs.minBreakMinutes}-minute recovery break between study blocks.`,
          });
          cursor += prefs.minBreakMinutes;
          scheduledBreakMinutes += prefs.minBreakMinutes;
        }
        break;
      }
      windowIdx += 1;
      cursor = freeWindows[windowIdx]?.start ?? 0;
    }

    if (!placed) {
      unscheduledTasks.push({
        recommendationId: rec.id,
        targetId: rec.targetId,
        title: rec.title,
        estimatedDurationMinutes: rawEstimated,
        reason:
          'Insufficient contiguous free window outside clinical postings, locked sessions, and required breaks.',
      });
    }
  }

  sessions.sort((a, b) => parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime));

  if (unscheduledTasks.length > 0) {
    tradeOffExplanations.push(
      `${unscheduledTasks.length} recommended task(s) were left unscheduled to respect your ${maxStudyBudget}-minute daily study budget, prerequisites, availability, and rest breaks.`,
    );
  }
  if (unfinishedTaskPortions.length > 0) {
    tradeOffExplanations.push(
      `${unfinishedTaskPortions.length} scheduled task(s) have explicit remaining portions deferred to future sessions.`,
    );
  }
  if (orderedRecs.some((r) => r.actionType === 'review-existing-topic')) {
    tradeOffExplanations.push(
      'Due spaced-repetition reviews were scheduled ahead of new foundational material.',
    );
  }
  if (sortedLocked.length > 0) {
    tradeOffExplanations.push(
      `Preserved ${sortedLocked.length} manually locked session(s) without overlapping newly generated blocks.`,
    );
  }

  const plan = AdaptiveStudyPlanSchema.parse({
    id: `plan-${state.learnerId}-${options.planDate}`,
    learnerId: state.learnerId,
    planDate: options.planDate,
    availableStudyMinutes: maxStudyBudget,
    scheduledStudyMinutes,
    scheduledBreakMinutes,
    sessions,
    unscheduledTasks,
    tradeOffExplanations,
    feasible,
    feasibilityIssues,
    unfinishedTaskPortions,
    algorithmVersion: ADAPTIVE_ALGORITHM_VERSION,
    generatedAt: nowDate.toISOString(),
    clinicallyValidated: false,
    disclaimer: ADAPTIVE_EDUCATIONAL_DISCLAIMER,
  });

  const finalCheck = validateAdaptiveStudyPlan(plan, {
    maxSessionMinutes: prefs.maxSessionMinutes,
    minBreakMinutes: prefs.minBreakMinutes,
    permittedWindows: rawWindows,
  });
  if (!finalCheck.valid) {
    throw new Error(
      `Generated study plan failed independent validation: ${finalCheck.errors.join(' ')}`,
    );
  }

  return plan;
}
