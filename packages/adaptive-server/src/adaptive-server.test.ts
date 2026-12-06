/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {randomBytes} from 'node:crypto';
import {
  createAssessmentAttempt,
  startAssessmentAttempt,
  submitAssessmentAttempt,
} from '@medforge/assessment';
import {
  ASSESSMENT_SCHEMA_VERSION,
  DEFAULT_EDUCATIONAL_DISCLAIMER,
  MCQItemSchema,
  ReviewCardSchema,
} from '@medforge/schemas';
import {describe, expect, it} from 'vitest';
import {assertAdaptiveServerRuntime, InMemoryAdaptiveLearnerStore} from './index.js';

describe('@medforge/adaptive-server', () => {
  it('blocks browser execution via assertAdaptiveServerRuntime', () => {
    const g = globalThis as Record<string, unknown>;
    const prevWindow = g.window;
    try {
      g.window = {};
      expect(() => assertAdaptiveServerRuntime('testOp')).toThrow(/server-side Node\.js/i);
    } finally {
      if (prevWindow === undefined) delete g.window;
      else g.window = prevWindow;
    }
  });

  it('enforces learner ownership isolation, bounded capacity, TTL expiry, trusted evidence ingestion, practice-only import, and deletion', () => {
    let clockMs = 1_765_010_000_000;
    const store = new InMemoryAdaptiveLearnerStore({
      maxLearners: 2,
      maxEventsPerLearner: 50,
      ttlMs: 10_000,
      now: () => clockMs,
    });

    const learner1 = store.createLearner({
      displayLabel: 'Learner One',
      targetSpecialties: ['Cardiology'],
      initialTopics: [{topicId: 'cardiac-anatomy', specialty: 'Cardiology'}],
    });
    const learner2 = store.createLearner({displayLabel: 'Learner Two'});

    // Capacity limit (2) enforced
    expect(() => store.createLearner({displayLabel: 'Learner Three'})).toThrow(/capacity/i);

    // Cross-learner access blocked
    expect(() => store.getState(learner1.learnerId, learner2.learnerAccessToken)).toThrow(
      /X-Learner-Token/i,
    );
    expect(() =>
      store.getState(learner1.learnerId, randomBytes(24).toString('hex')),
    ).toThrow(/X-Learner-Token/i);

    // Trusted server-side attempt ingestion updates learner1 state cleanly
    const mcq = MCQItemSchema.parse({
      id: 'mcq-as-1',
      schemaVersion: ASSESSMENT_SCHEMA_VERSION,
      itemType: 'mcq',
      specialty: 'Cardiology',
      topicId: 'cardiac-anatomy',
      conceptIds: ['concept-valves'],
      learningObjective: 'Identify mitral valve.',
      intendedDifficulty: 'foundational',
      cognitiveLevel: 'remember',
      maxMarks: 1,
      estimatedMinutes: 1.5,
      contentOrigin: 'synthetic',
      evidenceVerificationStatus: 'unverified',
      reviewStatus: 'review-required',
      medicallyReviewed: false,
      clinicallyValidated: false,
      stem: 'Which valve separates LA and LV?',
      options: [
        {id: 'opt-a', label: 'A', text: 'Mitral valve'},
        {id: 'opt-b', label: 'B', text: 'Tricuspid valve'},
        {id: 'opt-c', label: 'C', text: 'Aortic valve'},
      ],
      correctOptionId: 'opt-a',
      correctExplanation: 'Mitral valve separates LA and LV.',
      distractorExplanations: {},
      evidenceReferences: [],
      disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
    });
    const attempt = submitAssessmentAttempt(
      startAssessmentAttempt(
        createAssessmentAttempt({
          id: 'att-as-1',
          title: 'Trusted Attempt',
          items: [mcq],
          now: () => new Date(clockMs),
        }),
        () => new Date(clockMs),
      ),
      [{id: 'r-1', itemType: 'mcq', itemId: mcq.id, selectedOptionId: 'opt-a'}],
      () => new Date(clockMs),
    );

    const ingested = store.ingestTrustedAssessmentAttempt(
      learner1.learnerId,
      learner1.learnerAccessToken,
      {attempt, assessmentMode: 'administered'},
    );
    expect(ingested.acceptedEvidenceIds).toHaveLength(1);
    expect(ingested.state.topicStates['cardiac-anatomy']!.administeredObservationCount).toBe(1);

    // Record SM-2 review
    const card = ReviewCardSchema.parse({
      id: 'card-as-1',
      topicId: 'cardiac-anatomy',
      specialty: 'Cardiology',
      promptSummary: 'Recall mitral valve anatomy.',
      createdAt: new Date(clockMs).toISOString(),
    });
    const revRes = store.recordReview(learner1.learnerId, learner1.learnerAccessToken, {
      card,
      event: {
        eventId: 'rev-as-1',
        cardId: card.id,
        quality: 4,
        outcomeOrigin: 'self-reported-recall',
        reviewedAt: new Date(clockMs).toISOString(),
      },
    });
    expect(revRes.state.reviewStates[card.id]!.intervalDays).toBe(1);

    // Exported history imported into learner2 is strictly downgraded to imported-practice-only
    const exported = store.getHistory(learner1.learnerId, learner1.learnerAccessToken);
    const importedForLearner2 = store.importPracticeHistory(
      learner2.learnerId,
      learner2.learnerAccessToken,
      {...exported, learnerId: learner2.learnerId, events: exported.events.map((e) => ({...e, learnerId: learner2.learnerId}))},
    );
    expect(importedForLearner2.evidenceRecords[0]!.assessmentMode).toBe('practice');
    expect(importedForLearner2.evidenceRecords[0]!.evidenceOrigin).toBe('imported-practice-record');

    // Explicit deletion removes learner1 immediately
    store.deleteLearner(learner1.learnerId, learner1.learnerAccessToken);
    expect(() => store.getState(learner1.learnerId, learner1.learnerAccessToken)).toThrow(/not found/i);

    // TTL expiration prunes learner2
    clockMs += 15_000;
    expect(store.activeCount).toBe(0);
  });
});
