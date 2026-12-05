/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  ContentOrigin,
  DEFAULT_EDUCATIONAL_DISCLAIMER,
  SpecialtyProgress,
  SpecialtyProgressSchema,
  SpecialtyStatus,
} from '@medforge/schemas';

export interface TopicProgressRecord {
  specialty: string;
  topicId: string;
  confidencePercent: number;
  completed: boolean;
  accuracyPercent?: number;
  contentOrigin?: ContentOrigin;
}

export function deriveSpecialtyStatus(confidencePercent: number): SpecialtyStatus {
  if (confidencePercent >= 85) return 'mastered';
  if (confidencePercent >= 75) return 'high-confidence';
  if (confidencePercent >= 60) return 'steady-progress';
  if (confidencePercent >= 45) return 'needs-review';
  return 'critical-focus';
}

/**
 * Aggregates topic-level confidence and completion records by specialty.
 */
export function aggregateProgressBySpecialty(
  records: readonly TopicProgressRecord[],
): SpecialtyProgress[] {
  const bySpecialty = new Map<
    string,
    {
      specialty: string;
      seenTopics: Map<string, TopicProgressRecord>;
    }
  >();

  for (const record of records) {
    const specialty = record.specialty.trim().replace(/\s+/g, ' ');
    const topicId = record.topicId.trim();
    if (!specialty || !topicId) {
      throw new Error('Topic progress record requires non-empty specialty and topicId');
    }
    if (record.confidencePercent < 0 || record.confidencePercent > 100) {
      throw new RangeError('confidencePercent must be between 0 and 100');
    }
    if (
      record.accuracyPercent !== undefined &&
      (record.accuracyPercent < 0 || record.accuracyPercent > 100)
    ) {
      throw new RangeError('accuracyPercent must be between 0 and 100');
    }

    const key = specialty.toLowerCase();
    let group = bySpecialty.get(key);
    if (!group) {
      group = {specialty, seenTopics: new Map()};
      bySpecialty.set(key, group);
    }
    group.seenTopics.set(topicId, {...record, specialty, topicId});
  }

  const results: SpecialtyProgress[] = [];

  for (const [key, group] of bySpecialty.entries()) {
    const items = Array.from(group.seenTopics.values());
    const totalTopics = items.length;
    const completedTopics = items.filter((i) => i.completed).length;
    const avgConfidence = Math.round(
      items.reduce((sum, i) => sum + i.confidencePercent, 0) / totalTopics,
    );

    const accuracyItems = items.filter((i) => i.accuracyPercent !== undefined);
    const avgAccuracy =
      accuracyItems.length > 0
        ? Math.round(
            accuracyItems.reduce((sum, i) => sum + (i.accuracyPercent ?? 0), 0) /
              accuracyItems.length,
          )
        : undefined;

    const origins = new Set(items.map((i) => i.contentOrigin ?? 'synthetic'));
    const contentOrigin: ContentOrigin = origins.has('user-supplied')
      ? 'user-supplied'
      : origins.has('ai-generated')
        ? 'ai-generated'
        : 'synthetic';

    const slug = key.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'specialty';

    results.push(
      SpecialtyProgressSchema.parse({
        id: `progress-${slug}`,
        specialty: group.specialty,
        confidencePercent: avgConfidence,
        completedTopics,
        totalTopics,
        status: deriveSpecialtyStatus(avgConfidence),
        accuracyPercent: avgAccuracy,
        metadata: {
          educationalUseOnly: true,
          clinicallyValidated: false,
          contentOrigin,
          disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
        },
      }),
    );
  }

  return results.sort((a, b) => a.specialty.localeCompare(b.specialty));
}
