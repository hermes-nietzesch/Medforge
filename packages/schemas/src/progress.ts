/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {z} from 'zod';
import {EducationalMetadataSchema, StableIdSchema} from './common.js';

export const SpecialtyStatusSchema = z.enum([
  'critical-focus',
  'needs-review',
  'steady-progress',
  'high-confidence',
  'mastered',
]);

export const SpecialtyProgressSchema = z.object({
  id: StableIdSchema,
  specialty: z.string().trim().min(1),
  confidencePercent: z.number().min(0).max(100),
  completedTopics: z.number().int().nonnegative(),
  totalTopics: z.number().int().positive(),
  status: SpecialtyStatusSchema,
  accuracyPercent: z.number().min(0).max(100).optional(),
  metadata: EducationalMetadataSchema,
});

export type SpecialtyStatus = z.infer<typeof SpecialtyStatusSchema>;
export type SpecialtyProgress = z.infer<typeof SpecialtyProgressSchema>;
