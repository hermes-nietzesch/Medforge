/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  ContentOrigin,
  DEFAULT_EDUCATIONAL_DISCLAIMER,
  StudySession,
  StudySessionCategory,
  StudySessionSchema,
  TimeOfDaySchema,
} from '@medforge/schemas';

export interface CreateStudySessionInput {
  id: string;
  title: string;
  description: string;
  startTime: string;
  endTime: string;
  category: StudySessionCategory;
  topicIds?: string[];
  contentOrigin?: ContentOrigin;
}

/**
 * Converts a validated 24-hour HH:MM string into minutes since 00:00.
 */
export function parseTimeToMinutes(time: string): number {
  const validated = TimeOfDaySchema.parse(time);
  const [hours, minutes] = validated.split(':').map(Number);
  return hours * 60 + minutes;
}

/**
 * Formats integer minutes since 00:00 (0..1439) as 24-hour HH:MM.
 */
export function formatMinutesToTime(totalMinutes: number): string {
  if (!Number.isInteger(totalMinutes) || totalMinutes < 0 || totalMinutes >= 24 * 60) {
    throw new RangeError('totalMinutes must be an integer between 0 and 1439');
  }
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

/**
 * Validates time bounds, computes duration, and constructs a schema-validated StudySession.
 */
export function createStudySession(input: CreateStudySessionInput): StudySession {
  const startMinutes = parseTimeToMinutes(input.startTime);
  const endMinutes = parseTimeToMinutes(input.endTime);
  const durationMinutes = endMinutes - startMinutes;

  if (durationMinutes <= 0) {
    throw new Error('StudySession endTime must be strictly after startTime');
  }

  return StudySessionSchema.parse({
    id: input.id.trim(),
    title: input.title.trim(),
    description: input.description.trim(),
    startTime: input.startTime,
    endTime: input.endTime,
    durationMinutes,
    category: input.category,
    topicIds: input.topicIds ?? [],
    metadata: {
      educationalUseOnly: true,
      clinicallyValidated: false,
      contentOrigin: input.contentOrigin ?? 'synthetic',
      disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
    },
  });
}
