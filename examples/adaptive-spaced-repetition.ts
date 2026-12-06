/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  buildReviewSchedule,
  createInitialReviewState,
  recordReviewEvent,
} from '@medforge/adaptive';
import {ReviewCard} from '@medforge/schemas';

const card: ReviewCard = {
  id: 'ex-card-valves',
  schemaVersion: '1.0.0',
  topicId: 'cardiac-anatomy',
  conceptId: 'concept-mitral-valve',
  specialty: 'Cardiology',
  promptSummary: 'Recall the four cardiac valves and their directional flow.',
  sourceDocumentIds: [],
  evidenceReferences: [],
  estimatedMinutes: 5,
  createdAt: '2026-12-01T08:00:00.000Z',
  medicallyReviewed: false,
  clinicallyValidated: false,
};

let state = createInitialReviewState(card, () => new Date('2026-12-01T08:00:00.000Z'));
state = recordReviewEvent(state, {
  eventId: 'ex-rev-1',
  cardId: card.id,
  quality: 4,
  outcomeOrigin: 'self-reported-recall',
  reviewedAt: '2026-12-01T09:00:00.000Z',
}).state;
state = recordReviewEvent(state, {
  eventId: 'ex-rev-2',
  cardId: card.id,
  quality: 5,
  outcomeOrigin: 'assessment-derived',
  reviewedAt: '2026-12-02T09:00:00.000Z',
}).state;

const schedule = buildReviewSchedule([state], () => new Date('2026-12-10T09:00:00.000Z'));
console.log(
  JSON.stringify(
    {
      example: 'adaptive-spaced-repetition',
      algorithmVersion: state.algorithmVersion,
      repetitions: state.repetitions,
      easeFactor: state.easeFactor,
      intervalDays: state.intervalDays,
      nextReviewAt: state.nextReviewAt,
      overdueCardIdsAsOfDec10: schedule.overdueCardIds,
    },
    null,
    2,
  ),
);
