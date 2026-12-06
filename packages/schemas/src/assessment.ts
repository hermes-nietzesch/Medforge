/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {z} from 'zod';
import {
  DEFAULT_EDUCATIONAL_DISCLAIMER,
  EducationalMetadataSchema,
  StableIdSchema,
} from './common.js';
import {
  EvidenceReferenceSchema,
  EvidenceVerificationStatusSchema,
  KnowledgeContentOriginSchema,
} from './knowledge.js';
import {ExecutionModeSchema} from './provider.js';
import {SourceReferenceSchema} from './study.js';

export const ASSESSMENT_SCHEMA_VERSION = '1.0.0' as const;

const POSITIVE_EPSILON = 1e-6;

function approxEqual(a: number, b: number): boolean {
  return Math.abs(a - b) <= POSITIVE_EPSILON;
}

// ---------------------------------------------------------------------------
// Sprint 0.2 Legacy Assessment Contracts (Preserved for @medforge/core)
// ---------------------------------------------------------------------------

export const AssessmentOptionSchema = z.object({
  id: StableIdSchema,
  label: z.string().trim().min(1),
  text: z.string().trim().min(1),
});

export const AssessmentQuestionSchema = z
  .object({
    id: StableIdSchema,
    topicId: StableIdSchema,
    stem: z.string().trim().min(1),
    options: z.array(AssessmentOptionSchema).min(2),
    correctOptionId: StableIdSchema,
    explanation: z.string().trim().min(1),
    difficulty: z.enum(['foundational', 'intermediate', 'advanced']).optional(),
    sourceReferences: z.array(SourceReferenceSchema).default([]),
    metadata: EducationalMetadataSchema,
  })
  .superRefine((question, ctx) => {
    const optionIds = new Set(question.options.map((opt) => opt.id));
    if (optionIds.size !== question.options.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Assessment options must have unique identifiers',
        path: ['options'],
      });
    }
    if (!optionIds.has(question.correctOptionId)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'correctOptionId must reference one of the provided options',
        path: ['correctOptionId'],
      });
    }
  });

export const LearnerResponseSchema = z.object({
  id: StableIdSchema,
  questionId: StableIdSchema,
  selectedOptionId: StableIdSchema,
  submittedAt: z.string().datetime({offset: true}).optional(),
  timeSpentSeconds: z.number().int().nonnegative().optional(),
});

// ---------------------------------------------------------------------------
// Sprint 3 Source-Grounded Assessment Contracts
// ---------------------------------------------------------------------------

export const CognitiveLevelSchema = z.enum([
  'remember',
  'understand',
  'apply',
  'analyze',
  'evaluate',
  'create',
]);

export const AssessmentDifficultySchema = z.enum(['foundational', 'intermediate', 'advanced']);

export const AssessmentReviewStatusSchema = z.enum([
  'draft',
  'review-required',
  'educator-reviewed-prototype',
]);

export const AssessmentObjectiveSchema = z.object({
  id: StableIdSchema,
  specialty: z.string().trim().min(1),
  topicId: StableIdSchema,
  description: z.string().trim().min(1),
  cognitiveLevel: CognitiveLevelSchema,
});

export const RubricCriterionSchema = z
  .object({
    id: StableIdSchema,
    description: z.string().trim().min(1),
    maxPoints: z.number().nonnegative(),
    partialCreditAllowed: z.boolean().default(true),
    partialCreditRules: z.string().trim().min(1).optional(),
    requiredConcepts: z.array(z.string().trim().min(1)).default([]),
    evidenceReferences: z.array(EvidenceReferenceSchema).default([]),
    scoringConstraints: z.string().trim().min(1).optional(),
  })
  .superRefine((criterion, ctx) => {
    if (!Number.isFinite(criterion.maxPoints)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'RubricCriterion maxPoints must be finite',
        path: ['maxPoints'],
      });
    }
  });

export const MarkingRubricSchema = z
  .object({
    id: StableIdSchema,
    criteria: z.array(RubricCriterionSchema).min(1),
    totalMaxPoints: z.number().positive(),
    notes: z.string().trim().min(1).optional(),
  })
  .superRefine((rubric, ctx) => {
    const seenIds = new Set<string>();
    let sum = 0;
    for (let i = 0; i < rubric.criteria.length; i += 1) {
      const c = rubric.criteria[i];
      if (seenIds.has(c.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Duplicate rubric criterion identifier "${c.id}"`,
          path: ['criteria', i, 'id'],
        });
      }
      seenIds.add(c.id);
      sum += c.maxPoints;
    }
    if (!approxEqual(sum, rubric.totalMaxPoints)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `MarkingRubric criteria sum (${sum}) must match totalMaxPoints (${rubric.totalMaxPoints})`,
        path: ['totalMaxPoints'],
      });
    }
  });

const BaseAssessmentFields = {
  id: StableIdSchema,
  schemaVersion: z.literal(ASSESSMENT_SCHEMA_VERSION).default(ASSESSMENT_SCHEMA_VERSION),
  specialty: z.string().trim().min(1),
  topicId: StableIdSchema,
  conceptIds: z.array(StableIdSchema).default([]),
  learningObjective: z.string().trim().min(1),
  objectiveIds: z.array(StableIdSchema).default([]),
  intendedDifficulty: AssessmentDifficultySchema,
  cognitiveLevel: CognitiveLevelSchema,
  maxMarks: z.number().positive(),
  estimatedMinutes: z.number().positive(),
  evidenceReferences: z.array(EvidenceReferenceSchema).default([]),
  sourceReferences: z.array(SourceReferenceSchema).default([]),
  contentOrigin: KnowledgeContentOriginSchema,
  evidenceVerificationStatus: EvidenceVerificationStatusSchema,
  reviewStatus: AssessmentReviewStatusSchema.default('review-required'),
  medicallyReviewed: z.literal(false),
  clinicallyValidated: z.literal(false),
  disclaimer: z.string().trim().min(1).default(DEFAULT_EDUCATIONAL_DISCLAIMER),
};

export const MCQItemSchema = z
  .object({
    ...BaseAssessmentFields,
    itemType: z.literal('mcq'),
    stem: z.string().trim().min(1),
    syntheticVignette: z.string().trim().min(1).optional(),
    options: z.array(AssessmentOptionSchema).min(3).max(6),
    correctOptionId: StableIdSchema,
    correctExplanation: z.string().trim().min(1),
    distractorExplanations: z.record(StableIdSchema, z.string().trim().min(1)).default({}),
  })
  .superRefine((item, ctx) => {
    const optionIds = new Set<string>();
    const optionLabels = new Set<string>();
    const optionTexts = new Set<string>();
    for (let i = 0; i < item.options.length; i += 1) {
      const opt = item.options[i];
      if (optionIds.has(opt.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Duplicate option identifier "${opt.id}"`,
          path: ['options', i, 'id'],
        });
      }
      optionIds.add(opt.id);

      const normLabel = opt.label.trim().toLowerCase();
      if (optionLabels.has(normLabel)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Duplicate option label "${opt.label}"`,
          path: ['options', i, 'label'],
        });
      }
      optionLabels.add(normLabel);

      const normText = opt.text
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (optionTexts.has(normText)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Duplicate normalized option text "${opt.text}"`,
          path: ['options', i, 'text'],
        });
      }
      optionTexts.add(normText);
    }
    if (!optionIds.has(item.correctOptionId)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'correctOptionId must match an existing option identifier',
        path: ['correctOptionId'],
      });
    }
    for (const key of Object.keys(item.distractorExplanations)) {
      if (!optionIds.has(key) || key === item.correctOptionId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `distractorExplanations key "${key}" must reference a valid distractor option identifier`,
          path: ['distractorExplanations', key],
        });
      }
    }
  });

export const SEQSubquestionSchema = z.object({
  id: StableIdSchema,
  label: z.string().trim().min(1),
  prompt: z.string().trim().min(1),
  maxMarks: z.number().positive(),
  requiredConcepts: z.array(z.string().trim().min(1)).default([]),
  expectedAnswerOutline: z.string().trim().min(1).optional(),
});

export const SEQItemSchema = z
  .object({
    ...BaseAssessmentFields,
    itemType: z.literal('seq'),
    prompt: z.string().trim().min(1),
    subquestions: z.array(SEQSubquestionSchema).default([]),
    expectedAnswerOutline: z.string().trim().min(1),
    markingRubric: MarkingRubricSchema,
    requiredConcepts: z.array(z.string().trim().min(1)).default([]),
  })
  .superRefine((item, ctx) => {
    if (!approxEqual(item.markingRubric.totalMaxPoints, item.maxMarks)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `SEQItem markingRubric.totalMaxPoints (${item.markingRubric.totalMaxPoints}) must equal maxMarks (${item.maxMarks})`,
        path: ['markingRubric', 'totalMaxPoints'],
      });
    }
    if (item.subquestions.length > 0) {
      const seenSubIds = new Set<string>();
      let subSum = 0;
      for (let i = 0; i < item.subquestions.length; i += 1) {
        const sub = item.subquestions[i];
        if (seenSubIds.has(sub.id)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `Duplicate subquestion identifier "${sub.id}"`,
            path: ['subquestions', i, 'id'],
          });
        }
        seenSubIds.add(sub.id);
        subSum += sub.maxMarks;
      }
      if (!approxEqual(subSum, item.maxMarks)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `SEQItem subquestions mark sum (${subSum}) must equal maxMarks (${item.maxMarks})`,
          path: ['subquestions'],
        });
      }
    }
  });

export const OSCEStationTypeSchema = z.enum([
  'history-taking',
  'physical-examination',
  'investigation-interpretation',
  'clinical-communication',
  'procedural-knowledge',
  'clinical-reasoning',
]);

export const OSCEChecklistOutcomeSchema = z.enum([
  'not-performed',
  'partially-performed',
  'performed-adequately',
]);

export const OSCEChecklistItemSchema = z
  .object({
    id: StableIdSchema,
    description: z.string().trim().min(1),
    maxMarks: z.number().positive(),
    partialCreditMarks: z.number().nonnegative().optional(),
    required: z.boolean().default(true),
    evidenceReferences: z.array(EvidenceReferenceSchema).default([]),
  })
  .superRefine((entry, ctx) => {
    if (
      entry.partialCreditMarks !== undefined &&
      entry.partialCreditMarks > entry.maxMarks + POSITIVE_EPSILON
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'OSCEChecklistItem partialCreditMarks cannot exceed maxMarks',
        path: ['partialCreditMarks'],
      });
    }
  });

export const OSCEGlobalRatingCriterionSchema = z
  .object({
    id: StableIdSchema,
    label: z.string().trim().min(1),
    description: z.string().trim().min(1),
    scaleMin: z.number().int().nonnegative().default(0),
    scaleMax: z.number().int().positive(),
    weightMarks: z.number().nonnegative().default(0),
    /**
     * Authoritative rubric permission controlling whether an examiner may override
     * the linear global-rating mark formula with an explicit overrideReason.
     */
    allowScoreOverride: z.boolean().optional(),
  })
  .superRefine((g, ctx) => {
    if (g.scaleMax <= g.scaleMin) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'OSCEGlobalRatingCriterion scaleMax must exceed scaleMin',
        path: ['scaleMax'],
      });
    }
  });

export const OSCEStationSchema = z
  .object({
    ...BaseAssessmentFields,
    itemType: z.literal('osce'),
    stationType: OSCEStationTypeSchema,
    title: z.string().trim().min(1),
    candidateInstructions: z.string().trim().min(1),
    syntheticScenario: z.string().trim().min(1),
    examinerInstructions: z.string().trim().min(1),
    durationMinutes: z.number().positive(),
    checklist: z.array(OSCEChecklistItemSchema).min(1),
    markingRubric: MarkingRubricSchema,
    globalRatingCriteria: z.array(OSCEGlobalRatingCriterionSchema).min(1),
    criticalActionIds: z.array(StableIdSchema).default([]),
  })
  .superRefine((station, ctx) => {
    const checklistIds = new Set<string>();
    let checklistSum = 0;
    for (let i = 0; i < station.checklist.length; i += 1) {
      const item = station.checklist[i];
      if (checklistIds.has(item.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Duplicate OSCE checklist item identifier "${item.id}"`,
          path: ['checklist', i, 'id'],
        });
      }
      checklistIds.add(item.id);
      checklistSum += item.maxMarks;
    }

    const globalIds = new Set<string>();
    let globalWeightSum = 0;
    for (let i = 0; i < station.globalRatingCriteria.length; i += 1) {
      const g = station.globalRatingCriteria[i];
      if (globalIds.has(g.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Duplicate OSCE global rating identifier "${g.id}"`,
          path: ['globalRatingCriteria', i, 'id'],
        });
      }
      globalIds.add(g.id);
      if (checklistIds.has(g.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `OSCE global rating identifier "${g.id}" collides with checklist item identifier`,
          path: ['globalRatingCriteria', i, 'id'],
        });
      }
      globalWeightSum += g.weightMarks;
    }

    for (let i = 0; i < station.criticalActionIds.length; i += 1) {
      const critId = station.criticalActionIds[i];
      if (!checklistIds.has(critId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Critical action "${critId}" does not match any checklist item identifier`,
          path: ['criticalActionIds', i],
        });
      }
    }

    if (!approxEqual(checklistSum + globalWeightSum, station.maxMarks)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `OSCE checklist marks (${checklistSum}) + weighted global rating marks (${globalWeightSum}) must equal maxMarks (${station.maxMarks})`,
        path: ['maxMarks'],
      });
    }

    if (!approxEqual(station.markingRubric.totalMaxPoints, station.maxMarks)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `OSCE markingRubric.totalMaxPoints (${station.markingRubric.totalMaxPoints}) must equal maxMarks (${station.maxMarks})`,
        path: ['markingRubric', 'totalMaxPoints'],
      });
    }
  });

export const AssessmentItemSchema = z.discriminatedUnion('itemType', [
  MCQItemSchema,
  SEQItemSchema,
  OSCEStationSchema,
]);

// ---------------------------------------------------------------------------
// Answer-Key Isolated Learner-Visible Item Projections
// ---------------------------------------------------------------------------

const LearnerVisibleBaseFields = {
  id: StableIdSchema,
  schemaVersion: z.literal(ASSESSMENT_SCHEMA_VERSION).default(ASSESSMENT_SCHEMA_VERSION),
  specialty: z.string().trim().min(1),
  topicId: StableIdSchema,
  conceptIds: z.array(StableIdSchema).default([]),
  learningObjective: z.string().trim().min(1),
  objectiveIds: z.array(StableIdSchema).default([]),
  intendedDifficulty: AssessmentDifficultySchema,
  cognitiveLevel: CognitiveLevelSchema,
  maxMarks: z.number().positive(),
  estimatedMinutes: z.number().positive(),
  contentOrigin: KnowledgeContentOriginSchema,
  reviewStatus: AssessmentReviewStatusSchema,
  medicallyReviewed: z.literal(false),
  clinicallyValidated: z.literal(false),
  disclaimer: z.string().trim().min(1),
};

export const LearnerVisibleMCQItemSchema = z
  .object({
    ...LearnerVisibleBaseFields,
    itemType: z.literal('mcq'),
    stem: z.string().trim().min(1),
    syntheticVignette: z.string().trim().min(1).optional(),
    options: z.array(AssessmentOptionSchema).min(3).max(6),
  })
  .strict();

export const LearnerVisibleSEQItemSchema = z
  .object({
    ...LearnerVisibleBaseFields,
    itemType: z.literal('seq'),
    prompt: z.string().trim().min(1),
    subquestions: z
      .array(
        z
          .object({
            id: StableIdSchema,
            label: z.string().trim().min(1),
            prompt: z.string().trim().min(1),
            maxMarks: z.number().positive(),
          })
          .strict(),
      )
      .default([]),
  })
  .strict();

export const LearnerVisibleOSCEStationSchema = z
  .object({
    ...LearnerVisibleBaseFields,
    itemType: z.literal('osce'),
    stationType: OSCEStationTypeSchema,
    title: z.string().trim().min(1),
    candidateInstructions: z.string().trim().min(1),
    syntheticScenario: z.string().trim().min(1),
    durationMinutes: z.number().positive(),
    /**
     * Omitted in administered examination mode so expected OSCE checklist actions are never leaked.
     */
    checklistPreview: z
      .array(z.object({id: StableIdSchema, description: z.string().trim().min(1)}).strict())
      .optional(),
  })
  .strict();

export const LearnerVisibleAssessmentItemSchema = z.discriminatedUnion('itemType', [
  LearnerVisibleMCQItemSchema,
  LearnerVisibleSEQItemSchema,
  LearnerVisibleOSCEStationSchema,
]);

// ---------------------------------------------------------------------------
// Blueprint & Question Bank Contracts
// ---------------------------------------------------------------------------

export const AssessmentBlueprintSchema = z
  .object({
    id: StableIdSchema,
    title: z.string().trim().min(1),
    specialtyQuotas: z.record(z.string().trim().min(1), z.number().int().nonnegative()).default({}),
    topicQuotas: z.record(StableIdSchema, z.number().int().nonnegative()).default({}),
    questionTypeQuotas: z
      .object({
        mcq: z.number().int().nonnegative().optional(),
        seq: z.number().int().nonnegative().optional(),
        osce: z.number().int().nonnegative().optional(),
      })
      .default({}),
    difficultyQuotas: z
      .object({
        foundational: z.number().int().nonnegative().optional(),
        intermediate: z.number().int().nonnegative().optional(),
        advanced: z.number().int().nonnegative().optional(),
      })
      .default({}),
    cognitiveLevelQuotas: z
      .object({
        remember: z.number().int().nonnegative().optional(),
        understand: z.number().int().nonnegative().optional(),
        apply: z.number().int().nonnegative().optional(),
        analyze: z.number().int().nonnegative().optional(),
        evaluate: z.number().int().nonnegative().optional(),
        create: z.number().int().nonnegative().optional(),
      })
      .default({}),
    totalItems: z.number().int().positive(),
    totalMarks: z.number().positive().optional(),
    durationMinutes: z.number().positive().optional(),
    requiredObjectiveIds: z.array(StableIdSchema).default([]),
    roundingPolicy: z.enum(['exact-only', 'floor-remainder-greedy']).default('exact-only'),
  });

export const QuestionBankSchema = z.object({
  id: StableIdSchema,
  schemaVersion: z.literal(ASSESSMENT_SCHEMA_VERSION).default(ASSESSMENT_SCHEMA_VERSION),
  name: z.string().trim().min(1),
  items: z.array(AssessmentItemSchema).default([]),
  metadata: EducationalMetadataSchema,
});

// ---------------------------------------------------------------------------
// Attempt, Response, Manual Evaluation, Scoring, Feedback & Analytics
// ---------------------------------------------------------------------------

export const CriterionScoreSchema = z.object({
  criterionId: StableIdSchema,
  awardedPoints: z.number().nonnegative(),
  feedbackNote: z.string().trim().min(1).optional(),
});

export const OSCEChecklistOutcomeEntrySchema = z.object({
  checklistItemId: StableIdSchema,
  outcome: OSCEChecklistOutcomeSchema,
  awardedPoints: z.number().nonnegative().optional(),
  note: z.string().trim().min(1).optional(),
});

export const AssessmentResponseSchema = z.discriminatedUnion('itemType', [
  z.object({
    id: StableIdSchema,
    itemType: z.literal('mcq'),
    itemId: StableIdSchema,
    selectedOptionId: StableIdSchema,
    submittedAt: z.string().datetime({offset: true}).optional(),
    timeSpentSeconds: z.number().int().nonnegative().optional(),
  }),
  z.object({
    id: StableIdSchema,
    itemType: z.literal('seq'),
    itemId: StableIdSchema,
    responseText: z.string().trim().max(10000),
    subquestionResponses: z.record(StableIdSchema, z.string().trim().max(4000)).default({}),
    submittedAt: z.string().datetime({offset: true}).optional(),
    timeSpentSeconds: z.number().int().nonnegative().optional(),
  }),
  z.object({
    id: StableIdSchema,
    itemType: z.literal('osce'),
    itemId: StableIdSchema,
    candidateNotes: z.string().trim().max(6000).default(''),
    submittedAt: z.string().datetime({offset: true}).optional(),
    timeSpentSeconds: z.number().int().nonnegative().optional(),
  }),
]);

export const ManualEvaluationRevisionSchema = z.object({
  reason: z.string().trim().min(1),
  revisedAt: z.string().datetime({offset: true}).optional(),
});

export const ManualEvaluationInputSchema = z.discriminatedUnion('itemType', [
  z.object({
    itemId: StableIdSchema,
    itemType: z.literal('seq'),
    evaluatorId: StableIdSchema,
    criterionScores: z.array(CriterionScoreSchema).min(1),
    overallNote: z.string().trim().min(1).optional(),
    learnerFeedbackNote: z.string().trim().min(1).optional(),
    evaluatedAt: z.string().datetime({offset: true}).optional(),
    revision: ManualEvaluationRevisionSchema.optional(),
  }),
  z.object({
    itemId: StableIdSchema,
    itemType: z.literal('osce'),
    evaluatorId: StableIdSchema,
    checklistOutcomes: z.array(OSCEChecklistOutcomeEntrySchema).min(1),
    globalRatings: z
      .array(
        z.object({
          criterionId: StableIdSchema,
          rating: z.number().nonnegative(),
          awardedMarks: z.number().nonnegative().optional(),
          /**
           * Required whenever awardedMarks deviates from the linear formula AND
           * authoritative rubric or server policy explicitly permits overrides.
           */
          overrideReason: z.string().trim().min(5).max(500).optional(),
          note: z.string().trim().min(1).optional(),
        }),
      )
      .default([]),
    overallNote: z.string().trim().min(1).optional(),
    learnerFeedbackNote: z.string().trim().min(1).optional(),
    evaluatedAt: z.string().datetime({offset: true}).optional(),
    revision: ManualEvaluationRevisionSchema.optional(),
  }),
]);

export const NegativeMarkingPolicySchema = z.object({
  enabled: z.boolean().default(false),
  incorrectPenaltyRatio: z.number().min(0).max(1).default(0.25),
  floorItemScoreAtZero: z.boolean().default(true),
});

export const AttemptReusePolicySchema = z.enum(['single-use', 'multi-use']);

export const AssessmentAdministrationPolicySchema = z
  .object({
    negativeMarking: NegativeMarkingPolicySchema.optional(),
    releaseCorrectnessOnSubmit: z.boolean().default(true),
    releaseExplanationsOnSubmit: z.boolean().default(true),
    /**
     * When releaseCorrectnessOnSubmit is false, controls whether aggregate score totals
     * are still shown to learners (false by default to prevent indirect correctness inference).
     */
    releaseAggregateScoreWhenCorrectnessWithheld: z.boolean().default(false),
    attemptReusePolicy: AttemptReusePolicySchema.default('single-use'),
    /**
     * Server-controlled authorization permitting examiners to override weighted OSCE
     * global-rating formulas when providing an explicit overrideReason.
     */
    allowOsceGlobalRatingOverride: z.boolean().default(false),
  })
  .superRefine((policy, ctx) => {
    if (policy.releaseExplanationsOnSubmit && !policy.releaseCorrectnessOnSubmit) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          'Contradictory result release policy: releaseExplanationsOnSubmit cannot be true when releaseCorrectnessOnSubmit is false.',
        path: ['releaseExplanationsOnSubmit'],
      });
    }
  });

export const AssessmentScoreOverrideAuditSchema = z.object({
  itemId: StableIdSchema,
  criterionId: StableIdSchema,
  evaluatorId: StableIdSchema,
  formulaMarks: z.number().nonnegative(),
  overriddenMarks: z.number().nonnegative(),
  reason: z.string().trim().min(5).max(500),
  recordedAt: z.string().datetime({offset: true}),
});

export const AssessmentItemScoreSchema = z.object({
  itemId: StableIdSchema,
  itemType: z.enum(['mcq', 'seq', 'osce']),
  gradingStatus: z.enum(['auto-graded', 'manually-evaluated', 'pending-manual-grading']),
  marksAvailable: z.number().positive(),
  marksAwarded: z.number().nullable(),
  isCorrect: z.boolean().nullable(),
  selectedOptionId: StableIdSchema.nullable().optional(),
  criterionBreakdown: z.array(CriterionScoreSchema).default([]),
  criticalActionOmissions: z.array(StableIdSchema).default([]),
  examinerNote: z.string().optional(),
  learnerFeedbackNote: z.string().optional(),
});

export const AssessmentScoreSchema = z.object({
  gradingStatus: z.enum(['complete', 'partially-graded', 'pending-manual-grading']),
  totalItems: z.number().int().nonnegative(),
  answeredCount: z.number().int().nonnegative(),
  unansweredCount: z.number().int().nonnegative(),
  /** Nullable when aggregate score disclosure is withheld alongside correctness. */
  autoGradedCorrectCount: z.number().int().nonnegative().nullable(),
  /** Nullable when aggregate score disclosure is withheld alongside correctness. */
  autoGradedIncorrectCount: z.number().int().nonnegative().nullable(),
  pendingManualGradingCount: z.number().int().nonnegative(),
  totalMarksAvailable: z.number().nonnegative(),
  gradedMarksAvailable: z.number().nonnegative(),
  /** Nullable when aggregate score disclosure is withheld alongside correctness. */
  marksAwarded: z.number().nullable(),
  /** Nullable when aggregate score disclosure is withheld alongside correctness. */
  gradedItemsPercent: z.number().min(0).max(100).nullable(),
  /**
   * Explicitly null whenever any SEQ/OSCE item remains pending manual grading OR
   * aggregate score disclosure is withheld alongside correctness.
   */
  finalScorePercent: z.number().min(0).max(100).nullable(),
  roundingPrecision: z.number().int().min(0).max(6).default(2),
  itemScores: z.array(AssessmentItemScoreSchema),
  negativeMarkingApplied: z.boolean().default(false),
});

export const AssessmentFeedbackSchema = z.object({
  attemptId: StableIdSchema,
  factualResults: z.object({
    gradingStatus: z.enum(['complete', 'partially-graded', 'pending-manual-grading']),
    marksAwarded: z.number().nullable(),
    totalMarksAvailable: z.number().nonnegative(),
    finalScorePercent: z.number().min(0).max(100).nullable(),
    itemFeedback: z.array(
      z.object({
        itemId: StableIdSchema,
        itemType: z.enum(['mcq', 'seq', 'osce']),
        specialty: z.string().trim().min(1),
        topicId: StableIdSchema,
        gradingStatus: z.enum(['auto-graded', 'manually-evaluated', 'pending-manual-grading']),
        marksAwarded: z.number().nullable(),
        marksAvailable: z.number().positive(),
        explanationReleased: z.boolean(),
        correctAnswerId: StableIdSchema.optional(),
        correctExplanation: z.string().optional(),
        selectedDistractorExplanation: z.string().optional(),
        evidenceExcerpts: z.array(EvidenceReferenceSchema).default([]),
        criterionFeedback: z.array(CriterionScoreSchema).default([]),
        criticalActionOmissions: z.array(StableIdSchema).default([]),
      }),
    ),
    missedObjectiveIds: z.array(StableIdSchema).default([]),
    specialtySummaries: z.array(
      z.object({
        specialty: z.string().trim().min(1),
        gradedItems: z.number().int().nonnegative(),
        pendingManualItems: z.number().int().nonnegative(),
        marksAwarded: z.number().nullable(),
        gradedMarksAvailable: z.number().nonnegative(),
      }),
    ),
  }),
  heuristicStudyRecommendations: z.array(z.string().trim().min(1)).default([]),
  warnings: z.array(z.string().trim().min(1)).default([]),
  medicallyReviewed: z.literal(false),
  clinicallyValidated: z.literal(false),
  disclaimer: z.string().trim().min(1).default(DEFAULT_EDUCATIONAL_DISCLAIMER),
});

export const AssessmentAttemptStatusSchema = z.enum([
  'created',
  'in-progress',
  'submitted',
  'evaluated',
  'cancelled',
]);

export const AssessmentAttemptSchema = z
  .object({
    id: StableIdSchema,
    schemaVersion: z.literal(ASSESSMENT_SCHEMA_VERSION).default(ASSESSMENT_SCHEMA_VERSION),
    title: z.string().trim().min(1),
    status: AssessmentAttemptStatusSchema,
    itemSnapshots: z.array(AssessmentItemSchema).min(1),
    responses: z.array(AssessmentResponseSchema).default([]),
    manualEvaluations: z.array(ManualEvaluationInputSchema).default([]),
    negativeMarking: NegativeMarkingPolicySchema.optional(),
    releaseExplanationsOnSubmit: z.boolean().default(true),
    releaseCorrectnessOnSubmit: z.boolean().default(true),
    releaseAggregateScoreWhenCorrectnessWithheld: z.boolean().default(false),
    allowOsceGlobalRatingOverride: z.boolean().default(false),
    evaluationRevisions: z
      .array(
        z.object({
          itemId: StableIdSchema,
          evaluatorId: StableIdSchema,
          previousEvaluatorId: StableIdSchema.optional(),
          reason: z.string().trim().min(1),
          revisedAt: z.string().datetime({offset: true}),
        }),
      )
      .default([]),
    scoreOverrides: z.array(AssessmentScoreOverrideAuditSchema).default([]),
    createdAt: z.string().datetime({offset: true}),
    startedAt: z.string().datetime({offset: true}).optional(),
    submittedAt: z.string().datetime({offset: true}).optional(),
    evaluatedAt: z.string().datetime({offset: true}).optional(),
    cancelledAt: z.string().datetime({offset: true}).optional(),
    elapsedSeconds: z.number().int().nonnegative().optional(),
    score: AssessmentScoreSchema.optional(),
    medicallyReviewed: z.literal(false),
    clinicallyValidated: z.literal(false),
    disclaimer: z.string().trim().min(1).default(DEFAULT_EDUCATIONAL_DISCLAIMER),
  })
  .superRefine((attempt, ctx) => {
    if (attempt.releaseExplanationsOnSubmit && !attempt.releaseCorrectnessOnSubmit) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          'Contradictory result release policy: releaseExplanationsOnSubmit cannot be true when releaseCorrectnessOnSubmit is false.',
        path: ['releaseExplanationsOnSubmit'],
      });
    }
  });

export const AssessmentValidationFindingSchema = z.object({
  severity: z.enum(['error', 'warning']),
  code: z
    .string()
    .trim()
    .regex(/^[A-Z][A-Z0-9_]*$/),
  message: z.string().trim().min(1),
  itemId: StableIdSchema.optional(),
  field: z.string().trim().min(1).optional(),
});

export const AssessmentValidationResultSchema = z.object({
  valid: z.boolean(),
  schemaValid: z.boolean(),
  evidenceVerified: z.boolean(),
  declaredEvidenceMatchesVerified: z.boolean().default(true),
  structuralErrorCount: z.number().int().nonnegative(),
  heuristicWarningCount: z.number().int().nonnegative(),
  findings: z.array(AssessmentValidationFindingSchema),
  medicallyValidated: z.literal(false),
  clinicallyValidated: z.literal(false),
  note: z.string().trim().min(1),
});

const PerformanceBucketSchema = z.object({
  key: z.string().trim().min(1),
  itemCount: z.number().int().nonnegative(),
  gradedItemCount: z.number().int().nonnegative(),
  pendingManualCount: z.number().int().nonnegative(),
  marksAwarded: z.number(),
  gradedMarksAvailable: z.number().nonnegative(),
  scorePercent: z.number().min(0).max(100).nullable(),
});

export const AssessmentPerformanceSummarySchema = z.object({
  scope: z.literal('synthetic-or-prototype-educational-summary-not-clinical-validation'),
  aggregationPolicy: z
    .enum(['submitted-and-evaluated-only', 'include-in-progress-practice'])
    .default('submitted-and-evaluated-only'),
  attemptCount: z.number().int().nonnegative(),
  excludedAttemptCount: z.number().int().nonnegative().default(0),
  totalAttemptedItems: z.number().int().nonnegative(),
  presentedItemCount: z.number().int().nonnegative().default(0),
  answeredItemCount: z.number().int().nonnegative().default(0),
  manuallyGradedItemCount: z.number().int().nonnegative().default(0),
  autoGradedCorrectCount: z.number().int().nonnegative(),
  autoGradedIncorrectCount: z.number().int().nonnegative(),
  unansweredCount: z.number().int().nonnegative(),
  pendingManualGradingCount: z.number().int().nonnegative(),
  marksAchieved: z.number(),
  gradedMarksAvailable: z.number().nonnegative(),
  totalMarksAvailable: z.number().nonnegative(),
  overallGradedPercent: z.number().min(0).max(100).nullable(),
  bySpecialty: z.array(PerformanceBucketSchema),
  byTopic: z.array(PerformanceBucketSchema),
  byQuestionType: z.array(PerformanceBucketSchema),
  byIntendedDifficulty: z.array(PerformanceBucketSchema),
  byCognitiveLevel: z.array(PerformanceBucketSchema),
  rubricCriterionPerformance: z.array(
    z.object({
      itemId: StableIdSchema,
      criterionId: StableIdSchema,
      namespacedKey: z.string().trim().min(1),
      evaluatedCount: z.number().int().nonnegative(),
      marksAwarded: z.number(),
      marksAvailable: z.number().nonnegative(),
    }),
  ),
  medicallyReviewed: z.literal(false),
  clinicallyValidated: z.literal(false),
});

export const CohortItemAnalysisResultSchema = z.object({
  status: z.enum(['computed', 'insufficient-data']),
  minimumSampleSize: z.number().int().positive(),
  sampleSize: z.number().int().nonnegative(),
  assumptions: z.array(z.string().trim().min(1)).min(1),
  items: z
    .array(
      z.object({
        itemId: StableIdSchema,
        sampleSize: z.number().int().nonnegative(),
        facilityIndex: z.number().min(0).max(1).nullable(),
        discriminationIndex: z.number().min(-1).max(1).nullable(),
        distractorFrequencies: z.record(StableIdSchema, z.number().int().nonnegative()),
      }),
    )
    .default([]),
});

export const AssessmentGenerationRequestSchema = z.object({
  itemType: z.enum(['mcq', 'seq', 'osce']),
  count: z.number().int().min(1).max(20).default(1),
  specialty: z.string().trim().min(1),
  topicId: StableIdSchema,
  intendedDifficulty: AssessmentDifficultySchema.default('intermediate'),
  cognitiveLevel: CognitiveLevelSchema.default('understand'),
  seed: z.string().trim().min(1).default('default-seed'),
  providerId: StableIdSchema.optional(),
});

export const AssessmentGenerationResultSchema = z.object({
  status: z.enum(['ok', 'insufficient_source_material']),
  code: z
    .string()
    .trim()
    .regex(/^[A-Z][A-Z0-9_]*$/),
  message: z.string().trim().min(1),
  requestedCount: z.number().int().positive().optional(),
  generatedCount: z.number().int().nonnegative().optional(),
  fulfillmentStatus: z.enum(['complete', 'partial', 'insufficient']).optional(),
  executionMode: ExecutionModeSchema.optional(),
  simulated: z.boolean().default(false),
  items: z.array(AssessmentItemSchema).default([]),
  validations: z.array(AssessmentValidationResultSchema).default([]),
  warnings: z.array(z.string().trim().min(1)).default([]),
  medicallyReviewed: z.literal(false),
  clinicallyValidated: z.literal(false),
});

// ---------------------------------------------------------------------------
// Dedicated Task-Specific AI Proposal Schemas (Sprint 3)
// ---------------------------------------------------------------------------

export const AIMcqGenerationProposalSchema = z.object({
  items: z
    .array(
      z.object({
        specialty: z.string().trim().min(1),
        topicId: StableIdSchema,
        learningObjective: z.string().trim().min(1),
        intendedDifficulty: AssessmentDifficultySchema,
        cognitiveLevel: CognitiveLevelSchema,
        stem: z.string().trim().min(1),
        syntheticVignette: z.string().trim().min(1).optional(),
        options: z.array(AssessmentOptionSchema).min(3).max(6),
        correctOptionId: StableIdSchema,
        correctExplanation: z.string().trim().min(1),
        distractorExplanations: z.record(StableIdSchema, z.string().trim().min(1)).default({}),
        evidenceReferences: z.array(EvidenceReferenceSchema).default([]),
      }),
    )
    .min(1),
  cautions: z.array(z.string().trim().min(1)).default([]),
});

export const AISeqGenerationProposalSchema = z.object({
  items: z
    .array(
      z.object({
        specialty: z.string().trim().min(1),
        topicId: StableIdSchema,
        learningObjective: z.string().trim().min(1),
        intendedDifficulty: AssessmentDifficultySchema,
        cognitiveLevel: CognitiveLevelSchema,
        prompt: z.string().trim().min(1),
        expectedAnswerOutline: z.string().trim().min(1),
        requiredConcepts: z.array(z.string().trim().min(1)).default([]),
        maxMarks: z.number().positive(),
        criteria: z
          .array(
            z.object({
              id: StableIdSchema,
              description: z.string().trim().min(1),
              maxPoints: z.number().positive(),
              requiredConcepts: z.array(z.string().trim().min(1)).default([]),
              evidenceReferences: z.array(EvidenceReferenceSchema).default([]),
            }),
          )
          .min(1),
        evidenceReferences: z.array(EvidenceReferenceSchema).default([]),
      }),
    )
    .min(1),
  cautions: z.array(z.string().trim().min(1)).default([]),
});

export const AIOsceGenerationProposalSchema = z.object({
  items: z
    .array(
      z.object({
        stationType: OSCEStationTypeSchema,
        specialty: z.string().trim().min(1),
        topicId: StableIdSchema,
        learningObjective: z.string().trim().min(1),
        intendedDifficulty: AssessmentDifficultySchema,
        cognitiveLevel: CognitiveLevelSchema,
        title: z.string().trim().min(1),
        candidateInstructions: z.string().trim().min(1),
        syntheticScenario: z.string().trim().min(1),
        examinerInstructions: z.string().trim().min(1),
        durationMinutes: z.number().positive(),
        checklist: z.array(OSCEChecklistItemSchema).min(1),
        globalRatingCriteria: z.array(OSCEGlobalRatingCriterionSchema).min(1),
        criticalActionIds: z.array(StableIdSchema).default([]),
        evidenceReferences: z.array(EvidenceReferenceSchema).default([]),
      }),
    )
    .min(1),
  cautions: z.array(z.string().trim().min(1)).default([]),
});

export type AssessmentOption = z.infer<typeof AssessmentOptionSchema>;
export type AssessmentQuestion = z.infer<typeof AssessmentQuestionSchema>;
export type LearnerResponse = z.infer<typeof LearnerResponseSchema>;
export type CognitiveLevel = z.infer<typeof CognitiveLevelSchema>;
export type AssessmentDifficulty = z.infer<typeof AssessmentDifficultySchema>;
export type AssessmentReviewStatus = z.infer<typeof AssessmentReviewStatusSchema>;
export type AssessmentObjective = z.infer<typeof AssessmentObjectiveSchema>;
export type RubricCriterion = z.infer<typeof RubricCriterionSchema>;
export type MarkingRubric = z.infer<typeof MarkingRubricSchema>;
export type MCQItem = z.infer<typeof MCQItemSchema>;
export type SEQSubquestion = z.infer<typeof SEQSubquestionSchema>;
export type SEQItem = z.infer<typeof SEQItemSchema>;
export type OSCEStationType = z.infer<typeof OSCEStationTypeSchema>;
export type OSCEChecklistOutcome = z.infer<typeof OSCEChecklistOutcomeSchema>;
export type OSCEChecklistItem = z.infer<typeof OSCEChecklistItemSchema>;
export type OSCEGlobalRatingCriterion = z.infer<typeof OSCEGlobalRatingCriterionSchema>;
export type OSCEStation = z.infer<typeof OSCEStationSchema>;
export type AssessmentItem = z.infer<typeof AssessmentItemSchema>;
export type LearnerVisibleMCQItem = z.infer<typeof LearnerVisibleMCQItemSchema>;
export type LearnerVisibleSEQItem = z.infer<typeof LearnerVisibleSEQItemSchema>;
export type LearnerVisibleOSCEStation = z.infer<typeof LearnerVisibleOSCEStationSchema>;
export type LearnerVisibleAssessmentItem = z.infer<typeof LearnerVisibleAssessmentItemSchema>;
export type AssessmentBlueprint = z.infer<typeof AssessmentBlueprintSchema>;
export type QuestionBank = z.infer<typeof QuestionBankSchema>;
export type CriterionScore = z.infer<typeof CriterionScoreSchema>;
export type OSCEChecklistOutcomeEntry = z.infer<typeof OSCEChecklistOutcomeEntrySchema>;
export type AssessmentResponse = z.infer<typeof AssessmentResponseSchema>;
export type ManualEvaluationInput = z.infer<typeof ManualEvaluationInputSchema>;
export type NegativeMarkingPolicy = z.infer<typeof NegativeMarkingPolicySchema>;
export type AttemptReusePolicy = z.infer<typeof AttemptReusePolicySchema>;
export type AssessmentAdministrationPolicy = z.infer<typeof AssessmentAdministrationPolicySchema>;
export type AssessmentScoreOverrideAudit = z.infer<typeof AssessmentScoreOverrideAuditSchema>;
export type AssessmentItemScore = z.infer<typeof AssessmentItemScoreSchema>;
export type AssessmentScore = z.infer<typeof AssessmentScoreSchema>;
export type AssessmentFeedback = z.infer<typeof AssessmentFeedbackSchema>;
export type AssessmentAttemptStatus = z.infer<typeof AssessmentAttemptStatusSchema>;
export type AssessmentAttempt = z.infer<typeof AssessmentAttemptSchema>;
export type AssessmentValidationFinding = z.infer<typeof AssessmentValidationFindingSchema>;
export type AssessmentValidationResult = z.infer<typeof AssessmentValidationResultSchema>;
export type AssessmentPerformanceSummary = z.infer<typeof AssessmentPerformanceSummarySchema>;
export type CohortItemAnalysisResult = z.infer<typeof CohortItemAnalysisResultSchema>;
export type AssessmentGenerationRequest = z.infer<typeof AssessmentGenerationRequestSchema>;
export type AssessmentGenerationResult = z.infer<typeof AssessmentGenerationResultSchema>;
export type AIMcqGenerationProposal = z.infer<typeof AIMcqGenerationProposalSchema>;
export type AISeqGenerationProposal = z.infer<typeof AISeqGenerationProposalSchema>;
export type AIOsceGenerationProposal = z.infer<typeof AIOsceGenerationProposalSchema>;
