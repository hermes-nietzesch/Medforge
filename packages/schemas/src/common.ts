/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {z} from 'zod';

export const DEFAULT_EDUCATIONAL_DISCLAIMER =
  'Educational use only. Not clinically validated and not intended for patient care.';

export const StableIdSchema = z
  .string()
  .trim()
  .min(1, 'Identifier must be a non-empty string')
  .regex(/^[a-zA-Z0-9][a-zA-Z0-9._:-]*$/, 'Identifier contains invalid characters');

export const ContentOriginSchema = z.enum(['synthetic', 'user-supplied', 'ai-generated']);

export const TimeOfDaySchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Time must follow 24-hour HH:MM format');

export const IsoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must follow YYYY-MM-DD format');

export const EducationalMetadataSchema = z.object({
  educationalUseOnly: z.literal(true),
  clinicallyValidated: z.literal(false),
  contentOrigin: ContentOriginSchema,
  disclaimer: z.string().trim().min(1).default(DEFAULT_EDUCATIONAL_DISCLAIMER),
});

export type StableId = z.infer<typeof StableIdSchema>;
export type ContentOrigin = z.infer<typeof ContentOriginSchema>;
export type EducationalMetadata = z.infer<typeof EducationalMetadataSchema>;
