/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {z} from 'zod';
import {
  EducationalMetadataSchema,
  IsoDateSchema,
  StableIdSchema,
  TimeOfDaySchema,
} from './common.js';

export const StudyTopicSchema = z.object({
  id: StableIdSchema,
  slug: z
    .string()
    .trim()
    .min(1)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug must be lowercase kebab-case'),
  title: z.string().trim().min(1),
  specialty: z.string().trim().min(1),
  tags: z.array(z.string().trim().min(1)).default([]),
  metadata: EducationalMetadataSchema,
});

export const LearningObjectiveSchema = z.object({
  id: StableIdSchema,
  topicId: StableIdSchema,
  description: z.string().trim().min(1),
  cognitiveLevel: z.enum(['recall', 'comprehension', 'application', 'analysis']).optional(),
  metadata: EducationalMetadataSchema,
});

export const StudySessionCategorySchema = z.enum(['clinical', 'study', 'rest', 'assessment']);

export const StudySessionSchema = z
  .object({
    id: StableIdSchema,
    title: z.string().trim().min(1),
    description: z.string().trim().min(1),
    startTime: TimeOfDaySchema,
    endTime: TimeOfDaySchema,
    durationMinutes: z.number().int().positive(),
    category: StudySessionCategorySchema,
    topicIds: z.array(StableIdSchema).default([]),
    metadata: EducationalMetadataSchema,
  })
  .superRefine((session, ctx) => {
    const [sh, sm] = session.startTime.split(':').map(Number);
    const [eh, em] = session.endTime.split(':').map(Number);
    const diff = eh * 60 + em - (sh * 60 + sm);
    if (diff <= 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'endTime must be strictly after startTime',
        path: ['endTime'],
      });
    } else if (diff !== session.durationMinutes) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'durationMinutes must match elapsed minutes between startTime and endTime',
        path: ['durationMinutes'],
      });
    }
  });

export const StudyPlanSchema = z.object({
  id: StableIdSchema,
  title: z.string().trim().min(1),
  planDate: IsoDateSchema,
  postingStartTime: TimeOfDaySchema,
  postingEndTime: TimeOfDaySchema,
  commitmentsNote: z.string().trim().optional(),
  sessions: z.array(StudySessionSchema),
  totalStudyMinutes: z.number().int().nonnegative(),
  metadata: EducationalMetadataSchema,
});

export const SourceReferenceSchema = z.object({
  id: StableIdSchema,
  title: z.string().trim().min(1),
  sourceType: z.enum(['handout', 'textbook', 'guideline-summary', 'lecture-notes', 'synthetic-case']),
  authorOrPublisher: z.string().trim().min(1).optional(),
  sectionRef: z.string().trim().min(1).optional(),
  url: z.string().url().optional(),
});

export const LearningMaterialSchema = z.object({
  id: StableIdSchema,
  title: z.string().trim().min(1),
  topicId: StableIdSchema.optional(),
  summaryPoints: z.array(z.string().trim().min(1)).min(1),
  highYieldFacts: z.array(z.string().trim().min(1)).default([]),
  sourceReferences: z.array(SourceReferenceSchema).default([]),
  metadata: EducationalMetadataSchema,
});

export type StudyTopic = z.infer<typeof StudyTopicSchema>;
export type LearningObjective = z.infer<typeof LearningObjectiveSchema>;
export type StudySessionCategory = z.infer<typeof StudySessionCategorySchema>;
export type StudySession = z.infer<typeof StudySessionSchema>;
export type StudyPlan = z.infer<typeof StudyPlanSchema>;
export type SourceReference = z.infer<typeof SourceReferenceSchema>;
export type LearningMaterial = z.infer<typeof LearningMaterialSchema>;
