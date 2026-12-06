/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  ADAPTIVE_ALGORITHM_VERSION,
  ADAPTIVE_EDUCATIONAL_DISCLAIMER,
  LearnerKnowledgeState,
  LearningGraph,
  LearningRecommendation,
  LearningRecommendationSchema,
  RecommendationActionType,
} from '@medforge/schemas';
import {detectKnowledgeGaps} from './knowledgeGaps.js';
import {evaluatePrerequisiteReadiness} from './learningGraph.js';
import {calculateLearningPriorities} from './prioritization.js';

export interface AvailableResourceSummary {
  resourceId: string;
  topicId: string;
  title: string;
  estimatedMinutes?: number;
}

export interface GenerateRecommendationsOptions {
  graph?: LearningGraph;
  availableResources?: readonly AvailableResourceSummary[];
  availableAssessmentTypesByTopic?: Record<string, Array<'mcq' | 'seq' | 'osce'>>;
  maxRecommendations?: number;
  now?: () => Date;
}

/**
 * Generates deterministic, explainable LearningRecommendations without any AI provider dependency.
 * - Enforces foundation-first prerequisite ordering (while exposing explicit skip/override options).
 * - Never fabricates unavailable resources or questions; recommends `request-additional-sources`
 *   when a resource catalog is provided and a topic lacks materials.
 */
export function generateLearningRecommendations(
  state: LearnerKnowledgeState,
  options: GenerateRecommendationsOptions = {},
): LearningRecommendation[] {
  const nowDate = (options.now ?? (() => new Date()))();
  const maxRecs = Math.max(1, options.maxRecommendations ?? 8);

  const resourceByTopic = new Map<string, AvailableResourceSummary[]>();
  const hasResourceCatalog = options.availableResources !== undefined;
  for (const r of options.availableResources ?? []) {
    const list = resourceByTopic.get(r.topicId) ?? [];
    list.push(r);
    resourceByTopic.set(r.topicId, list);
  }

  const availableResourceTopicIds = hasResourceCatalog
    ? Array.from(resourceByTopic.keys())
    : undefined;

  const gaps = detectKnowledgeGaps(state, {
    graph: options.graph,
    availableResourceTopicIds,
    now: () => nowDate,
  });

  const priorities = calculateLearningPriorities(state, {
    graph: options.graph,
    gaps,
    availableResourceTopicIds,
    now: () => nowDate,
  });

  const nodeByTopicId = new Map<string, LearningGraph['nodes'][number]>();
  if (options.graph) {
    for (const node of options.graph.nodes) {
      if (node.topicId) nodeByTopicId.set(node.topicId, node);
    }
  }

  const recommendations: LearningRecommendation[] = [];
  const emittedTargets = new Set<string>();

  for (const prio of priorities) {
    if (recommendations.length >= maxRecs) break;

    const topicId = prio.targetId;
    const topicState = state.topicStates[topicId];
    const topicGaps = gaps.filter((g) => g.targetId === topicId);
    const node = nodeByTopicId.get(topicId);
    const resources = resourceByTopic.get(topicId) ?? [];
    const availableTypes = options.availableAssessmentTypesByTopic?.[topicId] ?? [];

    let actionType: RecommendationActionType = 'introduce-foundational-material';
    let targetId = topicId;
    let title = `Study ${node?.title ?? topicId}`;
    let overrideEligible = false;
    let prerequisiteReasoning: string | undefined;
    const reasons: string[] = [];

    // 1. Foundation-first prerequisite check
    if (options.graph && node) {
      const readiness = evaluatePrerequisiteReadiness(options.graph, state, node.id);
      if (!readiness.ready && readiness.recommendedFirstNodeId) {
        const prereqNode = options.graph.nodes.find(
          (n) => n.id === readiness.recommendedFirstNodeId,
        );
        if (prereqNode?.topicId && !emittedTargets.has(prereqNode.topicId)) {
          actionType = 'study-missing-prerequisite';
          targetId = prereqNode.topicId;
          title = `Build foundation: ${prereqNode.title} (prerequisite for ${node.title})`;
          overrideEligible = readiness.allowSkipOverride;
          prerequisiteReasoning = readiness.explanation;
          reasons.push(readiness.explanation);
        }
      }
    }

    // 2. If not redirected to a prerequisite, pick the most appropriate evidence-grounded action
    if (actionType !== 'study-missing-prerequisite') {
      const hasPending = topicGaps.some((g) => g.category === 'pending-manual-grading');
      const hasOverdue = topicGaps.some((g) => g.category === 'review-overdue');
      const hasWeak = topicGaps.some(
        (g) => g.category === 'consistently-weak' || g.category === 'repeated-misconception',
      );
      const hasUnavailable = topicGaps.some((g) => g.category === 'unavailable-materials');

      if (hasUnavailable && resources.length === 0 && availableTypes.length === 0) {
        actionType = 'request-additional-sources';
        title = `Add source material for ${node?.title ?? topicId}`;
        reasons.push(
          `No verified educational materials are currently available for "${topicId}".`,
        );
      } else if (hasPending && (topicState?.observationCount ?? 0) === 0) {
        actionType = 'wait-for-manual-evaluation';
        title = `Await manual rubric grading for ${node?.title ?? topicId}`;
        reasons.push(
          'Pending SEQ/OSCE submissions await examiner evaluation and are excluded from mastery estimation.',
        );
      } else if (hasOverdue) {
        actionType = 'review-existing-topic';
        title = `Complete due spaced-repetition review for ${node?.title ?? topicId}`;
        reasons.push('Scheduled spaced-repetition review cards are due or overdue.');
      } else if (hasWeak) {
        actionType = 'reassess-weak-topic';
        title = `Review and reassess ${node?.title ?? topicId}`;
        reasons.push(
          `Observed performance is weak across ${topicState?.observationCount ?? 0} observation(s); targeted review before reassessment is advised.`,
        );
      } else if (!topicState || topicState.observationCount === 0) {
        if (resources.length > 0) {
          actionType = 'complete-source-material';
          title = `Read source material: ${resources[0]!.title}`;
          reasons.push(
            `Topic "${topicId}" has no prior assessment observations; begin with grounded introductory material.`,
          );
        } else {
          actionType = 'introduce-foundational-material';
          title = `Introduce foundational concepts for ${node?.title ?? topicId}`;
          reasons.push(
            `Topic "${topicId}" is unassessed (mastery unknown, not zero); start with foundational study.`,
          );
        }
      } else if (topicState.status === 'strong-observed-performance') {
        if (availableTypes.includes('osce')) {
          actionType = 'practice-osce-checklist';
          title = `Practice structured OSCE station for ${node?.title ?? topicId}`;
        } else if (availableTypes.includes('seq')) {
          actionType = 'complete-seq';
          title = `Complete short-essay practice for ${node?.title ?? topicId}`;
        } else {
          actionType = 'continue-related-topic';
          title = `Continue to related/next topic beyond ${node?.title ?? topicId}`;
        }
        reasons.push(
          `Strong observed performance (${Math.round((topicState.estimatedMastery ?? 0) * 100)}%) across ${topicState.observationCount} observations.`,
        );
      } else {
        actionType = availableTypes.includes('seq')
          ? 'complete-seq'
          : availableTypes.includes('osce')
            ? 'practice-osce-checklist'
            : 'attempt-mcq-set';
        title = `Practice ${actionType === 'attempt-mcq-set' ? 'MCQ set' : actionType === 'complete-seq' ? 'SEQ' : 'OSCE'} for ${node?.title ?? topicId}`;
        reasons.push(
          `Additional assessment observations will reduce mastery uncertainty (±${Math.round((topicState.uncertainty ?? 0.29) * 100)}%).`,
        );
      }
    }

    if (emittedTargets.has(targetId)) continue;
    emittedTargets.add(targetId);

    const targetResources = resourceByTopic.get(targetId) ?? [];
    const targetTopicState = state.topicStates[targetId];
    const targetNode = nodeByTopicId.get(targetId);
    const obsCount = targetTopicState?.observationCount ?? 0;
    const estMastery = targetTopicState?.estimatedMastery;
    const uncertainty = targetTopicState?.uncertainty ?? 0.2887;
    const sufficiency = targetTopicState?.evidenceSufficiency ?? 'none';

    const evidenceBasis =
      obsCount === 0
        ? 'No assessment observations recorded yet (status: unknown; not assigned 0% mastery).'
        : `Based on ${obsCount} active observation(s) (effective weight ${targetTopicState?.effectiveObservationWeight ?? 0}, sufficiency: ${sufficiency}, estimated mastery: ${Math.round((estMastery ?? 0) * 100)}%).`;

    const uncertaintyNote =
      sufficiency === 'sufficient'
        ? `Residual statistical uncertainty ±${Math.round(uncertainty * 100)}% (heuristic prototype estimate, not clinical competency).`
        : `High uncertainty (±${Math.round(uncertainty * 100)}%) due to ${sufficiency} evidence; one response never establishes mastery or lack of knowledge.`;

    const estimatedDurationMinutes =
      targetResources[0]?.estimatedMinutes ?? targetNode?.estimatedStudyMinutes ?? 25;

    recommendations.push(
      LearningRecommendationSchema.parse({
        id: `rec-${actionType}-${targetId}`,
        actionType,
        targetKind: 'topic',
        targetId,
        specialty: targetNode?.specialty ?? prio.specialty,
        title,
        priority: prio.totalScore,
        supportingObservationIds: targetTopicState?.evidenceIds ?? [],
        availableResourceIds: targetResources.map((r) => r.resourceId),
        estimatedDurationMinutes,
        explanation: {
          summary: prio.rationale,
          reasons,
          evidenceBasis,
          uncertaintyNote,
          prerequisiteReasoning,
          priorityBreakdown: prio.components,
        },
        evidenceSufficiency: sufficiency,
        uncertainty,
        overrideEligible,
        algorithmVersion: ADAPTIVE_ALGORITHM_VERSION,
        medicallyReviewed: false,
        clinicallyValidated: false,
        disclaimer: ADAPTIVE_EDUCATIONAL_DISCLAIMER,
      }),
    );
  }

  return recommendations;
}
