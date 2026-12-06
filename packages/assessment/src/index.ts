/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export {createSeededRng, normalizeQuestionText, roundToPrecision, seededShuffle} from './utils.js';
export {
  ASSESSMENT_VALIDATION_NOTE,
  validateAssessmentItem,
  validateMcqItem,
  validateOsceStation,
  validateSeqItem,
  type AssessmentValidationContext,
} from './validation.js';
export {
  assembleAssessmentFromBlueprint,
  type BlueprintAssemblyOptions,
  type BlueprintAssemblyResult,
} from './blueprints.js';
export {
  InMemoryQuestionBank,
  type DuplicateQuestionGroup,
  type QuestionBankFilter,
} from './questionBank.js';
export {
  generateAssessmentItemsOffline,
  type OfflineAssessmentGenerationInput,
} from './generation.js';
export {
  cancelAssessmentAttempt,
  createAssessmentAttempt,
  evaluateAssessmentAttempt,
  recordAssessmentResponse,
  startAssessmentAttempt,
  submitAssessmentAttempt,
  toLearnerAttemptSnapshot,
  toLearnerVisibleItem,
  type CreateAttemptInput,
  type LearnerAttemptSnapshot,
  type LearnerProjectionOptions,
} from './attempts.js';
export {
  analyzeSeqFormativeKeywords,
  scoreAssessmentAttempt,
  scoreMcqItem,
  scoreOsceStation,
  scoreSeqItem,
  type ScoreAttemptOptions,
} from './scoring.js';
export {
  generateAssessmentFeedback,
  projectAttemptResults,
  type GenerateFeedbackOptions,
  type ProjectedAttemptResults,
  type ReleasedExplanationProjection,
  type ResultProjectionPolicyOptions,
} from './feedback.js';
export {
  computeAssessmentPerformanceSummary,
  computeCohortItemAnalysis,
  type PerformanceSummaryOptions,
} from './analytics.js';
export {
  runSyntheticAssessmentQualityBenchmark,
  type BenchmarkCaseResult,
  type SyntheticAssessmentQualityBenchmarkReport,
} from './benchmark.js';
