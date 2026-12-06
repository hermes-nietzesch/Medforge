/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  ADAPTIVE_ALGORITHM_VERSION,
  KnowledgeGap,
  LearnerKnowledgeState,
  LearningGraph,
  LearningPriority,
  LearningPrioritySchema,
} from '@medforge/schemas';
import {detectKnowledgeGaps} from './knowledgeGaps.js';
import {round4} from './mastery.js';

export interface CalculatePrioritiesOptions {
  graph?: LearningGraph;
  gaps?: readonly KnowledgeGap[];
  availableResourceTopicIds?: readonly string[];
  now?: () => Date;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Computes explainable, bounded, deterministic learning priorities with explicit
 * component-level breakdowns.
 *
 * Formula:
 *   normalizedWeight_k = w_k / sum(w)
 *   totalScore = sum_k (normalizedWeight_k * component_k)  in [0, 1]
 *
 * Avoids favoring topics merely because they have more assessment observations
 * (evidenceNeed actually rewards under-assessed topics rather than over-assessed ones).
 */
export function calculateLearningPriorities(
  state: LearnerKnowledgeState,
  options: CalculatePrioritiesOptions = {},
): LearningPriority[] {
  const nowDate = (options.now ?? (() => new Date()))();
  const nowMs = nowDate.getTime();
  const gaps =
    options.gaps ??
    detectKnowledgeGaps(state, {
      graph: options.graph,
      availableResourceTopicIds: options.availableResourceTopicIds,
      now: () => nowDate,
    });

  // Collect all candidate topicIds from state + learning graph
  const topicMeta = new Map<string, {specialty: string; nodeId?: string}>();
  for (const t of Object.values(state.topicStates)) {
    topicMeta.set(t.topicId, {specialty: t.specialty});
  }
  if (options.graph) {
    for (const node of options.graph.nodes) {
      if (node.topicId) {
        topicMeta.set(node.topicId, {specialty: node.specialty, nodeId: node.id});
      }
    }
  }

  // Count how many downstream nodes depend on each graph node (prerequisite importance)
  const downstreamCountByNode = new Map<string, number>();
  let maxDownstream = 1;
  if (options.graph) {
    for (const edge of options.graph.edges) {
      if (
        edge.relationshipType === 'required-prerequisite' ||
        edge.relationshipType === 'recommended-background'
      ) {
        const next = (downstreamCountByNode.get(edge.fromNodeId) ?? 0) + 1;
        downstreamCountByNode.set(edge.fromNodeId, next);
        if (next > maxDownstream) maxDownstream = next;
      }
    }
  }

  // Normalize configured priority weights so totalScore stays strictly in [0, 1]
  const rawW = state.policy.priorityWeights;
  const wSum =
    rawW.knowledgeGap +
    rawW.prerequisiteImportance +
    rawW.examUrgency +
    rawW.overdueReview +
    rawW.learnerImportance +
    rawW.evidenceNeed;
  const normW =
    wSum > 0
      ? {
          knowledgeGap: rawW.knowledgeGap / wSum,
          prerequisiteImportance: rawW.prerequisiteImportance / wSum,
          examUrgency: rawW.examUrgency / wSum,
          overdueReview: rawW.overdueReview / wSum,
          learnerImportance: rawW.learnerImportance / wSum,
          evidenceNeed: rawW.evidenceNeed / wSum,
        }
      : {
          knowledgeGap: 1 / 6,
          prerequisiteImportance: 1 / 6,
          examUrgency: 1 / 6,
          overdueReview: 1 / 6,
          learnerImportance: 1 / 6,
          evidenceNeed: 1 / 6,
        };

  const priorities: LearningPriority[] = [];

  for (const [topicId, meta] of topicMeta.entries()) {
    const topicState = state.topicStates[topicId];
    const topicGaps = gaps.filter((g) => g.targetKind === 'topic' && g.targetId === topicId);

    // 1. knowledgeGap component: highest gap severity (weakness/misconception/missing-prereq)
    const maxGapPriority = topicGaps.reduce((acc, g) => Math.max(acc, g.priority), 0);
    const masteryDeficit =
      topicState?.estimatedMastery !== null && topicState?.estimatedMastery !== undefined
        ? 1 - topicState.estimatedMastery
        : 0.5; // Neutral unknown prior — never 1.0 (not treated as 0% mastery)
    const knowledgeGap = round4(
      Math.min(1, Math.max(maxGapPriority, masteryDeficit * 0.7)),
    );

    // 2. prerequisiteImportance: how many downstream topics depend on this topic
    const downstream = meta.nodeId ? (downstreamCountByNode.get(meta.nodeId) ?? 0) : 0;
    const prerequisiteImportance = round4(Math.min(1, downstream / maxDownstream));

    // 3. examUrgency: proximity of any scheduled exam targeting this topic or specialty
    let examUrgency = 0;
    for (const exam of state.profile.preferences.examTargets) {
      const matches =
        exam.targetTopicIds.includes(topicId) ||
        exam.targetSpecialties.includes(meta.specialty);
      if (!matches) continue;
      const examMs = Date.parse(`${exam.examDate}T00:00:00.000Z`);
      const daysUntil = Math.max(0, (examMs - nowMs) / MS_PER_DAY);
      const urgency = Math.max(0, Math.min(1, 1 - daysUntil / 60));
      if (urgency > examUrgency) examUrgency = urgency;
    }
    examUrgency = round4(examUrgency);

    // 4. overdueReview: due/overdue spaced repetition cards for this topic
    let overdueReview = 0;
    for (const rev of Object.values(state.reviewStates)) {
      if (rev.topicId !== topicId) continue;
      const overdueDays = (nowMs - Date.parse(rev.nextReviewAt)) / MS_PER_DAY;
      if (overdueDays >= 0) {
        const score = Math.min(1, 0.5 + overdueDays / 14);
        if (score > overdueReview) overdueReview = score;
      }
    }
    overdueReview = round4(overdueReview);

    // 5. learnerImportance: explicit topic importance override or target specialty alignment
    const explicitImportance = state.profile.preferences.topicImportanceOverrides[topicId];
    const specialtyMatch = state.profile.targetSpecialties.includes(meta.specialty) ? 0.65 : 0.35;
    const learnerImportance = round4(
      explicitImportance !== undefined ? explicitImportance : specialtyMatch,
    );

    // 6. evidenceNeed: higher when evidence is none/insufficient (never rewards high obs count)
    const sufficiency = topicState?.evidenceSufficiency ?? 'none';
    const evidenceNeed =
      sufficiency === 'none'
        ? 0.75
        : sufficiency === 'insufficient'
          ? 0.6
          : sufficiency === 'emerging'
            ? 0.35
            : 0.1;

    const components = {
      knowledgeGap,
      prerequisiteImportance,
      examUrgency,
      overdueReview,
      learnerImportance,
      evidenceNeed,
    };

    const weightedContributions = {
      knowledgeGap: round4(normW.knowledgeGap * components.knowledgeGap),
      prerequisiteImportance: round4(
        normW.prerequisiteImportance * components.prerequisiteImportance,
      ),
      examUrgency: round4(normW.examUrgency * components.examUrgency),
      overdueReview: round4(normW.overdueReview * components.overdueReview),
      learnerImportance: round4(normW.learnerImportance * components.learnerImportance),
      evidenceNeed: round4(normW.evidenceNeed * components.evidenceNeed),
    };

    const totalScore = round4(
      Math.min(
        1,
        weightedContributions.knowledgeGap +
          weightedContributions.prerequisiteImportance +
          weightedContributions.examUrgency +
          weightedContributions.overdueReview +
          weightedContributions.learnerImportance +
          weightedContributions.evidenceNeed,
      ),
    );

    const topDrivers = (
      Object.entries(weightedContributions) as Array<[string, number]>
    )
      .filter(([, val]) => val > 0)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 2)
      .map(([k, v]) => `${k}=${v}`);

    priorities.push(
      LearningPrioritySchema.parse({
        targetId: topicId,
        targetKind: 'topic',
        specialty: meta.specialty,
        totalScore,
        components,
        weightedContributions,
        rationale: `Priority ${totalScore} driven primarily by ${topDrivers.join(', ') || 'baseline balance'}.`,
        tieBreakKey: `${meta.specialty.toLowerCase()}::${topicId}`,
        algorithmVersion: ADAPTIVE_ALGORITHM_VERSION,
      }),
    );
  }

  return priorities.sort((a, b) =>
    b.totalScore === a.totalScore
      ? a.tieBreakKey.localeCompare(b.tieBreakKey)
      : b.totalScore - a.totalScore,
  );
}
