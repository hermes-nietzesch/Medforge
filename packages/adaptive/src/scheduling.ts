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

/**
 * Generates a feasible, non-overlapping personalized AdaptiveStudyPlan extending
 * `@medforge/core`'s `calculateAvailableStudyBlocks` time engine.
 * - Respects `dailyAvailableMinutes`, clinical posting windows, `maxSessionMinutes`,
 *   `minBreakMinutes`, and manually `lockedSessions`.
 * - Prioritizes overdue spaced-repetition reviews and prerequisite topological order.
 * - Explicitly reports `unscheduledTasks` and `tradeOffExplanations` whenever capacity
 *   is insufficient rather than silently overloading the learner's day.
 */
export function generateAdaptiveStudyPlan(
  state: LearnerKnowledgeState,
  options: GenerateAdaptiveStudyPlanOptions,
): AdaptiveStudyPlan {
  const nowDate = (options.now ?? (() => new Date()))();
  const prefs = state.profile.preferences;
  const recommendations =
    options.recommendations ??
    generateLearningRecommendations(state, {graph: options.graph, now: () => nowDate});

  // Determine available time windows using @medforge/core calculateAvailableStudyBlocks
  let rawWindows: TimeInterval[];
  if (prefs.preferredStudyWindows.length > 0) {
    rawWindows = prefs.preferredStudyWindows.map((w) => ({
      start: parseTimeToMinutes(w.startTime),
      end: parseTimeToMinutes(w.endTime),
    }));
    if (prefs.clinicalPostingStart && prefs.clinicalPostingEnd) {
      rawWindows = subtractIntervals(rawWindows, [
        {
          start: parseTimeToMinutes(prefs.clinicalPostingStart),
          end: parseTimeToMinutes(prefs.clinicalPostingEnd),
        },
      ]);
    }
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

  // Preserve manually locked sessions & subtract their intervals so nothing overlaps
  const locked = (options.lockedSessions ?? []).map((s) => ({...s, locked: true}));
  const lockedIntervals: TimeInterval[] = locked.map((s) => ({
    start: parseTimeToMinutes(s.startTime),
    end: parseTimeToMinutes(s.endTime),
  }));
  const freeWindows = subtractIntervals(rawWindows, lockedIntervals);

  const lockedStudyMinutes = locked
    .filter((s) => s.sessionType !== 'break')
    .reduce((acc, s) => acc + s.durationMinutes, 0);

  const maxStudyBudget = Math.max(0, prefs.dailyAvailableMinutes);
  let remainingStudyBudget = Math.max(0, maxStudyBudget - lockedStudyMinutes);

  // Order tasks: overdue reviews first, then prerequisite topological order, then priority desc
  const topoRank = new Map<string, number>();
  if (options.graph) {
    const sortedNodes = topologicalSortLearningGraph(options.graph);
    sortedNodes.forEach((n, idx) => {
      if (n.topicId) topoRank.set(n.topicId, idx);
    });
  }

  const orderedRecs = [...recommendations]
    .filter(
      (r) =>
        r.actionType !== 'wait-for-manual-evaluation' &&
        r.actionType !== 'request-additional-sources',
    )
    .sort((a, b) => {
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

  const sessions: AdaptiveStudySession[] = [...locked];
  const unscheduledTasks: AdaptiveStudyPlan['unscheduledTasks'] = [];
  const tradeOffExplanations: string[] = [];

  let windowIdx = 0;
  let cursor = freeWindows[0]?.start ?? 0;
  let scheduledStudyMinutes = lockedStudyMinutes;
  let scheduledBreakMinutes = 0;
  let seqNum = 1;

  for (const rec of orderedRecs) {
    const desiredMinutes = Math.min(
      prefs.maxSessionMinutes,
      Math.max(15, rec.estimatedDurationMinutes ?? 25),
    );

    if (remainingStudyBudget < 15) {
      unscheduledTasks.push({
        recommendationId: rec.id,
        targetId: rec.targetId,
        title: rec.title,
        estimatedDurationMinutes: desiredMinutes,
        reason: `Daily available study budget (${maxStudyBudget} min) reached; rest and sleep windows preserved.`,
      });
      continue;
    }

    const allocatedMinutes = Math.min(desiredMinutes, remainingStudyBudget);

    // Find next free window that fits allocatedMinutes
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

        // Insert mandatory rest break if another session can still follow in this window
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
        estimatedDurationMinutes: desiredMinutes,
        reason: 'Insufficient contiguous free window outside clinical postings and locked sessions.',
      });
    }
  }

  sessions.sort((a, b) => parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime));

  if (unscheduledTasks.length > 0) {
    tradeOffExplanations.push(
      `${unscheduledTasks.length} recommended task(s) were left unscheduled to respect your ${maxStudyBudget}-minute daily study budget and rest breaks.`,
    );
  }
  if (orderedRecs.some((r) => r.actionType === 'review-existing-topic')) {
    tradeOffExplanations.push(
      'Due spaced-repetition reviews were scheduled ahead of new foundational material.',
    );
  }
  if (locked.length > 0) {
    tradeOffExplanations.push(
      `Preserved ${locked.length} manually locked session(s) without overlapping newly generated blocks.`,
    );
  }

  return AdaptiveStudyPlanSchema.parse({
    id: `plan-${state.learnerId}-${options.planDate}`,
    learnerId: state.learnerId,
    planDate: options.planDate,
    availableStudyMinutes: maxStudyBudget,
    scheduledStudyMinutes,
    scheduledBreakMinutes,
    sessions,
    unscheduledTasks,
    tradeOffExplanations,
    algorithmVersion: ADAPTIVE_ALGORITHM_VERSION,
    generatedAt: nowDate.toISOString(),
    clinicallyValidated: false,
    disclaimer: ADAPTIVE_EDUCATIONAL_DISCLAIMER,
  });
}
