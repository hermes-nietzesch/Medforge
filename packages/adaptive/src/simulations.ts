/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  cancelAssessmentAttempt,
  createAssessmentAttempt,
  evaluateAssessmentAttempt,
  InMemoryQuestionBank,
  startAssessmentAttempt,
  submitAssessmentAttempt,
} from '@medforge/assessment';
import {
  ADAPTIVE_ALGORITHM_VERSION,
  ASSESSMENT_SCHEMA_VERSION,
  DEFAULT_EDUCATIONAL_DISCLAIMER,
  MCQItem,
  ReviewCard,
  SEQItem,
} from '@medforge/schemas';
import {
  ingestAssessmentAttemptEvidence,
} from './evidenceUpdates.js';
import {detectKnowledgeGaps} from './knowledgeGaps.js';
import {createLearnerKnowledgeState, grantPrerequisiteOverride} from './learnerModel.js';
import {
  createSyntheticHeartFailureLearningGraph,
  evaluatePrerequisiteReadiness,
  validateLearningGraph,
} from './learningGraph.js';
import {appendLearningEvent, exportLearningHistory, replayLearningHistory} from './learningHistory.js';
import {calculateLearningPriorities} from './prioritization.js';
import {selectTargetedReassessmentItems} from './reassessment.js';
import {generateLearningRecommendations} from './recommendations.js';
import {generateAdaptiveStudyPlan} from './scheduling.js';
import {
  buildReviewSchedule,
  createInitialReviewState,
  recordReviewEvent,
} from './spacedRepetition.js';

export interface AdaptiveSimulationCaseResult {
  id: string;
  profile: string;
  invariant: string;
  expectedOutcome: string;
  actualOutcomeMatched: boolean;
  details: string;
}

export interface AdaptiveBenchmarkReport {
  evaluationScope: 'synthetic-software-evaluation-not-learning-efficacy-or-clinical-validation';
  algorithmVersion: string;
  evaluatedCaseCount: number;
  passedCases: number;
  failedCases: number;
  deterministicReproducibilityPassed: boolean;
  medicallyValidated: false;
  clinicallyValidated: false;
  humanLearningEfficacyProven: false;
  cases: AdaptiveSimulationCaseResult[];
}

function makeSyntheticMcq(
  id: string,
  topicId: string,
  specialty: string,
  conceptIds: string[] = [],
  difficulty: 'foundational' | 'intermediate' | 'advanced' = 'foundational',
): MCQItem {
  return {
    id,
    schemaVersion: ASSESSMENT_SCHEMA_VERSION,
    itemType: 'mcq',
    specialty,
    topicId,
    conceptIds,
    learningObjective: `Synthetic objective for ${topicId}.`,
    objectiveIds: [`obj-${topicId}`],
    intendedDifficulty: difficulty,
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
    stem: `Synthetic educational question for ${topicId} (${id}).`,
    options: [
      {id: 'opt-a', label: 'A', text: `Correct synthetic statement for ${id}`},
      {id: 'opt-b', label: 'B', text: `Distractor 1 for ${id}`},
      {id: 'opt-c', label: 'C', text: `Distractor 2 for ${id}`},
    ],
    correctOptionId: 'opt-a',
    correctExplanation: `Synthetic explanation for ${id}.`,
    distractorExplanations: {'opt-b': 'Distractor 1 explanation', 'opt-c': 'Distractor 2 explanation'},
  };
}

function makeSyntheticSeq(id: string, topicId: string, specialty: string): SEQItem {
  return {
    id,
    schemaVersion: ASSESSMENT_SCHEMA_VERSION,
    itemType: 'seq',
    specialty,
    topicId,
    conceptIds: [`concept-${topicId}`],
    learningObjective: `Synthetic SEQ objective for ${topicId}.`,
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
    prompt: `Explain key mechanisms for ${topicId}.`,
    subquestions: [],
    expectedAnswerOutline: 'Synthetic model outline.',
    markingRubric: {
      id: `rubric-${id}`,
      totalMaxPoints: 10,
      criteria: [
        {
          id: 'crit-1',
          description: 'Core mechanism explanation',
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

/**
 * Runs a reproducible 12-case synthetic adaptive learning simulation & invariant
 * verification suite across all 10 required synthetic learner profiles.
 *
 * Explicitly verifies software invariants ONLY — never claims improved human learning
 * outcomes or clinical competency validation.
 */
export function runSyntheticAdaptiveBenchmark(): AdaptiveBenchmarkReport {
  const fixedNow = () => new Date('2026-12-06T12:00:00.000Z');
  const graph = createSyntheticHeartFailureLearningGraph();
  const cases: AdaptiveSimulationCaseResult[] = [];

  // 1. Complete beginner: unassessed topics remain null mastery (never 0), foundation-first recommends cardiac-anatomy
  const beginner = createLearnerKnowledgeState({
    learnerId: 'sim-beginner',
    displayLabel: 'Beginner Profile',
    targetSpecialties: ['Cardiology'],
    initialTopics: [
      {topicId: 'cardiac-anatomy', specialty: 'Cardiology'},
      {topicId: 'hf-management', specialty: 'Cardiology'},
    ],
    now: fixedNow,
  });
  const begRecs = generateLearningRecommendations(beginner, {graph, now: fixedNow});
  const begFirst = begRecs[0];
  const beginnerValid =
    beginner.topicStates['hf-management']!.estimatedMastery === null &&
    beginner.topicStates['hf-management']!.status === 'not-introduced' &&
    begFirst !== undefined &&
    begFirst.targetId === 'cardiac-anatomy' &&
    begFirst.explanation.reasons.length > 0 &&
    begFirst.explanation.uncertaintyNote.length > 0;
  cases.push({
    id: 'sim-01-complete-beginner',
    profile: 'complete-beginner',
    invariant: 'unknown-not-zero-and-foundation-first',
    expectedOutcome: 'null-mastery-and-anatomy-first',
    actualOutcomeMatched: beginnerValid,
    details: `hfMastery=${beginner.topicStates['hf-management']!.estimatedMastery}, firstTarget=${begFirst?.targetId ?? 'none'}`,
  });

  // 2. Strong foundational knowledge: readiness satisfied -> advances past anatomy
  let strong = createLearnerKnowledgeState({
    learnerId: 'sim-strong',
    targetSpecialties: ['Cardiology'],
    now: fixedNow,
  });
  const anatItems = [
    makeSyntheticMcq('anat-1', 'cardiac-anatomy', 'Cardiology', ['c-chambers']),
    makeSyntheticMcq('anat-2', 'cardiac-anatomy', 'Cardiology', ['c-valves']),
    makeSyntheticMcq('anat-3', 'cardiac-anatomy', 'Cardiology', ['c-vessels']),
    makeSyntheticMcq('anat-4', 'cardiac-anatomy', 'Cardiology', ['c-coronaries']),
    makeSyntheticMcq('anat-5', 'cardiac-anatomy', 'Cardiology', ['c-conduction']),
  ];
  const strongAttempt = submitAssessmentAttempt(
    startAssessmentAttempt(
      createAssessmentAttempt({id: 'att-strong', title: 'Anatomy Check', items: anatItems, now: fixedNow}),
      fixedNow,
    ),
    anatItems.map((m, i) => ({
      id: `r-s-${i}`,
      itemType: 'mcq' as const,
      itemId: m.id,
      selectedOptionId: 'opt-a',
    })),
    fixedNow,
  );
  strong = ingestAssessmentAttemptEvidence(strong, {
    attempt: strongAttempt,
    assessmentMode: 'administered',
    now: fixedNow,
  }).state;
  const physReadiness = evaluatePrerequisiteReadiness(graph, strong, 'node-cardiac-physiology');
  const strongValid =
    physReadiness.ready === true &&
    (strong.topicStates['cardiac-anatomy']!.estimatedMastery ?? 0) >= 0.7;
  cases.push({
    id: 'sim-02-strong-foundations',
    profile: 'strong-foundational-knowledge',
    invariant: 'prerequisite-readiness-satisfied',
    expectedOutcome: 'ready-for-physiology',
    actualOutcomeMatched: strongValid,
    details: `anatomyMastery=${strong.topicStates['cardiac-anatomy']!.estimatedMastery}, physReady=${physReadiness.ready}`,
  });

  // 3. Uneven specialty performance: weaker topic prioritized ahead of stronger topic
  let uneven = createLearnerKnowledgeState({learnerId: 'sim-uneven', now: fixedNow});
  const cardItems = [
    makeSyntheticMcq('u-c1', 'cardiac-anatomy', 'Cardiology'),
    makeSyntheticMcq('u-c2', 'cardiac-anatomy', 'Cardiology'),
    makeSyntheticMcq('u-c3', 'cardiac-anatomy', 'Cardiology'),
  ];
  const surgItems = [
    makeSyntheticMcq('u-s1', 'biliary-surgery', 'Surgery'),
    makeSyntheticMcq('u-s2', 'biliary-surgery', 'Surgery'),
    makeSyntheticMcq('u-s3', 'biliary-surgery', 'Surgery'),
  ];
  const unevenAttempt = submitAssessmentAttempt(
    startAssessmentAttempt(
      createAssessmentAttempt({
        id: 'att-uneven',
        title: 'Mixed Block',
        items: [...cardItems, ...surgItems],
        now: fixedNow,
      }),
      fixedNow,
    ),
    [
      ...cardItems.map((m, i) => ({id: `rc-${i}`, itemType: 'mcq' as const, itemId: m.id, selectedOptionId: 'opt-a'})),
      ...surgItems.map((m, i) => ({id: `rs-${i}`, itemType: 'mcq' as const, itemId: m.id, selectedOptionId: 'opt-b'})),
    ],
    fixedNow,
  );
  uneven = ingestAssessmentAttemptEvidence(uneven, {
    attempt: unevenAttempt,
    assessmentMode: 'administered',
    now: fixedNow,
  }).state;
  const unevenPrios = calculateLearningPriorities(uneven, {now: fixedNow});
  const unevenValid = unevenPrios[0]?.targetId === 'biliary-surgery';
  cases.push({
    id: 'sim-03-uneven-specialty',
    profile: 'uneven-specialty-performance',
    invariant: 'weak-topic-prioritized-over-strong',
    expectedOutcome: 'biliary-surgery-ranked-first',
    actualOutcomeMatched: unevenValid,
    details: `topPriority=${unevenPrios[0]?.targetId ?? 'none'} (${unevenPrios[0]?.totalScore ?? 0})`,
  });

  // 4. Repeated weaknesses & misconception detection
  const weakGaps = detectKnowledgeGaps(uneven, {now: fixedNow});
  const hasConsistentlyWeak = weakGaps.some(
    (g) => g.targetId === 'biliary-surgery' && g.category === 'consistently-weak',
  );
  const hasMisconception = weakGaps.some(
    (g) => g.targetId === 'biliary-surgery' && g.category === 'repeated-misconception',
  );
  cases.push({
    id: 'sim-04-repeated-weaknesses',
    profile: 'repeated-weaknesses',
    invariant: 'weakness-and-repeated-misconception-detected',
    expectedOutcome: 'both-gaps-present',
    actualOutcomeMatched: hasConsistentlyWeak && hasMisconception,
    details: `consistentlyWeak=${hasConsistentlyWeak}, repeatedMisconception=${hasMisconception}`,
  });

  // 5. Overdue review sessions & SM-2 bounds
  let overdueLearner = createLearnerKnowledgeState({
    learnerId: 'sim-overdue',
    initialTopics: [{topicId: 'cardiac-anatomy', specialty: 'Cardiology'}],
    now: fixedNow,
  });
  const card: ReviewCard = {
    id: 'card-anat-1',
    schemaVersion: '1.0.0',
    topicId: 'cardiac-anatomy',
    specialty: 'Cardiology',
    promptSummary: 'Recall cardiac valve order.',
    sourceDocumentIds: [],
    evidenceReferences: [],
    estimatedMinutes: 5,
    createdAt: '2026-11-20T10:00:00.000Z',
    medicallyReviewed: false,
    clinicallyValidated: false,
  };
  let revState = createInitialReviewState(card, () => new Date('2026-11-20T10:00:00.000Z'));
  revState = recordReviewEvent(revState, {
    eventId: 'rev-evt-1',
    cardId: card.id,
    quality: 4,
    outcomeOrigin: 'self-reported-recall',
    reviewedAt: '2026-11-25T10:00:00.000Z',
  }).state;
  overdueLearner.reviewStates[card.id] = revState;
  const schedule = buildReviewSchedule(overdueLearner.reviewStates, fixedNow);
  const overdueValid =
    schedule.overdueCardIds.includes(card.id) &&
    revState.intervalDays >= overdueLearner.policy.minReviewIntervalDays &&
    revState.intervalDays <= overdueLearner.policy.maxReviewIntervalDays;
  cases.push({
    id: 'sim-05-overdue-reviews',
    profile: 'overdue-review-sessions',
    invariant: 'overdue-review-detected-within-sm2-bounds',
    expectedOutcome: 'card-overdue-detected',
    actualOutcomeMatched: overdueValid,
    details: `overdueCount=${schedule.overdueCardIds.length}, intervalDays=${revState.intervalDays}`,
  });

  // 6. Insufficient assessment evidence: 1 correct answer NEVER establishes strong mastery
  let singleObs = createLearnerKnowledgeState({learnerId: 'sim-insuff', now: fixedNow});
  const oneMcq = makeSyntheticMcq('one-1', 'renal-physiology', 'Nephrology');
  const oneAttempt = submitAssessmentAttempt(
    startAssessmentAttempt(
      createAssessmentAttempt({id: 'att-one', title: 'Single Item', items: [oneMcq], now: fixedNow}),
      fixedNow,
    ),
    [{id: 'r-one', itemType: 'mcq', itemId: oneMcq.id, selectedOptionId: 'opt-a'}],
    fixedNow,
  );
  singleObs = ingestAssessmentAttemptEvidence(singleObs, {
    attempt: oneAttempt,
    assessmentMode: 'administered',
    now: fixedNow,
  }).state;
  const singleState = singleObs.topicStates['renal-physiology']!;
  const insuffValid =
    singleState.evidenceSufficiency !== 'sufficient' &&
    singleState.status !== 'strong-observed-performance';
  cases.push({
    id: 'sim-06-insufficient-evidence',
    profile: 'insufficient-assessment-evidence',
    invariant: 'one-correct-answer-does-not-establish-mastery',
    expectedOutcome: 'insufficient-not-strong',
    actualOutcomeMatched: insuffValid,
    details: `sufficiency=${singleState.evidenceSufficiency}, status=${singleState.status}`,
  });

  // 7. Awaiting manual grades: pending SEQ NEVER counts as incorrect
  let pendingLearner = createLearnerKnowledgeState({learnerId: 'sim-pending', now: fixedNow});
  const seqItem = makeSyntheticSeq('seq-pend-1', 'hf-management', 'Cardiology');
  const seqSubmitted = submitAssessmentAttempt(
    startAssessmentAttempt(
      createAssessmentAttempt({id: 'att-seq-p', title: 'SEQ Station', items: [seqItem], now: fixedNow}),
      fixedNow,
    ),
    [{id: 'r-seq-p', itemType: 'seq', itemId: seqItem.id, responseText: 'ACEi + beta blocker', subquestionResponses: {}}],
    fixedNow,
  );
  const pendingRes = ingestAssessmentAttemptEvidence(pendingLearner, {
    attempt: seqSubmitted,
    assessmentMode: 'administered',
    now: fixedNow,
  });
  pendingLearner = pendingRes.state;
  const pendTopic = pendingLearner.topicStates['hf-management']!;
  const pendingValid =
    pendingRes.pendingManualItemIds.includes(seqItem.id) &&
    pendTopic.observationCount === 0 &&
    pendTopic.incorrectCount === 0 &&
    pendTopic.estimatedMastery === null &&
    pendTopic.pendingEvaluationCount === 1;
  cases.push({
    id: 'sim-07-awaiting-manual-grades',
    profile: 'awaiting-manual-grades',
    invariant: 'pending-manual-excluded-from-mastery',
    expectedOutcome: 'null-mastery-zero-incorrect',
    actualOutcomeMatched: pendingValid,
    details: `pendingCount=${pendTopic.pendingEvaluationCount}, mastery=${pendTopic.estimatedMastery}`,
  });

  // 8. Revised assessment results: 4/10 -> 8/10 supersedes rather than double-counts
  const seqEval4 = evaluateAssessmentAttempt(
    seqSubmitted,
    [{itemId: seqItem.id, itemType: 'seq', evaluatorId: 'ex-1', criterionScores: [{criterionId: 'crit-1', awardedPoints: 4}]}],
    fixedNow,
  );
  const afterEval4 = ingestAssessmentAttemptEvidence(pendingLearner, {
    attempt: seqEval4,
    assessmentMode: 'administered',
    now: fixedNow,
  }).state;
  const seqEval8 = evaluateAssessmentAttempt(
    seqEval4,
    [
      {
        itemId: seqItem.id,
        itemType: 'seq',
        evaluatorId: 'ex-1',
        criterionScores: [{criterionId: 'crit-1', awardedPoints: 8}],
        revision: {reason: 'Rubric re-calibration from 4/10 to 8/10.'},
      },
    ],
    () => new Date('2026-12-06T12:30:00.000Z'),
  );
  const afterEval8 = ingestAssessmentAttemptEvidence(afterEval4, {
    attempt: seqEval8,
    assessmentMode: 'administered',
    now: () => new Date('2026-12-06T12:30:00.000Z'),
  });
  const revTopic = afterEval8.state.topicStates['hf-management']!;
  const revValid =
    afterEval8.supersededEvidenceIds.length === 1 &&
    revTopic.observationCount === 1 &&
    (revTopic.estimatedMastery ?? 0) > (afterEval4.topicStates['hf-management']!.estimatedMastery ?? 1);
  cases.push({
    id: 'sim-08-revised-assessment-results',
    profile: 'revised-assessment-results',
    invariant: 'revision-supersedes-without-double-counting',
    expectedOutcome: 'obsCount-1-and-mastery-increased',
    actualOutcomeMatched: revValid,
    details: `obsCount=${revTopic.observationCount}, superseded=${afterEval8.supersededEvidenceIds.length}, mastery4=${afterEval4.topicStates['hf-management']!.estimatedMastery}, mastery8=${revTopic.estimatedMastery}`,
  });

  // 9. Repeatedly answering the exact same question caps mastery inflation & rejects duplicate evidence
  let repeatLearner = createLearnerKnowledgeState({learnerId: 'sim-repeat', now: fixedNow});
  const sameMcq = makeSyntheticMcq('repeat-q1', 'shock-types', 'Critical Care');
  for (let i = 1; i <= 5; i += 1) {
    const att = submitAssessmentAttempt(
      startAssessmentAttempt(
        createAssessmentAttempt({id: `att-rep-${i}`, title: `Repeat ${i}`, items: [sameMcq], now: fixedNow}),
        fixedNow,
      ),
      [{id: `r-rep-${i}`, itemType: 'mcq', itemId: sameMcq.id, selectedOptionId: 'opt-a'}],
      fixedNow,
    );
    repeatLearner = ingestAssessmentAttemptEvidence(repeatLearner, {
      attempt: att,
      assessmentMode: 'practice',
      now: () => new Date(Date.parse('2026-12-06T12:00:00.000Z') + i * 60_000),
    }).state;
  }
  // Duplicate re-delivery of att-rep-1 must be skipped idempotently
  const dupAtt = submitAssessmentAttempt(
    startAssessmentAttempt(
      createAssessmentAttempt({id: 'att-rep-1', title: 'Repeat 1', items: [sameMcq], now: fixedNow}),
      fixedNow,
    ),
    [{id: 'r-rep-1', itemType: 'mcq', itemId: sameMcq.id, selectedOptionId: 'opt-a'}],
    fixedNow,
  );
  const dupRes = ingestAssessmentAttemptEvidence(repeatLearner, {
    attempt: dupAtt,
    assessmentMode: 'practice',
    now: fixedNow,
  });
  const repeatTopic = repeatLearner.topicStates['shock-types']!;
  const zeroWeightAfterCap = repeatLearner.evidenceRecords
    .slice(2)
    .every((e) => e.effectiveWeight === 0);
  const repeatValid =
    dupRes.skippedDuplicateIds.length === 1 &&
    zeroWeightAfterCap &&
    repeatTopic.status !== 'strong-observed-performance';
  cases.push({
    id: 'sim-09-repeated-same-question',
    profile: 'repeatedly-answering-same-question',
    invariant: 'duplicate-rejected-and-repeated-exposure-capped',
    expectedOutcome: 'zero-weight-after-cap-and-dup-skipped',
    actualOutcomeMatched: repeatValid,
    details: `skippedDups=${dupRes.skippedDuplicateIds.length}, effectiveWeight=${repeatTopic.effectiveObservationWeight}, zeroWeightAfterCap=${zeroWeightAfterCap}`,
  });

  // 10. Limited study time: study plan respects daily budget and reports unscheduled tasks honestly
  const busyLearner = createLearnerKnowledgeState({
    learnerId: 'sim-limited-time',
    preferences: {dailyAvailableMinutes: 30, maxSessionMinutes: 25, minBreakMinutes: 10},
    initialTopics: [
      {topicId: 'cardiac-anatomy', specialty: 'Cardiology'},
      {topicId: 'cardiac-physiology', specialty: 'Cardiology'},
      {topicId: 'cardiac-output', specialty: 'Cardiology'},
    ],
    now: fixedNow,
  });
  const plan = generateAdaptiveStudyPlan(busyLearner, {
    planDate: '2026-12-06',
    graph,
    now: fixedNow,
  });
  const planValid =
    plan.scheduledStudyMinutes <= 30 &&
    plan.unscheduledTasks.length > 0 &&
    plan.tradeOffExplanations.length > 0;
  cases.push({
    id: 'sim-10-limited-study-time',
    profile: 'limited-study-time',
    invariant: 'study-plan-feasible-with-explicit-unscheduled-tasks',
    expectedOutcome: 'scheduled-le-30-and-unscheduled-reported',
    actualOutcomeMatched: planValid,
    details: `scheduled=${plan.scheduledStudyMinutes}m, unscheduled=${plan.unscheduledTasks.length}`,
  });

  // 11. Resistance to fabricated client scores & cancelled attempts
  const cancelledAttempt = cancelAssessmentAttempt(
    createAssessmentAttempt({id: 'att-cancelled', title: 'Cancelled', items: [oneMcq], now: fixedNow}),
    fixedNow,
  );
  let cancelledRejected = false;
  try {
    ingestAssessmentAttemptEvidence(beginner, {
      attempt: cancelledAttempt,
      assessmentMode: 'administered',
      now: fixedNow,
    });
  } catch {
    cancelledRejected = true;
  }
  // Tamper cached attempt.score on a submitted attempt with wrong answer -> engine MUST recompute 0/1
  const wrongAttempt = submitAssessmentAttempt(
    startAssessmentAttempt(
      createAssessmentAttempt({id: 'att-tampered', title: 'Tampered', items: [oneMcq], now: fixedNow}),
      fixedNow,
    ),
    [{id: 'r-wrong', itemType: 'mcq', itemId: oneMcq.id, selectedOptionId: 'opt-b'}],
    fixedNow,
  );
  const forgedAttempt = {
    ...wrongAttempt,
    score: {...wrongAttempt.score!, marksAwarded: 1, finalScorePercent: 100},
  };
  const recomputedFromForged = ingestAssessmentAttemptEvidence(beginner, {
    attempt: forgedAttempt,
    assessmentMode: 'administered',
    now: fixedNow,
  }).state;
  const forgedRejected =
    cancelledRejected &&
    recomputedFromForged.topicStates['renal-physiology']!.incorrectCount === 1 &&
    recomputedFromForged.topicStates['renal-physiology']!.correctCount === 0;
  cases.push({
    id: 'sim-11-forged-score-and-cancelled-resistance',
    profile: 'adversarial-integrity-check',
    invariant: 'recomputes-scores-and-rejects-cancelled',
    expectedOutcome: 'cancelled-rejected-and-forged-score-ignored',
    actualOutcomeMatched: forgedRejected,
    details: `cancelledRejected=${cancelledRejected}, incorrectCount=${recomputedFromForged.topicStates['renal-physiology']!.incorrectCount}`,
  });

  // 12. Deterministic replay, targeted reassessment key isolation & graph validation
  const exportedHist = exportLearningHistory(strong, {now: fixedNow});
  const replayed = replayLearningHistory(strong.profile, strong.policy, exportedHist, {now: fixedNow});
  const bank = new InMemoryQuestionBank({id: 'sim-bank', initialItems: [oneMcq, sameMcq]});
  const reassess = selectTargetedReassessmentItems(beginner, bank, {
    purpose: 'weak-topic-reassessment',
    targetTopicIds: ['renal-physiology'],
    desiredCount: 2,
  });
  const graphCheck = validateLearningGraph(graph);
  const overrideState = grantPrerequisiteOverride(beginner, 'node-cardiac-anatomy', fixedNow);
  const passiveEvent = appendLearningEvent(
    overrideState,
    {
      eventId: 'evt-view-1',
      schemaVersion: '1.0.0',
      learnerId: beginner.learnerId,
      eventType: 'material-viewed',
      occurredAt: fixedNow().toISOString(),
      topicId: 'cardiac-anatomy',
      conceptIds: [],
      demonstratesAssessmentPerformance: false,
      metadata: {},
    },
    {now: fixedNow},
  ).state;

  const deterministicReplayOk =
    replayed.topicStates['cardiac-anatomy']!.estimatedMastery ===
      strong.topicStates['cardiac-anatomy']!.estimatedMastery &&
    !JSON.stringify(reassess).includes('correctOptionId') &&
    reassess.inventoryStatus === 'partial' &&
    graphCheck.valid &&
    passiveEvent.topicStates['cardiac-anatomy']!.estimatedMastery === null;

  cases.push({
    id: 'sim-12-deterministic-replay-and-reassessment-isolation',
    profile: 'replay-and-isolation-verification',
    invariant: 'exact-replay-key-isolation-and-passive-view-no-mastery',
    expectedOutcome: 'all-invariants-satisfied',
    actualOutcomeMatched: deterministicReplayOk,
    details: `replayMatch=${replayed.topicStates['cardiac-anatomy']!.estimatedMastery === strong.topicStates['cardiac-anatomy']!.estimatedMastery}, inventory=${reassess.inventoryStatus}, graphValid=${graphCheck.valid}`,
  });

  const passedCases = cases.filter((c) => c.actualOutcomeMatched).length;
  return {
    evaluationScope: 'synthetic-software-evaluation-not-learning-efficacy-or-clinical-validation',
    algorithmVersion: ADAPTIVE_ALGORITHM_VERSION,
    evaluatedCaseCount: cases.length,
    passedCases,
    failedCases: cases.length - passedCases,
    deterministicReproducibilityPassed: deterministicReplayOk,
    medicallyValidated: false,
    clinicallyValidated: false,
    humanLearningEfficacyProven: false,
    cases,
  };
}
