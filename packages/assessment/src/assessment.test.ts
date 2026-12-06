/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  buildDeterministicKnowledgeObject,
  ingestTextDocument,
} from '@medforge/knowledge';
import {
  ASSESSMENT_SCHEMA_VERSION,
  AssessmentItem,
  DEFAULT_EDUCATIONAL_DISCLAIMER,
  MCQItem,
  OSCEStation,
  SEQItem,
} from '@medforge/schemas';
import {describe, expect, it} from 'vitest';
import {
  analyzeSeqFormativeKeywords,
  assembleAssessmentFromBlueprint,
  cancelAssessmentAttempt,
  computeAssessmentPerformanceSummary,
  computeCohortItemAnalysis,
  createAssessmentAttempt,
  evaluateAssessmentAttempt,
  generateAssessmentFeedback,
  generateAssessmentItemsOffline,
  InMemoryQuestionBank,
  normalizeQuestionText,
  projectAttemptResults,
  recordAssessmentResponse,
  runSyntheticAssessmentQualityBenchmark,
  scoreAssessmentAttempt,
  scoreMcqItem,
  scoreOsceStation,
  scoreSeqItem,
  startAssessmentAttempt,
  submitAssessmentAttempt,
  toLearnerAttemptSnapshot,
  toLearnerVisibleItem,
  validateAssessmentItem,
} from './index.js';

function makeValidSourceFixture() {
  const md = [
    '# Acute Biliary & Abdominal Emergencies',
    '',
    '## Murphy Sign',
    'Murphy sign presents with focal right upper quadrant tenderness and inspiratory arrest.',
    '',
    '## Ultrasound Findings',
    'Gallbladder wall thickening exceeding 3 mm and pericholecystic fluid support cholecystitis.',
    '',
    '## Critical View of Safety',
    'Exposing the hepatocystic triangle before clipping the cystic duct reduces bile duct injury.',
  ].join('\n');

  const ingested = ingestTextDocument({
    rawText: md,
    specialty: 'Surgery',
    chunkOptions: {maxChunkChars: 130, overlapChars: 0},
    ingestedAt: '2026-12-06T06:00:00.000Z',
  });
  const doc = ingested.document!;
  const ko = buildDeterministicKnowledgeObject({document: doc, chunks: ingested.chunks});
  return {doc, chunks: ingested.chunks, ko};
}

function makeSampleMcq(id: string, overrides: Partial<MCQItem> = {}): MCQItem {
  return {
    id,
    schemaVersion: ASSESSMENT_SCHEMA_VERSION,
    itemType: 'mcq',
    specialty: 'Surgery',
    topicId: 'topic-cholecystitis',
    conceptIds: [],
    learningObjective: 'Identify acute biliary findings.',
    objectiveIds: ['obj-1'],
    intendedDifficulty: 'foundational',
    cognitiveLevel: 'understand',
    maxMarks: 2,
    estimatedMinutes: 2,
    evidenceReferences: [],
    sourceReferences: [],
    contentOrigin: 'synthetic',
    evidenceVerificationStatus: 'unverified',
    reviewStatus: 'review-required',
    medicallyReviewed: false,
    clinicallyValidated: false,
    disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
    stem: 'Which finding best characterizes inspiratory arrest during right subcostal palpation?',
    options: [
      {id: 'opt-a', label: 'A', text: 'Murphy sign'},
      {id: 'opt-b', label: 'B', text: 'McBurney point tenderness'},
      {id: 'opt-c', label: 'C', text: 'Cullen periumbilical sign'},
      {id: 'opt-d', label: 'D', text: 'Grey Turner flank sign'},
    ],
    correctOptionId: 'opt-a',
    correctExplanation: 'Murphy sign elicits inspiratory arrest during palpation.',
    distractorExplanations: {
      'opt-b': 'McBurney point localizes RLQ.',
      'opt-c': 'Cullen sign indicates retroperitoneal hemorrhage.',
      'opt-d': 'Grey Turner sign indicates flank ecchymosis.',
    },
    ...overrides,
  };
}

function makeSampleSeq(id: string, overrides: Partial<SEQItem> = {}): SEQItem {
  return {
    id,
    schemaVersion: ASSESSMENT_SCHEMA_VERSION,
    itemType: 'seq',
    specialty: 'Surgery',
    topicId: 'topic-cholecystitis',
    conceptIds: [],
    learningObjective: 'Explain diagnostic ultrasound parameters.',
    objectiveIds: ['obj-2'],
    intendedDifficulty: 'intermediate',
    cognitiveLevel: 'apply',
    maxMarks: 4,
    estimatedMinutes: 6,
    evidenceReferences: [],
    sourceReferences: [],
    contentOrigin: 'synthetic',
    evidenceVerificationStatus: 'unverified',
    reviewStatus: 'review-required',
    medicallyReviewed: false,
    clinicallyValidated: false,
    disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
    prompt: 'Describe two gallbladder ultrasound parameters and one operative safety milestone.',
    subquestions: [
      {id: 'sub-a', label: 'Part A', prompt: 'List ultrasound parameters.', maxMarks: 2, requiredConcepts: []},
      {id: 'sub-b', label: 'Part B', prompt: 'Describe Critical View of Safety.', maxMarks: 2, requiredConcepts: []},
    ],
    expectedAnswerOutline: 'Wall thickening > 3 mm, pericholecystic fluid, hepatocystic triangle clearance.',
    markingRubric: {
      id: 'seq-rubric-1',
      totalMaxPoints: 4,
      criteria: [
        {
          id: 'crit-us',
          description: 'Ultrasound parameters accurately stated.',
          maxPoints: 2,
          partialCreditAllowed: true,
          requiredConcepts: ['wall thickening', 'pericholecystic fluid'],
          evidenceReferences: [],
        },
        {
          id: 'crit-cvs',
          description: 'Critical View of Safety explained.',
          maxPoints: 2,
          partialCreditAllowed: false,
          requiredConcepts: ['hepatocystic triangle'],
          evidenceReferences: [],
        },
      ],
    },
    requiredConcepts: ['wall thickening', 'hepatocystic triangle'],
    ...overrides,
  };
}

function makeSampleOsce(id: string, overrides: Partial<OSCEStation> = {}): OSCEStation {
  return {
    id,
    schemaVersion: ASSESSMENT_SCHEMA_VERSION,
    itemType: 'osce',
    stationType: 'physical-examination',
    specialty: 'Surgery',
    topicId: 'topic-cholecystitis',
    conceptIds: [],
    learningObjective: 'Perform focused RUQ examination.',
    objectiveIds: ['obj-3'],
    intendedDifficulty: 'intermediate',
    cognitiveLevel: 'apply',
    maxMarks: 4,
    estimatedMinutes: 8,
    durationMinutes: 8,
    evidenceReferences: [],
    sourceReferences: [],
    contentOrigin: 'synthetic',
    evidenceVerificationStatus: 'unverified',
    reviewStatus: 'review-required',
    medicallyReviewed: false,
    clinicallyValidated: false,
    disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
    title: 'Focused Abdominal Inspection and RUQ Palpation',
    candidateInstructions: 'Examine the synthetic patient abdomen safely.',
    syntheticScenario: 'Fictional 42-year-old educational case with biliary colic history.',
    examinerInstructions: 'Evaluate hand hygiene, comfort check, and subcostal palpation.',
    checklist: [
      {
        id: 'chk-intro',
        description: 'Washes hands and obtains verbal permission.',
        maxMarks: 2,
        partialCreditMarks: 1,
        required: true,
        evidenceReferences: [],
      },
      {
        id: 'chk-palp',
        description: 'Palpates RUQ subcostal margin during inspiration.',
        maxMarks: 2,
        partialCreditMarks: 1,
        required: true,
        evidenceReferences: [],
      },
    ],
    markingRubric: {
      id: 'osce-rubric-1',
      totalMaxPoints: 4,
      criteria: [
        {
          id: 'r-intro',
          description: 'Hand hygiene & consent',
          maxPoints: 2,
          partialCreditAllowed: true,
          requiredConcepts: [],
          evidenceReferences: [],
        },
        {
          id: 'r-palp',
          description: 'RUQ subcostal palpation',
          maxPoints: 2,
          partialCreditAllowed: true,
          requiredConcepts: [],
          evidenceReferences: [],
        },
      ],
    },
    globalRatingCriteria: [
      {
        id: 'gr-comm',
        label: 'Communication',
        description: 'Clear empathy and organization',
        scaleMin: 0,
        scaleMax: 4,
        weightMarks: 0,
      },
    ],
    criticalActionIds: ['chk-palp'],
    ...overrides,
  };
}

describe('@medforge/assessment deterministic engine', () => {
  it('validates MCQ, SEQ, and OSCE structures, flags heuristic quality warnings, and rejects tampered evidence', () => {
    const {doc, chunks, ko} = makeValidSourceFixture();
    const verifiedRef = ko.claims[0].evidenceReferences[0];

    const validMcq = makeSampleMcq('mcq-ok', {
      evidenceReferences: [verifiedRef],
      evidenceVerificationStatus: 'verified-excerpt',
    });
    const res = validateAssessmentItem(validMcq, {documents: [doc], chunks});
    expect(res.valid).toBe(true);
    expect(res.evidenceVerified).toBe(true);
    expect(res.medicallyValidated).toBe(false);
    expect(res.clinicallyValidated).toBe(false);

    // Duplicate option text rejected structurally
    const dupText = makeSampleMcq('mcq-dup-text', {
      options: [
        {id: 'opt-a', label: 'A', text: 'Murphy sign'},
        {id: 'opt-b', label: 'B', text: 'murphy sign!'},
        {id: 'opt-c', label: 'C', text: 'Cullen sign'},
      ],
    });
    const dupRes = validateAssessmentItem(dupText);
    expect(dupRes.valid).toBe(false);
    expect(
      dupRes.findings.some(
        (f) => f.code === 'DUPLICATE_OPTION_TEXT' || f.code === 'SCHEMA_VALIDATION_ERROR',
      ),
    ).toBe(true);

    // Heuristic warning only (still structurally valid)
    const leakyMcq = makeSampleMcq('mcq-leaky', {
      options: [
        {id: 'opt-a', label: 'A', text: 'Murphy sign'},
        {id: 'opt-b', label: 'B', text: 'McBurney point'},
        {id: 'opt-c', label: 'C', text: 'All of the above'},
      ],
      distractorExplanations: {'opt-b': 'Distractor B'},
    });
    const leakRes = validateAssessmentItem(leakyMcq);
    expect(leakRes.valid).toBe(true);
    expect(leakRes.heuristicWarningCount).toBeGreaterThanOrEqual(2);
    expect(leakRes.findings.some((f) => f.code === 'HEURISTIC_ALL_OR_NONE_OPTION')).toBe(true);
    expect(leakRes.findings.some((f) => f.code === 'MISSING_DISTRACTOR_EXPLANATION')).toBe(true);

    // Fabricated evidence rejected
    const fabricated = makeSampleMcq('mcq-fab', {
      evidenceReferences: [{...verifiedRef, excerpt: 'Nonexistent clinical claim'}],
      evidenceVerificationStatus: 'verified-excerpt',
    });
    const fabRes = validateAssessmentItem(fabricated, {documents: [doc], chunks});
    expect(fabRes.valid).toBe(false);
    expect(fabRes.evidenceVerified).toBe(false);

    // Invalid SEQ & OSCE structures rejected at schema/validation boundary
    const badSeq = validateAssessmentItem({
      ...makeSampleSeq('seq-bad'),
      subquestions: [{id: 's1', label: 'A', prompt: 'Mismatched marks', maxMarks: 99, requiredConcepts: []}],
    });
    expect(badSeq.valid).toBe(false);

    const badOsce = validateAssessmentItem({
      ...makeSampleOsce('osce-bad'),
      criticalActionIds: ['chk-missing'],
    });
    expect(badOsce.valid).toBe(false);
  });

  it('assembles blueprint reproducibly with seeded selection and rejects impossible/contradictory blueprints cleanly', () => {
    const bankItems: AssessmentItem[] = [
      makeSampleMcq('m1', {specialty: 'Surgery', topicId: 'topic-biliary', cognitiveLevel: 'remember', intendedDifficulty: 'foundational', objectiveIds: ['obj-a'], maxMarks: 1, estimatedMinutes: 2}),
      makeSampleMcq('m2', {specialty: 'Cardiology', topicId: 'topic-acs', cognitiveLevel: 'apply', intendedDifficulty: 'intermediate', objectiveIds: ['obj-b'], maxMarks: 1, estimatedMinutes: 2}),
      makeSampleSeq('s1', {specialty: 'Surgery', topicId: 'topic-biliary', cognitiveLevel: 'analyze', intendedDifficulty: 'advanced', objectiveIds: ['obj-c'], maxMarks: 4, estimatedMinutes: 6}),
      makeSampleOsce('o1', {specialty: 'Cardiology', topicId: 'topic-acs', cognitiveLevel: 'apply', intendedDifficulty: 'intermediate', objectiveIds: ['obj-d'], maxMarks: 4, estimatedMinutes: 8}),
    ];

    const blueprint = {
      id: 'bp-1',
      title: 'Midterm Rotation Blueprint',
      specialtyQuotas: {Surgery: 2, Cardiology: 1},
      topicQuotas: {},
      questionTypeQuotas: {mcq: 2, seq: 1},
      difficultyQuotas: {foundational: 1, intermediate: 1, advanced: 1},
      cognitiveLevelQuotas: {},
      totalItems: 3,
      totalMarks: 6,
      durationMinutes: 12,
      requiredObjectiveIds: ['obj-a', 'obj-b', 'obj-c'],
      roundingPolicy: 'exact-only' as const,
    };

    const run1 = assembleAssessmentFromBlueprint(bankItems, blueprint, {seed: 'cohort-a'});
    const run2 = assembleAssessmentFromBlueprint(bankItems, blueprint, {seed: 'cohort-a'});
    expect(run1.satisfied).toBe(true);
    expect(run1.selectedItems.map((i) => i.id)).toEqual(run2.selectedItems.map((i) => i.id));
    expect(new Set(run1.selectedItems.map((i) => i.id)).size).toBe(3);
    expect(run1.totalMarks).toBe(6);

    // Impossible specialty quota never substitutes unrelated Surgery items
    const impossible = assembleAssessmentFromBlueprint(bankItems, {
      ...blueprint,
      id: 'bp-impossible',
      specialtyQuotas: {Neurology: 2},
      questionTypeQuotas: {},
      difficultyQuotas: {},
      totalMarks: undefined,
      requiredObjectiveIds: [],
    });
    expect(impossible.satisfied).toBe(false);
    expect(impossible.selectedItems).toEqual([]);
    expect(impossible.unmetConstraints[0]).toContain('Neurology');

    // Contradictory blueprint quotas exceeding totalItems rejected
    const contradictory = assembleAssessmentFromBlueprint(bankItems, {
      ...blueprint,
      id: 'bp-contra',
      specialtyQuotas: {Surgery: 3, Cardiology: 2},
      totalItems: 3,
    });
    expect(contradictory.satisfied).toBe(false);
    expect(contradictory.unmetConstraints[0]).toContain('Contradictory blueprint');
  });

  it('generates offline deterministic MCQs, SEQs, and OSCEs when grounded or reports insufficient source cleanly', () => {
    const {doc, chunks, ko} = makeValidSourceFixture();

    // Exact 3 claims across headings -> valid deterministic MCQ generation
    const mcqGen1 = generateAssessmentItemsOffline({
      itemType: 'mcq',
      documents: [doc],
      chunks,
      knowledgeObjects: [ko],
      specialty: 'Surgery',
      topicId: 'topic-biliary',
      count: 2,
      seed: 'seed-1',
    });
    const mcqGen2 = generateAssessmentItemsOffline({
      itemType: 'mcq',
      documents: [doc],
      chunks,
      knowledgeObjects: [ko],
      specialty: 'Surgery',
      topicId: 'topic-biliary',
      count: 2,
      seed: 'seed-1',
    });
    expect(mcqGen1.status).toBe('ok');
    expect(mcqGen1.items).toHaveLength(2);
    expect(mcqGen1.items).toEqual(mcqGen2.items);
    expect(mcqGen1.items[0].contentOrigin).toBe('deterministic-derived');
    expect(mcqGen1.items[0].reviewStatus).toBe('review-required');
    expect(mcqGen1.validations.every((v) => v.valid && v.evidenceVerified)).toBe(true);

    // Too few claims (< 3) refuses to fabricate MCQ distractors
    const thinKo = {
      ...ko,
      claims: ko.claims.slice(0, 1),
      provenance: {
        ...ko.provenance,
        evidenceCoverage: {
          ...ko.provenance.evidenceCoverage,
          totalClaims: 1,
          verifiedExcerptClaims: 1,
        },
      },
    };
    const thinMcq = generateAssessmentItemsOffline({
      itemType: 'mcq',
      documents: [doc],
      chunks,
      knowledgeObjects: [thinKo],
      specialty: 'Surgery',
      topicId: 'topic-biliary',
    });
    expect(thinMcq.status).toBe('insufficient_source_material');
    expect(thinMcq.code).toBe('INSUFFICIENT_SOURCE_CONCEPTS');

    // Offline OSCE refuses to invent scenarios when osceCriteria omitted
    const missingOsce = generateAssessmentItemsOffline({
      itemType: 'osce',
      documents: [doc],
      chunks,
      knowledgeObjects: [ko],
      specialty: 'Surgery',
      topicId: 'topic-biliary',
    });
    expect(missingOsce.status).toBe('insufficient_source_material');

    const okOsce = generateAssessmentItemsOffline({
      itemType: 'osce',
      documents: [doc],
      chunks,
      knowledgeObjects: [ko],
      specialty: 'Surgery',
      topicId: 'topic-biliary',
      osceCriteria: [
        {
          stationType: 'history-taking',
          title: 'Biliary Pain History',
          syntheticScenario: 'Fictional 35-year-old postprandial RUQ pain case.',
          candidateInstructions: 'Take a focused biliary history.',
          examinerInstructions: 'Score pain timing and associated fever inquiry.',
          checklistDescriptions: ['Asks onset and relationship to fatty meals', 'Checks fever/chills'],
        },
      ],
    });
    expect(okOsce.status).toBe('ok');
    expect(okOsce.items[0].itemType).toBe('osce');
  });

  it('enforces answer-key isolation, attempt lifecycle state machine, scoring bounds, feedback, and analytics', () => {
    const mcq = makeSampleMcq('attempt-mcq-1', {maxMarks: 2});
    const seq = makeSampleSeq('attempt-seq-1', {maxMarks: 4});
    const osce = makeSampleOsce('attempt-osce-1', {maxMarks: 4});

    // Learner projection MUST exclude answer keys, explanations, rubrics, and examiner instructions
    const serializedLearner = JSON.stringify(toLearnerVisibleItem(mcq));
    expect(serializedLearner).not.toContain('correctOptionId');
    expect(serializedLearner).not.toContain('correctExplanation');
    expect(serializedLearner).not.toContain('distractorExplanations');
    const serializedOsce = JSON.stringify(toLearnerVisibleItem(osce));
    expect(serializedOsce).not.toContain('examinerInstructions');
    expect(serializedOsce).not.toContain('markingRubric');
    expect(serializedOsce).not.toContain('criticalActionIds');

    let clockMs = Date.UTC(2026, 11, 6, 8, 0, 0);
    const now = () => new Date(clockMs);

    const bank = new InMemoryQuestionBank({initialItems: [mcq, seq, osce]});
    let attempt = createAssessmentAttempt({
      id: 'att-1',
      title: 'Surgery Formative Assessment',
      items: bank.listItems(),
      now,
    });
    expect(attempt.status).toBe('created');
    expect(JSON.stringify(toLearnerAttemptSnapshot(attempt))).not.toContain('correctOptionId');

    // Removing/mutating bank after attempt creation does NOT affect immutable item snapshots
    bank.removeItem(mcq.id);
    expect(attempt.itemSnapshots).toHaveLength(3);

    attempt = startAssessmentAttempt(attempt, now);
    expect(attempt.status).toBe('in-progress');

    // Reject unknown item or invalid optionId
    expect(() =>
      recordAssessmentResponse(attempt, {
        id: 'r-bad-item',
        itemType: 'mcq',
        itemId: 'nonexistent',
        selectedOptionId: 'opt-a',
      }),
    ).toThrow(/unknown itemId/i);

    expect(() =>
      recordAssessmentResponse(attempt, {
        id: 'r-bad-opt',
        itemType: 'mcq',
        itemId: mcq.id,
        selectedOptionId: 'opt-z',
      }),
    ).toThrow(/invalid optionId/i);

    // Duplicate response replaces draft (latest-wins)
    attempt = recordAssessmentResponse(attempt, {
      id: 'r-1',
      itemType: 'mcq',
      itemId: mcq.id,
      selectedOptionId: 'opt-b',
    });
    attempt = recordAssessmentResponse(attempt, {
      id: 'r-2',
      itemType: 'mcq',
      itemId: mcq.id,
      selectedOptionId: 'opt-a',
    });
    attempt = recordAssessmentResponse(attempt, {
      id: 'r-seq',
      itemType: 'seq',
      itemId: seq.id,
      responseText: 'Gallbladder wall thickening on ultrasound with hepatocystic triangle view.',
      subquestionResponses: {},
    });

    // Limited formative SEQ keyword helper stays non-authoritative
    const seqKw = analyzeSeqFormativeKeywords(seq, 'Gallbladder wall thickening noted.');
    expect(seqKw.mode).toBe('limited-formative-heuristic-not-authoritative-grading');
    expect(seqKw.matchedConcepts).toEqual(['wall thickening']);

    clockMs += 120_000;
    const submitted = submitAssessmentAttempt(attempt, undefined, now);
    expect(submitted.status).toBe('submitted');
    expect(submitted.elapsedSeconds).toBe(120);
    // Double submission rejected
    expect(() => submitAssessmentAttempt(submitted)).toThrow(/already been submitted/i);

    // Pending manual grading leaves finalScorePercent=null rather than 0-credit misleading score
    expect(submitted.score?.pendingManualGradingCount).toBe(2);
    expect(submitted.score?.finalScorePercent).toBeNull();
    expect(submitted.score?.marksAwarded).toBe(2);
    expect(submitted.score?.gradedItemsPercent).toBe(100);

    // Score bounds enforced on SEQ and OSCE
    expect(() =>
      scoreSeqItem(seq, {
        itemId: seq.id,
        itemType: 'seq',
        evaluatorId: 'eval-1',
        criterionScores: [
          {criterionId: 'crit-us', awardedPoints: 5},
          {criterionId: 'crit-cvs', awardedPoints: 2},
        ],
      }),
    ).toThrow(/exceed rubric bounds/i);

    // Partial credit disallowed on crit-cvs
    expect(() =>
      scoreSeqItem(seq, {
        itemId: seq.id,
        itemType: 'seq',
        evaluatorId: 'eval-1',
        criterionScores: [
          {criterionId: 'crit-us', awardedPoints: 2},
          {criterionId: 'crit-cvs', awardedPoints: 1},
        ],
      }),
    ).toThrow(/Partial credit is disallowed/i);

    // Complete manual evaluations transition attempt -> 'evaluated' and detect OSCE critical action omission
    const evaluated = evaluateAssessmentAttempt(
      submitted,
      [
        {
          itemId: seq.id,
          itemType: 'seq',
          evaluatorId: 'eval-1',
          criterionScores: [
            {criterionId: 'crit-us', awardedPoints: 2},
            {criterionId: 'crit-cvs', awardedPoints: 2},
          ],
        },
        {
          itemId: osce.id,
          itemType: 'osce',
          evaluatorId: 'eval-1',
          checklistOutcomes: [
            {checklistItemId: 'chk-intro', outcome: 'performed-adequately'},
            {checklistItemId: 'chk-palp', outcome: 'not-performed'},
          ],
          globalRatings: [{criterionId: 'gr-comm', rating: 3}],
        },
      ],
      now,
    );
    expect(evaluated.status).toBe('evaluated');
    expect(evaluated.score?.pendingManualGradingCount).toBe(0);
    expect(evaluated.score?.marksAwarded).toBe(8);
    expect(evaluated.score?.totalMarksAvailable).toBe(10);
    expect(evaluated.score?.finalScorePercent).toBe(80);
    expect(evaluated.score?.itemScores[2].criticalActionOmissions).toEqual(['chk-palp']);

    // Negative marking policy tested cleanly
    const negScore = scoreMcqItem(
      mcq,
      {id: 'r-neg', itemType: 'mcq', itemId: mcq.id, selectedOptionId: 'opt-b'},
      {enabled: true, incorrectPenaltyRatio: 0.25, floorItemScoreAtZero: false},
    );
    expect(negScore.marksAwarded).toBe(-0.5);

    const negAttempt = scoreAssessmentAttempt({
      items: [mcq],
      responses: [{id: 'r-neg', itemType: 'mcq', itemId: mcq.id, selectedOptionId: 'opt-b'}],
      negativeMarking: {enabled: true, incorrectPenaltyRatio: 0.25, floorItemScoreAtZero: false},
    });
    expect(negAttempt.marksAwarded).toBe(-0.5);
    expect(negAttempt.finalScorePercent).toBe(0);

    // Feedback separates factual scores vs heuristic recommendations
    const fb = generateAssessmentFeedback(evaluated);
    expect(fb.factualResults.finalScorePercent).toBe(80);
    expect(fb.factualResults.itemFeedback[2].criticalActionOmissions).toEqual(['chk-palp']);
    expect(fb.warnings.some((w) => /single incorrect item/i.test(w))).toBe(true);

    // Analytics summary + insufficient cohort size check
    const summary = computeAssessmentPerformanceSummary([evaluated]);
    expect(summary.attemptCount).toBe(1);
    expect(summary.marksAchieved).toBe(8);
    expect(summary.byQuestionType.map((b) => b.key)).toEqual(['mcq', 'osce', 'seq']);

    const smallCohort = computeCohortItemAnalysis([mcq], [evaluated], {minimumSampleSize: 10});
    expect(smallCohort.status).toBe('insufficient-data');
    expect(smallCohort.sampleSize).toBe(1);

    // Cancellation prevents later submission
    const cancelTarget = createAssessmentAttempt({id: 'att-cancel', title: 'Cancel Test', items: [mcq]});
    const cancelled = cancelAssessmentAttempt(cancelTarget);
    expect(cancelled.status).toBe('cancelled');
    expect(() => submitAssessmentAttempt(cancelled)).toThrow(/cannot be submitted/i);
  });

  it('imports/exports question banks safely, detects normalized duplicates without merging, and passes synthetic benchmark', () => {
    const m1 = makeSampleMcq('bank-1');
    const m2 = makeSampleMcq('bank-2', {stem: `${m1.stem}   `});
    const bank = new InMemoryQuestionBank({id: 'surgical-bank', initialItems: [m1, m2]});
    expect(bank.detectDuplicates()).toHaveLength(1);
    expect(bank.listItems()).toHaveLength(2);

    const exported = bank.exportJson();
    const reimported = InMemoryQuestionBank.importJson(exported);
    expect(reimported.listItems()).toHaveLength(2);

    expect(() => InMemoryQuestionBank.importJson(JSON.stringify({schemaVersion: '9.9.9'}))).toThrow(
      /schemaVersion/i,
    );

    const bench = runSyntheticAssessmentQualityBenchmark();
    expect(bench.evaluationScope).toBe('synthetic-software-evaluation-not-clinical-validation');
    expect(bench.evaluatedCaseCount).toBe(36);
    expect(bench.cases.every((c) => c.actualOutcomeMatched)).toBe(true);
    expect(bench.expectedValidAcceptanceRate).toBe(1);
    expect(bench.expectedInvalidRejectionRate).toBe(1);
    expect(bench.evidenceVerificationAccuracy).toBe(1);
    expect(bench.scoringCorrectnessRate).toBe(1);
    expect(bench.answerKeyIsolationPassed).toBe(true);
  });

  it('enforces Sprint 3 closeout scoring, manual evaluation revision, result release policy, and validation invariants', () => {
    const mcq = makeSampleMcq('mcq-closeout-1');
    const seq = makeSampleSeq('seq-closeout-1');
    const baseOsce = makeSampleOsce('osce-closeout-1');
    const osce: OSCEStation = {
      ...baseOsce,
      maxMarks: 6,
      markingRubric: {
        ...baseOsce.markingRubric,
        totalMaxPoints: 6,
        criteria: [
          ...baseOsce.markingRubric.criteria,
          {
            id: 'crit-gr-comm',
            description: 'Weighted communication rating',
            maxPoints: 2,
            partialCreditAllowed: true,
            requiredConcepts: [],
            evidenceReferences: [],
          },
        ],
      },
      globalRatingCriteria: [
        {
          ...baseOsce.globalRatingCriteria[0]!,
          weightMarks: 2,
        },
      ],
    };

    // Validation without source context ALWAYS returns evidenceVerified: false
    const noSourceVal = validateAssessmentItem(mcq);
    expect(noSourceVal.evidenceVerified).toBe(false);

    // Declared verified-excerpt without source evidence flags mismatch when source context is provided
    const {doc, chunks} = makeValidSourceFixture();
    const ungroundedDeclared = {
      ...mcq,
      id: 'mcq-ungrounded-declared',
      evidenceVerificationStatus: 'verified-excerpt' as const,
      evidenceReferences: [],
    };
    const mismatchVal = validateAssessmentItem(ungroundedDeclared, {documents: [doc], chunks});
    expect(mismatchVal.declaredEvidenceMatchesVerified).toBe(false);
    expect(mismatchVal.findings.some((f) => f.code === 'DECLARED_EVIDENCE_STATUS_MISMATCH')).toBe(
      true,
    );

    // Submitted attempt with releaseCorrectnessOnSubmit: false & releaseExplanationsOnSubmit: false
    const attempt = submitAssessmentAttempt(
      startAssessmentAttempt(
        createAssessmentAttempt({
          id: 'att-closeout-policy',
          title: 'Policy Test',
          items: [mcq, seq, osce],
          releaseExplanationsOnSubmit: false,
          releaseCorrectnessOnSubmit: false,
        }),
      ),
      [
        {id: 'r-1', itemType: 'mcq', itemId: mcq.id, selectedOptionId: 'opt-a'},
        {id: 'r-2', itemType: 'seq', itemId: seq.id, responseText: 'Wall thickening'},
      ],
    );

    const learnerView = projectAttemptResults(attempt, {role: 'learner'});
    expect(learnerView.policy.explanationsReleased).toBe(false);
    expect(learnerView.policy.correctnessReleased).toBe(false);
    expect(learnerView.policy.aggregateScoreReleased).toBe(false);
    expect(learnerView.score.marksAwarded).toBeNull();
    expect(learnerView.score.autoGradedCorrectCount).toBeNull();
    expect(learnerView.score.gradedItemsPercent).toBeNull();
    expect(learnerView.score.itemScores[0]!.isCorrect).toBeNull();
    expect(learnerView.feedback.factualResults.marksAwarded).toBeNull();
    expect(JSON.stringify(learnerView)).not.toContain('correctExplanation');

    // Examiner view can see full details
    const examinerView = projectAttemptResults(attempt, {role: 'examiner'});
    expect(examinerView.policy.explanationsReleased).toBe(true);
    expect(examinerView.policy.correctnessReleased).toBe(true);
    expect(examinerView.policy.aggregateScoreReleased).toBe(true);
    expect(examinerView.score.marksAwarded).toBe(mcq.maxMarks);

    // Failed manual evaluation leaves attempt unchanged (upfront atomic validation)
    expect(() =>
      evaluateAssessmentAttempt(attempt, [
        {
          itemId: seq.id,
          itemType: 'seq',
          evaluatorId: 'ex-1',
          criterionScores: [
            {criterionId: 'crit-us', awardedPoints: 2},
            {criterionId: 'crit-cvs', awardedPoints: 2},
          ],
        },
        {
          itemId: osce.id,
          itemType: 'osce',
          evaluatorId: 'ex-1',
          checklistOutcomes: [
            {checklistItemId: 'chk-intro', outcome: 'not-performed', awardedPoints: 2},
            {checklistItemId: 'chk-palp', outcome: 'performed-adequately'},
          ],
          globalRatings: [{criterionId: 'gr-comm', rating: 3}],
        },
      ]),
    ).toThrow(/not-performed/i);
    expect(attempt.manualEvaluations).toHaveLength(0);

    // OSCE global rating override rejected when authoritative rubric & server policy disallow it
    expect(() =>
      evaluateAssessmentAttempt(attempt, [
        {
          itemId: osce.id,
          itemType: 'osce',
          evaluatorId: 'ex-1',
          checklistOutcomes: [
            {checklistItemId: 'chk-intro', outcome: 'performed-adequately'},
            {checklistItemId: 'chk-palp', outcome: 'performed-adequately'},
          ],
          globalRatings: [
            {criterionId: 'gr-comm', rating: 2, awardedMarks: 2, overrideReason: 'Unauthorized override attempt.'},
          ],
        },
      ]),
    ).toThrow(/not permitted by the authoritative rubric or server policy/i);

    // When rubric explicitly permits override, overrideReason is required and server-timestamped audit is recorded
    const rubricOverrideOsce: OSCEStation = {
      ...osce,
      globalRatingCriteria: [{...osce.globalRatingCriteria[0]!, allowScoreOverride: true}],
    };
    const overrideAttempt = submitAssessmentAttempt(
      startAssessmentAttempt(
        createAssessmentAttempt({
          id: 'att-rubric-override',
          title: 'Rubric Override Test',
          items: [mcq, seq, rubricOverrideOsce],
        }),
      ),
      [{id: 'r-ov-1', itemType: 'mcq', itemId: mcq.id, selectedOptionId: 'opt-a'}],
    );
    // Missing overrideReason rejected even when rubric permits override
    expect(() =>
      evaluateAssessmentAttempt(overrideAttempt, [
        {
          itemId: rubricOverrideOsce.id,
          itemType: 'osce',
          evaluatorId: 'ex-1',
          checklistOutcomes: [
            {checklistItemId: 'chk-intro', outcome: 'performed-adequately'},
            {checklistItemId: 'chk-palp', outcome: 'performed-adequately'},
          ],
          globalRatings: [{criterionId: 'gr-comm', rating: 2, awardedMarks: 2}],
        },
      ]),
    ).toThrow(/overrideReason/i);

    const serverClock = new Date('2026-12-06T11:00:00.000Z');
    const evaluatedOnce = evaluateAssessmentAttempt(
      overrideAttempt,
      [
        {
          itemId: rubricOverrideOsce.id,
          itemType: 'osce',
          evaluatorId: 'ex-1',
          checklistOutcomes: [
            {checklistItemId: 'chk-intro', outcome: 'performed-adequately'},
            {checklistItemId: 'chk-palp', outcome: 'performed-adequately'},
          ],
          globalRatings: [
            {
              criterionId: 'gr-comm',
              rating: 2,
              awardedMarks: 2,
              overrideReason: 'Examiner panel approved credit for structured safety counseling.',
            },
          ],
          examinerNote: 'INTERNAL_EXAMINER_ONLY_NOTE',
          learnerFeedbackNote: 'LEARNER_VISIBLE_NOTE',
        },
      ],
      () => serverClock,
    );
    expect(evaluatedOnce.scoreOverrides).toHaveLength(1);
    expect(evaluatedOnce.scoreOverrides[0]!.recordedAt).toBe(serverClock.toISOString());
    const learnerAfterEval = projectAttemptResults(evaluatedOnce, {role: 'learner'});
    expect(JSON.stringify(learnerAfterEval)).not.toContain('INTERNAL_EXAMINER_ONLY_NOTE');
    expect(JSON.stringify(learnerAfterEval)).toContain('LEARNER_VISIBLE_NOTE');
  });

  it('prevents duplicate normalized SEQ prompts and returns explicit partial fulfillment when source claims are limited', () => {
    const singleNote = ingestTextDocument({
      rawText:
        'Murphy sign presents with focal right upper quadrant tenderness and inspiratory arrest during palpation.',
      title: 'Single-Concept Note',
      specialty: 'Surgery',
    });
    const doc = singleNote.document!;
    const chunks = singleNote.chunks;
    const ko = buildDeterministicKnowledgeObject({
      document: doc,
      chunks,
      title: 'Single-Concept KO',
      specialty: 'Surgery',
    });

    const seqRes = generateAssessmentItemsOffline({
      itemType: 'seq',
      documents: [doc],
      chunks,
      knowledgeObjects: [ko],
      specialty: 'Surgery',
      topicId: 'topic-cholecystitis',
      count: 3,
      seed: 'seq-dedup-test',
    });

    expect(seqRes.status).toBe('ok');
    expect(seqRes.fulfillmentStatus).toBe('partial');
    expect(seqRes.code).toBe('GENERATED_OFFLINE_PARTIAL');
    expect(seqRes.items.length).toBeLessThan(3);
    const normalizedPrompts = seqRes.items.map((i) =>
      i.itemType === 'seq' ? normalizeQuestionText(i.prompt) : '',
    );
    expect(new Set(normalizedPrompts).size).toBe(normalizedPrompts.length);
  });
});
