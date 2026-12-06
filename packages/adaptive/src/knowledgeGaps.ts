/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  KnowledgeGap,
  KnowledgeGapSchema,
  LearnerKnowledgeState,
  LearningGraph,
  MasteryEvidence,
} from '@medforge/schemas';
import {buildDistractorIdentityKey} from './itemIdentity.js';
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
 * - consistently-weak (requires >= 2 meaningful effectiveWeight > 0 observations)
 * - missing-prerequisite
 * - repeated-misconception (namespaces distractor by itemContentVersion + optionId,
 *   excludes zero-weight observations, distinguishes single-item repeats from cross-question
 *   conceptual misunderstandings)
 * - review-overdue
 * - pending-manual-grading
 * - conflicting-observations (uses meaningful effectiveWeight > 0 observations only)
 * - unavailable-materials
 */
export function detectKnowledgeGaps(
  state: LearnerKnowledgeState,
  options: DetectKnowledgeGapsOptions = {},
): KnowledgeGap[] {
  const nowMs = (options.now ?? (() => new Date()))().getTime();
  const gaps: KnowledgeGap[] = [];
  const activeEvidence = state.evidenceRecords.filter(
    (e) =>
      !e.supersededByEvidenceId &&
      !e.isImportedUnverified &&
      e.responseOutcome === 'answered',
  );
  const availableResources = options.availableResourceTopicIds
    ? new Set(options.availableResourceTopicIds)
    : undefined;

  // 1. Topic-level gaps
  for (const topic of Object.values(state.topicStates)) {
    const topicEvidence = activeEvidence.filter((e) => e.topicId === topic.topicId);
    // Meaningful observations exclude zero-weight repeated exposures
    const meaningfulEvidence = topicEvidence.filter((e) => e.effectiveWeight > 0);
    const evIds = meaningfulEvidence.map((e) => e.evidenceId);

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
          priority: topic.effectiveObservationCount === 0 ? 0.55 : 0.5,
          recommendedNextAction:
            topic.effectiveObservationCount === 0
              ? 'introduce-foundational-material'
              : 'attempt-mcq-set',
          explanation:
            topic.effectiveObservationCount === 0
              ? `Topic "${topic.topicId}" has no meaningful assessment observations yet; mastery remains unknown rather than zero.`
              : `Topic "${topic.topicId}" has only ${topic.effectiveObservationCount} effective observation(s) (weight ${topic.effectiveObservationWeight}, distinct items ${topic.distinctItemCount}), below the sufficiency threshold (${state.policy.sufficientObservationThreshold}).`,
          limitations: [
            GAP_LIMITATION_BASE,
            'Absence of assessment evidence does not imply lack of learner knowledge.',
          ],
        }),
      );
    }

    // 1c. Consistently weak performance (requires >= 2 meaningful effectiveWeight > 0 observations)
    if (
      meaningfulEvidence.length >= 2 &&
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
          explanation: `Estimated mastery for "${topic.topicId}" is ${Math.round(topic.estimatedMastery * 100)}% across ${meaningfulEvidence.length} meaningful observation(s) (${topic.distinctItemCount} distinct item(s), uncertainty ±${Math.round(topic.uncertainty * 100)}%).`,
          limitations: [GAP_LIMITATION_BASE],
        }),
      );
    }

    // 1d. Conflicting observations (requires >= 2 meaningful observations with both high >=0.8 and low <=0.2)
    if (meaningfulEvidence.length >= 2) {
      const hasHigh = meaningfulEvidence.some((e) => e.normalizedScore >= 0.8);
      const hasLow = meaningfulEvidence.some((e) => e.normalizedScore <= 0.2);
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
            explanation: `Topic "${topic.topicId}" shows mixed high and low assessment outcomes across ${meaningfulEvidence.length} meaningful observations; targeted concept review is suggested.`,
            limitations: [
              GAP_LIMITATION_BASE,
              'Mixed scores may reflect distinct sub-concepts or item difficulty differences rather than unstable recall.',
            ],
          }),
        );
      }
    }

    // 1e. Repeated misconception:
    // - Namespaces distractor identity strictly by (itemContentVersion, selectedDistractorId)
    //   so identical option IDs like "opt-b" on unrelated questions NEVER collide.
    // - Excludes zero-weight repeated exposures from stronger inference.
    // - Distinguishes repeated error on a single question vs cross-question conceptual error.
    const byNamespacedDistractor = new Map<string, MasteryEvidence[]>();
    const incorrectByConcept = new Map<string, MasteryEvidence[]>();

    for (const ev of meaningfulEvidence) {
      if (ev.selectedDistractorId) {
        const contentVersion = ev.itemContentVersion ?? ev.itemVersion;
        const nsKey =
          ev.distractorIdentityKey ??
          buildDistractorIdentityKey(contentVersion, ev.selectedDistractorId);
        const list = byNamespacedDistractor.get(nsKey) ?? [];
        list.push(ev);
        byNamespacedDistractor.set(nsKey, list);
      }
      if (ev.isCorrect === false && ev.conceptIds.length > 0) {
        for (const cid of ev.conceptIds) {
          const list = incorrectByConcept.get(cid) ?? [];
          list.push(ev);
          incorrectByConcept.set(cid, list);
        }
      }
    }

    for (const [nsKey, matching] of byNamespacedDistractor.entries()) {
      if (matching.length >= 2) {
        const sample = matching[0]!;
        gaps.push(
          KnowledgeGapSchema.parse({
            id: `gap-misconception-${topic.topicId}-${nsKey}`,
            targetKind: 'topic',
            targetId: topic.topicId,
            specialty: topic.specialty,
            category: 'repeated-misconception',
            supportingEvidenceIds: matching.map((m) => m.evidenceId),
            evidenceSufficiency: topic.evidenceSufficiency,
            priority: 0.76,
            recommendedNextAction: 'review-existing-topic',
            explanation: `Option "${sample.selectedDistractorId}" on item content version "${sample.itemContentVersion ?? sample.itemVersion}" was selected incorrectly ${matching.length} times (single-question repeated error pattern; does not automatically establish a broad conceptual misconception).`,
            limitations: [
              GAP_LIMITATION_BASE,
              'Repeated distractor selection on the same item is narrower than cross-question conceptual misunderstanding and requires educator or source verification.',
            ],
          }),
        );
      }
    }

    // Cross-question conceptual misunderstanding: >= 2 distinct questions targeting the same concept answered incorrectly
    for (const [conceptId, matching] of incorrectByConcept.entries()) {
      const distinctQuestions = new Set(matching.map((m) => m.exposureGroupKey ?? m.itemId));
      if (distinctQuestions.size >= 2) {
        gaps.push(
          KnowledgeGapSchema.parse({
            id: `gap-concept-misconception-${topic.topicId}-${conceptId}`,
            targetKind: 'concept',
            targetId: conceptId,
            specialty: topic.specialty,
            category: 'repeated-misconception',
            supportingEvidenceIds: matching.map((m) => m.evidenceId),
            evidenceSufficiency: topic.evidenceSufficiency,
            priority: 0.84,
            recommendedNextAction: 'review-existing-topic',
            explanation: `Concept "${conceptId}" was missed across ${distinctQuestions.size} distinct questions in topic "${topic.topicId}", suggesting a cross-question conceptual misunderstanding.`,
            limitations: [
              GAP_LIMITATION_BASE,
              'Cross-question error patterns are heuristic educational indicators and must be confirmed with source material or an educator.',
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
