/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  LearnerKnowledgeState,
  LearningGraph,
  LearningGraphNode,
  LearningGraphSchema,
  LearningPrerequisite,
} from '@medforge/schemas';

export interface LearningGraphValidationResult {
  valid: boolean;
  errors: string[];
  cycleNodeIds: string[];
}

export interface PrerequisiteCheckEntry {
  prerequisiteNodeId: string;
  title: string;
  topicId?: string;
  relationshipType: 'required-prerequisite' | 'recommended-background';
  status: 'satisfied' | 'unknown-mastery' | 'demonstrated-weakness' | 'overridden';
  estimatedMastery: number | null;
  rationale: string;
}

export interface PrerequisiteReadinessReport {
  targetNodeId: string;
  ready: boolean;
  requiredUnmet: PrerequisiteCheckEntry[];
  recommendedUnmet: PrerequisiteCheckEntry[];
  satisfied: PrerequisiteCheckEntry[];
  overridden: PrerequisiteCheckEntry[];
  recommendedFirstNodeId?: string;
  explanation: string;
  allowSkipOverride: boolean;
}

/**
 * Validates node/edge uniqueness, rejects references to nonexistent nodes,
 * and detects cycles across directed prerequisite edges (`required-prerequisite`
 * and `recommended-background`).
 */
export function validateLearningGraph(rawGraph: LearningGraph): LearningGraphValidationResult {
  const parsed = LearningGraphSchema.safeParse(rawGraph);
  if (!parsed.success) {
    return {
      valid: false,
      errors: parsed.error.issues.map((i) => `${i.path.join('.') || 'graph'}: ${i.message}`),
      cycleNodeIds: [],
    };
  }

  const graph = parsed.data;
  const errors: string[] = [];
  const nodeIds = new Set<string>();
  for (const node of graph.nodes) {
    if (nodeIds.has(node.id)) {
      errors.push(`Duplicate learning graph node identifier "${node.id}".`);
    }
    nodeIds.add(node.id);
  }

  const edgeIds = new Set<string>();
  const adjacency = new Map<string, string[]>();
  for (const node of graph.nodes) {
    adjacency.set(node.id, []);
  }

  for (const edge of graph.edges) {
    if (edgeIds.has(edge.id)) {
      errors.push(`Duplicate learning graph edge identifier "${edge.id}".`);
    }
    edgeIds.add(edge.id);

    if (!nodeIds.has(edge.fromNodeId)) {
      errors.push(`Edge "${edge.id}" references nonexistent fromNodeId "${edge.fromNodeId}".`);
    }
    if (!nodeIds.has(edge.toNodeId)) {
      errors.push(`Edge "${edge.id}" references nonexistent toNodeId "${edge.toNodeId}".`);
    }
    if (edge.fromNodeId === edge.toNodeId) {
      errors.push(`Edge "${edge.id}" creates a self-loop on node "${edge.fromNodeId}".`);
    }

    if (
      (edge.relationshipType === 'required-prerequisite' ||
        edge.relationshipType === 'recommended-background') &&
      nodeIds.has(edge.fromNodeId) &&
      nodeIds.has(edge.toNodeId)
    ) {
      adjacency.get(edge.fromNodeId)!.push(edge.toNodeId);
    }
  }

  // Deterministic cycle detection via Kahn's algorithm
  const inDegree = new Map<string, number>();
  for (const id of nodeIds) inDegree.set(id, 0);
  for (const [, targets] of adjacency.entries()) {
    for (const target of targets) {
      inDegree.set(target, (inDegree.get(target) ?? 0) + 1);
    }
  }

  const queue = Array.from(inDegree.entries())
    .filter(([, deg]) => deg === 0)
    .map(([id]) => id)
    .sort();
  let visited = 0;
  while (queue.length > 0) {
    const curr = queue.shift()!;
    visited += 1;
    for (const nextId of adjacency.get(curr) ?? []) {
      const nextDeg = (inDegree.get(nextId) ?? 1) - 1;
      inDegree.set(nextId, nextDeg);
      if (nextDeg === 0) {
        queue.push(nextId);
        queue.sort();
      }
    }
  }

  const cycleNodeIds =
    visited < nodeIds.size
      ? Array.from(inDegree.entries())
          .filter(([, deg]) => deg > 0)
          .map(([id]) => id)
          .sort()
      : [];

  if (cycleNodeIds.length > 0) {
    errors.push(`Prerequisite cycle detected involving node(s): ${cycleNodeIds.join(', ')}.`);
  }

  return {
    valid: errors.length === 0,
    errors,
    cycleNodeIds,
  };
}

/**
 * Returns a deterministic topological ordering of LearningGraph nodes respecting
 * prerequisite edges (lexical node-ID tie-breaking). Throws on invalid or cyclic graphs.
 */
export function topologicalSortLearningGraph(graph: LearningGraph): LearningGraphNode[] {
  const validation = validateLearningGraph(graph);
  if (!validation.valid) {
    throw new Error(`Invalid learning graph "${graph.id}": ${validation.errors.join(' ')}`);
  }

  const nodeById = new Map(graph.nodes.map((n) => [n.id, n]));
  const adj = new Map<string, string[]>();
  const inDegree = new Map<string, number>();
  for (const n of graph.nodes) {
    adj.set(n.id, []);
    inDegree.set(n.id, 0);
  }
  for (const e of graph.edges) {
    if (
      e.relationshipType === 'required-prerequisite' ||
      e.relationshipType === 'recommended-background'
    ) {
      adj.get(e.fromNodeId)!.push(e.toNodeId);
      inDegree.set(e.toNodeId, (inDegree.get(e.toNodeId) ?? 0) + 1);
    }
  }

  const ready = Array.from(inDegree.entries())
    .filter(([, deg]) => deg === 0)
    .map(([id]) => id)
    .sort();
  const ordered: LearningGraphNode[] = [];

  while (ready.length > 0) {
    const id = ready.shift()!;
    ordered.push(nodeById.get(id)!);
    for (const nextId of adj.get(id) ?? []) {
      const nextDeg = (inDegree.get(nextId) ?? 1) - 1;
      inDegree.set(nextId, nextDeg);
      if (nextDeg === 0) {
        ready.push(nextId);
        ready.sort();
      }
    }
  }

  return ordered;
}

function getNodeMasterySnapshot(
  node: LearningGraphNode,
  state: LearnerKnowledgeState,
): {estimatedMastery: number | null; observationCount: number; sufficient: boolean} {
  if (node.conceptId && state.conceptStates[node.conceptId]) {
    const c = state.conceptStates[node.conceptId]!;
    return {
      estimatedMastery: c.estimatedMastery,
      observationCount: c.observationCount,
      sufficient: c.evidenceSufficiency === 'sufficient' || c.evidenceSufficiency === 'emerging',
    };
  }
  if (node.topicId && state.topicStates[node.topicId]) {
    const t = state.topicStates[node.topicId]!;
    return {
      estimatedMastery: t.estimatedMastery,
      observationCount: t.observationCount,
      sufficient: t.evidenceSufficiency === 'sufficient' || t.evidenceSufficiency === 'emerging',
    };
  }
  return {estimatedMastery: null, observationCount: 0, sufficient: false};
}

/**
 * Evaluates prerequisite readiness for a target node under the foundation-first policy.
 * Distinguishes unknown prerequisite mastery from demonstrated weakness, honors
 * explicit learner/educator overrides, and bounds prerequisite chain depth so learners
 * are never trapped in loops.
 */
export function evaluatePrerequisiteReadiness(
  graph: LearningGraph,
  state: LearnerKnowledgeState,
  targetNodeId: string,
): PrerequisiteReadinessReport {
  const validation = validateLearningGraph(graph);
  if (!validation.valid) {
    throw new Error(`Invalid learning graph "${graph.id}": ${validation.errors.join(' ')}`);
  }

  const nodeById = new Map(graph.nodes.map((n) => [n.id, n]));
  if (!nodeById.has(targetNodeId)) {
    throw new Error(`Target node "${targetNodeId}" does not exist in learning graph "${graph.id}".`);
  }

  const threshold = state.policy.prerequisiteReadinessThreshold;
  const overrideSet = new Set(state.prerequisiteOverrideNodeIds);
  const incomingPrereqs: LearningPrerequisite[] = graph.edges.filter(
    (e) =>
      e.toNodeId === targetNodeId &&
      (e.relationshipType === 'required-prerequisite' ||
        e.relationshipType === 'recommended-background'),
  );

  const requiredUnmet: PrerequisiteCheckEntry[] = [];
  const recommendedUnmet: PrerequisiteCheckEntry[] = [];
  const satisfied: PrerequisiteCheckEntry[] = [];
  const overridden: PrerequisiteCheckEntry[] = [];

  for (const edge of incomingPrereqs) {
    const prereqNode = nodeById.get(edge.fromNodeId)!;
    const snap = getNodeMasterySnapshot(prereqNode, state);
    const relType = edge.relationshipType as 'required-prerequisite' | 'recommended-background';

    if (overrideSet.has(prereqNode.id) || overrideSet.has(targetNodeId)) {
      overridden.push({
        prerequisiteNodeId: prereqNode.id,
        title: prereqNode.title,
        topicId: prereqNode.topicId,
        relationshipType: relType,
        status: 'overridden',
        estimatedMastery: snap.estimatedMastery,
        rationale: edge.rationale,
      });
      continue;
    }

    if (snap.estimatedMastery !== null && snap.sufficient && snap.estimatedMastery >= threshold) {
      satisfied.push({
        prerequisiteNodeId: prereqNode.id,
        title: prereqNode.title,
        topicId: prereqNode.topicId,
        relationshipType: relType,
        status: 'satisfied',
        estimatedMastery: snap.estimatedMastery,
        rationale: edge.rationale,
      });
      continue;
    }

    const entry: PrerequisiteCheckEntry = {
      prerequisiteNodeId: prereqNode.id,
      title: prereqNode.title,
      topicId: prereqNode.topicId,
      relationshipType: relType,
      status: snap.observationCount === 0 ? 'unknown-mastery' : 'demonstrated-weakness',
      estimatedMastery: snap.estimatedMastery,
      rationale: edge.rationale,
    };

    if (relType === 'required-prerequisite') {
      requiredUnmet.push(entry);
    } else {
      recommendedUnmet.push(entry);
    }
  }

  // Walk upstream safely across the validated DAG to find the earliest unmet foundational node
  // (using visited-set cycle safety rather than truncating mid-chain at a blocked intermediate node)
  let recommendedFirstNodeId: string | undefined;
  if (requiredUnmet.length > 0) {
    let cursor = requiredUnmet[0]!.prerequisiteNodeId;
    const visited = new Set<string>([targetNodeId, cursor]);
    for (let depth = 0; depth < graph.nodes.length; depth += 1) {
      const upstream = graph.edges.find(
        (e) =>
          e.toNodeId === cursor &&
          e.relationshipType === 'required-prerequisite' &&
          !visited.has(e.fromNodeId) &&
          !overrideSet.has(e.fromNodeId),
      );
      if (!upstream) break;
      const upNode = nodeById.get(upstream.fromNodeId)!;
      const snap = getNodeMasterySnapshot(upNode, state);
      if (snap.estimatedMastery !== null && snap.sufficient && snap.estimatedMastery >= threshold) {
        break;
      }
      cursor = upstream.fromNodeId;
      visited.add(cursor);
    }
    recommendedFirstNodeId = cursor;
  }

  const ready = requiredUnmet.length === 0;
  const explanation = ready
    ? recommendedUnmet.length > 0
      ? `All required prerequisites for "${nodeById.get(targetNodeId)!.title}" are satisfied or overridden; ${recommendedUnmet.length} optional background topic(s) remain unassessed.`
      : `All required prerequisites for "${nodeById.get(targetNodeId)!.title}" are satisfied or overridden.`
    : `Foundation-first check: ${requiredUnmet.length} required prerequisite(s) need attention (${requiredUnmet.map((u) => `${u.title} [${u.status}]`).join(', ')}). Learners with prior background may demonstrate readiness or apply an explicit override.`;

  return {
    targetNodeId,
    ready,
    requiredUnmet,
    recommendedUnmet,
    satisfied,
    overridden,
    recommendedFirstNodeId,
    explanation,
    allowSkipOverride: state.profile.preferences.allowPrerequisiteSkipOverrides,
  };
}

/**
 * Illustrative synthetic 8-step Heart Failure educational learning graph.
 * Explicitly marked `contentOrigin: 'synthetic'`, `medicallyReviewed: false`,
 * `clinicallyValidated: false` (requires subject-matter review before educational deployment).
 */
export function createSyntheticHeartFailureLearningGraph(): LearningGraph {
  const steps = [
    {
      id: 'node-cardiac-anatomy',
      topicId: 'cardiac-anatomy',
      title: 'Basic Cardiac Anatomy',
      difficulty: 'foundational' as const,
      minutes: 20,
      objectives: ['Identify cardiac chambers, valves, and great vessels.'],
    },
    {
      id: 'node-cardiac-physiology',
      topicId: 'cardiac-physiology',
      title: 'Normal Cardiac Physiology',
      difficulty: 'foundational' as const,
      minutes: 25,
      objectives: ['Explain the cardiac cycle, preload, afterload, and contractility.'],
    },
    {
      id: 'node-cardiac-output',
      topicId: 'cardiac-output',
      title: 'Cardiac Output and Ventricular Function',
      difficulty: 'foundational' as const,
      minutes: 25,
      objectives: ['Relate stroke volume, heart rate, and Frank-Starling mechanics.'],
    },
    {
      id: 'node-hf-pathophysiology',
      topicId: 'hf-pathophysiology',
      title: 'Heart Failure Pathophysiological Mechanisms',
      difficulty: 'intermediate' as const,
      minutes: 30,
      objectives: ['Describe neurohormonal activation and ventricular remodeling.'],
    },
    {
      id: 'node-hf-presentation',
      topicId: 'hf-presentation',
      title: 'Heart Failure Clinical Presentation',
      difficulty: 'intermediate' as const,
      minutes: 25,
      objectives: ['Recognize congestion and hypoperfusion signs in synthetic vignettes.'],
    },
    {
      id: 'node-hf-investigations',
      topicId: 'hf-investigations',
      title: 'Heart Failure Investigation Principles',
      difficulty: 'intermediate' as const,
      minutes: 25,
      objectives: ['Interpret natriuretic peptide and echocardiographic concepts.'],
    },
    {
      id: 'node-hf-management',
      topicId: 'hf-management',
      title: 'Heart Failure Management Principles',
      difficulty: 'advanced' as const,
      minutes: 30,
      objectives: ['Outline foundational pharmacologic classes and monitoring goals.'],
    },
    {
      id: 'node-hf-reasoning',
      topicId: 'hf-clinical-reasoning',
      title: 'Heart Failure Integrated Clinical Reasoning',
      difficulty: 'advanced' as const,
      minutes: 35,
      objectives: ['Synthesize pathophysiology, investigations, and management in synthetic cases.'],
    },
  ];

  const nodes = steps.map((s) => ({
    id: s.id,
    nodeType: 'topic' as const,
    title: s.title,
    specialty: 'Cardiology',
    topicId: s.topicId,
    intendedDifficulty: s.difficulty,
    learningObjectives: s.objectives,
    sourceReferences: [],
    estimatedStudyMinutes: s.minutes,
    contentOrigin: 'synthetic' as const,
    reviewStatus: 'review-required' as const,
    medicallyReviewed: false as const,
    clinicallyValidated: false as const,
  }));

  const edges = steps.slice(0, -1).map((s, idx) => ({
    id: `edge-hf-${idx + 1}`,
    fromNodeId: s.id,
    toNodeId: steps[idx + 1]!.id,
    relationshipType: 'required-prerequisite' as const,
    rationale: `Foundational progression: "${s.title}" supports understanding "${steps[idx + 1]!.title}" (illustrative synthetic pathway).`,
    contentOrigin: 'synthetic' as const,
    reviewStatus: 'review-required' as const,
    medicallyReviewed: false as const,
    clinicallyValidated: false as const,
  }));

  return LearningGraphSchema.parse({
    id: 'graph-synthetic-heart-failure',
    title: 'Synthetic Heart Failure Foundation-First Pathway (Illustrative)',
    nodes,
    edges,
    contentOrigin: 'synthetic',
    reviewStatus: 'review-required',
    medicallyReviewed: false,
    clinicallyValidated: false,
  });
}
