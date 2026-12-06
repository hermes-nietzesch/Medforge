/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {z} from 'zod';
import {
  ASSESSMENT_SCHEMA_VERSION,
  AssessmentDifficultySchema,
  AssessmentReviewStatusSchema,
  CognitiveLevelSchema,
} from './assessment.js';
import {
  DEFAULT_EDUCATIONAL_DISCLAIMER,
  StableIdSchema,
  TimeOfDaySchema,
} from './common.js';
import {
  EvidenceReferenceSchema,
  KnowledgeContentOriginSchema,
} from './knowledge.js';
import {TopicIdSchema} from './provider.js';

export const ADAPTIVE_SCHEMA_VERSION = '1.0.0' as const;
export const ADAPTIVE_ALGORITHM_VERSION = '1.0.0-beta-bernoulli-sm2' as const;
export const SPACED_REPETITION_ALGORITHM_VERSION = '1.0.0-sm2-deterministic' as const;

export const ADAPTIVE_EDUCATIONAL_DISCLAIMER =
  'Educational adaptive learning prototype only. Estimated mastery and recommendations reflect observed educational interactions and NEVER establish clinical competency, medical accuracy, or psychometric calibration.';

// ---------------------------------------------------------------------------
// 1. Policy & Learner Profile / Preferences
// ---------------------------------------------------------------------------

export const AdaptiveLearningPolicyBaseSchema = z.object({
    schemaVersion: z.literal(ADAPTIVE_SCHEMA_VERSION).default(ADAPTIVE_SCHEMA_VERSION),
    algorithmVersion: z.string().trim().min(1).default(ADAPTIVE_ALGORITHM_VERSION),
    /** Beta-Bernoulli prior parameters (alpha0, beta0) encoding initial uncertainty */
    priorAlpha: z.number().positive().default(1),
    priorBeta: z.number().positive().default(1),
    /** Minimum effective observations before mastery is considered 'sufficient' */
    sufficientObservationThreshold: z.number().int().min(1).max(50).default(3),
    /** Minimum effective observations for 'emerging' evidence */
    emergingObservationThreshold: z.number().int().min(1).max(50).default(1),
    /** Minimum distinct assessed items required before evidence is 'sufficient' or 'strong-observed-performance' */
    minDistinctItemsForSufficient: z.number().int().min(1).max(20).default(2),
    /** Evidence weights by assessment item type (heuristic, uncalibrated) */
    itemTypeWeights: z
      .object({
        mcq: z.number().positive().max(5).default(1.0),
        seq: z.number().positive().max(5).default(1.5),
        osce: z.number().positive().max(5).default(2.0),
      })
      .default({mcq: 1.0, seq: 1.5, osce: 2.0}),
    /** Mode multiplier distinguishing administered vs practice attempts */
    modeWeights: z
      .object({
        administered: z.number().positive().max(2).default(1.0),
        practice: z.number().positive().max(2).default(0.5),
      })
      .default({administered: 1.0, practice: 0.5}),
    /** Content provenance & review multipliers (unreviewed/AI/synthetic discounted) */
    originWeights: z
      .object({
        'educator-reviewed-prototype': z.number().positive().max(2).default(1.0),
        'review-required': z.number().positive().max(2).default(0.65),
        synthetic: z.number().positive().max(2).default(0.6),
        'ai-generated': z.number().positive().max(2).default(0.5),
      })
      .default({
        'educator-reviewed-prototype': 1.0,
        'review-required': 0.65,
        synthetic: 0.6,
        'ai-generated': 0.5,
      }),
    /** Repeated exposure to the exact same itemId decays by factor^(exposure-1) and caps */
    repeatedItemDecayFactor: z.number().min(0).max(1).default(0.35),
    maxCountedExposuresPerItem: z.number().int().min(1).max(10).default(2),
    /** Spaced repetition interval bounds (days) */
    minReviewIntervalDays: z.number().positive().default(1),
    maxReviewIntervalDays: z.number().positive().default(180),
    /** Foundation-first readiness threshold (0..1) */
    prerequisiteReadinessThreshold: z.number().min(0).max(1).default(0.65),
    /** Maximum consecutive prerequisite recommendations before allowing explicit override prompt */
    maxPrerequisiteChainDepth: z.number().int().min(1).max(10).default(4),
    /** Bounded priority component weights (must be non-negative) */
    priorityWeights: z
      .object({
        knowledgeGap: z.number().min(0).max(1).default(0.3),
        prerequisiteImportance: z.number().min(0).max(1).default(0.2),
        examUrgency: z.number().min(0).max(1).default(0.15),
        overdueReview: z.number().min(0).max(1).default(0.15),
        learnerImportance: z.number().min(0).max(1).default(0.1),
        evidenceNeed: z.number().min(0).max(1).default(0.1),
      })
      .default({
        knowledgeGap: 0.3,
        prerequisiteImportance: 0.2,
        examUrgency: 0.15,
        overdueReview: 0.15,
        learnerImportance: 0.1,
        evidenceNeed: 0.1,
      }),
    clinicallyValidated: z.literal(false).default(false),
    disclaimer: z.string().trim().min(1).default(ADAPTIVE_EDUCATIONAL_DISCLAIMER),
  });

export const AdaptiveLearningPolicyPatchSchema = AdaptiveLearningPolicyBaseSchema.partial();

export const AdaptiveLearningPolicySchema = AdaptiveLearningPolicyBaseSchema.superRefine(
  (policy, ctx) => {
    if (policy.maxReviewIntervalDays < policy.minReviewIntervalDays) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'maxReviewIntervalDays must be >= minReviewIntervalDays',
        path: ['maxReviewIntervalDays'],
      });
    }
    if (policy.sufficientObservationThreshold < policy.emergingObservationThreshold) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'sufficientObservationThreshold must be >= emergingObservationThreshold',
        path: ['sufficientObservationThreshold'],
      });
    }
  },
);

export const PreferredStudyWindowSchema = z.object({
  startTime: TimeOfDaySchema,
  endTime: TimeOfDaySchema,
  label: z.string().trim().min(1).max(60).optional(),
});

export const ExamTargetSchema = z.object({
  id: StableIdSchema,
  title: z.string().trim().min(1).max(120),
  examDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD date'),
  targetTopicIds: z.array(TopicIdSchema).default([]),
  targetSpecialties: z.array(z.string().trim().min(1)).default([]),
});

export const LearnerPreferencesSchema = z.object({
  dailyAvailableMinutes: z.number().int().min(15).max(480).default(90),
  maxSessionMinutes: z.number().int().min(15).max(120).default(45),
  minBreakMinutes: z.number().int().min(5).max(60).default(10),
  preferredStudyWindows: z.array(PreferredStudyWindowSchema).default([]),
  clinicalPostingStart: TimeOfDaySchema.optional(),
  clinicalPostingEnd: TimeOfDaySchema.optional(),
  topicImportanceOverrides: z.record(TopicIdSchema, z.number().min(0).max(1)).default({}),
  examTargets: z.array(ExamTargetSchema).default([]),
  allowPrerequisiteSkipOverrides: z.boolean().default(true),
  preferredGoal: z
    .enum(['foundation-building', 'exam-preparation', 'balanced-revision', 'gap-remediation'])
    .default('foundation-building'),
});

export const LearnerProfileSchema = z.object({
  id: StableIdSchema,
  schemaVersion: z.literal(ADAPTIVE_SCHEMA_VERSION).default(ADAPTIVE_SCHEMA_VERSION),
  /** Non-PII opaque display handle (avoid storing real names or personal identifiers) */
  displayLabel: z.string().trim().min(1).max(80).default('Medical Learner'),
  trainingStage: z
    .enum(['pre-clinical', 'clinical-clerkship', 'exam-candidate', 'self-directed'])
    .default('pre-clinical'),
  targetSpecialties: z.array(z.string().trim().min(1)).default([]),
  preferences: LearnerPreferencesSchema.default(() => LearnerPreferencesSchema.parse({})),
  createdAt: z.string().datetime({offset: true}),
  updatedAt: z.string().datetime({offset: true}),
  educationalUseOnly: z.literal(true).default(true),
  clinicallyValidated: z.literal(false).default(false),
  disclaimer: z.string().trim().min(1).default(ADAPTIVE_EDUCATIONAL_DISCLAIMER),
});

// ---------------------------------------------------------------------------
// 2. Mastery Status, Evidence, Updates & Learner Knowledge State
// ---------------------------------------------------------------------------

/**
 * Explicitly avoids definitive clinical competency labels (e.g. "clinically competent").
 */
export const MasteryStatusSchema = z.enum([
  'unknown',
  'not-introduced',
  'introduced',
  'developing',
  'strengthening',
  'review-recommended',
  'strong-observed-performance',
]);

export const EvidenceSufficiencySchema = z.enum([
  'none',
  'insufficient',
  'emerging',
  'sufficient',
]);

export const MasteryEvidenceOriginSchema = z.enum([
  'administered-assessment',
  'practice-assessment',
  'manual-evaluation',
  'manual-evaluation-revision',
  'imported-practice-record',
]);

export const MasteryEvidenceSchema = z.object({
  evidenceId: StableIdSchema,
  schemaVersion: z.literal(ADAPTIVE_SCHEMA_VERSION).default(ADAPTIVE_SCHEMA_VERSION),
  attemptId: StableIdSchema,
  itemId: StableIdSchema,
  /** Content-derived canonical version fingerprint (distinct from itemSchemaVersion) */
  itemVersion: z.string().trim().min(1).default(ASSESSMENT_SCHEMA_VERSION),
  itemContentVersion: z.string().trim().min(1).optional(),
  itemSchemaVersion: z.string().trim().min(1).default(ASSESSMENT_SCHEMA_VERSION),
  /** Canonical exposure identity resistant to superficial itemId/metadata renames */
  exposureGroupKey: z.string().trim().min(1).optional(),
  itemType: z.enum(['mcq', 'seq', 'osce']),
  specialty: z.string().trim().min(1),
  topicId: TopicIdSchema,
  conceptIds: z.array(StableIdSchema).default([]),
  assessmentMode: z.enum(['administered', 'practice']),
  evidenceOrigin: MasteryEvidenceOriginSchema,
  contentOrigin: KnowledgeContentOriginSchema,
  reviewStatus: AssessmentReviewStatusSchema,
  intendedDifficulty: AssessmentDifficultySchema,
  cognitiveLevel: CognitiveLevelSchema,
  /** Fractional score in [0, 1] computed from validated assessment scoring */
  normalizedScore: z.number().min(0).max(1),
  marksAwarded: z.number().nonnegative(),
  marksAvailable: z.number().positive(),
  isCorrect: z.boolean().nullable(),
  isPartialCredit: z.boolean().default(false),
  responseOutcome: z
    .enum(['answered', 'unanswered', 'deliberate-omission', 'pending-manual'])
    .default('answered'),
  /** Explicit monotonic revision sequence (0 = initial, 1+ = subsequent revisions) */
  revisionSequence: z.number().int().nonnegative().default(0),
  /** Revision identifier when derived from a revised manual evaluation */
  revisionId: StableIdSchema.optional(),
  supersedesEvidenceId: StableIdSchema.optional(),
  supersededByEvidenceId: StableIdSchema.optional(),
  /** Number of prior exposures to this item/exposure group (1 = first exposure) */
  itemExposureCount: z.number().int().min(1).default(1),
  /** Weight before repeated-item decay and final effective weight */
  baseWeight: z.number().nonnegative(),
  effectiveWeight: z.number().nonnegative(),
  selectedDistractorId: StableIdSchema.optional(),
  /** Structured distractor identity namespaced by item content version and option identity */
  distractorIdentityKey: z.string().trim().min(1).optional(),
  sourceDocumentIds: z.array(StableIdSchema).default([]),
  /** Immutable original observation timestamp */
  observedAt: z.string().datetime({offset: true}),
  /** Separate timestamp when this record was produced by an evaluation revision */
  revisedAt: z.string().datetime({offset: true}).optional(),
  isImportedUnverified: z.boolean().default(false),
  algorithmVersion: z.string().trim().min(1).default(ADAPTIVE_ALGORITHM_VERSION),
  medicallyReviewed: z.literal(false).default(false),
  clinicallyValidated: z.literal(false).default(false),
});

export const MasteryUpdateSchema = z.object({
  id: StableIdSchema,
  targetKind: z.enum(['topic', 'concept']),
  targetId: StableIdSchema,
  evidenceId: StableIdSchema,
  supersededEvidenceId: StableIdSchema.optional(),
  previousMasteryEstimate: z.number().min(0).max(1).nullable(),
  newMasteryEstimate: z.number().min(0).max(1).nullable(),
  previousUncertainty: z.number().min(0).max(1),
  newUncertainty: z.number().min(0).max(1),
  previousStatus: MasteryStatusSchema,
  newStatus: MasteryStatusSchema,
  reason: z.string().trim().min(1),
  algorithmVersion: z.string().trim().min(1).default(ADAPTIVE_ALGORITHM_VERSION),
  updatedAt: z.string().datetime({offset: true}),
});

export const ConceptMasteryStateSchema = z.object({
  conceptId: StableIdSchema,
  topicId: TopicIdSchema,
  specialty: z.string().trim().min(1),
  status: MasteryStatusSchema.default('unknown'),
  /** Explicitly null when unassessed — an unassessed concept is NEVER assigned 0 mastery */
  estimatedMastery: z.number().min(0).max(1).nullable(),
  /** Posterior standard deviation / uncertainty proxy in [0, 1] */
  uncertainty: z.number().min(0).max(1),
  alpha: z.number().positive(),
  beta: z.number().positive(),
  observationCount: z.number().int().nonnegative(),
  effectiveObservationCount: z.number().int().nonnegative().default(0),
  distinctItemCount: z.number().int().nonnegative().default(0),
  effectiveObservationWeight: z.number().nonnegative(),
  correctCount: z.number().int().nonnegative(),
  incorrectCount: z.number().int().nonnegative(),
  partialCreditCount: z.number().int().nonnegative(),
  unansweredCount: z.number().int().nonnegative().default(0),
  deliberateOmissionCount: z.number().int().nonnegative().default(0),
  pendingEvaluationCount: z.number().int().nonnegative(),
  evidenceSufficiency: EvidenceSufficiencySchema,
  lastReviewedAt: z.string().datetime({offset: true}).optional(),
  lastAssessedAt: z.string().datetime({offset: true}).optional(),
  lastAttemptedAt: z.string().datetime({offset: true}).optional(),
  reviewPriority: z.number().min(0).max(1).default(0),
  evidenceIds: z.array(StableIdSchema).default([]),
  medicallyValidated: z.literal(false).default(false),
  clinicallyValidated: z.literal(false).default(false),
});

export const TopicMasteryStateSchema = z.object({
  topicId: TopicIdSchema,
  specialty: z.string().trim().min(1),
  status: MasteryStatusSchema.default('unknown'),
  /** Explicitly null when unassessed — an unassessed topic is NEVER assigned 0 mastery */
  estimatedMastery: z.number().min(0).max(1).nullable(),
  uncertainty: z.number().min(0).max(1),
  alpha: z.number().positive(),
  beta: z.number().positive(),
  observationCount: z.number().int().nonnegative(),
  effectiveObservationCount: z.number().int().nonnegative().default(0),
  distinctItemCount: z.number().int().nonnegative().default(0),
  effectiveObservationWeight: z.number().nonnegative(),
  correctCount: z.number().int().nonnegative(),
  incorrectCount: z.number().int().nonnegative(),
  partialCreditCount: z.number().int().nonnegative(),
  unansweredCount: z.number().int().nonnegative().default(0),
  deliberateOmissionCount: z.number().int().nonnegative().default(0),
  pendingEvaluationCount: z.number().int().nonnegative(),
  administeredObservationCount: z.number().int().nonnegative().default(0),
  practiceObservationCount: z.number().int().nonnegative().default(0),
  evidenceSufficiency: EvidenceSufficiencySchema,
  lastReviewedAt: z.string().datetime({offset: true}).optional(),
  lastAssessedAt: z.string().datetime({offset: true}).optional(),
  lastAttemptedAt: z.string().datetime({offset: true}).optional(),
  reviewPriority: z.number().min(0).max(1).default(0),
  conceptIds: z.array(StableIdSchema).default([]),
  evidenceIds: z.array(StableIdSchema).default([]),
  medicallyValidated: z.literal(false).default(false),
  clinicallyValidated: z.literal(false).default(false),
});

// ---------------------------------------------------------------------------
// 3. Learning Graph & Prerequisites
// ---------------------------------------------------------------------------

export const LearningGraphNodeSchema = z.object({
  id: StableIdSchema,
  nodeType: z.enum(['specialty', 'topic', 'concept']),
  title: z.string().trim().min(1).max(160),
  specialty: z.string().trim().min(1),
  topicId: TopicIdSchema.optional(),
  conceptId: StableIdSchema.optional(),
  intendedDifficulty: AssessmentDifficultySchema.default('foundational'),
  learningObjectives: z.array(z.string().trim().min(1)).default([]),
  sourceReferences: z.array(EvidenceReferenceSchema).default([]),
  estimatedStudyMinutes: z.number().int().min(5).max(240).default(25),
  contentOrigin: KnowledgeContentOriginSchema.default('synthetic'),
  reviewStatus: AssessmentReviewStatusSchema.default('review-required'),
  medicallyReviewed: z.literal(false).default(false),
  clinicallyValidated: z.literal(false).default(false),
});

export const LearningPrerequisiteSchema = z.object({
  id: StableIdSchema,
  fromNodeId: StableIdSchema,
  toNodeId: StableIdSchema,
  relationshipType: z.enum([
    'required-prerequisite',
    'recommended-background',
    'related-topic',
  ]),
  rationale: z.string().trim().min(1).max(400),
  contentOrigin: KnowledgeContentOriginSchema.default('synthetic'),
  reviewStatus: AssessmentReviewStatusSchema.default('review-required'),
  medicallyReviewed: z.literal(false).default(false),
  clinicallyValidated: z.literal(false).default(false),
});

export const LearningGraphSchema = z.object({
  id: StableIdSchema,
  schemaVersion: z.literal(ADAPTIVE_SCHEMA_VERSION).default(ADAPTIVE_SCHEMA_VERSION),
  title: z.string().trim().min(1).max(160),
  nodes: z.array(LearningGraphNodeSchema).min(1),
  edges: z.array(LearningPrerequisiteSchema).default([]),
  contentOrigin: KnowledgeContentOriginSchema.default('synthetic'),
  reviewStatus: AssessmentReviewStatusSchema.default('review-required'),
  medicallyReviewed: z.literal(false).default(false),
  clinicallyValidated: z.literal(false).default(false),
  disclaimer: z.string().trim().min(1).default(ADAPTIVE_EDUCATIONAL_DISCLAIMER),
});

// ---------------------------------------------------------------------------
// 4. Knowledge Gaps
// ---------------------------------------------------------------------------

export const KnowledgeGapCategorySchema = z.enum([
  'insufficient-evidence',
  'consistently-weak',
  'missing-prerequisite',
  'repeated-misconception',
  'review-overdue',
  'pending-manual-grading',
  'conflicting-observations',
  'unavailable-materials',
]);

export const KnowledgeGapSchema = z.object({
  id: StableIdSchema,
  targetKind: z.enum(['topic', 'concept']),
  targetId: StableIdSchema,
  specialty: z.string().trim().min(1),
  category: KnowledgeGapCategorySchema,
  supportingEvidenceIds: z.array(StableIdSchema).default([]),
  evidenceSufficiency: EvidenceSufficiencySchema,
  priority: z.number().min(0).max(1),
  recommendedNextAction: z.string().trim().min(1),
  explanation: z.string().trim().min(1),
  limitations: z.array(z.string().trim().min(1)).min(1),
  clinicallyValidated: z.literal(false).default(false),
});

// ---------------------------------------------------------------------------
// 5. Spaced Repetition
// ---------------------------------------------------------------------------

export const ReviewCardSchema = z.object({
  id: StableIdSchema,
  schemaVersion: z.literal(ADAPTIVE_SCHEMA_VERSION).default(ADAPTIVE_SCHEMA_VERSION),
  topicId: TopicIdSchema,
  conceptId: StableIdSchema.optional(),
  specialty: z.string().trim().min(1),
  promptSummary: z.string().trim().min(1).max(300),
  sourceDocumentIds: z.array(StableIdSchema).default([]),
  evidenceReferences: z.array(EvidenceReferenceSchema).default([]),
  estimatedMinutes: z.number().int().min(1).max(60).default(5),
  createdAt: z.string().datetime({offset: true}),
  medicallyReviewed: z.literal(false).default(false),
  clinicallyValidated: z.literal(false).default(false),
});

export const ReviewOutcomeOriginSchema = z.enum([
  'self-reported-recall',
  'assessment-derived',
  'manually-evaluated',
]);

export const ReviewEventSchema = z.object({
  eventId: StableIdSchema,
  cardId: StableIdSchema,
  /** SM-2 quality rating 0..5 (0=complete blackout, 3=recalled with difficulty, 5=clear recall) */
  quality: z.number().int().min(0).max(5),
  outcomeOrigin: ReviewOutcomeOriginSchema,
  /** Optional linked assessment attempt/item when derived from objective assessment */
  assessmentAttemptId: StableIdSchema.optional(),
  assessmentItemId: StableIdSchema.optional(),
  reviewedAt: z.string().datetime({offset: true}),
  durationSeconds: z.number().int().nonnegative().optional(),
});

export const ReviewStateSchema = z.object({
  cardId: StableIdSchema,
  topicId: TopicIdSchema,
  conceptId: StableIdSchema.optional(),
  algorithmVersion: z.string().trim().min(1).default(SPACED_REPETITION_ALGORITHM_VERSION),
  repetitions: z.number().int().nonnegative().default(0),
  easeFactor: z.number().min(1.3).max(3.5).default(2.5),
  intervalDays: z.number().nonnegative().default(0),
  lastReviewedAt: z.string().datetime({offset: true}).optional(),
  nextReviewAt: z.string().datetime({offset: true}),
  lastOutcomeOrigin: ReviewOutcomeOriginSchema.optional(),
  processedEventIds: z.array(StableIdSchema).default([]),
  history: z.array(ReviewEventSchema).default([]),
});

export const ReviewScheduleSchema = z.object({
  asOf: z.string().datetime({offset: true}),
  algorithmVersion: z.string().trim().min(1).default(SPACED_REPETITION_ALGORITHM_VERSION),
  dueCardIds: z.array(StableIdSchema),
  overdueCardIds: z.array(StableIdSchema),
  upcomingCards: z.array(
    z.object({
      cardId: StableIdSchema,
      topicId: TopicIdSchema,
      nextReviewAt: z.string().datetime({offset: true}),
      overdueByHours: z.number(),
    }),
  ),
  limitations: z.array(z.string().trim().min(1)).min(1),
});

// ---------------------------------------------------------------------------
// 6. Prioritization, Recommendations, Study Plans & Reassessment
// ---------------------------------------------------------------------------

export const LearningPriorityBreakdownSchema = z.object({
  knowledgeGap: z.number().min(0).max(1),
  prerequisiteImportance: z.number().min(0).max(1),
  examUrgency: z.number().min(0).max(1),
  overdueReview: z.number().min(0).max(1),
  learnerImportance: z.number().min(0).max(1),
  evidenceNeed: z.number().min(0).max(1),
});

export const LearningPrioritySchema = z.object({
  targetId: StableIdSchema,
  targetKind: z.enum(['topic', 'concept']),
  specialty: z.string().trim().min(1),
  totalScore: z.number().min(0).max(1),
  components: LearningPriorityBreakdownSchema,
  weightedContributions: LearningPriorityBreakdownSchema,
  rationale: z.string().trim().min(1),
  tieBreakKey: z.string().trim().min(1),
  algorithmVersion: z.string().trim().min(1).default(ADAPTIVE_ALGORITHM_VERSION),
});

export const RecommendationActionTypeSchema = z.enum([
  'introduce-foundational-material',
  'review-existing-topic',
  'study-missing-prerequisite',
  'complete-source-material',
  'attempt-mcq-set',
  'complete-seq',
  'practice-osce-checklist',
  'reassess-weak-topic',
  'wait-for-manual-evaluation',
  'continue-related-topic',
  'request-additional-sources',
]);

export const RecommendationExplanationSchema = z.object({
  summary: z.string().trim().min(1),
  reasons: z.array(z.string().trim().min(1)).min(1),
  evidenceBasis: z.string().trim().min(1),
  uncertaintyNote: z.string().trim().min(1),
  prerequisiteReasoning: z.string().trim().min(1).optional(),
  priorityBreakdown: LearningPriorityBreakdownSchema.optional(),
});

export const LearningRecommendationSchema = z.object({
  id: StableIdSchema,
  actionType: RecommendationActionTypeSchema,
  targetKind: z.enum(['topic', 'concept']),
  targetId: StableIdSchema,
  specialty: z.string().trim().min(1),
  title: z.string().trim().min(1).max(180),
  priority: z.number().min(0).max(1),
  supportingObservationIds: z.array(StableIdSchema).default([]),
  availableResourceIds: z.array(StableIdSchema).default([]),
  estimatedDurationMinutes: z.number().int().min(5).max(180).optional(),
  explanation: RecommendationExplanationSchema,
  evidenceSufficiency: EvidenceSufficiencySchema,
  uncertainty: z.number().min(0).max(1),
  overrideEligible: z.boolean().default(false),
  readinessStatus: z
    .enum(['ready', 'blocked-by-prerequisite', 'resource-unavailable', 'awaiting-manual-grading'])
    .default('ready'),
  blockedByPrerequisiteIds: z.array(StableIdSchema).default([]),
  resourceAvailability: z.enum(['available', 'unavailable', 'unknown']).default('unknown'),
  algorithmVersion: z.string().trim().min(1).default(ADAPTIVE_ALGORITHM_VERSION),
  medicallyReviewed: z.literal(false).default(false),
  clinicallyValidated: z.literal(false).default(false),
  disclaimer: z.string().trim().min(1).default(ADAPTIVE_EDUCATIONAL_DISCLAIMER),
});

export const AdaptiveStudySessionSchema = z.object({
  id: StableIdSchema,
  recommendationId: StableIdSchema.optional(),
  topicId: TopicIdSchema,
  conceptIds: z.array(StableIdSchema).default([]),
  title: z.string().trim().min(1).max(160),
  sessionType: z.enum([
    'foundational-learning',
    'active-recall',
    'spaced-repetition',
    'targeted-assessment',
    'review',
    'break',
  ]),
  startTime: TimeOfDaySchema,
  endTime: TimeOfDaySchema,
  durationMinutes: z.number().int().min(5).max(180),
  locked: z.boolean().default(false),
  rationale: z.string().trim().min(1),
});

export const AdaptiveStudyPlanSchema = z.object({
  id: StableIdSchema,
  schemaVersion: z.literal(ADAPTIVE_SCHEMA_VERSION).default(ADAPTIVE_SCHEMA_VERSION),
  learnerId: StableIdSchema,
  planDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD date'),
  availableStudyMinutes: z.number().int().min(0),
  scheduledStudyMinutes: z.number().int().min(0),
  scheduledBreakMinutes: z.number().int().min(0),
  sessions: z.array(AdaptiveStudySessionSchema),
  unscheduledTasks: z
    .array(
      z.object({
        recommendationId: StableIdSchema,
        targetId: StableIdSchema,
        title: z.string().trim().min(1),
        estimatedDurationMinutes: z.number().int().positive(),
        reason: z.string().trim().min(1),
      }),
    )
    .default([]),
  tradeOffExplanations: z.array(z.string().trim().min(1)).default([]),
  feasible: z.boolean().default(true),
  feasibilityIssues: z.array(z.string().trim().min(1)).default([]),
  unfinishedTaskPortions: z
    .array(
      z.object({
        recommendationId: StableIdSchema,
        targetId: StableIdSchema,
        title: z.string().trim().min(1),
        scheduledMinutes: z.number().int().nonnegative(),
        remainingMinutes: z.number().int().positive(),
        reason: z.string().trim().min(1),
      }),
    )
    .default([]),
  algorithmVersion: z.string().trim().min(1).default(ADAPTIVE_ALGORITHM_VERSION),
  generatedAt: z.string().datetime({offset: true}),
  clinicallyValidated: z.literal(false).default(false),
  disclaimer: z.string().trim().min(1).default(ADAPTIVE_EDUCATIONAL_DISCLAIMER),
});

export const ReassessmentRecommendationSchema = z.object({
  id: StableIdSchema,
  purpose: z.enum([
    'weak-topic-reassessment',
    'prerequisite-readiness-check',
    'retrieval-practice',
    'mixed-topic-review',
  ]),
  targetTopicIds: z.array(TopicIdSchema).min(1),
  targetConceptIds: z.array(StableIdSchema).default([]),
  suggestedDifficulty: AssessmentDifficultySchema,
  selectedItemIds: z.array(StableIdSchema),
  /** Metadata-only preview — NEVER exposes protected answer keys or rubrics */
  selectedItemSummaries: z.array(
    z.object({
      itemId: StableIdSchema,
      itemContentVersion: z.string().trim().min(1).optional(),
      itemType: z.enum(['mcq', 'seq', 'osce']),
      topicId: TopicIdSchema,
      conceptIds: z.array(StableIdSchema),
      intendedDifficulty: AssessmentDifficultySchema,
      contentOrigin: KnowledgeContentOriginSchema,
      reviewStatus: AssessmentReviewStatusSchema,
      priorExposureCount: z.number().int().nonnegative(),
    }),
  ),
  inventoryStatus: z.enum(['sufficient', 'partial', 'insufficient']),
  insufficientInventoryNote: z.string().trim().min(1).optional(),
  explanation: z.string().trim().min(1),
  algorithmVersion: z.string().trim().min(1).default(ADAPTIVE_ALGORITHM_VERSION),
  clinicallyValidated: z.literal(false).default(false),
  disclaimer: z.string().trim().min(1).default(ADAPTIVE_EDUCATIONAL_DISCLAIMER),
});

// ---------------------------------------------------------------------------
// 7. Learning Events, History, Knowledge State & Progress Snapshots
// ---------------------------------------------------------------------------

export const LearningEventTypeSchema = z.enum([
  'material-viewed',
  'learning-objective-introduced',
  'study-session-completed',
  'assessment-submitted',
  'assessment-evaluated',
  'assessment-score-revised',
  'review-completed',
  'recommendation-accepted',
  'recommendation-dismissed',
  'study-plan-regenerated',
]);

export const LearningEventSchema = z.object({
  eventId: StableIdSchema,
  schemaVersion: z.literal(ADAPTIVE_SCHEMA_VERSION).default(ADAPTIVE_SCHEMA_VERSION),
  learnerId: StableIdSchema,
  eventType: LearningEventTypeSchema,
  occurredAt: z.string().datetime({offset: true}),
  topicId: TopicIdSchema.optional(),
  conceptIds: z.array(StableIdSchema).default([]),
  specialty: z.string().trim().min(1).optional(),
  sourceDocumentId: StableIdSchema.optional(),
  attemptId: StableIdSchema.optional(),
  itemId: StableIdSchema.optional(),
  revisionId: StableIdSchema.optional(),
  evidenceId: StableIdSchema.optional(),
  reviewCardId: StableIdSchema.optional(),
  recommendationId: StableIdSchema.optional(),
  studyPlanId: StableIdSchema.optional(),
  /** Distinguishes learner actions from verified assessment performance */
  demonstratesAssessmentPerformance: z.boolean().default(false),
  metadata: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).default({}),
});

export const LearningHistorySchema = z.object({
  learnerId: StableIdSchema,
  schemaVersion: z.literal(ADAPTIVE_SCHEMA_VERSION).default(ADAPTIVE_SCHEMA_VERSION),
  profileSnapshot: LearnerProfileSchema.optional(),
  initialTopics: z
    .array(
      z.object({
        topicId: TopicIdSchema,
        specialty: z.string().trim().min(1),
        status: z.enum(['unknown', 'not-introduced', 'introduced']).default('unknown'),
      }),
    )
    .default([]),
  reviewCards: z.array(ReviewCardSchema).default([]),
  events: z.array(LearningEventSchema),
  evidenceRecords: z.array(MasteryEvidenceSchema),
  masteryUpdates: z.array(MasteryUpdateSchema),
  reviewEvents: z.array(ReviewEventSchema).default([]),
  pendingManualEvaluationKeys: z.array(z.string().trim().min(1)).default([]),
  unansweredItemKeys: z.array(z.string().trim().min(1)).default([]),
  prerequisiteOverrideNodeIds: z.array(StableIdSchema).default([]),
  exportedAt: z.string().datetime({offset: true}).optional(),
  /** Explicitly distinguishes trusted server history from externally imported practice records */
  provenanceClass: z
    .enum(['server-authoritative', 'local-prototype', 'imported-practice-only'])
    .default('local-prototype'),
});

export const LearnerKnowledgeStateSchema = z.object({
  learnerId: StableIdSchema,
  schemaVersion: z.literal(ADAPTIVE_SCHEMA_VERSION).default(ADAPTIVE_SCHEMA_VERSION),
  algorithmVersion: z.string().trim().min(1).default(ADAPTIVE_ALGORITHM_VERSION),
  profile: LearnerProfileSchema,
  policy: AdaptiveLearningPolicySchema,
  topicStates: z.record(TopicIdSchema, TopicMasteryStateSchema).default({}),
  conceptStates: z.record(StableIdSchema, ConceptMasteryStateSchema).default({}),
  reviewCards: z.record(StableIdSchema, ReviewCardSchema).default({}),
  reviewStates: z.record(StableIdSchema, ReviewStateSchema).default({}),
  evidenceRecords: z.array(MasteryEvidenceSchema).default([]),
  /** Unverified externally imported practice records kept separate from authoritative mastery */
  importedPracticeEvidenceRecords: z.array(MasteryEvidenceSchema).default([]),
  masteryUpdates: z.array(MasteryUpdateSchema).default([]),
  events: z.array(LearningEventSchema).default([]),
  /** Tracks pending manual evaluations by attemptId::itemId::topicId so they never count as incorrect */
  pendingManualEvaluationKeys: z.array(z.string().trim().min(1)).default([]),
  /** Tracks unanswered/omitted items separately from mastery evidence */
  unansweredItemKeys: z.array(z.string().trim().min(1)).default([]),
  /** Tracks learner/educator prerequisite skip overrides by nodeId */
  prerequisiteOverrideNodeIds: z.array(StableIdSchema).default([]),
  updatedAt: z.string().datetime({offset: true}),
  educationalUseOnly: z.literal(true).default(true),
  clinicallyValidated: z.literal(false).default(false),
  disclaimer: z.string().trim().min(1).default(ADAPTIVE_EDUCATIONAL_DISCLAIMER),
});

export const LearnerProgressSnapshotSchema = z.object({
  learnerId: StableIdSchema,
  capturedAt: z.string().datetime({offset: true}),
  algorithmVersion: z.string().trim().min(1).default(ADAPTIVE_ALGORITHM_VERSION),
  totalTrackedTopics: z.number().int().nonnegative(),
  assessedTopicsCount: z.number().int().nonnegative(),
  unassessedTopicsCount: z.number().int().nonnegative(),
  sufficientEvidenceTopicsCount: z.number().int().nonnegative(),
  pendingManualEvaluationsCount: z.number().int().nonnegative(),
  dueReviewsCount: z.number().int().nonnegative(),
  overdueReviewsCount: z.number().int().nonnegative(),
  totalValidEvidenceCount: z.number().int().nonnegative(),
  administeredEvidenceCount: z.number().int().nonnegative(),
  practiceEvidenceCount: z.number().int().nonnegative(),
  topicStatusCounts: z.record(MasteryStatusSchema, z.number().int().nonnegative()),
  clinicallyValidated: z.literal(false).default(false),
  disclaimer: z.string().trim().min(1).default(ADAPTIVE_EDUCATIONAL_DISCLAIMER),
});

export type AdaptiveLearningPolicy = z.infer<typeof AdaptiveLearningPolicySchema>;
export type PreferredStudyWindow = z.infer<typeof PreferredStudyWindowSchema>;
export type ExamTarget = z.infer<typeof ExamTargetSchema>;
export type LearnerPreferences = z.infer<typeof LearnerPreferencesSchema>;
export type LearnerProfile = z.infer<typeof LearnerProfileSchema>;
export type MasteryStatus = z.infer<typeof MasteryStatusSchema>;
export type EvidenceSufficiency = z.infer<typeof EvidenceSufficiencySchema>;
export type MasteryEvidenceOrigin = z.infer<typeof MasteryEvidenceOriginSchema>;
export type MasteryEvidence = z.infer<typeof MasteryEvidenceSchema>;
export type MasteryUpdate = z.infer<typeof MasteryUpdateSchema>;
export type ConceptMasteryState = z.infer<typeof ConceptMasteryStateSchema>;
export type TopicMasteryState = z.infer<typeof TopicMasteryStateSchema>;
export type LearningGraphNode = z.infer<typeof LearningGraphNodeSchema>;
export type LearningPrerequisite = z.infer<typeof LearningPrerequisiteSchema>;
export type LearningGraph = z.infer<typeof LearningGraphSchema>;
export type KnowledgeGapCategory = z.infer<typeof KnowledgeGapCategorySchema>;
export type KnowledgeGap = z.infer<typeof KnowledgeGapSchema>;
export type ReviewCard = z.infer<typeof ReviewCardSchema>;
export type ReviewOutcomeOrigin = z.infer<typeof ReviewOutcomeOriginSchema>;
export type ReviewEvent = z.infer<typeof ReviewEventSchema>;
export type ReviewState = z.infer<typeof ReviewStateSchema>;
export type ReviewSchedule = z.infer<typeof ReviewScheduleSchema>;
export type LearningPriorityBreakdown = z.infer<typeof LearningPriorityBreakdownSchema>;
export type LearningPriority = z.infer<typeof LearningPrioritySchema>;
export type RecommendationActionType = z.infer<typeof RecommendationActionTypeSchema>;
export type RecommendationExplanation = z.infer<typeof RecommendationExplanationSchema>;
export type LearningRecommendation = z.infer<typeof LearningRecommendationSchema>;
export type AdaptiveStudySession = z.infer<typeof AdaptiveStudySessionSchema>;
export type AdaptiveStudyPlan = z.infer<typeof AdaptiveStudyPlanSchema>;
export type ReassessmentRecommendation = z.infer<typeof ReassessmentRecommendationSchema>;
export type LearningEventType = z.infer<typeof LearningEventTypeSchema>;
export type LearningEvent = z.infer<typeof LearningEventSchema>;
export type LearningHistory = z.infer<typeof LearningHistorySchema>;
export type LearnerKnowledgeState = z.infer<typeof LearnerKnowledgeStateSchema>;
export type LearnerProgressSnapshot = z.infer<typeof LearnerProgressSnapshotSchema>;
