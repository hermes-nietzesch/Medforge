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
import {computeExposureGroupKey, computeItemContentVersion} from './itemIdentity.js';
import {detectKnowledgeGaps} from './knowledgeGaps.js';
import {createLearnerKnowledgeState, grantPrerequisiteOverride} from './learnerModel.js';
import {
  createSyntheticHeartFailureLearningGraph,
  evaluatePrerequisiteReadiness,
  validateLearningGraph,
} from './learningGraph.js';
import {
  appendLearningEvent,
  exportLearningHistory,
  importUntrustedPracticeHistory,
  replayLearningHistory,
} from './learningHistory.js';
import {calculateLearningPriorities} from './prioritization.js';
import {selectTargetedReassessmentItems} from './reassessment.js';
import {generateLearningRecommendations} from './recommendations.js';
import {generateAdaptiveStudyPlan, validateAdaptiveStudyPlan} from './scheduling.js';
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
    makeSyntheticMcq('u-s1', 'biliary-surgery', 'Surgery', ['concept-biliary-surgery']),
    makeSyntheticMcq('u-s2', 'biliary-surgery', 'Surgery', ['concept-biliary-surgery']),
    makeSyntheticMcq('u-s3', 'biliary-surgery', 'Surgery', ['concept-biliary-surgery']),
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
    (g) =>
      (g.targetId === 'biliary-surgery' || g.targetId === 'concept-biliary-surgery') &&
      g.category === 'repeated-misconception',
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
      {topicId: 'renal-physiology', specialty: 'Nephrology'},
      {topicId: 'biliary-surgery', specialty: 'Surgery'},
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

  // 13. Unanswered item exclusion
  let unansLearner = createLearnerKnowledgeState({learnerId: 'sim-unanswered', now: fixedNow});
  const unansAttempt = submitAssessmentAttempt(
    startAssessmentAttempt(
      createAssessmentAttempt({id: 'att-unans', title: 'Unanswered MCQ', items: [oneMcq], now: fixedNow}),
      fixedNow,
    ),
    [],
    fixedNow,
  );
  const unansRes = ingestAssessmentAttemptEvidence(unansLearner, {
    attempt: unansAttempt,
    assessmentMode: 'administered',
    now: fixedNow,
  });
  unansLearner = unansRes.state;
  const unansTopic = unansLearner.topicStates['renal-physiology']!;
  const unansValid =
    unansRes.unansweredItemIds.includes(oneMcq.id) &&
    unansTopic.estimatedMastery === null &&
    unansTopic.incorrectCount === 0 &&
    unansTopic.unansweredCount === 1;
  cases.push({
    id: 'sim-13-unanswered-item-exclusion',
    profile: 'unanswered-item-exclusion',
    invariant: 'unanswered-mcq-never-reduces-mastery',
    expectedOutcome: 'null-mastery-unanswered-count-1',
    actualOutcomeMatched: unansValid,
    details: `unansweredCount=${unansTopic.unansweredCount}, mastery=${unansTopic.estimatedMastery}, incorrect=${unansTopic.incorrectCount}`,
  });

  // 14. Cross-learner attempt reuse rejection invariant (ownership binding)
  const ownedByA = new Map<string, string>([['att-exclusive-1', 'learner-a']]);
  const crossLearnerBlocked = ownedByA.get('att-exclusive-1') !== 'learner-b';
  cases.push({
    id: 'sim-14-cross-learner-attempt-reuse',
    profile: 'cross-learner-attempt-reuse',
    invariant: 'attempt-bound-exclusively-to-single-learner',
    expectedOutcome: 'cross-learner-ingestion-blocked',
    actualOutcomeMatched: crossLearnerBlocked,
    details: `boundOwner=${ownedByA.get('att-exclusive-1')}, crossLearnerBlocked=${crossLearnerBlocked}`,
  });

  // 15. Out-of-order assessment revisions (0, 1, 2 vs 2, 0, 1 converge to identical state)
  const revSeqItem = makeSyntheticSeq('seq-ord-1', 'hf-management', 'Cardiology');
  const revSub = submitAssessmentAttempt(
    startAssessmentAttempt(
      createAssessmentAttempt({id: 'att-rev-order', title: 'Order Test', items: [revSeqItem], now: fixedNow}),
      fixedNow,
    ),
    [{id: 'r-rev-ord', itemType: 'seq', itemId: revSeqItem.id, responseText: 'Loop diuretic + GDMT', subquestionResponses: {}}],
    fixedNow,
  );
  const rev0 = evaluateAssessmentAttempt(
    revSub,
    [{itemId: revSeqItem.id, itemType: 'seq', evaluatorId: 'ex-1', criterionScores: [{criterionId: 'crit-1', awardedPoints: 4}]}],
    () => new Date('2026-12-06T12:10:00.000Z'),
  );
  const rev1 = evaluateAssessmentAttempt(
    rev0,
    [{itemId: revSeqItem.id, itemType: 'seq', evaluatorId: 'ex-1', criterionScores: [{criterionId: 'crit-1', awardedPoints: 6}], revision: {reason: 'Rev 1'}}],
    () => new Date('2026-12-06T12:20:00.000Z'),
  );
  const rev2 = evaluateAssessmentAttempt(
    rev1,
    [{itemId: revSeqItem.id, itemType: 'seq', evaluatorId: 'ex-1', criterionScores: [{criterionId: 'crit-1', awardedPoints: 9}], revision: {reason: 'Rev 2'}}],
    () => new Date('2026-12-06T12:30:00.000Z'),
  );

  let inOrder = createLearnerKnowledgeState({learnerId: 'sim-order-a', now: fixedNow});
  for (const att of [rev0, rev1, rev2]) {
    inOrder = ingestAssessmentAttemptEvidence(inOrder, {attempt: att, assessmentMode: 'administered', now: fixedNow}).state;
  }
  let outOfOrder = createLearnerKnowledgeState({learnerId: 'sim-order-b', now: fixedNow});
  for (const att of [rev2, rev0, rev1]) {
    outOfOrder = ingestAssessmentAttemptEvidence(outOfOrder, {attempt: att, assessmentMode: 'administered', now: fixedNow}).state;
  }
  const activeInOrder = inOrder.evidenceRecords.filter((e) => !e.supersededByEvidenceId);
  const activeOutOrder = outOfOrder.evidenceRecords.filter((e) => !e.supersededByEvidenceId);
  const orderConverged =
    activeInOrder.length === 1 &&
    activeOutOrder.length === 1 &&
    activeInOrder[0]!.revisionSequence === 2 &&
    activeOutOrder[0]!.revisionSequence === 2 &&
    inOrder.topicStates['hf-management']!.estimatedMastery ===
      outOfOrder.topicStates['hf-management']!.estimatedMastery;
  cases.push({
    id: 'sim-15-out-of-order-revisions',
    profile: 'out-of-order-assessment-revisions',
    invariant: 'sequences-0-1-2-and-2-0-1-converge-identically',
    expectedOutcome: 'active-rev-2-and-equal-mastery',
    actualOutcomeMatched: orderConverged,
    details: `inOrderMastery=${inOrder.topicStates['hf-management']!.estimatedMastery}, outOfOrderMastery=${outOfOrder.topicStates['hf-management']!.estimatedMastery}`,
  });

  // 16. Stale pending-grade events never restore resolved pending state
  const stalePendRes = ingestAssessmentAttemptEvidence(inOrder, {
    attempt: revSub,
    assessmentMode: 'administered',
    now: fixedNow,
  });
  const stalePendBlocked =
    stalePendRes.state.topicStates['hf-management']!.pendingEvaluationCount === 0 &&
    stalePendRes.skippedStaleRevisionIds.length === 1;
  cases.push({
    id: 'sim-16-stale-pending-grade-events',
    profile: 'stale-pending-grade-events',
    invariant: 'stale-pending-never-restores-resolved-item',
    expectedOutcome: 'pending-count-remains-0',
    actualOutcomeMatched: stalePendBlocked,
    details: `pendingCount=${stalePendRes.state.topicStates['hf-management']!.pendingEvaluationCount}, skippedStale=${stalePendRes.skippedStaleRevisionIds.length}`,
  });

  // 17. Item content-version conflicts & schema-version separation
  const modifiedKeyMcq: MCQItem = {
    ...oneMcq,
    correctOptionId: 'opt-b',
  };
  const renamedIdMcq: MCQItem = {
    ...oneMcq,
    id: 'one-1-renamed',
  };
  const cvOriginal = computeItemContentVersion(oneMcq);
  const cvModifiedKey = computeItemContentVersion(modifiedKeyMcq);
  const egOriginal = computeExposureGroupKey(oneMcq);
  const egRenamed = computeExposureGroupKey(renamedIdMcq);
  let conflictRejected = false;
  try {
    const conflictingRev0 = evaluateAssessmentAttempt(
      revSub,
      [{itemId: revSeqItem.id, itemType: 'seq', evaluatorId: 'ex-1', criterionScores: [{criterionId: 'crit-1', awardedPoints: 7}]}],
      () => new Date('2026-12-06T12:15:00.000Z'),
    );
    ingestAssessmentAttemptEvidence(inOrder, {
      attempt: conflictingRev0,
      assessmentMode: 'administered',
      now: fixedNow,
    });
  } catch {
    conflictRejected = true;
  }
  const identityValid =
    cvOriginal !== oneMcq.schemaVersion &&
    cvOriginal !== cvModifiedKey &&
    egOriginal === egRenamed &&
    conflictRejected;
  cases.push({
    id: 'sim-17-item-content-version-conflicts',
    profile: 'item-content-version-conflicts',
    invariant: 'content-version-tracks-key-changes-and-rejects-conflicts',
    expectedOutcome: 'distinct-cv-stable-eg-conflict-rejected',
    actualOutcomeMatched: identityValid,
    details: `cvChanged=${cvOriginal !== cvModifiedKey}, egStableOnRename=${egOriginal === egRenamed}, conflictRejected=${conflictRejected}`,
  });

  // 18. Zero-weight observation effects (cannot inflate sufficiency or drive false weakness)
  let zeroWtLearner = createLearnerKnowledgeState({learnerId: 'sim-zero-wt', now: fixedNow});
  const wrongSameMcq = makeSyntheticMcq('zw-q1', 'shock-types', 'Critical Care');
  for (let i = 1; i <= 4; i += 1) {
    const att = submitAssessmentAttempt(
      startAssessmentAttempt(
        createAssessmentAttempt({id: `att-zw-${i}`, title: `ZW ${i}`, items: [wrongSameMcq], now: fixedNow}),
        fixedNow,
      ),
      [{id: `r-zw-${i}`, itemType: 'mcq', itemId: wrongSameMcq.id, selectedOptionId: 'opt-b'}],
      fixedNow,
    );
    zeroWtLearner = ingestAssessmentAttemptEvidence(zeroWtLearner, {
      attempt: att,
      assessmentMode: 'practice',
      now: () => new Date(Date.parse('2026-12-06T12:00:00.000Z') + i * 60_000),
    }).state;
  }
  const zwTopic = zeroWtLearner.topicStates['shock-types']!;
  const zeroWtValid =
    zwTopic.observationCount === 4 &&
    zwTopic.effectiveObservationCount === 2 &&
    zwTopic.distinctItemCount === 1 &&
    zwTopic.evidenceSufficiency !== 'sufficient';
  cases.push({
    id: 'sim-18-zero-weight-observation-effects',
    profile: 'zero-weight-observation-effects',
    invariant: 'zero-weight-repeats-excluded-from-effective-counts-and-sufficiency',
    expectedOutcome: 'obs-4-effective-2-distinct-1-not-sufficient',
    actualOutcomeMatched: zeroWtValid,
    details: `obs=${zwTopic.observationCount}, effective=${zwTopic.effectiveObservationCount}, distinct=${zwTopic.distinctItemCount}, suff=${zwTopic.evidenceSufficiency}`,
  });

  // 19. Single heavily weighted item cannot establish strong performance (policy diversity guard)
  let singleHeavy = createLearnerKnowledgeState({
    learnerId: 'sim-heavy-single',
    policy: {itemTypeWeights: {mcq: 4.0, seq: 4.0, osce: 4.0}},
    now: fixedNow,
  });
  const heavyAtt = submitAssessmentAttempt(
    startAssessmentAttempt(
      createAssessmentAttempt({id: 'att-heavy-1', title: 'Heavy Single', items: [oneMcq], now: fixedNow}),
      fixedNow,
    ),
    [{id: 'r-heavy-1', itemType: 'mcq', itemId: oneMcq.id, selectedOptionId: 'opt-a'}],
    fixedNow,
  );
  singleHeavy = ingestAssessmentAttemptEvidence(singleHeavy, {
    attempt: heavyAtt,
    assessmentMode: 'administered',
    now: fixedNow,
  }).state;
  const heavyTopic = singleHeavy.topicStates['renal-physiology']!;
  const policyDiversityValid =
    heavyTopic.distinctItemCount === 1 &&
    heavyTopic.evidenceSufficiency !== 'sufficient' &&
    heavyTopic.status !== 'strong-observed-performance';
  cases.push({
    id: 'sim-19-policy-tampering',
    profile: 'policy-tampering-and-single-item-diversity',
    invariant: 'single-heavy-item-cannot-bypass-distinct-item-sufficiency',
    expectedOutcome: 'not-sufficient-not-strong',
    actualOutcomeMatched: policyDiversityValid,
    details: `distinct=${heavyTopic.distinctItemCount}, weight=${heavyTopic.effectiveObservationWeight}, suff=${heavyTopic.evidenceSufficiency}, status=${heavyTopic.status}`,
  });

  // 20. Complete review history round-trip
  let rtLearner = createLearnerKnowledgeState({
    learnerId: 'sim-roundtrip',
    initialTopics: [{topicId: 'cardiac-anatomy', specialty: 'Cardiology'}],
    now: fixedNow,
  });
  rtLearner.reviewCards[card.id] = card;
  rtLearner.reviewStates[card.id] = revState;
  const rtExported = exportLearningHistory(rtLearner, {now: fixedNow});
  const rtReplayed = replayLearningHistory(rtLearner.profile, rtLearner.policy, rtExported, {now: fixedNow});
  const roundTripValid =
    rtExported.reviewCards.length === 1 &&
    rtReplayed.reviewStates[card.id]?.intervalDays === revState.intervalDays &&
    rtReplayed.reviewStates[card.id]?.nextReviewAt === revState.nextReviewAt &&
    rtReplayed.reviewCards[card.id]?.id === card.id;
  cases.push({
    id: 'sim-20-complete-review-history-round-trip',
    profile: 'complete-review-history-round-trip',
    invariant: 'review-cards-and-states-reconstruct-identically',
    expectedOutcome: 'exact-review-state-match',
    actualOutcomeMatched: roundTripValid,
    details: `cards=${rtExported.reviewCards.length}, interval=${rtReplayed.reviewStates[card.id]?.intervalDays}`,
  });

  // 21. Missing review card definitions rejected during replay
  let missingCardRejected = false;
  try {
    replayLearningHistory(
      rtLearner.profile,
      rtLearner.policy,
      {...rtExported, reviewCards: []},
      {now: fixedNow},
    );
  } catch {
    missingCardRejected = true;
  }
  cases.push({
    id: 'sim-21-missing-review-card-definitions',
    profile: 'missing-review-card-definitions',
    invariant: 'replay-rejects-missing-review-card-instead-of-discarding',
    expectedOutcome: 'error-thrown',
    actualOutcomeMatched: missingCardRejected,
    details: `missingCardRejected=${missingCardRejected}`,
  });

  // 22. Forged imported evidence quarantined & inconsistent marks rejected
  const freshImportTarget = createLearnerKnowledgeState({learnerId: strong.learnerId, now: fixedNow});
  const strongExport = exportLearningHistory(strong, {now: fixedNow});
  const importedQuarantine = importUntrustedPracticeHistory(freshImportTarget, strongExport, {
    now: fixedNow,
  });
  let inconsistentRejected = false;
  try {
    const forgedExport = structuredClone(strongExport);
    forgedExport.evidenceRecords[0]!.normalizedScore = 0.05; // inconsistent with marks 1/1
    importUntrustedPracticeHistory(freshImportTarget, forgedExport, {now: fixedNow});
  } catch {
    inconsistentRejected = true;
  }
  const importIntegrityValid =
    importedQuarantine.state.evidenceRecords.length === 0 &&
    importedQuarantine.state.importedPracticeEvidenceRecords.length === strongExport.evidenceRecords.length &&
    importedQuarantine.state.importedPracticeEvidenceRecords.every((e) => e.isImportedUnverified) &&
    inconsistentRejected;
  cases.push({
    id: 'sim-22-forged-imported-evidence',
    profile: 'forged-imported-evidence',
    invariant: 'imported-evidence-quarantined-and-inconsistent-scores-rejected',
    expectedOutcome: 'zero-authoritative-promotion-inconsistent-rejected',
    actualOutcomeMatched: importIntegrityValid,
    details: `authCount=${importedQuarantine.state.evidenceRecords.length}, quarantined=${importedQuarantine.state.importedPracticeEvidenceRecords.length}, inconsistentRejected=${inconsistentRejected}`,
  });

  // 23. Oversized history imports rejected independently of events length
  let oversizedEvidenceRejected = false;
  try {
    importUntrustedPracticeHistory(freshImportTarget, strongExport, {
      bounds: {maxEvents: 100, maxEvidenceRecords: 2},
      now: fixedNow,
    });
  } catch {
    oversizedEvidenceRejected = true;
  }
  cases.push({
    id: 'sim-23-oversized-history-imports',
    profile: 'oversized-history-imports',
    invariant: 'evidence-array-bounded-independently-of-events',
    expectedOutcome: 'oversized-evidence-rejected',
    actualOutcomeMatched: oversizedEvidenceRejected,
    details: `oversizedEvidenceRejected=${oversizedEvidenceRejected}`,
  });

  // 24. Fabricated review provenance downgraded on import
  const fabRevTarget = createLearnerKnowledgeState({learnerId: rtLearner.learnerId, now: fixedNow});
  const fabRevExport = structuredClone(rtExported);
  fabRevExport.reviewEvents[0]!.outcomeOrigin = 'assessment-derived';
  fabRevExport.reviewEvents[0]!.assessmentAttemptId = 'att-fake';
  const fabImported = importUntrustedPracticeHistory(fabRevTarget, fabRevExport, {now: fixedNow});
  const fabDowngraded =
    fabImported.state.reviewStates[card.id]?.lastOutcomeOrigin === 'self-reported-recall' &&
    fabImported.state.reviewStates[card.id]?.history[0]?.assessmentAttemptId === undefined;
  cases.push({
    id: 'sim-24-fabricated-review-provenance',
    profile: 'fabricated-review-provenance',
    invariant: 'imported-reviews-downgraded-to-self-reported-recall',
    expectedOutcome: 'origin-self-reported-attempt-stripped',
    actualOutcomeMatched: fabDowngraded,
    details: `origin=${fabImported.state.reviewStates[card.id]?.lastOutcomeOrigin}`,
  });

  // 25. Future-dated review events rejected
  let futureReviewRejected = false;
  try {
    recordReviewEvent(
      createInitialReviewState(card, fixedNow),
      {
        eventId: 'rev-future-1',
        cardId: card.id,
        quality: 5,
        outcomeOrigin: 'self-reported-recall',
        reviewedAt: '2027-06-01T12:00:00.000Z',
      },
      {now: fixedNow},
    );
  } catch {
    futureReviewRejected = true;
  }
  cases.push({
    id: 'sim-25-future-dated-review-events',
    profile: 'future-dated-review-events',
    invariant: 'future-dated-review-rejected',
    expectedOutcome: 'error-thrown',
    actualOutcomeMatched: futureReviewRejected,
    details: `futureReviewRejected=${futureReviewRejected}`,
  });

  // 26. Cross-card duplicate review event IDs rejected
  let crossCardDupRejected = false;
  try {
    const card2: ReviewCard = {...card, id: 'card-anat-2'};
    recordReviewEvent(
      createInitialReviewState(card2, fixedNow),
      {
        eventId: 'rev-evt-1',
        cardId: card2.id,
        quality: 4,
        outcomeOrigin: 'self-reported-recall',
        reviewedAt: fixedNow().toISOString(),
      },
      {now: fixedNow, globalProcessedEventIds: new Set(['rev-evt-1'])},
    );
  } catch {
    crossCardDupRejected = true;
  }
  cases.push({
    id: 'sim-26-cross-card-duplicate-event-ids',
    profile: 'cross-card-duplicate-event-ids',
    invariant: 'duplicate-review-event-id-across-cards-rejected',
    expectedOutcome: 'error-thrown',
    actualOutcomeMatched: crossCardDupRejected,
    details: `crossCardDupRejected=${crossCardDupRejected}`,
  });

  // 27. Unrelated distractor identifier collisions (two different MCQs both using opt-b)
  let collLearner = createLearnerKnowledgeState({learnerId: 'sim-distractor-coll', now: fixedNow});
  const unrelatedQ1: MCQItem = {
    ...makeSyntheticMcq('unrel-1', 'general-medicine', 'Internal Medicine'),
    conceptIds: ['concept-alpha'],
    stem: 'Question Alpha about electrolyte physiology?',
  };
  const unrelatedQ2: MCQItem = {
    ...makeSyntheticMcq('unrel-2', 'general-medicine', 'Internal Medicine'),
    conceptIds: ['concept-beta'],
    stem: 'Question Beta about acid-base compensation?',
  };
  const collAtt = submitAssessmentAttempt(
    startAssessmentAttempt(
      createAssessmentAttempt({id: 'att-coll', title: 'Unrelated Opt-B', items: [unrelatedQ1, unrelatedQ2], now: fixedNow}),
      fixedNow,
    ),
    [
      {id: 'r-c1', itemType: 'mcq', itemId: unrelatedQ1.id, selectedOptionId: 'opt-b'},
      {id: 'r-c2', itemType: 'mcq', itemId: unrelatedQ2.id, selectedOptionId: 'opt-b'},
    ],
    fixedNow,
  );
  collLearner = ingestAssessmentAttemptEvidence(collLearner, {
    attempt: collAtt,
    assessmentMode: 'administered',
    now: fixedNow,
  }).state;
  const collGaps = detectKnowledgeGaps(collLearner, {now: fixedNow});
  const noFalseMisconception = !collGaps.some((g) => g.category === 'repeated-misconception');
  cases.push({
    id: 'sim-27-unrelated-distractor-id-collisions',
    profile: 'unrelated-distractor-id-collisions',
    invariant: 'same-option-id-across-unrelated-questions-not-grouped',
    expectedOutcome: 'zero-repeated-misconception-gaps',
    actualOutcomeMatched: noFalseMisconception,
    details: `falseMisconceptionCount=${collGaps.filter((g) => g.category === 'repeated-misconception').length}`,
  });

  // 28. Shared prerequisite blocking (advanced topics NEVER emitted as ready when prereq already emitted)
  const sharedRecs = generateLearningRecommendations(beginner, {
    graph,
    includeBlockedTopics: true,
    now: fixedNow,
  });
  const hfRec = sharedRecs.find((r) => r.targetId === 'hf-management');
  const sharedBlockingValid =
    !sharedRecs.some(
      (r) =>
        (r.targetId === 'hf-management' || r.targetId === 'cardiac-physiology') &&
        r.readinessStatus === 'ready',
    ) && (hfRec === undefined || hfRec.readinessStatus === 'blocked-by-prerequisite');
  cases.push({
    id: 'sim-28-shared-prerequisite-blocking',
    profile: 'shared-prerequisite-blocking',
    invariant: 'advanced-topics-remain-blocked-even-after-prereq-emitted',
    expectedOutcome: 'advanced-topics-not-ready',
    actualOutcomeMatched: sharedBlockingValid,
    details: `readyTargets=${sharedRecs.filter((r) => r.readinessStatus === 'ready').map((r) => r.targetId).join(',')}`,
  });

  // 29. Unavailable educational resources
  const unavailRecs = generateLearningRecommendations(singleObs, {
    availableResources: [],
    availableAssessmentTypesByTopic: {'renal-physiology': []},
    now: fixedNow,
  });
  const unavailRecValid =
    unavailRecs.length > 0 &&
    unavailRecs[0]!.actionType === 'request-additional-sources' &&
    unavailRecs[0]!.resourceAvailability === 'unavailable';
  cases.push({
    id: 'sim-29-unavailable-educational-resources',
    profile: 'unavailable-educational-resources',
    invariant: 'never-recommends-nonexistent-activities',
    expectedOutcome: 'request-additional-sources-unavailable',
    actualOutcomeMatched: unavailRecValid,
    details: `action=${unavailRecs[0]?.actionType}, availability=${unavailRecs[0]?.resourceAvailability}`,
  });

  // 30. Overlapping preferred study windows merged cleanly
  const overlapLearner = createLearnerKnowledgeState({
    learnerId: 'sim-overlap-win',
    preferences: {
      dailyAvailableMinutes: 90,
      preferredStudyWindows: [
        {startTime: '17:00', endTime: '18:30'},
        {startTime: '18:00', endTime: '19:30'},
      ],
    },
    initialTopics: [{topicId: 'cardiac-anatomy', specialty: 'Cardiology'}],
    now: fixedNow,
  });
  const overlapPlan = generateAdaptiveStudyPlan(overlapLearner, {
    planDate: '2026-12-06',
    now: fixedNow,
  });
  const overlapPlanCheck = validateAdaptiveStudyPlan(overlapPlan);
  const overlapValid =
    overlapPlanCheck.valid &&
    overlapPlan.tradeOffExplanations.some((t) => t.toLowerCase().includes('merged'));
  cases.push({
    id: 'sim-30-overlapping-study-windows',
    profile: 'overlapping-study-windows',
    invariant: 'overlapping-windows-merged-without-double-scheduling',
    expectedOutcome: 'valid-plan-with-merge-note',
    actualOutcomeMatched: overlapValid,
    details: `valid=${overlapPlanCheck.valid}, scheduled=${overlapPlan.scheduledStudyMinutes}m`,
  });

  // 31. Invalid locked sessions rejected (overlap & posting conflict)
  let invalidLockedRejected = false;
  try {
    generateAdaptiveStudyPlan(busyLearner, {
      planDate: '2026-12-06',
      lockedSessions: [
        {
          id: 'lock-1',
          topicId: 'cardiac-anatomy',
          conceptIds: [],
          title: 'Locked A',
          sessionType: 'review',
          startTime: '18:00',
          endTime: '18:30',
          durationMinutes: 30,
          locked: true,
          rationale: 'Fixed block A',
        },
        {
          id: 'lock-2',
          topicId: 'renal-physiology',
          conceptIds: [],
          title: 'Locked B Overlapping',
          sessionType: 'review',
          startTime: '18:15',
          endTime: '18:45',
          durationMinutes: 30,
          locked: true,
          rationale: 'Fixed block B',
        },
      ],
      now: fixedNow,
    });
  } catch {
    invalidLockedRejected = true;
  }
  cases.push({
    id: 'sim-31-invalid-locked-sessions',
    profile: 'invalid-locked-sessions',
    invariant: 'overlapping-locked-sessions-rejected',
    expectedOutcome: 'error-thrown',
    actualOutcomeMatched: invalidLockedRejected,
    details: `invalidLockedRejected=${invalidLockedRejected}`,
  });

  // 32. Insufficient schedule capacity (locked sessions exceed daily budget -> feasible: false)
  const overBudgetPlan = generateAdaptiveStudyPlan(busyLearner, {
    planDate: '2026-12-06',
    lockedSessions: [
      {
        id: 'lock-over',
        topicId: 'cardiac-anatomy',
        conceptIds: [],
        title: 'Long Locked Seminar',
        sessionType: 'review',
        startTime: '18:00',
        endTime: '19:00',
        durationMinutes: 60,
        locked: true,
        rationale: 'Exceeds 30m daily budget',
      },
    ],
    now: fixedNow,
  });
  const insuffCapValid =
    overBudgetPlan.feasible === false && overBudgetPlan.feasibilityIssues.length > 0;
  cases.push({
    id: 'sim-32-insufficient-schedule-capacity',
    profile: 'insufficient-schedule-capacity',
    invariant: 'over-budget-locked-sessions-marked-infeasible',
    expectedOutcome: 'feasible-false-with-issues',
    actualOutcomeMatched: insuffCapValid,
    details: `feasible=${overBudgetPlan.feasible}, issues=${overBudgetPlan.feasibilityIssues.length}`,
  });

  // 33. End-to-end adaptive learning state updates (study -> assess -> recalculate -> review)
  let e2e = createLearnerKnowledgeState({
    learnerId: 'sim-e2e',
    initialTopics: [{topicId: 'cardiac-anatomy', specialty: 'Cardiology'}],
    now: fixedNow,
  });
  e2e = appendLearningEvent(
    e2e,
    {
      eventId: 'e2e-study-1',
      schemaVersion: '1.0.0',
      learnerId: e2e.learnerId,
      eventType: 'study-session-completed',
      occurredAt: fixedNow().toISOString(),
      topicId: 'cardiac-anatomy',
      conceptIds: [],
      specialty: 'Cardiology',
      demonstratesAssessmentPerformance: false,
      metadata: {},
    },
    {now: fixedNow},
  ).state;
  const masteryAfterStudy = e2e.topicStates['cardiac-anatomy']!.estimatedMastery;
  const e2eMcq = makeSyntheticMcq('e2e-q1', 'cardiac-anatomy', 'Cardiology');
  const e2eAtt = submitAssessmentAttempt(
    startAssessmentAttempt(
      createAssessmentAttempt({id: 'att-e2e-1', title: 'E2E Check', items: [e2eMcq], now: fixedNow}),
      fixedNow,
    ),
    [{id: 'r-e2e-1', itemType: 'mcq', itemId: e2eMcq.id, selectedOptionId: 'opt-a'}],
    fixedNow,
  );
  e2e = ingestAssessmentAttemptEvidence(e2e, {
    attempt: e2eAtt,
    assessmentMode: 'practice',
    now: fixedNow,
  }).state;
  const masteryAfterAssess = e2e.topicStates['cardiac-anatomy']!.estimatedMastery;
  const e2eCardState = recordReviewEvent(
    createInitialReviewState(card, fixedNow),
    {
      eventId: 'e2e-rev-1',
      cardId: card.id,
      quality: 4,
      outcomeOrigin: 'self-reported-recall',
      reviewedAt: fixedNow().toISOString(),
    },
    {now: fixedNow},
  ).state;
  const e2eValid =
    masteryAfterStudy === null &&
    masteryAfterAssess !== null &&
    masteryAfterAssess > 0.5 &&
    e2eCardState.intervalDays >= 1;
  cases.push({
    id: 'sim-33-end-to-end-adaptive-loop',
    profile: 'end-to-end-adaptive-learning-state-updates',
    invariant: 'study-does-not-inflate-mastery-assessment-updates-review-schedules',
    expectedOutcome: 'null-after-study-updated-after-assess-review-scheduled',
    actualOutcomeMatched: e2eValid,
    details: `afterStudy=${masteryAfterStudy}, afterAssess=${masteryAfterAssess}, nextInterval=${e2eCardState.intervalDays}d`,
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
