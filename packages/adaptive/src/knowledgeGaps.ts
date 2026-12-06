/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  KnowledgeGap,
  KnowledgeGapSchema,
  LearnerKnowledgeState,
  LearningGraph,
} from '@medforge/schemas';
import {evaluatePrerequisiteReadiness} from './learningGraph.js';
import {round4} from './mastery.js';

export interface DetectKnowledgeGapsOptions {
  graph?: LearningGraph;
  availableResourceTopicIds?: readonly string[];
  now?: () => Date;
}

const GAP_LIMITATION_BASE =
  'Knowledge-gap findings are deterministic educational heuristics derived from observed interactions only and do not diagnose clinical competence.';

/**
 * Deterministic knowledge-gap analysis across all 8 distinct gap categories:
 * - insufficient-evidence
 * - consistently-weak
 * - missing-prerequisite
 * - repeated-misconception (requires >= 2 repeated distractor/concept error observations)
 * - review-overdue
 * - pending-manual-grading
 * - conflicting-observations
 * - unavailable-materials
 */
export function detectKnowledgeGaps(
  state: LearnerKnowledgeState,
  options: DetectKnowledgeGapsOptions = {},
): KnowledgeGap[] {
  const nowMs = (options.now ?? (() => new Date()))().getTime();
  const gaps: KnowledgeGap[] = [];
  const activeEvidence = state.evidenceRecords.filter((e) => !e.supersededByEvidenceId);
  const availableResources = options.availableResourceTopicIds
    ? new Set(options.availableResourceTopicIds)
    : undefined;

  // 1. Topic-level gaps
  for (const topic of Object.values(state.topicStates)) {
    const topicEvidence = activeEvidence.filter((e) => e.topicId === topic.topicId);
    const evIds = topicEvidence.map((e) => e.evidenceId);

    // 1a. Pending manual grading
    if (topic.pendingEvaluationCount > 0) {
      gaps.push(
        KnowledgeGapSchema.parse({
          id: `gap-pending-${topic.topicId}`,
          targetKind: 'topic',
          targetId: topic.topicId,
          specialty: topic.specialty,
          category: 'pending-manual-grading',
          supportingEvidenceIds: evIds,
          evidenceSufficiency: topic.evidenceSufficiency,
          priority: 0.35,
          recommendedNextAction: 'wait-for-manual-evaluation',
          explanation: `${topic.pendingEvaluationCount} open-ended or OSCE submission(s) await examiner rubric grading; pending items are excluded from mastery estimation.`,
          limitations: [GAP_LIMITATION_BASE],
        }),
      );
    }

    // 1b. Insufficient assessment evidence
    if (topic.evidenceSufficiency === 'none' || topic.evidenceSufficiency === 'insufficient') {
      gaps.push(
        KnowledgeGapSchema.parse({
          id: `gap-insuff-${topic.topicId}`,
          targetKind: 'topic',
          targetId: topic.topicId,
          specialty: topic.specialty,
          category: 'insufficient-evidence',
          supportingEvidenceIds: evIds,
          evidenceSufficiency: topic.evidenceSufficiency,
          priority: topic.observationCount === 0 ? 0.55 : 0.5,
          recommendedNextAction:
            topic.observationCount === 0 ? 'introduce-foundational-material' : 'attempt-mcq-set',
          explanation:
            topic.observationCount === 0
              ? `Topic "${topic.topicId}" has no assessment observations yet; mastery remains unknown rather than zero.`
              : `Topic "${topic.topicId}" has only ${topic.observationCount} observation(s) (effective weight ${topic.effectiveObservationWeight}), below the sufficiency threshold (${state.policy.sufficientObservationThreshold}).`,
          limitations: [
            GAP_LIMITATION_BASE,
            'Absence of assessment evidence does not imply lack of learner knowledge.',
          ],
        }),
      );
    }

    // 1c. Consistently weak performance (requires at least emerging/sufficient evidence >= 2 observations)
    if (
      topic.observationCount >= 2 &&
      topic.estimatedMastery !== null &&
      topic.estimatedMastery < 0.5
    ) {
      gaps.push(
        KnowledgeGapSchema.parse({
          id: `gap-weak-${topic.topicId}`,
          targetKind: 'topic',
          targetId: topic.topicId,
          specialty: topic.specialty,
          category: 'consistently-weak',
          supportingEvidenceIds: evIds,
          evidenceSufficiency: topic.evidenceSufficiency,
          priority: round4(Math.min(1, 0.9 - topic.estimatedMastery * 0.5)),
          recommendedNextAction: 'reassess-weak-topic',
          explanation: `Estimated mastery for "${topic.topicId}" is ${Math.round(topic.estimatedMastery * 100)}% across ${topic.observationCount} observation(s) (uncertainty ±${Math.round(topic.uncertainty * 100)}%).`,
          limitations: [GAP_LIMITATION_BASE],
        }),
      );
    }

    // 1d. Conflicting observations (both high >=0.8 and low <=0.2 scores across >=2 observations)
    if (topicEvidence.length >= 2) {
      const hasHigh = topicEvidence.some((e) => e.normalizedScore >= 0.8);
      const hasLow = topicEvidence.some((e) => e.normalizedScore <= 0.2);
      if (hasHigh && hasLow) {
        gaps.push(
          KnowledgeGapSchema.parse({
            id: `gap-conflict-${topic.topicId}`,
            targetKind: 'topic',
            targetId: topic.topicId,
            specialty: topic.specialty,
            category: 'conflicting-observations',
            supportingEvidenceIds: evIds,
            evidenceSufficiency: topic.evidenceSufficiency,
            priority: 0.62,
            recommendedNextAction: 'review-existing-topic',
            explanation: `Topic "${topic.topicId}" shows mixed high and low assessment outcomes across ${topicEvidence.length} observations; targeted concept review is suggested.`,
            limitations: [
              GAP_LIMITATION_BASE,
              'Mixed scores may reflect distinct sub-concepts or item difficulty differences rather than unstable recall.',
            ],
          }),
        );
      }
    }

    // 1e. Repeated misconception (only when >= 2 incorrect MCQ observations select the exact same distractor)
    const distractorCounts = new Map<string, string[]>();
    for (const ev of topicEvidence) {
      if (ev.selectedDistractorId) {
        const list = distractorCounts.get(ev.selectedDistractorId) ?? [];
        list.push(ev.evidenceId);
        distractorCounts.set(ev.selectedDistractorId, list);
      }
    }
    for (const [distractorId, matchingIds] of distractorCounts.entries()) {
      if (matchingIds.length >= 2) {
        gaps.push(
          KnowledgeGapSchema.parse({
            id: `gap-misconception-${topic.topicId}-${distractorId}`,
            targetKind: 'topic',
            targetId: topic.topicId,
            specialty: topic.specialty,
            category: 'repeated-misconception',
            supportingEvidenceIds: matchingIds,
            evidenceSufficiency: topic.evidenceSufficiency,
            priority: 0.82,
            recommendedNextAction: 'review-existing-topic',
            explanation: `Distractor "${distractorId}" was selected ${matchingIds.length} times on topic "${topic.topicId}", suggesting a possible recurring misconception.`,
            limitations: [
              GAP_LIMITATION_BASE,
              'Repeated distractor selection is an observational pattern and must be verified with an educator or source text.',
            ],
          }),
        );
      }
    }

    // 1f. Unavailable educational materials (when resource catalog is supplied)
    if (availableResources && !availableResources.has(topic.topicId)) {
      gaps.push(
        KnowledgeGapSchema.parse({
          id: `gap-unavail-${topic.topicId}`,
          targetKind: 'topic',
          targetId: topic.topicId,
          specialty: topic.specialty,
          category: 'unavailable-materials',
          supportingEvidenceIds: evIds,
          evidenceSufficiency: topic.evidenceSufficiency,
          priority: 0.45,
          recommendedNextAction: 'request-additional-sources',
          explanation: `No verified educational source materials are currently indexed for topic "${topic.topicId}".`,
          limitations: [
            GAP_LIMITATION_BASE,
            'MedForge never fabricates unavailable learning resources; upload or link trusted educational materials.',
          ],
        }),
      );
    }
  }

  // 2. Overdue reviews
  const overdueByTopic = new Map<string, string[]>();
  for (const rev of Object.values(state.reviewStates)) {
    const overdueMs = nowMs - Date.parse(rev.nextReviewAt);
    if (overdueMs > 0) {
      const list = overdueByTopic.get(rev.topicId) ?? [];
      list.push(rev.cardId);
      overdueByTopic.set(rev.topicId, list);
    }
  }
  for (const [topicId, cardIds] of overdueByTopic.entries()) {
    const topic = state.topicStates[topicId];
    gaps.push(
      KnowledgeGapSchema.parse({
        id: `gap-overdue-${topicId}`,
        targetKind: 'topic',
        targetId: topicId,
        specialty: topic?.specialty ?? 'General Medicine',
        category: 'review-overdue',
        supportingEvidenceIds: cardIds,
        evidenceSufficiency: topic?.evidenceSufficiency ?? 'none',
        priority: 0.72,
        recommendedNextAction: 'review-existing-topic',
        explanation: `${cardIds.length} spaced-repetition review card(s) are due or overdue for topic "${topicId}".`,
        limitations: [
          GAP_LIMITATION_BASE,
          'Overdue schedule timestamps reflect spacing intervals only, not measured memory decay.',
        ],
      }),
    );
  }

  // 3. Missing prerequisite knowledge (when learning graph is provided)
  if (options.graph) {
    for (const node of options.graph.nodes) {
      if (!node.topicId) continue;
      const readiness = evaluatePrerequisiteReadiness(options.graph, state, node.id);
      if (!readiness.ready) {
        const topic = state.topicStates[node.topicId];
        gaps.push(
          KnowledgeGapSchema.parse({
            id: `gap-prereq-${node.topicId}`,
            targetKind: 'topic',
            targetId: node.topicId,
            specialty: node.specialty,
            category: 'missing-prerequisite',
            supportingEvidenceIds: readiness.requiredUnmet.map((u) => u.prerequisiteNodeId),
            evidenceSufficiency: topic?.evidenceSufficiency ?? 'none',
            priority: 0.78,
            recommendedNextAction: 'study-missing-prerequisite',
            explanation: readiness.explanation,
            limitations: [
              GAP_LIMITATION_BASE,
              'Prerequisite edges reflect author-defined or synthetic curriculum structure requiring subject-matter review.',
            ],
          }),
        );
      }
    }
  }

  // Deterministic ordering by priority desc, then id asc
  return gaps.sort((a, b) =>
    b.priority === a.priority ? a.id.localeCompare(b.id) : b.priority - a.priority,
  );
}
