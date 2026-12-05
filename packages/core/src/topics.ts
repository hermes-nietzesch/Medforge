/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  ContentOrigin,
  DEFAULT_EDUCATIONAL_DISCLAIMER,
  StudyTopic,
  StudyTopicSchema,
} from '@medforge/schemas';

export interface RawStudyTopicInput {
  id?: string;
  title: string;
  specialty: string;
  tags?: string[];
  contentOrigin?: ContentOrigin;
}

function normalizeWhitespace(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

function toKebabSlug(value: string): string {
  return normalizeWhitespace(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Normalizes, deduplicates, validates, and deterministically sorts raw study topics.
 */
export function normalizeStudyTopics(inputs: readonly RawStudyTopicInput[]): StudyTopic[] {
  const seenKeys = new Set<string>();
  const normalized: StudyTopic[] = [];

  for (const input of inputs) {
    const title = normalizeWhitespace(input.title);
    const specialty = normalizeWhitespace(input.specialty);
    const slug = toKebabSlug(title);
    const specialtySlug = toKebabSlug(specialty);

    if (!title || !specialty || !slug || !specialtySlug) {
      throw new Error('Study topic requires non-empty alphanumeric title and specialty');
    }

    const dedupeKey = `${specialtySlug}::${slug}`;
    if (seenKeys.has(dedupeKey)) {
      continue;
    }
    seenKeys.add(dedupeKey);

    const uniqueTags = Array.from(
      new Set((input.tags ?? []).map((t) => normalizeWhitespace(t).toLowerCase()).filter(Boolean)),
    ).sort();

    const topic = StudyTopicSchema.parse({
      id: input.id?.trim() || `topic-${specialtySlug}-${slug}`,
      slug,
      title,
      specialty,
      tags: uniqueTags,
      metadata: {
        educationalUseOnly: true,
        clinicallyValidated: false,
        contentOrigin: input.contentOrigin ?? 'synthetic',
        disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
      },
    });

    normalized.push(topic);
  }

  return normalized.sort((a, b) =>
    `${a.specialty}:${a.title}`.localeCompare(`${b.specialty}:${b.title}`),
  );
}
