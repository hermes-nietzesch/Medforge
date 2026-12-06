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
  MCQItem,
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

    // Exported history imported into learner2 is quarantined in importedPracticeEvidenceRecords (never promoted to authoritative)
    const exported = store.getHistory(learner1.learnerId, learner1.learnerAccessToken);
    const importedForLearner2 = store.importPracticeHistory(
      learner2.learnerId,
      learner2.learnerAccessToken,
      {...exported, learnerId: learner2.learnerId, events: exported.events.map((e) => ({...e, learnerId: learner2.learnerId}))},
    );
    expect(importedForLearner2.evidenceRecords).toHaveLength(0);
    expect(importedForLearner2.importedPracticeEvidenceRecords[0]!.assessmentMode).toBe('practice');
    expect(importedForLearner2.importedPracticeEvidenceRecords[0]!.evidenceOrigin).toBe(
      'imported-practice-record',
    );
    expect(importedForLearner2.importedPracticeEvidenceRecords[0]!.isImportedUnverified).toBe(true);

    // Cross-learner attempt reuse is strictly blocked (exclusive ownership binding)
    expect(() =>
      store.ingestTrustedAssessmentAttempt(learner2.learnerId, learner2.learnerAccessToken, {
        attempt,
        assessmentMode: 'administered',
      }),
    ).toThrow(/already bound/i);

    // Unauthorized attempt reassignment fails closed when adminAuthToken is not configured
    expect(() =>
      store.adminReassignAttempt(attempt.id, learner2.learnerId, 'not-authorized'),
    ).toThrow(/disabled/i);

    // Policy tampering on learner creation is rejected
    expect(() =>
      store.createLearner({
        displayLabel: 'Tamper',
        policy: {itemTypeWeights: {mcq: 5, seq: 5, osce: 5}},
      }),
    ).toThrow(/cannot override server-controlled/i);

    // Fabricated review provenance, future-dated review, and cross-card duplicate eventId are rejected
    expect(() =>
      store.recordReview(learner1.learnerId, learner1.learnerAccessToken, {
        card,
        event: {
          eventId: 'rev-fab-1',
          cardId: card.id,
          quality: 5,
          outcomeOrigin: 'assessment-derived',
          reviewedAt: new Date(clockMs).toISOString(),
        },
      }),
    ).toThrow(/self-reported-recall/i);
    expect(() =>
      store.recordReview(learner1.learnerId, learner1.learnerAccessToken, {
        card,
        event: {
          eventId: 'rev-future-1',
          cardId: card.id,
          quality: 5,
          outcomeOrigin: 'self-reported-recall',
          reviewedAt: new Date(clockMs + 3_600_000).toISOString(),
        },
      }),
    ).toThrow(/Future-dated/i);
    const card2 = ReviewCardSchema.parse({...card, id: 'card-as-2'});
    expect(() =>
      store.recordReview(learner1.learnerId, learner1.learnerAccessToken, {
        card: card2,
        event: {
          eventId: 'rev-as-1',
          cardId: card2.id,
          quality: 4,
          outcomeOrigin: 'self-reported-recall',
          reviewedAt: new Date(clockMs).toISOString(),
        },
      }),
    ).toThrow(/already used/i);

    // Explicit deletion removes learner1 immediately and tombstones its attempt binding
    store.deleteLearner(learner1.learnerId, learner1.learnerAccessToken);
    expect(() => store.getState(learner1.learnerId, learner1.learnerAccessToken)).toThrow(/not found/i);
    expect(() =>
      store.ingestTrustedAssessmentAttempt(learner2.learnerId, learner2.learnerAccessToken, {
        attempt,
        assessmentMode: 'administered',
      }),
    ).toThrow(/already bound/i);

    // TTL expiration prunes learner2 and expired attempt bindings
    clockMs += 15_000;
    expect(store.activeCount).toBe(0);
    expect(store.activeBindingCount).toBe(0);
  });

  it('enforces cumulative capacity bounds atomically across repeated imports and preserves attempt ownership throughout attempt lifetime', () => {
    let clockMs = Date.parse('2026-12-06T12:00:00.000Z');
    const store = new InMemoryAdaptiveLearnerStore({
      maxLearners: 5,
      maxEventsPerLearner: 10,
      capacityBounds: {maxEvents: 10, maxImportedEvidence: 1, maxAuthoritativeEvidence: 2},
      ttlMs: 5_000,
      now: () => clockMs,
    });

    const learnerA = store.createLearner({displayLabel: 'Learner A'});
    const learnerB = store.createLearner({displayLabel: 'Learner B'});

    const makeAttempt = (attId: string, qId: string) => {
      const mcq: MCQItem = {
        id: qId,
        schemaVersion: ASSESSMENT_SCHEMA_VERSION,
        itemType: 'mcq',
        specialty: 'Cardiology',
        topicId: 'cardiac-anatomy',
        conceptIds: ['c-1'],
        learningObjective: 'Identify mitral valve.',
        objectiveIds: ['obj-1'],
        intendedDifficulty: 'foundational',
        cognitiveLevel: 'understand',
        maxMarks: 1,
        estimatedMinutes: 2,
        evidenceReferences: [],
        sourceReferences: [],
        contentOrigin: 'synthetic',
        evidenceVerificationStatus: 'unverified',
        reviewStatus: 'review-required',
        medicallyReviewed: false,
        clinicallyValidated: false,
        disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
        stem: `Question ${qId}: which valve separates LA and LV?`,
        options: [
          {id: 'opt-a', label: 'A', text: 'Mitral valve'},
          {id: 'opt-b', label: 'B', text: 'Tricuspid valve'},
          {id: 'opt-c', label: 'C', text: 'Aortic valve'},
        ],
        correctOptionId: 'opt-a',
        correctExplanation: 'Mitral valve.',
        distractorExplanations: {},
      };
      return submitAssessmentAttempt(
        startAssessmentAttempt(
          createAssessmentAttempt({id: attId, title: attId, items: [mcq], now: () => new Date(clockMs)}),
          () => new Date(clockMs),
        ),
        [{id: `r-${attId}`, itemType: 'mcq', itemId: mcq.id, selectedOptionId: 'opt-a'}],
        () => new Date(clockMs),
      );
    };

    const att1 = makeAttempt('att-life-1', 'q-life-1');
    const att2 = makeAttempt('att-life-2', 'q-life-2');

    // Ingest att1 with attemptExpiresAtMs far beyond store ttlMs (5s -> 30s)
    store.ingestTrustedAssessmentAttempt(learnerA.learnerId, learnerA.learnerAccessToken, {
      attempt: att1,
      assessmentMode: 'administered',
      attemptExpiresAtMs: clockMs + 30_000,
    });
    const hist1 = store.getHistory(learnerA.learnerId, learnerA.learnerAccessToken);

    store.ingestTrustedAssessmentAttempt(learnerA.learnerId, learnerA.learnerAccessToken, {
      attempt: att2,
      assessmentMode: 'administered',
    });
    const hist2 = store.getHistory(learnerA.learnerId, learnerA.learnerAccessToken);

    // Import 1 record into learnerB succeeds (cumulative imported = 1)
    const imp1 = store.importPracticeHistory(learnerB.learnerId, learnerB.learnerAccessToken, {
      ...hist1,
      learnerId: learnerB.learnerId,
      events: hist1.events.map((e) => ({...e, learnerId: learnerB.learnerId})),
    });
    expect(imp1.importedPracticeEvidenceRecords).toHaveLength(1);

    // Second import with 2 records exceeds cumulative maxImportedEvidence (1); learnerB state remains atomically preserved
    expect(() =>
      store.importPracticeHistory(learnerB.learnerId, learnerB.learnerAccessToken, {
        ...hist2,
        learnerId: learnerB.learnerId,
        events: hist2.events.map((e) => ({...e, learnerId: learnerB.learnerId})),
      }),
    ).toThrow(/exceeds maximum|capacity/i);
    expect(store.getState(learnerB.learnerId, learnerB.learnerAccessToken).state.importedPracticeEvidenceRecords).toHaveLength(1);

    // Advance clock past store ttlMs (10s > 5s) but BEFORE attemptExpiresAtMs (30s):
    // att1 ownership binding MUST still be active!
    clockMs += 10_000;
    expect(store.getAttemptOwner(att1.id)).toBe(learnerA.learnerId);
  });
});
