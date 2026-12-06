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
import {evaluatePrerequisiteReadiness, validateLearningGraph} from './learningGraph.js';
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
  includeBlockedTopics?: boolean;
  now?: () => Date;
}

/**
 * Generates deterministic, explainable LearningRecommendations without any AI provider dependency.
 * - Validates graph structure upfront (rejecting cycles/invalid edges).
 * - Enforces foundation-first prerequisite ordering consistently across the ENTIRE output:
 *   an advanced topic with unmet required prerequisites is NEVER emitted as ready merely
 *   because its missing prerequisite already appeared earlier in the list.
 * - Distinguishes available, unavailable, and unknown resource/assessment inventory and
 *   never recommends nonexistent MCQ/SEQ/OSCE activities when inventory is known to be empty.
 * - Uses actual related/downstream topic IDs when recommending `continue-related-topic`.
 */
export function generateLearningRecommendations(
  state: LearnerKnowledgeState,
  options: GenerateRecommendationsOptions = {},
): LearningRecommendation[] {
  if (options.graph) {
    const validation = validateLearningGraph(options.graph);
    if (!validation.valid) {
      throw new Error(
        `Invalid learning graph "${options.graph.id}": ${validation.errors.join(' ')}`,
      );
    }
  }

  const nowDate = (options.now ?? (() => new Date()))();
  const maxRecs = Math.max(1, options.maxRecommendations ?? 8);

  const resourceByTopic = new Map<string, AvailableResourceSummary[]>();
  const hasResourceCatalog = options.availableResources !== undefined;
  for (const r of options.availableResources ?? []) {
    const list = resourceByTopic.get(r.topicId) ?? [];
    list.push(r);
    resourceByTopic.set(r.topicId, list);
  }

  const hasAssessmentInventory = options.availableAssessmentTypesByTopic !== undefined;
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
  const nodeById = new Map<string, LearningGraph['nodes'][number]>();
  if (options.graph) {
    for (const node of options.graph.nodes) {
      nodeById.set(node.id, node);
      if (node.topicId) nodeByTopicId.set(node.topicId, node);
    }
  }

  const recommendations: LearningRecommendation[] = [];
  const blockedRecommendations: LearningRecommendation[] = [];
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
    let readinessStatus: LearningRecommendation['readinessStatus'] = 'ready';
    let blockedByPrerequisiteIds: string[] = [];
    const reasons: string[] = [];

    // 1. Foundation-first prerequisite check (consistent across ALL candidates)
    let topicIsBlockedByPrereq = false;
    if (options.graph && node) {
      const readiness = evaluatePrerequisiteReadiness(options.graph, state, node.id);
      if (!readiness.ready) {
        topicIsBlockedByPrereq = true;
        blockedByPrerequisiteIds = readiness.requiredUnmet.map((u) => u.prerequisiteNodeId);
        const prereqNode = readiness.recommendedFirstNodeId
          ? nodeById.get(readiness.recommendedFirstNodeId)
          : undefined;

        if (prereqNode?.topicId && !emittedTargets.has(prereqNode.topicId)) {
          // Redirect to the earliest unmet foundational prerequisite
          actionType = 'study-missing-prerequisite';
          targetId = prereqNode.topicId;
          title = `Build foundation: ${prereqNode.title} (prerequisite for ${node.title})`;
          overrideEligible = readiness.allowSkipOverride;
          prerequisiteReasoning = readiness.explanation;
          reasons.push(readiness.explanation);
          topicIsBlockedByPrereq = false;
        } else {
          // Missing prerequisite was already emitted; DO NOT fall through and recommend
          // this advanced topic as ready! Record it explicitly as blocked/deferred.
          if (options.includeBlockedTopics && !emittedTargets.has(topicId)) {
            const targetResources = resourceByTopic.get(topicId) ?? [];
            const resourceAvailability: LearningRecommendation['resourceAvailability'] =
              !hasResourceCatalog
                ? 'unknown'
                : targetResources.length > 0
                  ? 'available'
                  : 'unavailable';
            blockedRecommendations.push(
              LearningRecommendationSchema.parse({
                id: `rec-blocked-${topicId}`,
                actionType: 'study-missing-prerequisite',
                targetKind: 'topic',
                targetId: topicId,
                specialty: node.specialty,
                title: `Deferred until prerequisites met: ${node.title}`,
                priority: prio.totalScore,
                supportingObservationIds: topicState?.evidenceIds ?? [],
                availableResourceIds: targetResources.map((r) => r.resourceId),
                estimatedDurationMinutes: node.estimatedStudyMinutes,
                explanation: {
                  summary: `Blocked by unmet prerequisite(s): ${blockedByPrerequisiteIds.join(', ')}.`,
                  reasons: [readiness.explanation],
                  evidenceBasis: 'Prerequisite mastery thresholds are not yet satisfied.',
                  uncertaintyNote:
                    'Complete foundational prerequisites or explicitly grant an override to unlock this topic.',
                  prerequisiteReasoning: readiness.explanation,
                  priorityBreakdown: prio.components,
                },
                evidenceSufficiency: topicState?.evidenceSufficiency ?? 'none',
                uncertainty: topicState?.uncertainty ?? 0.2887,
                overrideEligible: readiness.allowSkipOverride,
                readinessStatus: 'blocked-by-prerequisite',
                blockedByPrerequisiteIds,
                resourceAvailability,
                algorithmVersion: ADAPTIVE_ALGORITHM_VERSION,
                medicallyReviewed: false,
                clinicallyValidated: false,
                disclaimer: ADAPTIVE_EDUCATIONAL_DISCLAIMER,
              }),
            );
          }
          continue;
        }
      }
    }

    if (topicIsBlockedByPrereq) continue;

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
        readinessStatus = 'resource-unavailable';
        title = `Add source material for ${node?.title ?? topicId}`;
        reasons.push(
          `No verified educational materials or assessment items are currently available for "${topicId}".`,
        );
      } else if (hasPending && (topicState?.effectiveObservationCount ?? 0) === 0) {
        actionType = 'wait-for-manual-evaluation';
        readinessStatus = 'awaiting-manual-grading';
        title = `Await manual rubric grading for ${node?.title ?? topicId}`;
        reasons.push(
          'Pending SEQ/OSCE submissions await examiner evaluation and are excluded from mastery estimation.',
        );
      } else if (hasOverdue) {
        actionType = 'review-existing-topic';
        title = `Complete due spaced-repetition review for ${node?.title ?? topicId}`;
        reasons.push('Scheduled spaced-repetition review cards are due or overdue.');
      } else if (hasWeak) {
        if (hasAssessmentInventory && availableTypes.length === 0 && resources.length === 0) {
          actionType = 'request-additional-sources';
          readinessStatus = 'resource-unavailable';
          title = `Acquire remediation material for ${node?.title ?? topicId}`;
          reasons.push(
            `Topic "${topicId}" shows weak observed performance, but no eligible reassessment items or study resources are currently available.`,
          );
        } else {
          actionType = 'reassess-weak-topic';
          title = `Review and reassess ${node?.title ?? topicId}`;
          reasons.push(
            `Observed performance is weak across ${topicState?.effectiveObservationCount ?? 0} meaningful observation(s); targeted review before reassessment is advised.`,
          );
        }
      } else if (!topicState || topicState.effectiveObservationCount === 0) {
        if (resources.length > 0) {
          actionType = 'complete-source-material';
          title = `Read source material: ${resources[0]!.title}`;
          reasons.push(
            `Topic "${topicId}" has no prior assessment observations; begin with grounded introductory material.`,
          );
        } else if (hasResourceCatalog) {
          actionType = 'request-additional-sources';
          readinessStatus = 'resource-unavailable';
          title = `Add introductory material for ${node?.title ?? topicId}`;
          reasons.push(
            `Topic "${topicId}" is unassessed and has no indexed introductory materials yet.`,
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
          // Find an actual related or downstream topic from the learning graph
          let nextRelatedTopicId = topicId;
          let nextRelatedTitle = node?.title ?? topicId;
          if (options.graph && node) {
            const outgoing = options.graph.edges.find(
              (e) =>
                e.fromNodeId === node.id &&
                (e.relationshipType === 'required-prerequisite' ||
                  e.relationshipType === 'recommended-background' ||
                  e.relationshipType === 'related-topic'),
            );
            const relatedNode = outgoing ? nodeById.get(outgoing.toNodeId) : undefined;
            if (relatedNode?.topicId && !emittedTargets.has(relatedNode.topicId)) {
              nextRelatedTopicId = relatedNode.topicId;
              nextRelatedTitle = relatedNode.title;
            }
          }
          actionType = 'continue-related-topic';
          targetId = nextRelatedTopicId;
          title =
            nextRelatedTopicId !== topicId
              ? `Continue to related topic: ${nextRelatedTitle}`
              : `Continue to related/next topic beyond ${node?.title ?? topicId}`;
        }
        reasons.push(
          `Strong observed performance (${Math.round((topicState.estimatedMastery ?? 0) * 100)}%) across ${topicState.effectiveObservationCount} meaningful observations.`,
        );
      } else {
        // Developing / strengthening topic: only recommend assessment formats actually available
        if (hasAssessmentInventory && availableTypes.length === 0) {
          if (resources.length > 0) {
            actionType = 'complete-source-material';
            title = `Review source material: ${resources[0]!.title}`;
            reasons.push(
              `No eligible assessment items are available for "${topicId}"; review grounded source material while adding questions.`,
            );
          } else {
            actionType = 'request-additional-sources';
            readinessStatus = 'resource-unavailable';
            title = `Add practice questions or source material for ${node?.title ?? topicId}`;
            reasons.push(
              `No eligible MCQ, SEQ, or OSCE items are available in the question inventory for "${topicId}".`,
            );
          }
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
    }

    if (emittedTargets.has(targetId)) continue;
    emittedTargets.add(targetId);

    const targetResources = resourceByTopic.get(targetId) ?? [];
    const targetTopicState = state.topicStates[targetId];
    const targetNode = nodeByTopicId.get(targetId);
    const obsCount = targetTopicState?.effectiveObservationCount ?? targetTopicState?.observationCount ?? 0;
    const estMastery = targetTopicState?.estimatedMastery;
    const uncertainty = targetTopicState?.uncertainty ?? 0.2887;
    const sufficiency = targetTopicState?.evidenceSufficiency ?? 'none';
    const resourceAvailability: LearningRecommendation['resourceAvailability'] = !hasResourceCatalog
      ? 'unknown'
      : targetResources.length > 0
        ? 'available'
        : 'unavailable';

    const evidenceBasis =
      obsCount === 0
        ? 'No assessment observations recorded yet (status: unknown; not assigned 0% mastery).'
        : `Based on ${obsCount} meaningful observation(s) (${targetTopicState?.distinctItemCount ?? obsCount} distinct item(s), effective weight ${targetTopicState?.effectiveObservationWeight ?? 0}, sufficiency: ${sufficiency}, estimated mastery: ${Math.round((estMastery ?? 0) * 100)}%).`;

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
        readinessStatus,
        blockedByPrerequisiteIds: [],
        resourceAvailability,
        algorithmVersion: ADAPTIVE_ALGORITHM_VERSION,
        medicallyReviewed: false,
        clinicallyValidated: false,
        disclaimer: ADAPTIVE_EDUCATIONAL_DISCLAIMER,
      }),
    );
  }

  if (options.includeBlockedTopics) {
    for (const blocked of blockedRecommendations) {
      if (recommendations.length >= maxRecs) break;
      recommendations.push(blocked);
    }
  }

  return recommendations;
}
