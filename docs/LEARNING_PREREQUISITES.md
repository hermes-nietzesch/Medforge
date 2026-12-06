# Learning Prerequisites & Curriculum Graphs

> **Prototype Note:** Built-in sample graphs (such as `createSyntheticHeartFailureLearningGraph()`) are explicitly marked `medicallyReviewed: false` and `contentOrigin: 'synthetic'` for developer testing and architectural validation only.

## 1. Directed Acyclic Learning Graph (`LearningGraph`)

MedForge models medical curriculum dependencies as a validated Directed Acyclic Graph (DAG):

- **`LearningGraphNode`**: Represents a curriculum unit with `id`, `topicId`, `title`, `specialty`, `conceptIds`, `difficultyTier` (`foundational`, `intermediate`, `advanced`), `estimatedStudyMinutes`, and `medicallyReviewed`.
- **`LearningPrerequisite`**: Directed edge `{ prerequisiteNodeId, dependentNodeId, strength: 'required' | 'recommended', minMasteryThreshold, rationale }`.

## 2. Structural Validation & Cycle Detection

`validateLearningGraph(graph)` enforces:

1. Unique node IDs.
2. All edge endpoints (`prerequisiteNodeId`, `dependentNodeId`) reference existing nodes.
3. No self-loops (`prerequisiteNodeId === dependentNodeId`).
4. **Cycle Detection (Kahn's Algorithm / DFS):** Any cycle causes validation failure (`valid: false`) with explicit diagnostic errors and prevents `topologicalSortLearningGraph(graph)` from returning an invalid pathway.
5. **Deterministic Topological Ordering:** `topologicalSortLearningGraph(graph)` breaks ties deterministically by `difficultyTier` (`foundational` -> `intermediate` -> `advanced`) and then `id`, ensuring reproducible pathways across runs.

## 3. Foundation-First Readiness & Explicit Learner Overrides

`evaluatePrerequisiteReadiness(graph, learnerState, targetNodeId)` evaluates all transitive `required` prerequisites of `targetNodeId`:

- A prerequisite node is satisfied if its topic's `masteryScore` is non-null, meets `minMasteryThreshold` (default `0.65`), and has sufficient or emerging evidence — **or** if the learner has explicitly granted a recorded override (`grantPrerequisiteOverride(state, nodeId, reason)`).
- If any required prerequisite is unmet, `ready: false` is returned along with `unmetPrerequisiteNodeIds` and `recommendedFirstNodeId` (the earliest unmet foundational node in topological order).
- **Anti-Trap Protection:** `AdaptiveLearningPolicy.maxPrerequisiteChainDepth` (default `4`) caps how deep prerequisite chaining pushes a learner before surfacing an explicit override option, respecting adult learner autonomy while keeping the gap transparently documented.
