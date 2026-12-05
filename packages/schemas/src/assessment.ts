/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {z} from 'zod';
import {EducationalMetadataSchema, StableIdSchema} from './common.js';
import {SourceReferenceSchema} from './study.js';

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

export type AssessmentOption = z.infer<typeof AssessmentOptionSchema>;
export type AssessmentQuestion = z.infer<typeof AssessmentQuestionSchema>;
export type LearnerResponse = z.infer<typeof LearnerResponseSchema>;
