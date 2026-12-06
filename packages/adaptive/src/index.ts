/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export {
  MASTERY_ALGORITHM_METADATA,
  calculateMasteryFromEvidence,
  classifyEvidenceSufficiency,
  classifyMasteryStatus,
  computeBetaUncertainty,
  computeEvidenceWeight,
  type MasteryCalculationResult,
} from './mastery.js';

export {
  computeLearnerProgressSnapshot,
  createEmptyConceptMasteryState,
  createEmptyTopicMasteryState,
  createLearnerKnowledgeState,
  grantPrerequisiteOverride,
  updateLearnerPreferences,
  type CreateLearnerStateInput,
} from './learnerModel.js';

export {
  ingestAssessmentAttemptEvidence,
  recomputeLearnerMasteryStates,
  type IngestAssessmentEvidenceInput,
  type IngestAssessmentEvidenceResult,
} from './evidenceUpdates.js';

export {
  buildAttemptItemKey,
  buildDistractorIdentityKey,
  buildStructuredEvidenceId,
  computeExposureGroupKey,
  computeItemContentVersion,
  parseAttemptItemKey,
} from './itemIdentity.js';

export {
  createSyntheticHeartFailureLearningGraph,
  evaluatePrerequisiteReadiness,
  topologicalSortLearningGraph,
  validateLearningGraph,
  type LearningGraphValidationResult,
  type PrerequisiteCheckEntry,
  type PrerequisiteReadinessReport,
} from './learningGraph.js';

export {
  detectKnowledgeGaps,
  type DetectKnowledgeGapsOptions,
} from './knowledgeGaps.js';

export {
  SPACED_REPETITION_LIMITATIONS,
  buildReviewSchedule,
  createInitialReviewState,
  recordReviewEvent,
  replayReviewHistory,
} from './spacedRepetition.js';

export {
  calculateLearningPriorities,
  type CalculatePrioritiesOptions,
} from './prioritization.js';

export {
  generateLearningRecommendations,
  type AvailableResourceSummary,
  type GenerateRecommendationsOptions,
} from './recommendations.js';

export {
  generateAdaptiveStudyPlan,
  validateAdaptiveStudyPlan,
  type GenerateAdaptiveStudyPlanOptions,
  type StudyPlanValidationConstraints,
} from './scheduling.js';

export {
  selectTargetedReassessmentItems,
  type SelectReassessmentOptions,
} from './reassessment.js';

export {
  appendLearningEvent,
  assertLearnerStateWithinCapacity,
  exportLearningHistory,
  importUntrustedPracticeHistory,
  replayLearningHistory,
  type ImportHistoryBounds,
  type LearnerStateCapacityBounds,
} from './learningHistory.js';

export {
  runSyntheticAdaptiveBenchmark,
  type AdaptiveBenchmarkReport,
  type AdaptiveSimulationCaseResult,
} from './simulations.js';
