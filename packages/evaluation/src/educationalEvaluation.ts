/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  createLearnerKnowledgeState,
  createSyntheticHeartFailureLearningGraph,
  evaluatePrerequisiteReadiness,
  generateAdaptiveStudyPlan,
  generateLearningRecommendations,
  topologicalSortLearningGraph,
  validateAdaptiveStudyPlan,
  validateLearningGraph,
} from '@medforge/adaptive';
import {LearningGraph, VALIDATION_BOUNDARY_NOTE} from '@medforge/schemas';

export interface EducationalSequencingEvaluationResult {
  graphId: string;
  graphValid: boolean;
  topologicalNodeCount: number;
  beginnerStartsAtFoundation: boolean;
  recommendedStartingTopicId: string | null;
  blockedTopicsProperlyDeferred: boolean;
  studyPlanFeasible: boolean;
  identifiedMissingFoundationalConcepts: string[];
  findings: string[];
  limitations: string[];
  provesLearningEfficacy: false;
}

/**
 * Evaluates foundation-first educational sequencing, prerequisite consistency, and
 * study-schedule feasibility on a LearningGraph using `@medforge/adaptive`.
 *
 * Also performs an explicit gap audit of the Heart Failure demonstration pathway,
 * transparently naming missing foundational concepts rather than claiming comprehensive
 * medical curriculum coverage.
 */
export function evaluateEducationalSequencing(
  graph: LearningGraph = createSyntheticHeartFailureLearningGraph(),
  now: () => Date = () => new Date('2026-12-06T12:00:00.000Z'),
): EducationalSequencingEvaluationResult {
  const validation = validateLearningGraph(graph);
  const findings: string[] = [];

  if (!validation.valid) {
    return {
      graphId: graph.id,
      graphValid: false,
      topologicalNodeCount: 0,
      beginnerStartsAtFoundation: false,
      recommendedStartingTopicId: null,
      blockedTopicsProperlyDeferred: false,
      studyPlanFeasible: false,
      identifiedMissingFoundationalConcepts: [],
      findings: validation.errors,
      limitations: [VALIDATION_BOUNDARY_NOTE],
      provesLearningEfficacy: false,
    };
  }

  const ordered = topologicalSortLearningGraph(graph);
  const rootNode = ordered[0]!;
  const terminalNode = ordered[ordered.length - 1]!;

  const beginner = createLearnerKnowledgeState({
    learnerId: 'eval-seq-beginner',
    preferences: {dailyAvailableMinutes: 60, maxSessionMinutes: 25, minBreakMinutes: 10},
    initialTopics: ordered
      .filter((n) => Boolean(n.topicId))
      .map((n) => ({topicId: n.topicId!, specialty: n.specialty})),
    now,
  });

  const terminalReadiness = evaluatePrerequisiteReadiness(graph, beginner, terminalNode.id);
  const beginnerStartsAtFoundation =
    !terminalReadiness.ready && terminalReadiness.recommendedFirstNodeId === rootNode.id;

  const recs = generateLearningRecommendations(beginner, {
    graph,
    includeBlockedTopics: true,
    now,
  });
  const readyRecs = recs.filter((r) => r.readinessStatus === 'ready');
  const recommendedStartingTopicId = readyRecs[0]?.targetId ?? null;
  const blockedTopicsProperlyDeferred =
    readyRecs.length === 1 && readyRecs[0]!.targetId === rootNode.topicId;

  const plan = generateAdaptiveStudyPlan(beginner, {
    planDate: '2026-12-06',
    graph,
    now,
  });
  const planCheck = validateAdaptiveStudyPlan(plan, {
    maxSessionMinutes: beginner.profile.preferences.maxSessionMinutes,
    minBreakMinutes: beginner.profile.preferences.minBreakMinutes,
  });

  // Audit the Heart Failure demonstration pathway for missing foundational concepts
  const topicIds = new Set(graph.nodes.map((n) => n.topicId).filter(Boolean));
  const identifiedMissingFoundationalConcepts: string[] = [];
  if (graph.id.includes('heart-failure') || topicIds.has('hf-management')) {
    const expectedFoundations: Array<{topic: string; label: string}> = [
      {topic: 'cardiac-conduction-ecg', label: 'Cardiac conduction system & basic ECG physiology'},
      {topic: 'raas-neurohormonal', label: 'Renin-angiotensin-aldosterone system (RAAS) & autonomic regulation'},
      {topic: 'renal-sodium-water', label: 'Renal sodium/water handling & diuretic nephron sites'},
      {topic: 'vascular-hemodynamics', label: 'Systemic vs pulmonary vascular resistance & Starling capillary forces'},
    ];
    for (const f of expectedFoundations) {
      if (!topicIds.has(f.topic)) {
        identifiedMissingFoundationalConcepts.push(f.label);
      }
    }
  }

  if (beginnerStartsAtFoundation) {
    findings.push(
      `Beginner targeting "${terminalNode.title}" is cleanly routed to foundational root "${rootNode.title}".`,
    );
  } else {
    findings.push(
      `Foundation-first check did not route beginner to root "${rootNode.id}" (got "${terminalReadiness.recommendedFirstNodeId ?? 'none'}").`,
    );
  }
  if (identifiedMissingFoundationalConcepts.length > 0) {
    findings.push(
      `Heart Failure demonstration pathway is intentionally scoped and omits ${identifiedMissingFoundationalConcepts.length} foundational prerequisite concept(s) needed for a complete curriculum.`,
    );
  }

  return {
    graphId: graph.id,
    graphValid: true,
    topologicalNodeCount: ordered.length,
    beginnerStartsAtFoundation,
    recommendedStartingTopicId,
    blockedTopicsProperlyDeferred,
    studyPlanFeasible: plan.feasible && planCheck.valid,
    identifiedMissingFoundationalConcepts,
    findings,
    limitations: [
      VALIDATION_BOUNDARY_NOTE,
      'Sequencing evaluation tests structural DAG consistency and adaptive software invariants; it does not prove superior human learning outcomes.',
    ],
    provesLearningEfficacy: false,
  };
}
