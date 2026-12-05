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

function timeToMinutes(time: string): number {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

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
    const diff = timeToMinutes(session.endTime) - timeToMinutes(session.startTime);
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

/**
 * Runtime contract for a single-day study plan (`00:00`–`23:59`).
 *
 * Current limitation: schedules are scoped to a single calendar day (`planDate`),
 * so overnight or cross-midnight clinical shifts cannot be represented yet.
 */
export const StudyPlanSchema = z
  .object({
    id: StableIdSchema,
    title: z.string().trim().min(1),
    planDate: IsoDateSchema,
    postingStartTime: TimeOfDaySchema,
    postingEndTime: TimeOfDaySchema,
    commitmentsNote: z.string().trim().optional(),
    sessions: z.array(StudySessionSchema),
    totalStudyMinutes: z.number().int().nonnegative(),
    metadata: EducationalMetadataSchema,
  })
  .superRefine((plan, ctx) => {
    if (timeToMinutes(plan.postingEndTime) <= timeToMinutes(plan.postingStartTime)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'postingEndTime must be strictly after postingStartTime',
        path: ['postingEndTime'],
      });
    }

    const seenIds = new Set<string>();
    let studyDurationSum = 0;

    const indexedIntervals = plan.sessions.map((session, index) => {
      if (seenIds.has(session.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Duplicate session identifier "${session.id}" in StudyPlan`,
          path: ['sessions', index, 'id'],
        });
      } else {
        seenIds.add(session.id);
      }

      if (session.category === 'study') {
        studyDurationSum += session.durationMinutes;
      }

      return {
        index,
        id: session.id,
        start: timeToMinutes(session.startTime),
        end: timeToMinutes(session.endTime),
      };
    });

    if (plan.totalStudyMinutes !== studyDurationSum) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `totalStudyMinutes (${plan.totalStudyMinutes}) must equal the sum of study-category session durations (${studyDurationSum})`,
        path: ['totalStudyMinutes'],
      });
    }

    indexedIntervals.sort((a, b) => a.start - b.start || a.end - b.end);
    for (let i = 1; i < indexedIntervals.length; i += 1) {
      const prev = indexedIntervals[i - 1];
      const curr = indexedIntervals[i];
      if (curr.start < prev.end) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Session "${curr.id}" overlaps with session "${prev.id}"`,
          path: ['sessions', curr.index, 'startTime'],
        });
      }
    }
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
