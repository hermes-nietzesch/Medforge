/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  createAssessmentAttempt,
  evaluateAssessmentAttempt,
  InMemoryQuestionBank,
  startAssessmentAttempt,
  submitAssessmentAttempt,
} from '@medforge/assessment';
import {
  ASSESSMENT_SCHEMA_VERSION,
  DEFAULT_EDUCATIONAL_DISCLAIMER,
  LearningGraph,
  MCQItem,
  ReviewCard,
  SEQItem,
} from '@medforge/schemas';
import {describe, expect, it} from 'vitest';
import {
  appendLearningEvent,
  buildReviewSchedule,
  calculateLearningPriorities,
  computeLearnerProgressSnapshot,
  createInitialReviewState,
  createLearnerKnowledgeState,
  createSyntheticHeartFailureLearningGraph,
  detectKnowledgeGaps,
  evaluatePrerequisiteReadiness,
  exportLearningHistory,
  generateAdaptiveStudyPlan,
  generateLearningRecommendations,
  grantPrerequisiteOverride,
  ingestAssessmentAttemptEvidence,
  recordReviewEvent,
  replayLearningHistory,
  replayReviewHistory,
  runSyntheticAdaptiveBenchmark,
  selectTargetedReassessmentItems,
  topologicalSortLearningGraph,
  validateLearningGraph,
} from './index.js';

const FIXED_NOW = () => new Date('2026-12-06T12:00:00.000Z');

function makeMcq(id: string, topicId: string, specialty: string, conceptIds: string[] = []): MCQItem {
  return {
    id,
    schemaVersion: ASSESSMENT_SCHEMA_VERSION,
    itemType: 'mcq',
    specialty,
    topicId,
    conceptIds,
    learningObjective: `Objective for ${topicId}.`,
    objectiveIds: [`obj-${topicId}`],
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
    stem: `Question ${id} for ${topicId}`,
    options: [
      {id: 'opt-a', label: 'A', text: `Correct ${id}`},
      {id: 'opt-b', label: 'B', text: `Wrong 1 ${id}`},
      {id: 'opt-c', label: 'C', text: `Wrong 2 ${id}`},
    ],
    correctOptionId: 'opt-a',
    correctExplanation: `Explanation ${id}`,
    distractorExplanations: {},
  };
}

function makeSeq(id: string, topicId: string, specialty: string): SEQItem {
  return {
    id,
    schemaVersion: ASSESSMENT_SCHEMA_VERSION,
    itemType: 'seq',
    specialty,
    topicId,
    conceptIds: [`concept-${topicId}`],
    learningObjective: `SEQ objective for ${topicId}.`,
    objectiveIds: [`obj-${topicId}`],
    intendedDifficulty: 'intermediate',
    cognitiveLevel: 'apply',
    maxMarks: 10,
    estimatedMinutes: 8,
    evidenceReferences: [],
    sourceReferences: [],
    contentOrigin: 'synthetic',
    evidenceVerificationStatus: 'unverified',
    reviewStatus: 'review-required',
    medicallyReviewed: false,
    clinicallyValidated: false,
    disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
    prompt: `Describe ${topicId}.`,
    subquestions: [],
    expectedAnswerOutline: 'Model outline.',
    markingRubric: {
      id: `rub-${id}`,
      totalMaxPoints: 10,
      criteria: [
        {
          id: 'crit-1',
          description: 'Core criterion',
          maxPoints: 10,
          partialCreditAllowed: true,
          requiredConcepts: [],
          evidenceReferences: [],
        },
      ],
    },
    requiredConcepts: [],
  };
}

describe('@medforge/adaptive deterministic engine', () => {
  it('initializes unassessed topics as unknown/null mastery and enforces bounded mastery & sufficiency', () => {
    const state = createLearnerKnowledgeState({
      learnerId: 'learner-1',
      initialTopics: [{topicId: 'cardiac-anatomy', specialty: 'Cardiology'}],
      now: FIXED_NOW,
    });

    expect(state.topicStates['cardiac-anatomy']!.estimatedMastery).toBeNull();
    expect(state.topicStates['cardiac-anatomy']!.status).toBe('not-introduced');
    expect(state.topicStates['cardiac-anatomy']!.uncertainty).toBeGreaterThan(0.2);

    // One correct answer does NOT establish strong observed performance
    const q1 = makeMcq('q-1', 'cardiac-anatomy', 'Cardiology', ['c-valves']);
    const att1 = submitAssessmentAttempt(
      startAssessmentAttempt(
        createAssessmentAttempt({id: 'att-1', title: 'Single Q', items: [q1], now: FIXED_NOW}),
        FIXED_NOW,
      ),
      [{id: 'r-1', itemType: 'mcq', itemId: q1.id, selectedOptionId: 'opt-a'}],
      FIXED_NOW,
    );
    const res1 = ingestAssessmentAttemptEvidence(state, {
      attempt: att1,
      assessmentMode: 'administered',
      now: FIXED_NOW,
    });
    const tState = res1.state.topicStates['cardiac-anatomy']!;
    expect(tState.estimatedMastery).toBeGreaterThan(0.5);
    expect(tState.estimatedMastery).toBeLessThan(1);
    expect(tState.status).not.toBe('strong-observed-performance');
    expect(tState.evidenceSufficiency).not.toBe('sufficient');

    // Passive material view does not silently increase mastery
    const beforeMastery = tState.estimatedMastery;
    const afterView = appendLearningEvent(
      res1.state,
      {
        eventId: 'evt-view-1',
        schemaVersion: '1.0.0',
        learnerId: 'learner-1',
        eventType: 'material-viewed',
        occurredAt: FIXED_NOW().toISOString(),
        topicId: 'cardiac-anatomy',
        conceptIds: [],
        demonstratesAssessmentPerformance: false,
        metadata: {},
      },
      {now: FIXED_NOW},
    ).state;
    expect(afterView.topicStates['cardiac-anatomy']!.estimatedMastery).toBe(beforeMastery);

    // Duplicate eventId rejected
    expect(() =>
      appendLearningEvent(afterView, {
        eventId: 'evt-view-1',
        schemaVersion: '1.0.0',
        learnerId: 'learner-1',
        eventType: 'material-viewed',
        occurredAt: FIXED_NOW().toISOString(),
        topicId: 'cardiac-anatomy',
        conceptIds: [],
        demonstratesAssessmentPerformance: false,
        metadata: {},
      }),
    ).toThrow(/Duplicate learning event/i);
  });

  it('handles fractional SEQ scores, excludes pending grading, supersedes revisions, and replays out-of-order history', () => {
    const seq = makeSeq('seq-1', 'hf-management', 'Cardiology');
    const submitted = submitAssessmentAttempt(
      startAssessmentAttempt(
        createAssessmentAttempt({id: 'att-seq', title: 'SEQ', items: [seq], now: FIXED_NOW}),
        FIXED_NOW,
      ),
      [{id: 'r-seq', itemType: 'seq', itemId: seq.id, responseText: 'Answer', subquestionResponses: {}}],
      FIXED_NOW,
    );

    const base = createLearnerKnowledgeState({learnerId: 'learner-seq', now: FIXED_NOW});
    const pendingRes = ingestAssessmentAttemptEvidence(base, {
      attempt: submitted,
      assessmentMode: 'administered',
      now: FIXED_NOW,
    });
    expect(pendingRes.pendingManualItemIds).toEqual(['seq-1']);
    expect(pendingRes.state.topicStates['hf-management']!.estimatedMastery).toBeNull();
    expect(pendingRes.state.topicStates['hf-management']!.incorrectCount).toBe(0);

    // Initial evaluation 4/10 -> fractional score 0.4
    const eval4 = evaluateAssessmentAttempt(
      submitted,
      [{itemId: seq.id, itemType: 'seq', evaluatorId: 'ex-1', criterionScores: [{criterionId: 'crit-1', awardedPoints: 4}]}],
      FIXED_NOW,
    );
    const res4 = ingestAssessmentAttemptEvidence(pendingRes.state, {
      attempt: eval4,
      assessmentMode: 'administered',
      now: FIXED_NOW,
    });
    const m4 = res4.state.topicStates['hf-management']!.estimatedMastery!;
    expect(m4).toBeLessThan(0.5);

    // Authorized revision 4/10 -> 8/10 supersedes prior evidence (no double counting!)
    const t2 = () => new Date('2026-12-06T12:30:00.000Z');
    const eval8 = evaluateAssessmentAttempt(
      eval4,
      [
        {
          itemId: seq.id,
          itemType: 'seq',
          evaluatorId: 'ex-1',
          criterionScores: [{criterionId: 'crit-1', awardedPoints: 8}],
          revision: {reason: 'Re-graded from 4/10 to 8/10.'},
        },
      ],
      t2,
    );
    const res8 = ingestAssessmentAttemptEvidence(res4.state, {
      attempt: eval8,
      assessmentMode: 'administered',
      now: t2,
    });
    expect(res8.supersededEvidenceIds).toHaveLength(1);
    expect(res8.state.topicStates['hf-management']!.observationCount).toBe(1);
    expect(res8.state.topicStates['hf-management']!.estimatedMastery!).toBeGreaterThan(m4);

    // Out-of-order replay produces identical mastery
    const history = exportLearningHistory(res8.state, {now: t2});
    const reversedHistory = {
      ...history,
      events: [...history.events].reverse(),
      evidenceRecords: [...history.evidenceRecords].reverse(),
    };
    const replayed = replayLearningHistory(res8.state.profile, res8.state.policy, reversedHistory, {
      now: t2,
    });
    expect(replayed.topicStates['hf-management']!.estimatedMastery).toBe(
      res8.state.topicStates['hf-management']!.estimatedMastery,
    );
  });

  it('validates learning graphs, detects prerequisite cycles, supports foundation-first overrides, and detects knowledge gaps', () => {
    const graph = createSyntheticHeartFailureLearningGraph();
    expect(validateLearningGraph(graph).valid).toBe(true);
    const topo = topologicalSortLearningGraph(graph);
    expect(topo[0]!.id).toBe('node-cardiac-anatomy');
    expect(topo[topo.length - 1]!.id).toBe('node-hf-reasoning');

    // Cycle detection
    const cyclic: LearningGraph = {
      ...graph,
      edges: [
        ...graph.edges,
        {
          id: 'edge-cycle',
          fromNodeId: 'node-hf-reasoning',
          toNodeId: 'node-cardiac-anatomy',
          relationshipType: 'required-prerequisite',
          rationale: 'Invalid cycle',
          contentOrigin: 'synthetic',
          reviewStatus: 'review-required',
          medicallyReviewed: false,
          clinicallyValidated: false,
        },
      ],
    };
    const cycleCheck = validateLearningGraph(cyclic);
    expect(cycleCheck.valid).toBe(false);
    expect(cycleCheck.cycleNodeIds.length).toBeGreaterThan(0);
    expect(() => topologicalSortLearningGraph(cyclic)).toThrow(/cycle/i);

    // Nonexistent node rejected
    const dangling: LearningGraph = {
      ...graph,
      edges: [
        {
          id: 'edge-dangling',
          fromNodeId: 'node-missing',
          toNodeId: 'node-cardiac-anatomy',
          relationshipType: 'required-prerequisite',
          rationale: 'Missing node',
          contentOrigin: 'synthetic',
          reviewStatus: 'review-required',
          medicallyReviewed: false,
          clinicallyValidated: false,
        },
      ],
    };
    expect(validateLearningGraph(dangling).valid).toBe(false);

    // Override skips unmet prerequisite without trapping learner
    const learner = createLearnerKnowledgeState({learnerId: 'learner-ov', now: FIXED_NOW});
    expect(evaluatePrerequisiteReadiness(graph, learner, 'node-cardiac-physiology').ready).toBe(false);
    const overridden = grantPrerequisiteOverride(learner, 'node-cardiac-anatomy', FIXED_NOW);
    expect(evaluatePrerequisiteReadiness(graph, overridden, 'node-cardiac-physiology').ready).toBe(true);

    // Unavailable materials gap detected when catalog omits topic
    const gaps = detectKnowledgeGaps(
      createLearnerKnowledgeState({
        learnerId: 'learner-gaps',
        initialTopics: [{topicId: 'cardiac-anatomy', specialty: 'Cardiology'}],
        now: FIXED_NOW,
      }),
      {availableResourceTopicIds: [], now: FIXED_NOW},
    );
    expect(gaps.some((g) => g.category === 'unavailable-materials')).toBe(true);
  });

  it('computes SM-2 spaced repetition intervals within bounds, rejects duplicates, and builds feasible study plans with locked sessions', () => {
    const card: ReviewCard = {
      id: 'card-1',
      schemaVersion: '1.0.0',
      topicId: 'cardiac-anatomy',
      specialty: 'Cardiology',
      promptSummary: 'Recall cardiac valves.',
      sourceDocumentIds: [],
      evidenceReferences: [],
      estimatedMinutes: 5,
      createdAt: '2026-12-01T08:00:00.000Z',
      medicallyReviewed: false,
      clinicallyValidated: false,
    };
    const init = createInitialReviewState(card, () => new Date('2026-12-01T08:00:00.000Z'));
    const r1 = recordReviewEvent(init, {
      eventId: 'rev-1',
      cardId: card.id,
      quality: 5,
      outcomeOrigin: 'self-reported-recall',
      reviewedAt: '2026-12-01T09:00:00.000Z',
    }).state;
    expect(r1.intervalDays).toBe(1);

    // Duplicate review event rejected
    expect(() =>
      recordReviewEvent(r1, {
        eventId: 'rev-1',
        cardId: card.id,
        quality: 5,
        outcomeOrigin: 'self-reported-recall',
        reviewedAt: '2026-12-01T09:00:00.000Z',
      }),
    ).toThrow(/Duplicate review event/i);

    const replayed = replayReviewHistory(card, [
      {eventId: 'rev-2', cardId: card.id, quality: 5, outcomeOrigin: 'assessment-derived', reviewedAt: '2026-12-02T09:00:00.000Z'},
      {eventId: 'rev-1', cardId: card.id, quality: 5, outcomeOrigin: 'self-reported-recall', reviewedAt: '2026-12-01T09:00:00.000Z'},
    ]);
    expect(replayed.intervalDays).toBe(6);

    const sched = buildReviewSchedule([replayed], () => new Date('2026-12-12T09:00:00.000Z'));
    expect(sched.overdueCardIds).toContain(card.id);

    // Study plan respects locked sessions, daily budget, and produces non-overlapping times
    const learner = createLearnerKnowledgeState({
      learnerId: 'learner-plan',
      preferences: {dailyAvailableMinutes: 60, maxSessionMinutes: 25, minBreakMinutes: 10},
      initialTopics: [
        {topicId: 'cardiac-anatomy', specialty: 'Cardiology'},
        {topicId: 'cardiac-physiology', specialty: 'Cardiology'},
        {topicId: 'cardiac-output', specialty: 'Cardiology'},
      ],
      now: FIXED_NOW,
    });
    const plan = generateAdaptiveStudyPlan(learner, {
      planDate: '2026-12-06',
      graph: createSyntheticHeartFailureLearningGraph(),
      lockedSessions: [
        {
          id: 'locked-1',
          topicId: 'cardiac-anatomy',
          conceptIds: [],
          title: 'Locked Ward Tutorial',
          sessionType: 'review',
          startTime: '16:00',
          endTime: '16:30',
          durationMinutes: 30,
          locked: true,
          rationale: 'User locked session',
        },
      ],
      now: FIXED_NOW,
    });
    expect(plan.scheduledStudyMinutes).toBeLessThanOrEqual(60);
    expect(plan.sessions.some((s) => s.id === 'locked-1' && s.locked)).toBe(true);
    expect(plan.unscheduledTasks.length).toBeGreaterThan(0);

    // Prioritization determinism + reassessment key isolation + progress snapshot
    const prios1 = calculateLearningPriorities(learner, {now: FIXED_NOW});
    const prios2 = calculateLearningPriorities(learner, {now: FIXED_NOW});
    expect(prios1).toEqual(prios2);

    const recs = generateLearningRecommendations(learner, {now: FIXED_NOW});
    expect(recs.length).toBeGreaterThan(0);

    const bank = new InMemoryQuestionBank({
      id: 'b-1',
      initialItems: [makeMcq('q-a', 'cardiac-anatomy', 'Cardiology', ['c-1'])],
    });
    const reassess = selectTargetedReassessmentItems(learner, bank, {
      purpose: 'retrieval-practice',
      targetTopicIds: ['cardiac-anatomy'],
      desiredCount: 2,
    });
    expect(reassess.inventoryStatus).toBe('partial');
    expect(JSON.stringify(reassess)).not.toContain('correctOptionId');

    const snap = computeLearnerProgressSnapshot(learner, FIXED_NOW);
    expect(snap.unassessedTopicsCount).toBe(3);
  });

  it('passes all 12 synthetic adaptive simulation benchmark cases with 0 failures', () => {
    const report = runSyntheticAdaptiveBenchmark();
    expect(report.evaluationScope).toBe(
      'synthetic-software-evaluation-not-learning-efficacy-or-clinical-validation',
    );
    expect(report.evaluatedCaseCount).toBe(12);
    expect(report.passedCases).toBe(12);
    expect(report.failedCases).toBe(0);
    expect(report.deterministicReproducibilityPassed).toBe(true);
    expect(report.medicallyValidated).toBe(false);
    expect(report.clinicallyValidated).toBe(false);
    expect(report.humanLearningEfficacyProven).toBe(false);
  });
});
