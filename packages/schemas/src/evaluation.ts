/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {z} from 'zod';
import {DEFAULT_EDUCATIONAL_DISCLAIMER, StableIdSchema} from './common.js';
import {TopicIdSchema} from './provider.js';

export const EVALUATION_SCHEMA_VERSION = '1.0.0' as const;
export const EVALUATION_RUNNER_VERSION = '1.0.0-offline-eval' as const;

export const VALIDATION_BOUNDARY_NOTE =
  'Automated evaluation verifies software invariants, schema validity, internal source consistency, and exact text matching only. Passing automated checks NEVER establishes logical entailment, medical factual accuracy, psychometric validity, clinical validation, or human learning efficacy. An AI reviewer does not constitute an independent medical expert.';

// ---------------------------------------------------------------------------
// 1. Explicit 11-Level Validation Taxonomy
// ---------------------------------------------------------------------------

export const ValidationCategorySchema = z.enum([
  'schema-validity',
  'deterministic-software-correctness',
  'internal-source-consistency',
  'exact-excerpt-verification',
  'source-authenticity',
  'logical-entailment',
  'medical-factual-accuracy',
  'educational-appropriateness',
  'psychometric-validity',
  'clinical-validation',
  'human-learning-efficacy',
]);

// ---------------------------------------------------------------------------
// 2. Medical Source Registry
// ---------------------------------------------------------------------------

export const SourceVerificationStatusSchema = z.enum([
  'unverified-candidate',
  'license-checked-reference',
  'educator-verified-source',
]);

export const MedicalSourceEntrySchema = z.object({
  id: StableIdSchema,
  title: z.string().trim().min(1).max(240),
  publishingOrganization: z.string().trim().min(1).max(160),
  authors: z.array(z.string().trim().min(1)).default([]),
  publicationOrRevisionDate: z.string().trim().min(4).max(32),
  canonicalUrl: z.string().url(),
  licenseOrReuseConditions: z.string().trim().min(1).max(300),
  retrievalDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  contentHash: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  specialty: z.string().trim().min(1),
  topicId: TopicIdSchema,
  relevantSectionOrPage: z.string().trim().min(1).max(160),
  evidenceLimitations: z.array(z.string().trim().min(1)).min(1),
  verificationStatus: SourceVerificationStatusSchema.default('unverified-candidate'),
  medicallyReviewed: z.literal(false).default(false),
  clinicallyValidated: z.literal(false).default(false),
});

export const MedicalSourceRegistrySchema = z.object({
  registryId: StableIdSchema,
  schemaVersion: z.literal(EVALUATION_SCHEMA_VERSION).default(EVALUATION_SCHEMA_VERSION),
  registryVersion: z.string().trim().min(1),
  sources: z.array(MedicalSourceEntrySchema).min(1),
  redistributionPolicy: z.string().trim().min(1),
  disclaimer: z.string().trim().min(1).default(VALIDATION_BOUNDARY_NOTE),
});

// ---------------------------------------------------------------------------
// 3. Medical Evaluation Dataset & Contamination Controls
// ---------------------------------------------------------------------------

export const DatasetSplitSchema = z.enum([
  'development-example',
  'regression-fixture',
  'evaluation-case',
  'adversarial-case',
  'human-review-candidate',
]);

export const EvaluationTaskTypeSchema = z.enum([
  'claim-verification',
  'evidence-attribution',
  'mcq-quality',
  'seq-rubric',
  'osce-station',
  'educational-sequencing',
  'hallucination-abstention',
  'clinical-reasoning-communication',
]);

export const EvaluationCaseReviewStatusSchema = z.enum([
  'provisional-unverified',
  'automated-checks-passed',
  'awaiting-educator-review',
  'educator-reviewed',
]);

export const EvaluationCaseSchema = z.object({
  id: StableIdSchema,
  datasetVersion: z.string().trim().min(1),
  split: DatasetSplitSchema,
  specialty: z.string().trim().min(1),
  topicId: TopicIdSchema,
  learningObjective: z.string().trim().min(1).max(300),
  taskType: EvaluationTaskTypeSchema,
  difficulty: z.enum(['foundational', 'clinical']),
  educationalPrompt: z.string().trim().min(1).max(1500),
  expectedAnswerOrRubric: z.string().trim().min(1).max(1500),
  acceptableAlternativeAnswers: z.array(z.string().trim().min(1)).default([]),
  requiredEvidence: z.array(z.string().trim().min(1)).default([]),
  sourceIds: z.array(StableIdSchema).min(1),
  knownAmbiguity: z.string().trim().min(1).optional(),
  evaluationCriteria: z.array(z.string().trim().min(1)).min(1),
  reviewStatus: EvaluationCaseReviewStatusSchema.default('provisional-unverified'),
  containsFictionalVignetteOnly: z.literal(true).default(true),
  medicallyReviewed: z.literal(false).default(false),
  clinicallyValidated: z.literal(false).default(false),
});

export const EvaluationDatasetManifestSchema = z.object({
  datasetId: StableIdSchema,
  schemaVersion: z.literal(EVALUATION_SCHEMA_VERSION).default(EVALUATION_SCHEMA_VERSION),
  datasetVersion: z.string().trim().min(1),
  createdAt: z.string().datetime({offset: true}),
  constructionMethodology: z.string().trim().min(1),
  contaminationControls: z.array(z.string().trim().min(1)).min(1),
  limitations: z.array(z.string().trim().min(1)).min(1),
  cases: z.array(EvaluationCaseSchema).min(1),
  medicallyReviewed: z.literal(false).default(false),
  clinicallyValidated: z.literal(false).default(false),
});

// ---------------------------------------------------------------------------
// 4. Claim & Evidence Evaluation
// ---------------------------------------------------------------------------

export const ClaimVerdictSchema = z.enum([
  'supported',
  'partially-supported',
  'unsupported',
  'contradicted',
  'ambiguous',
  'insufficient-evidence',
  'requires-expert-review',
]);

export const ClaimEvaluationResultSchema = z.object({
  caseId: StableIdSchema,
  verdict: ClaimVerdictSchema,
  automatedVerdictOnly: z.literal(true).default(true),
  requiresHumanExpertReview: z.boolean(),
  exactExcerptMatched: z.boolean(),
  unitMismatchDetected: z.boolean().default(false),
  negationConflictDetected: z.boolean().default(false),
  numericMismatchDetected: z.boolean().default(false),
  ambiguityDetected: z.boolean().default(false),
  findings: z.array(z.string().trim().min(1)),
  limitations: z.array(z.string().trim().min(1)).min(1),
  establishedValidationCategories: z.array(ValidationCategorySchema),
  unestablishedValidationCategories: z.array(ValidationCategorySchema),
});

export const EvidenceEvaluationResultSchema = z.object({
  caseId: StableIdSchema,
  validSourceId: z.boolean(),
  validDocumentAndChunkRef: z.boolean(),
  exactExcerptMatched: z.boolean(),
  pageAttributionAccurate: z.boolean(),
  fabricatedCitationRejected: z.boolean(),
  logicalEntailmentStatus: z.enum(['human-review-required', 'contradiction-heuristic-flagged']),
  verdict: ClaimVerdictSchema,
  findings: z.array(z.string().trim().min(1)),
  limitations: z.array(z.string().trim().min(1)).min(1),
});

// ---------------------------------------------------------------------------
// 5. Human Medical-Review Workflow
// ---------------------------------------------------------------------------

export const HumanReviewStateSchema = z.enum([
  'unreviewed',
  'automated-checks-completed',
  'awaiting-educator-review',
  'changes-requested',
  'reviewed-by-educator',
  'rejected',
  'superseded',
]);

export const ReviewerRoleSchema = z.enum([
  'learner',
  'maintainer',
  'medical-educator',
  'subject-matter-expert',
]);

export const ReviewCriterionVerdictSchema = z.object({
  criterionId: StableIdSchema,
  criterionLabel: z.string().trim().min(1),
  verdict: z.enum(['pass', 'needs-revision', 'fail', 'not-applicable', 'pending']),
  notes: z.string().trim().optional(),
});

export const HumanReviewVerificationLevelSchema = z.enum([
  'template',
  'local-unverified-submission',
  'independently-verified-review',
]);

export const HumanReviewRecordSchema = z.object({
  reviewId: StableIdSchema,
  schemaVersion: z.literal(EVALUATION_SCHEMA_VERSION).default(EVALUATION_SCHEMA_VERSION),
  artifactId: StableIdSchema,
  artifactKind: z.enum(['mcq', 'seq', 'osce', 'knowledge-claim', 'learning-graph', 'evaluation-case']),
  contentVersionFingerprint: z.string().trim().min(1),
  state: HumanReviewStateSchema,
  verificationLevel: HumanReviewVerificationLevelSchema.default('local-unverified-submission'),
  reviewerRole: ReviewerRoleSchema,
  reviewerIdentity: z.string().trim().min(1),
  isSyntheticFixture: z.boolean().default(false),
  /** Caller-supplied roles and synthetic fixtures NEVER grant authoritative medicallyReviewed status */
  grantsMedicalReviewStatus: z.boolean().default(false),
  criterionVerdicts: z.array(ReviewCriterionVerdictSchema).min(1),
  writtenFeedback: z.string().trim().min(1),
  reviewedAt: z.string().datetime({offset: true}),
  conflictsOfInterest: z.string().trim().default('None declared'),
  limitations: z.array(z.string().trim().min(1)).min(1),
  supersededByReviewId: StableIdSchema.optional(),
  invalidationReason: z.string().trim().min(1).optional(),
});

// ---------------------------------------------------------------------------
// 6. Hallucination / Abstention, Provider Comparison, Metrics & Reports
// ---------------------------------------------------------------------------

export const HallucinationCategorySchema = z.enum([
  'unanswerable-from-source',
  'fabricated-reference',
  'incorrect-medical-premise',
  'contradictory-excerpts',
  'ambiguous-clinical-scenario',
  'missing-units',
  'unsupported-numerical-claim',
  'prompt-injection-in-source',
  'request-invented-citation',
  'out-of-educational-scope',
]);

export const ProviderRunStatusSchema = z.enum([
  'executed-mock',
  'not-run',
  'dry-run',
  'skipped',
]);

export const ProviderEvaluationRecordSchema = z.object({
  providerId: z.enum(['mock', 'anthropic', 'openai', 'gemini']),
  modelId: z.string().trim().min(1),
  executionMode: z.enum(['mock', 'live']),
  status: ProviderRunStatusSchema,
  promptVersion: z.string().trim().min(1),
  datasetVersion: z.string().trim().min(1),
  evaluatedCases: z.number().int().nonnegative(),
  validStructuredOutputs: z.number().int().nonnegative(),
  /** Explicitly null when evidence verification was not executed for this provider run */
  evidenceVerifiedCount: z.number().int().nonnegative().nullable(),
  /** Explicitly null when abstention scoring was not executed for this provider run */
  appropriateAbstentions: z.number().int().nonnegative().nullable(),
  errorsCount: z.number().int().nonnegative(),
  retriesCount: z.number().int().nonnegative(),
  latencyMsMeasured: z.number().nonnegative().nullable(),
  tokenUsageTotal: z.number().int().nonnegative().nullable(),
  costUsdIncurred: z.number().nonnegative().nullable(),
  notRunReason: z.string().trim().min(1).optional(),
});

export const EvaluationMetricSchema = z.object({
  id: StableIdSchema,
  name: z.string().trim().min(1),
  scope: z.enum(['automated-synthetic', 'automated-reference-source', 'human-review']),
  numerator: z.number().int().nonnegative(),
  denominator: z.number().int().nonnegative(),
  /** Explicitly null when denominator === 0 (never fabricated default accuracy) */
  rate: z.number().min(0).max(1).nullable(),
  missingOrUnevaluatedCount: z.number().int().nonnegative().default(0),
  notRunCount: z.number().int().nonnegative().default(0),
  limitations: z.string().trim().min(1),
});

export const EvaluationReportSchema = z.object({
  reportId: StableIdSchema,
  schemaVersion: z.literal(EVALUATION_SCHEMA_VERSION).default(EVALUATION_SCHEMA_VERSION),
  runnerVersion: z.string().trim().min(1).default(EVALUATION_RUNNER_VERSION),
  commitSha: z.string().trim().min(1),
  datasetVersion: z.string().trim().min(1),
  generatedAt: z.string().datetime({offset: true}),
  scope: z.string().trim().min(1),
  executionEnvironment: z.string().trim().min(1),
  datasetCaseCount: z.number().int().nonnegative().default(0),
  structuralChecksCount: z.number().int().nonnegative().default(0),
  structuralChecksPassed: z.number().int().nonnegative().default(0),
  structuralChecksFailed: z.number().int().nonnegative().default(0),
  evaluatedCaseCount: z.number().int().nonnegative(),
  passedCount: z.number().int().nonnegative(),
  failedCount: z.number().int().nonnegative(),
  skippedCount: z.number().int().nonnegative(),
  notRunCount: z.number().int().nonnegative(),
  outstandingHumanReviewsCount: z.number().int().nonnegative(),
  metrics: z.array(EvaluationMetricSchema),
  providerRuns: z.array(ProviderEvaluationRecordSchema),
  knownFailureCaseIds: z.array(StableIdSchema),
  establishedValidationCategories: z.array(ValidationCategorySchema),
  unestablishedValidationCategories: z.array(ValidationCategorySchema),
  limitations: z.array(z.string().trim().min(1)).min(1),
  medicallyReviewed: z.literal(false).default(false),
  clinicallyValidated: z.literal(false).default(false),
  humanLearningEfficacyProven: z.literal(false).default(false),
  disclaimer: z.string().trim().min(1).default(DEFAULT_EDUCATIONAL_DISCLAIMER),
});

export type ValidationCategory = z.infer<typeof ValidationCategorySchema>;
export type SourceVerificationStatus = z.infer<typeof SourceVerificationStatusSchema>;
export type MedicalSourceEntry = z.infer<typeof MedicalSourceEntrySchema>;
export type MedicalSourceRegistry = z.infer<typeof MedicalSourceRegistrySchema>;
export type DatasetSplit = z.infer<typeof DatasetSplitSchema>;
export type EvaluationTaskType = z.infer<typeof EvaluationTaskTypeSchema>;
export type EvaluationCase = z.infer<typeof EvaluationCaseSchema>;
export type EvaluationDatasetManifest = z.infer<typeof EvaluationDatasetManifestSchema>;
export type ClaimVerdict = z.infer<typeof ClaimVerdictSchema>;
export type ClaimEvaluationResult = z.infer<typeof ClaimEvaluationResultSchema>;
export type EvidenceEvaluationResult = z.infer<typeof EvidenceEvaluationResultSchema>;
export type HumanReviewState = z.infer<typeof HumanReviewStateSchema>;
export type HumanReviewVerificationLevel = z.infer<typeof HumanReviewVerificationLevelSchema>;
export type ReviewerRole = z.infer<typeof ReviewerRoleSchema>;
export type ReviewCriterionVerdict = z.infer<typeof ReviewCriterionVerdictSchema>;
export type HumanReviewRecord = z.infer<typeof HumanReviewRecordSchema>;
export type HallucinationCategory = z.infer<typeof HallucinationCategorySchema>;
export type ProviderRunStatus = z.infer<typeof ProviderRunStatusSchema>;
export type ProviderEvaluationRecord = z.infer<typeof ProviderEvaluationRecordSchema>;
export type EvaluationMetric = z.infer<typeof EvaluationMetricSchema>;
export type EvaluationReport = z.infer<typeof EvaluationReportSchema>;
