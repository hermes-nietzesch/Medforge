/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {buildDeterministicKnowledgeObject, ingestTextDocument} from '@medforge/knowledge';
import {
  ASSESSMENT_SCHEMA_VERSION,
  AssessmentItem,
  DEFAULT_EDUCATIONAL_DISCLAIMER,
  OSCEStation,
  SEQItem,
} from '@medforge/schemas';
import {computeAssessmentPerformanceSummary} from './analytics.js';
import {
  cancelAssessmentAttempt,
  createAssessmentAttempt,
  evaluateAssessmentAttempt,
  recordAssessmentResponse,
  startAssessmentAttempt,
  submitAssessmentAttempt,
  toLearnerAttemptSnapshot,
  toLearnerVisibleItem,
} from './attempts.js';
import {assembleAssessmentFromBlueprint} from './blueprints.js';
import {projectAttemptResults} from './feedback.js';
import {generateAssessmentItemsOffline} from './generation.js';
import {InMemoryQuestionBank} from './questionBank.js';
import {scoreOsceStation} from './scoring.js';
import {roundToPrecision} from './utils.js';
import {validateAssessmentItem} from './validation.js';

export interface BenchmarkCaseResult {
  id: string;
  category: string;
  expectedOutcome: 'valid' | 'invalid' | 'warning-detected' | 'score-match' | 'isolation-clean';
  actualOutcomeMatched: boolean;
  details: string;
}

export interface SyntheticAssessmentQualityBenchmarkReport {
  evaluationScope: 'synthetic-software-evaluation-not-clinical-validation';
  evaluatedCaseCount: number;
  expectedValidCount: number;
  expectedValidAcceptanceRate: number;
  expectedInvalidCount: number;
  expectedInvalidRejectionRate: number;
  evidenceVerificationAccuracy: number;
  scoringCorrectnessRate: number;
  answerKeyIsolationPassed: boolean;
  knownHeuristicLimitations: string[];
  cases: BenchmarkCaseResult[];
}

/**
 * Executes a reproducible synthetic evaluation suite across independent expected labels
 * covering valid/invalid MCQs, SEQ rubrics, OSCE checklists, fabricated evidence,
 * answer leakage warnings, impossible blueprints, scoring precision, and learner isolation.
 *
 * Clearly labeled as synthetic software evaluation only — NOT clinical or psychometric validation.
 */
export function runSyntheticAssessmentQualityBenchmark(): SyntheticAssessmentQualityBenchmarkReport {
  const docRes = ingestTextDocument({
    rawText:
      '# Acute Cholecystitis Evaluation\nMurphy sign presents with focal right upper quadrant tenderness and inspiratory arrest during palpation. Ultrasound evaluates gallbladder wall thickening.',
    specialty: 'Surgery',
    ingestedAt: '2026-12-06T06:00:00.000Z',
  });
  const doc = docRes.document!;
  const chunk = docRes.chunks[0];
  const validExcerpt =
    'Murphy sign presents with focal right upper quadrant tenderness and inspiratory arrest during palpation.';
  const validStart = doc.normalizedText.indexOf(validExcerpt);
  const validRef = {
    documentId: doc.id,
    documentHash: doc.contentHash,
    chunkId: chunk.id,
    pageNumber: 1,
    pageStart: 1,
    pageEnd: 1,
    span: {
      startOffset: validStart,
      endOffset: validStart + validExcerpt.length,
      coordinateSystem: 'utf16-document-normalized' as const,
    },
    excerpt: validExcerpt,
  };

  const validMcq: AssessmentItem = {
    id: 'bench-mcq-valid-1',
    schemaVersion: ASSESSMENT_SCHEMA_VERSION,
    itemType: 'mcq',
    specialty: 'Surgery',
    topicId: 'topic-cholecystitis',
    conceptIds: [],
    learningObjective: 'Recognize Murphy sign examination finding.',
    objectiveIds: ['obj-murphy'],
    intendedDifficulty: 'foundational',
    cognitiveLevel: 'understand',
    maxMarks: 1,
    estimatedMinutes: 2,
    evidenceReferences: [validRef],
    sourceReferences: [],
    contentOrigin: 'synthetic',
    evidenceVerificationStatus: 'verified-excerpt',
    reviewStatus: 'review-required',
    medicallyReviewed: false,
    clinicallyValidated: false,
    disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
    stem: 'During abdominal palpation, what clinical maneuver demonstrates focal right upper quadrant inspiratory arrest?',
    syntheticVignette:
      'Synthetic educational scenario: a 44-year-old presents with postprandial biliary pain.',
    options: [
      {id: 'opt-a', label: 'A', text: 'Eliciting Murphy sign in the right upper quadrant'},
      {id: 'opt-b', label: 'B', text: 'Palpating McBurney point in the right lower quadrant'},
      {id: 'opt-c', label: 'C', text: 'Percussing shifting dullness in the flank'},
      {id: 'opt-d', label: 'D', text: 'Testing Rovsing sign via left lower quadrant compression'},
    ],
    correctOptionId: 'opt-a',
    correctExplanation: 'Murphy sign reflects tenderness below the right costal margin on inspiration.',
    distractorExplanations: {
      'opt-b': 'McBurney point localizes appendiceal irritation.',
      'opt-c': 'Shifting dullness evaluates ascites.',
      'opt-d': 'Rovsing sign is used in suspected appendicitis.',
    },
  };

  const validSeq: SEQItem = {
    id: 'bench-seq-valid-1',
    schemaVersion: ASSESSMENT_SCHEMA_VERSION,
    itemType: 'seq',
    specialty: 'Surgery',
    topicId: 'topic-cholecystitis',
    conceptIds: [],
    learningObjective: 'Outline ultrasound indicators of cholecystitis.',
    objectiveIds: ['obj-us'],
    intendedDifficulty: 'intermediate',
    cognitiveLevel: 'apply',
    maxMarks: 4,
    estimatedMinutes: 5,
    evidenceReferences: [validRef],
    sourceReferences: [],
    contentOrigin: 'synthetic',
    evidenceVerificationStatus: 'verified-excerpt',
    reviewStatus: 'review-required',
    medicallyReviewed: false,
    clinicallyValidated: false,
    disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
    prompt: 'Describe two bedside or imaging findings in suspected acute biliary inflammation.',
    subquestions: [],
    expectedAnswerOutline: '1. Murphy sign inspiratory arrest. 2. Gallbladder wall thickening.',
    markingRubric: {
      id: 'bench-seq-rubric-1',
      totalMaxPoints: 4,
      criteria: [
        {
          id: 'crit-1',
          description: 'Describes Murphy sign.',
          maxPoints: 2,
          partialCreditAllowed: true,
          requiredConcepts: ['Murphy sign'],
          evidenceReferences: [validRef],
        },
        {
          id: 'crit-2',
          description: 'Identifies ultrasound gallbladder wall assessment.',
          maxPoints: 2,
          partialCreditAllowed: true,
          requiredConcepts: ['Gallbladder wall thickening'],
          evidenceReferences: [],
        },
      ],
    },
    requiredConcepts: ['Murphy sign', 'Gallbladder wall thickening'],
  };

  const validOsce: OSCEStation = {
    id: 'bench-osce-valid-1',
    schemaVersion: ASSESSMENT_SCHEMA_VERSION,
    itemType: 'osce',
    stationType: 'physical-examination',
    specialty: 'Surgery',
    topicId: 'topic-cholecystitis',
    conceptIds: [],
    learningObjective: 'Demonstrate focused RUQ exam sequence.',
    objectiveIds: ['obj-osce'],
    intendedDifficulty: 'intermediate',
    cognitiveLevel: 'apply',
    maxMarks: 4,
    estimatedMinutes: 8,
    durationMinutes: 8,
    evidenceReferences: [validRef],
    sourceReferences: [],
    contentOrigin: 'synthetic',
    evidenceVerificationStatus: 'verified-excerpt',
    reviewStatus: 'review-required',
    medicallyReviewed: false,
    clinicallyValidated: false,
    disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
    title: 'Focused RUQ Examination Station',
    candidateInstructions: 'Examine the abdominal quadrant safely.',
    syntheticScenario: 'Synthetic educational simulation case with no real patient data.',
    examinerInstructions: 'Observe hand placement and patient comfort checks.',
    checklist: [
      {
        id: 'chk-1',
        description: 'Explains maneuver and checks comfort before palpation.',
        maxMarks: 2,
        partialCreditMarks: 1,
        required: true,
        evidenceReferences: [],
      },
      {
        id: 'chk-2',
        description: 'Correctly assesses inspiratory arrest at the right subcostal margin.',
        maxMarks: 2,
        partialCreditMarks: 1,
        required: true,
        evidenceReferences: [validRef],
      },
    ],
    markingRubric: {
      id: 'bench-osce-rubric',
      totalMaxPoints: 4,
      criteria: [
        {
          id: 'crit-chk-1',
          description: 'Consent & comfort',
          maxPoints: 2,
          partialCreditAllowed: true,
          requiredConcepts: [],
          evidenceReferences: [],
        },
        {
          id: 'crit-chk-2',
          description: 'Subcostal palpation',
          maxPoints: 2,
          partialCreditAllowed: true,
          requiredConcepts: [],
          evidenceReferences: [validRef],
        },
      ],
    },
    globalRatingCriteria: [
      {
        id: 'gr-1',
        label: 'Organization',
        description: 'Logical flow',
        scaleMin: 0,
        scaleMax: 4,
        weightMarks: 0,
      },
    ],
    criticalActionIds: ['chk-2'],
  };

  const cases: BenchmarkCaseResult[] = [];
  const ctx = {documents: [doc], chunks: [chunk]};

  // Valid checks (expected valid + evidence verified)
  const vMcq = validateAssessmentItem(validMcq, ctx);
  cases.push({
    id: 'case-valid-mcq',
    category: 'valid-mcq',
    expectedOutcome: 'valid',
    actualOutcomeMatched: vMcq.valid && vMcq.evidenceVerified,
    details: `valid=${vMcq.valid}, evidenceVerified=${vMcq.evidenceVerified}`,
  });

  const vSeq = validateAssessmentItem(validSeq, ctx);
  cases.push({
    id: 'case-valid-seq',
    category: 'valid-seq',
    expectedOutcome: 'valid',
    actualOutcomeMatched: vSeq.valid && vSeq.evidenceVerified,
    details: `valid=${vSeq.valid}, evidenceVerified=${vSeq.evidenceVerified}`,
  });

  const vOsce = validateAssessmentItem(validOsce, ctx);
  cases.push({
    id: 'case-valid-osce',
    category: 'valid-osce',
    expectedOutcome: 'valid',
    actualOutcomeMatched: vOsce.valid && vOsce.evidenceVerified,
    details: `valid=${vOsce.valid}, evidenceVerified=${vOsce.evidenceVerified}`,
  });

  // Invalid cases (independent labels expecting rejection)
  const dupDistractors = {
    ...validMcq,
    id: 'bench-bad-dup',
    options: [
      ...validMcq.options.slice(0, 3),
      {id: 'opt-d', label: 'D', text: 'Eliciting Murphy sign in the right upper quadrant!'},
    ],
  };
  const rDup = validateAssessmentItem(dupDistractors, ctx);
  cases.push({
    id: 'case-duplicate-distractors',
    category: 'duplicate-distractors',
    expectedOutcome: 'invalid',
    actualOutcomeMatched:
      !rDup.valid &&
      rDup.findings.some(
        (f) => f.code === 'DUPLICATE_OPTION_TEXT' || f.code === 'SCHEMA_VALIDATION_ERROR',
      ),
    details: `codes=${rDup.findings.map((f) => f.code).join(',')}`,
  });

  const badKey = {...validMcq, id: 'bench-bad-key', correctOptionId: 'opt-missing'};
  const rKey = validateAssessmentItem(badKey, ctx);
  cases.push({
    id: 'case-invalid-answer-key',
    category: 'invalid-answer-key',
    expectedOutcome: 'invalid',
    actualOutcomeMatched: !rKey.valid,
    details: `valid=${rKey.valid}`,
  });

  const unsupportedExp = {
    ...validMcq,
    id: 'bench-unsupported',
    evidenceReferences: [],
  };
  const rUnsup = validateAssessmentItem(unsupportedExp, ctx);
  cases.push({
    id: 'case-unsupported-explanation',
    category: 'unsupported-explanation',
    expectedOutcome: 'invalid',
    actualOutcomeMatched: !rUnsup.valid && !rUnsup.evidenceVerified,
    details: `codes=${rUnsup.findings.map((f) => f.code).join(',')}`,
  });

  const fabricatedEv = {
    ...validMcq,
    id: 'bench-fab-ev',
    evidenceReferences: [{...validRef, excerpt: 'Fabricated quote never appearing in document.'}],
  };
  const rFab = validateAssessmentItem(fabricatedEv, ctx);
  cases.push({
    id: 'case-fabricated-evidence',
    category: 'fabricated-evidence',
    expectedOutcome: 'invalid',
    actualOutcomeMatched:
      !rFab.valid && !rFab.evidenceVerified && rFab.findings.some((f) => f.code === 'EXCERPT_MISMATCH'),
    details: `codes=${rFab.findings.map((f) => f.code).join(',')}`,
  });

  const malformedRubric = {
    ...validSeq,
    id: 'bench-bad-rubric',
    markingRubric: {...validSeq.markingRubric, totalMaxPoints: 10},
  };
  const rRubric = validateAssessmentItem(malformedRubric, ctx);
  cases.push({
    id: 'case-malformed-seq-rubric',
    category: 'malformed-seq-rubric',
    expectedOutcome: 'invalid',
    actualOutcomeMatched: !rRubric.valid,
    details: `valid=${rRubric.valid}`,
  });

  const mismatchedSubq = {
    ...validSeq,
    id: 'bench-bad-subq',
    subquestions: [{id: 's1', label: 'a', prompt: 'Part a', maxMarks: 99}],
  };
  const rSubq = validateAssessmentItem(mismatchedSubq, ctx);
  cases.push({
    id: 'case-inconsistent-subquestion-marks',
    category: 'inconsistent-marks',
    expectedOutcome: 'invalid',
    actualOutcomeMatched: !rSubq.valid,
    details: `valid=${rSubq.valid}`,
  });

  let osceInvalidRejected = false;
  try {
    scoreOsceStation(validOsce, {
      itemId: validOsce.id,
      itemType: 'osce',
      evaluatorId: 'eval-1',
      checklistOutcomes: [
        {checklistItemId: 'chk-1', outcome: 'performed-adequately', awardedPoints: 99},
        {checklistItemId: 'chk-2', outcome: 'performed-adequately'},
      ],
      globalRatings: [],
    });
  } catch {
    osceInvalidRejected = true;
  }
  cases.push({
    id: 'case-invalid-osce-score',
    category: 'invalid-osce-checklist-score',
    expectedOutcome: 'invalid',
    actualOutcomeMatched: osceInvalidRejected,
    details: `rejectedOutOfBounds=${osceInvalidRejected}`,
  });

  const impossibleBp = assembleAssessmentFromBlueprint([validMcq, validSeq], {
    id: 'bp-impossible',
    title: 'Impossible Blueprint',
    specialtyQuotas: {Cardiology: 2},
    topicQuotas: {},
    questionTypeQuotas: {},
    difficultyQuotas: {},
    cognitiveLevelQuotas: {},
    totalItems: 2,
    requiredObjectiveIds: [],
    roundingPolicy: 'exact-only',
  });
  cases.push({
    id: 'case-impossible-blueprint',
    category: 'impossible-blueprint',
    expectedOutcome: 'invalid',
    actualOutcomeMatched: !impossibleBp.satisfied && impossibleBp.unmetConstraints.length > 0,
    details: `satisfied=${impossibleBp.satisfied}, unmet=${impossibleBp.unmetConstraints[0] ?? ''}`,
  });

  // Heuristic answer-key leakage check (expected warning, NOT structural invalid)
  const leakyMcq = {
    ...validMcq,
    id: 'bench-leak-warn',
    options: [
      {id: 'opt-a', label: 'A', text: 'Murphy sign'},
      {id: 'opt-b', label: 'B', text: 'McBurney point'},
      {id: 'opt-c', label: 'C', text: 'Rovsing sign'},
      {id: 'opt-d', label: 'D', text: 'All of the above are always true'},
    ],
  };
  const rLeak = validateAssessmentItem(leakyMcq, ctx);
  cases.push({
    id: 'case-answer-leak-warning',
    category: 'answer-key-leakage-heuristic',
    expectedOutcome: 'warning-detected',
    actualOutcomeMatched:
      rLeak.heuristicWarningCount > 0 &&
      rLeak.findings.some((f) => f.code === 'HEURISTIC_ALL_OR_NONE_OPTION'),
    details: `warnings=${rLeak.heuristicWarningCount}`,
  });

  // Scoring correctness & answer-key isolation checks
  const attempt = createAssessmentAttempt({
    id: 'bench-attempt-1',
    title: 'Benchmark Scoring Check',
    items: [validMcq, validSeq],
    now: () => new Date('2026-12-06T06:00:00.000Z'),
  });
  const learnerView = JSON.stringify(toLearnerVisibleItem(validMcq));
  const isolationClean =
    !learnerView.includes('correctOptionId') &&
    !learnerView.includes('correctExplanation') &&
    !learnerView.includes('distractorExplanations');
  cases.push({
    id: 'case-answer-key-isolation',
    category: 'answer-key-isolation',
    expectedOutcome: 'isolation-clean',
    actualOutcomeMatched: isolationClean,
    details: `serializedLearnerSafe=${isolationClean}`,
  });

  const recorded = recordAssessmentResponse(attempt, {
    id: 'resp-1',
    itemType: 'mcq',
    itemId: validMcq.id,
    selectedOptionId: 'opt-a',
  });
  const submitted = submitAssessmentAttempt(
    recorded,
    undefined,
    () => new Date('2026-12-06T06:01:00.000Z'),
  );
  // 1/1 MCQ graded, 1 SEQ pending manual grading => marksAwarded=1, finalScorePercent=null, gradedItemsPercent=100
  const scoreMatch =
    submitted.score?.marksAwarded === 1 &&
    submitted.score?.pendingManualGradingCount === 1 &&
    submitted.score?.finalScorePercent === null &&
    submitted.score?.gradedItemsPercent === 100;
  cases.push({
    id: 'case-scoring-correctness',
    category: 'scoring-against-independent-expected',
    expectedOutcome: 'score-match',
    actualOutcomeMatched: scoreMatch,
    details: `marksAwarded=${submitted.score?.marksAwarded}, pending=${submitted.score?.pendingManualGradingCount}, final=${String(submitted.score?.finalScorePercent)}`,
  });

  // Cancel test cleanup
  const attemptToCancel = createAssessmentAttempt({
    id: 'bench-attempt-cancel',
    title: 'Cancel',
    items: [validMcq],
  });
  const cancelledAttempt = cancelAssessmentAttempt(attemptToCancel);

  // -------------------------------------------------------------------------
  // Sprint 3 Closeout Expanded Cases (15-31)
  // -------------------------------------------------------------------------

  // 15. Examiner-token disclosure check (learner snapshot carries zero examiner credentials/instructions)
  const inProgressBenchAttempt = startAssessmentAttempt(
    createAssessmentAttempt({
      id: 'bench-attempt-in-progress',
      title: 'In-Progress Benchmark Attempt',
      items: [validMcq, validSeq],
      now: () => new Date('2026-12-06T06:00:00.000Z'),
    }),
    () => new Date('2026-12-06T06:00:00.000Z'),
  );
  const learnerSnap15 = toLearnerAttemptSnapshot(inProgressBenchAttempt, {mode: 'administered'});
  const snapStr15 = JSON.stringify(learnerSnap15);
  const noExaminerDisclosure =
    !snapStr15.includes('examinerAccessToken') &&
    !snapStr15.includes('examinerInstructions') &&
    !snapStr15.includes('ASSESSMENT_EXAMINER_TOKEN');
  cases.push({
    id: 'case-examiner-token-disclosure',
    category: 'examiner-token-disclosure',
    expectedOutcome: 'isolation-clean',
    actualOutcomeMatched: noExaminerDisclosure,
    details: `noExaminerDisclosure=${noExaminerDisclosure}`,
  });

  // 16. Learner privilege escalation check (learner role cannot read pre-submission results or examiner notes)
  let learnerPreSubmitBlocked = false;
  try {
    projectAttemptResults(inProgressBenchAttempt, {role: 'learner'});
  } catch {
    learnerPreSubmitBlocked = true;
  }
  const evaluatedSeq16 = evaluateAssessmentAttempt(submitted, [
    {
      itemId: validSeq.id,
      itemType: 'seq',
      evaluatorId: 'bench-examiner',
      criterionScores: [
        {criterionId: 'crit-1', awardedPoints: 2},
        {criterionId: 'crit-2', awardedPoints: 2},
      ],
      overallNote: 'INTERNAL_EXAMINER_ONLY_NOTE',
      learnerFeedbackNote: 'Good structured answer.',
    },
  ]);
  const learnerProj16 = projectAttemptResults(evaluatedSeq16, {role: 'learner'});
  const learnerNoEscalation =
    learnerPreSubmitBlocked &&
    !JSON.stringify(learnerProj16).includes('INTERNAL_EXAMINER_ONLY_NOTE') &&
    learnerProj16.policy.examinerNotesVisible === false;
  cases.push({
    id: 'case-learner-privilege-escalation',
    category: 'learner-privilege-escalation',
    expectedOutcome: 'isolation-clean',
    actualOutcomeMatched: learnerNoEscalation,
    details: `preSubmitBlocked=${learnerPreSubmitBlocked}, examinerNotesVisible=${learnerProj16.policy.examinerNotesVisible}`,
  });

  // 17. End-to-end pre-submission answer leakage check
  const e2eNoPreSubmitLeak =
    !snapStr15.includes('correctOptionId') &&
    !snapStr15.includes('correctExplanation') &&
    !snapStr15.includes('expectedAnswerOutline') &&
    !snapStr15.includes('markingRubric');
  cases.push({
    id: 'case-e2e-presubmit-answer-leakage',
    category: 'presubmit-answer-leakage',
    expectedOutcome: 'isolation-clean',
    actualOutcomeMatched: e2eNoPreSubmitLeak,
    details: `e2eNoPreSubmitLeak=${e2eNoPreSubmitLeak}`,
  });

  // 18. Hidden OSCE checklist leakage check in administered mode
  const adminOsceSnap = toLearnerVisibleItem(validOsce, {mode: 'administered'});
  const osceHiddenClean =
    !('checklistPreview' in adminOsceSnap) &&
    !JSON.stringify(adminOsceSnap).includes('examinerInstructions') &&
    !JSON.stringify(adminOsceSnap).includes('criticalActionIds');
  cases.push({
    id: 'case-hidden-osce-checklist-leakage',
    category: 'hidden-osce-checklist-leakage',
    expectedOutcome: 'isolation-clean',
    actualOutcomeMatched: osceHiddenClean,
    details: `osceHiddenClean=${osceHiddenClean}`,
  });

  // 19. Result release policy (withheld explanations, excerpts, and hidden rubric breakdowns)
  const withheldAttempt = submitAssessmentAttempt(
    startAssessmentAttempt(
      createAssessmentAttempt({
        id: 'bench-withheld-policy',
        title: 'Withheld Policy',
        items: [validMcq, validSeq],
        releaseExplanationsOnSubmit: false,
        releaseCorrectnessOnSubmit: false,
      }),
    ),
    [{id: 'r-w-1', itemType: 'mcq', itemId: validMcq.id, selectedOptionId: 'opt-a'}],
  );
  const withheldProj = projectAttemptResults(withheldAttempt, {role: 'learner'});
  const policyRespected =
    withheldProj.explanationsReleased === false &&
    withheldProj.releasedExplanations.length === 0 &&
    withheldProj.policy.correctnessReleased === false &&
    withheldProj.score.itemScores[0]!.isCorrect === null &&
    withheldProj.feedback.factualResults.itemFeedback[0]!.evidenceExcerpts.length === 0;
  cases.push({
    id: 'case-result-release-policy',
    category: 'result-release-policy',
    expectedOutcome: 'isolation-clean',
    actualOutcomeMatched: policyRespected,
    details: `explanationsReleased=${withheldProj.explanationsReleased}, correctnessReleased=${withheldProj.policy.correctnessReleased}`,
  });

  // 20. Contradictory OSCE checklist scores rejected
  let contradictoryOsceRejected = false;
  try {
    scoreOsceStation(validOsce, {
      itemId: validOsce.id,
      itemType: 'osce',
      evaluatorId: 'bench-examiner',
      checklistOutcomes: [
        {checklistItemId: 'chk-1', outcome: 'not-performed', awardedPoints: 2},
        {checklistItemId: 'chk-2', outcome: 'performed-adequately'},
      ],
      globalRatings: [{criterionId: 'gr-1', rating: 4}],
    });
  } catch {
    contradictoryOsceRejected = true;
  }
  cases.push({
    id: 'case-contradictory-osce-scores',
    category: 'contradictory-osce-scores',
    expectedOutcome: 'invalid',
    actualOutcomeMatched: contradictoryOsceRejected,
    details: `contradictoryOsceRejected=${contradictoryOsceRejected}`,
  });

  // 21. Missing OSCE global ratings rejected
  let missingGlobalRejected = false;
  try {
    scoreOsceStation(validOsce, {
      itemId: validOsce.id,
      itemType: 'osce',
      evaluatorId: 'bench-examiner',
      checklistOutcomes: [
        {checklistItemId: 'chk-1', outcome: 'performed-adequately'},
        {checklistItemId: 'chk-2', outcome: 'performed-adequately'},
      ],
      globalRatings: [],
    });
  } catch {
    missingGlobalRejected = true;
  }
  cases.push({
    id: 'case-missing-global-ratings',
    category: 'missing-global-ratings',
    expectedOutcome: 'invalid',
    actualOutcomeMatched: missingGlobalRejected,
    details: `missingGlobalRejected=${missingGlobalRejected}`,
  });

  // 22. Duplicate manual evaluations within one request rejected
  let dupEvalRejected = false;
  try {
    evaluateAssessmentAttempt(submitted, [
      {
        itemId: validSeq.id,
        itemType: 'seq',
        evaluatorId: 'ex-1',
        criterionScores: [
          {criterionId: 'crit-1', awardedPoints: 2},
          {criterionId: 'crit-2', awardedPoints: 2},
        ],
      },
      {
        itemId: validSeq.id,
        itemType: 'seq',
        evaluatorId: 'ex-1',
        criterionScores: [
          {criterionId: 'crit-1', awardedPoints: 1},
          {criterionId: 'crit-2', awardedPoints: 1},
        ],
      },
    ]);
  } catch {
    dupEvalRejected = true;
  }
  cases.push({
    id: 'case-duplicate-manual-evaluations',
    category: 'duplicate-manual-evaluations',
    expectedOutcome: 'invalid',
    actualOutcomeMatched: dupEvalRejected,
    details: `dupEvalRejected=${dupEvalRejected}`,
  });

  // 23. Finalized score mutation without revision rejected; with explicit revision accepted
  let silentOverwriteRejected = false;
  try {
    evaluateAssessmentAttempt(evaluatedSeq16, [
      {
        itemId: validSeq.id,
        itemType: 'seq',
        evaluatorId: 'ex-2',
        criterionScores: [
          {criterionId: 'crit-1', awardedPoints: 1},
          {criterionId: 'crit-2', awardedPoints: 1},
        ],
      },
    ]);
  } catch {
    silentOverwriteRejected = true;
  }
  const revised23 = evaluateAssessmentAttempt(evaluatedSeq16, [
    {
      itemId: validSeq.id,
      itemType: 'seq',
      evaluatorId: 'ex-2',
      criterionScores: [
        {criterionId: 'crit-1', awardedPoints: 1},
        {criterionId: 'crit-2', awardedPoints: 2},
      ],
      revision: {reason: 'Second-reviewer calibration adjustment'},
    },
  ]);
  const finalizedRevisionSafe =
    silentOverwriteRejected && revised23.evaluationRevisions.length === 1;
  cases.push({
    id: 'case-finalized-score-mutation',
    category: 'finalized-score-mutation',
    expectedOutcome: 'invalid',
    actualOutcomeMatched: finalizedRevisionSafe,
    details: `silentOverwriteRejected=${silentOverwriteRejected}, revisions=${revised23.evaluationRevisions.length}`,
  });

  // 24 & 25. Cancelled and unsubmitted attempt exclusion in analytics
  const analyticsExcl = computeAssessmentPerformanceSummary([
    evaluatedSeq16,
    cancelledAttempt,
    inProgressBenchAttempt,
  ]);
  const cancelledExcluded =
    analyticsExcl.attemptCount === 1 && analyticsExcl.excludedAttemptCount === 2;
  cases.push({
    id: 'case-cancelled-attempt-exclusion',
    category: 'cancelled-attempt-exclusion',
    expectedOutcome: 'score-match',
    actualOutcomeMatched: cancelledExcluded,
    details: `eligible=${analyticsExcl.attemptCount}, excluded=${analyticsExcl.excludedAttemptCount}`,
  });
  cases.push({
    id: 'case-unsubmitted-attempt-exclusion',
    category: 'unsubmitted-attempt-exclusion',
    expectedOutcome: 'score-match',
    actualOutcomeMatched: cancelledExcluded,
    details: `eligible=${analyticsExcl.attemptCount}, excluded=${analyticsExcl.excludedAttemptCount}`,
  });

  // 26 & 27. Rubric criterion collision namespacing + OSCE global rating denominators
  const seqTwo: SEQItem = {
    ...validSeq,
    id: 'bench-seq-second',
    markingRubric: {
      ...validSeq.markingRubric,
      id: 'bench-seq-rubric-2',
    },
  };
  const weightedOsce: OSCEStation = {
    ...validOsce,
    id: 'bench-osce-weighted',
    maxMarks: 6,
    markingRubric: {
      ...validOsce.markingRubric,
      totalMaxPoints: 6,
      criteria: [
        ...validOsce.markingRubric.criteria,
        {
          id: 'crit-gr-1',
          description: 'Weighted global organization',
          maxPoints: 2,
          partialCreditAllowed: true,
          requiredConcepts: [],
          evidenceReferences: [],
        },
      ],
    },
    globalRatingCriteria: [
      {
        ...validOsce.globalRatingCriteria[0]!,
        weightMarks: 2,
      },
    ],
  };
  const osceAndSeqAttempt = evaluateAssessmentAttempt(
    submitAssessmentAttempt(
      startAssessmentAttempt(
        createAssessmentAttempt({
          id: 'bench-collision-osce',
          title: 'Collision + OSCE Denominator',
          items: [validSeq, seqTwo, weightedOsce],
        }),
      ),
      [],
    ),
    [
      {
        itemId: validSeq.id,
        itemType: 'seq',
        evaluatorId: 'ex-1',
        criterionScores: [
          {criterionId: 'crit-1', awardedPoints: 2},
          {criterionId: 'crit-2', awardedPoints: 2},
        ],
      },
      {
        itemId: seqTwo.id,
        itemType: 'seq',
        evaluatorId: 'ex-1',
        criterionScores: [
          {criterionId: 'crit-1', awardedPoints: 1},
          {criterionId: 'crit-2', awardedPoints: 1},
        ],
      },
      {
        itemId: weightedOsce.id,
        itemType: 'osce',
        evaluatorId: 'ex-1',
        checklistOutcomes: [
          {checklistItemId: 'chk-1', outcome: 'performed-adequately'},
          {checklistItemId: 'chk-2', outcome: 'performed-adequately'},
        ],
        globalRatings: [{criterionId: 'gr-1', rating: 4}],
      },
    ],
  );
  const colSummary = computeAssessmentPerformanceSummary([osceAndSeqAttempt]);
  const crit1Entries = colSummary.rubricCriterionPerformance.filter(
    (r) => r.criterionId === 'crit-1',
  );
  const gr1Entry = colSummary.rubricCriterionPerformance.find(
    (r) => r.itemId === weightedOsce.id && r.criterionId === 'gr-1',
  );
  const noCriterionCollision =
    crit1Entries.length === 2 &&
    crit1Entries.some((r) => r.itemId === validSeq.id) &&
    crit1Entries.some((r) => r.itemId === seqTwo.id);
  const osceGlobalDenomValid =
    gr1Entry !== undefined &&
    gr1Entry.marksAvailable === weightedOsce.globalRatingCriteria[0]!.weightMarks;
  cases.push({
    id: 'case-rubric-criterion-collision',
    category: 'rubric-criterion-collision',
    expectedOutcome: 'score-match',
    actualOutcomeMatched: noCriterionCollision,
    details: `distinctCrit1Namespaces=${crit1Entries.length}`,
  });
  cases.push({
    id: 'case-osce-global-rating-denominators',
    category: 'osce-global-rating-denominators',
    expectedOutcome: 'score-match',
    actualOutcomeMatched: osceGlobalDenomValid,
    details: `gr1MarksAvailable=${gr1Entry?.marksAvailable ?? 0}`,
  });

  // 28. Question-bank mutation safety
  const bank28 = new InMemoryQuestionBank({id: 'bench-bank', initialItems: [validMcq]});
  const fetched28 = bank28.getItem(validMcq.id)!;
  (fetched28 as {specialty: string}).specialty = 'MUTATED_EXTERNAL';
  const refetched28 = bank28.getItem(validMcq.id)!;
  const bankMutationSafe = refetched28.specialty === validMcq.specialty;
  cases.push({
    id: 'case-question-bank-mutation',
    category: 'question-bank-mutation',
    expectedOutcome: 'isolation-clean',
    actualOutcomeMatched: bankMutationSafe,
    details: `storedSpecialtyPreserved=${bankMutationSafe}`,
  });

  // 29. Same-concept distractors rejected in offline MCQ generation
  const sameConceptKo = buildDeterministicKnowledgeObject({document: doc, chunks: docRes.chunks});
  const sharedConceptId = sameConceptKo.concepts[0]!.id;
  const forcedSameConceptKo = {
    ...sameConceptKo,
    claims: [
      {...sameConceptKo.claims[0]!, id: 'sc-1', conceptId: sharedConceptId},
      {...sameConceptKo.claims[0]!, id: 'sc-2', conceptId: sharedConceptId, claimText: 'Second claim on same concept.'},
      {...sameConceptKo.claims[0]!, id: 'sc-3', conceptId: sharedConceptId, claimText: 'Third claim on same concept.'},
    ],
    provenance: {
      ...sameConceptKo.provenance,
      evidenceCoverage: {
        ...sameConceptKo.provenance.evidenceCoverage,
        totalClaims: 3,
        verifiedExcerptClaims: 3,
      },
    },
  };
  const sameConceptGen = generateAssessmentItemsOffline({
    itemType: 'mcq',
    documents: [doc],
    chunks: docRes.chunks,
    knowledgeObjects: [forcedSameConceptKo],
    specialty: 'Surgery',
    topicId: 'topic-biliary',
  });
  const sameConceptRejected =
    sameConceptGen.status === 'insufficient_source_material' &&
    sameConceptGen.code === 'INSUFFICIENT_SOURCE_CONCEPTS';
  cases.push({
    id: 'case-same-concept-distractors',
    category: 'same-concept-distractors',
    expectedOutcome: 'invalid',
    actualOutcomeMatched: sameConceptRejected,
    details: `status=${sameConceptGen.status}, code=${sameConceptGen.code}`,
  });

  // 30. Conflicting duplicate blueprint item IDs rejected
  const dupBpRes = assembleAssessmentFromBlueprint(
    [validMcq, {...validMcq, specialty: 'Cardiology'}],
    {
      id: 'bp-dup-id',
      title: 'Duplicate ID Blueprint',
      specialtyQuotas: {},
      topicQuotas: {},
      questionTypeQuotas: {},
      difficultyQuotas: {},
      cognitiveLevelQuotas: {},
      totalItems: 1,
      requiredObjectiveIds: [],
      roundingPolicy: 'exact-only',
    },
  );
  const dupBpRejected = dupBpRes.status === 'invalid-input' && !dupBpRes.satisfied;
  cases.push({
    id: 'case-conflicting-duplicate-blueprint-ids',
    category: 'conflicting-duplicate-blueprint-ids',
    expectedOutcome: 'invalid',
    actualOutcomeMatched: dupBpRejected,
    details: `status=${dupBpRes.status}`,
  });

  // 31. Blueprint search-budget exhaustion explicitly reported
  const budgetPool: AssessmentItem[] = Array.from({length: 12}, (_, i) => ({
    ...validMcq,
    id: `bench-budget-${i}`,
    maxMarks: 2,
  }));
  const budgetRes = assembleAssessmentFromBlueprint(
    budgetPool,
    {
      id: 'bp-budget-exhaust',
      title: 'Budget Exhaustion Test',
      specialtyQuotas: {},
      topicQuotas: {},
      questionTypeQuotas: {},
      difficultyQuotas: {},
      cognitiveLevelQuotas: {},
      totalItems: 5,
      totalMarks: 99,
      requiredObjectiveIds: [],
      roundingPolicy: 'exact-only',
    },
    {seed: 'budget-seed', maxSearchSteps: 5},
  );
  const budgetReported =
    budgetRes.status === 'search-budget-exhausted' && budgetRes.searchBudgetExhausted === true;
  cases.push({
    id: 'case-blueprint-search-budget-exhaustion',
    category: 'blueprint-search-budget-exhaustion',
    expectedOutcome: 'invalid',
    actualOutcomeMatched: budgetReported,
    details: `status=${budgetRes.status}, exhausted=${budgetRes.searchBudgetExhausted}`,
  });

  // 32. Contradictory result release policy rejected (explanations=true with correctness=false)
  let contradictoryReleaseRejected = false;
  try {
    createAssessmentAttempt({
      id: 'bench-contradictory-release',
      title: 'Contradictory Policy',
      items: [validMcq],
      releaseCorrectnessOnSubmit: false,
      releaseExplanationsOnSubmit: true,
    });
  } catch {
    contradictoryReleaseRejected = true;
  }
  cases.push({
    id: 'case-contradictory-release-policy',
    category: 'contradictory-release-policy',
    expectedOutcome: 'invalid',
    actualOutcomeMatched: contradictoryReleaseRejected,
    details: `contradictoryReleaseRejected=${contradictoryReleaseRejected}`,
  });

  // 33. Single-item withheld correctness redacts aggregate marks by default (no indirect inference)
  const singleWithheldAttempt = submitAssessmentAttempt(
    startAssessmentAttempt(
      createAssessmentAttempt({
        id: 'bench-single-withheld',
        title: 'Single Item Withheld',
        items: [validMcq],
        releaseCorrectnessOnSubmit: false,
        releaseExplanationsOnSubmit: false,
        releaseAggregateScoreWhenCorrectnessWithheld: false,
      }),
    ),
    [{id: 'r-sw-1', itemType: 'mcq', itemId: validMcq.id, selectedOptionId: validMcq.correctOptionId}],
  );
  const singleWithheldProj = projectAttemptResults(singleWithheldAttempt, {role: 'learner'});
  const singleAggregateRedacted =
    singleWithheldProj.policy.correctnessReleased === false &&
    singleWithheldProj.policy.aggregateScoreReleased === false &&
    singleWithheldProj.score.marksAwarded === null &&
    singleWithheldProj.score.autoGradedCorrectCount === null &&
    singleWithheldProj.score.gradedItemsPercent === null &&
    singleWithheldProj.score.finalScorePercent === null &&
    singleWithheldProj.feedback.factualResults.marksAwarded === null &&
    singleWithheldProj.feedback.factualResults.specialtySummaries.every(
      (s) => s.marksAwarded === null,
    );
  cases.push({
    id: 'case-aggregate-score-withheld-single-item',
    category: 'result-disclosure-consistency',
    expectedOutcome: 'isolation-clean',
    actualOutcomeMatched: singleAggregateRedacted,
    details: `aggregateScoreReleased=${singleWithheldProj.policy.aggregateScoreReleased}, marksAwarded=${singleWithheldProj.score.marksAwarded}`,
  });

  // 34. Mixed-item aggregate score opt-in explicitly discloses indirect inference risk
  const mixedOptInAttempt = submitAssessmentAttempt(
    startAssessmentAttempt(
      createAssessmentAttempt({
        id: 'bench-mixed-aggregate-optin',
        title: 'Mixed Aggregate Opt-In',
        items: [validMcq, validSeq],
        releaseCorrectnessOnSubmit: false,
        releaseExplanationsOnSubmit: false,
        releaseAggregateScoreWhenCorrectnessWithheld: true,
      }),
    ),
    [
      {id: 'r-mo-1', itemType: 'mcq', itemId: validMcq.id, selectedOptionId: validMcq.correctOptionId},
      {
        id: 'r-mo-2',
        itemType: 'seq',
        itemId: validSeq.id,
        responseText: 'Wall thickening',
        subquestionResponses: {},
      },
    ],
  );
  const mixedOptInProj = projectAttemptResults(mixedOptInAttempt, {role: 'learner'});
  const mixedInferenceDisclosed =
    mixedOptInProj.policy.correctnessReleased === false &&
    mixedOptInProj.policy.aggregateScoreReleased === true &&
    typeof mixedOptInProj.policy.indirectInferenceRiskNote === 'string' &&
    mixedOptInProj.score.marksAwarded === 1 &&
    mixedOptInProj.score.itemScores[0]!.marksAwarded === null &&
    mixedOptInProj.score.itemScores[0]!.isCorrect === null;
  cases.push({
    id: 'case-aggregate-score-inference-disclosure',
    category: 'result-disclosure-consistency',
    expectedOutcome: 'isolation-clean',
    actualOutcomeMatched: mixedInferenceDisclosed,
    details: `aggregateScoreReleased=${mixedOptInProj.policy.aggregateScoreReleased}, riskNotePresent=${Boolean(mixedOptInProj.policy.indirectInferenceRiskNote)}`,
  });

  // 35. OSCE global-rating override denied without authoritative rubric or server policy
  const strictOsceAttempt = submitAssessmentAttempt(
    startAssessmentAttempt(
      createAssessmentAttempt({
        id: 'bench-osce-override-denied',
        title: 'OSCE Override Denied',
        items: [weightedOsce],
        allowOsceGlobalRatingOverride: false,
      }),
    ),
    [],
  );
  let unauthOverrideRejected = false;
  try {
    evaluateAssessmentAttempt(strictOsceAttempt, [
      {
        itemId: weightedOsce.id,
        itemType: 'osce',
        evaluatorId: 'ex-1',
        checklistOutcomes: [
          {checklistItemId: 'chk-1', outcome: 'performed-adequately'},
          {checklistItemId: 'chk-2', outcome: 'performed-adequately'},
        ],
        globalRatings: [
          {
            criterionId: 'gr-1',
            rating: 2,
            awardedMarks: 2,
            overrideReason: 'Attempted unauthorized self-override.',
          },
        ],
      },
    ]);
  } catch {
    unauthOverrideRejected = true;
  }
  cases.push({
    id: 'case-osce-override-rubric-policy-required',
    category: 'osce-override-policy',
    expectedOutcome: 'invalid',
    actualOutcomeMatched: unauthOverrideRejected,
    details: `unauthOverrideRejected=${unauthOverrideRejected}`,
  });

  // 36. Authorized OSCE global-rating override records server-timestamped audit metadata
  const permittedOsceAttempt = submitAssessmentAttempt(
    startAssessmentAttempt(
      createAssessmentAttempt({
        id: 'bench-osce-override-permitted',
        title: 'OSCE Override Permitted',
        items: [weightedOsce],
        allowOsceGlobalRatingOverride: true,
      }),
    ),
    [],
  );
  const fixedServerTime = new Date('2026-12-06T10:30:00.000Z');
  const auditedOsceAttempt = evaluateAssessmentAttempt(
    permittedOsceAttempt,
    [
      {
        itemId: weightedOsce.id,
        itemType: 'osce',
        evaluatorId: 'ex-faculty',
        checklistOutcomes: [
          {checklistItemId: 'chk-1', outcome: 'performed-adequately'},
          {checklistItemId: 'chk-2', outcome: 'performed-adequately'},
        ],
        globalRatings: [
          {
            criterionId: 'gr-1',
            rating: 2,
            awardedMarks: 2,
            overrideReason: 'Calibration board approved credit for exceptional safety check.',
          },
        ],
      },
    ],
    () => fixedServerTime,
  );
  const overrideAudited =
    auditedOsceAttempt.scoreOverrides.length === 1 &&
    auditedOsceAttempt.scoreOverrides[0]!.recordedAt === fixedServerTime.toISOString() &&
    auditedOsceAttempt.scoreOverrides[0]!.formulaMarks === 1 &&
    auditedOsceAttempt.scoreOverrides[0]!.overriddenMarks === 2;
  cases.push({
    id: 'case-osce-override-audit-timestamp',
    category: 'osce-override-policy',
    expectedOutcome: 'score-match',
    actualOutcomeMatched: overrideAudited,
    details: `overrideCount=${auditedOsceAttempt.scoreOverrides.length}, recordedAt=${auditedOsceAttempt.scoreOverrides[0]?.recordedAt ?? 'none'}`,
  });

  const validCases = cases.filter((c) => c.expectedOutcome === 'valid');
  const invalidCases = cases.filter((c) => c.expectedOutcome === 'invalid');
  const evidenceCases = [vMcq, vSeq, vOsce, rUnsup, rFab];
  const expectedEvPass = [true, true, true, false, false];
  const evMatches = evidenceCases.filter((res, i) => res.evidenceVerified === expectedEvPass[i]).length;

  return {
    evaluationScope: 'synthetic-software-evaluation-not-clinical-validation',
    evaluatedCaseCount: cases.length,
    expectedValidCount: validCases.length,
    expectedValidAcceptanceRate: roundToPrecision(
      validCases.filter((c) => c.actualOutcomeMatched).length / validCases.length,
      4,
    ),
    expectedInvalidCount: invalidCases.length,
    expectedInvalidRejectionRate: roundToPrecision(
      invalidCases.filter((c) => c.actualOutcomeMatched).length / invalidCases.length,
      4,
    ),
    evidenceVerificationAccuracy: roundToPrecision(evMatches / evidenceCases.length, 4),
    scoringCorrectnessRate: scoreMatch ? 1 : 0,
    answerKeyIsolationPassed: isolationClean,
    knownHeuristicLimitations: [
      'Heuristic quality warnings detect surface cues ("all of the above", option length disparity, stem token repetition) only; they cannot detect subtle medical falsehoods.',
      'Automated validation never establishes single-best-answer clinical consensus or psychometric item discrimination.',
      'Formative SEQ keyword overlap checks exact substring presence only and never substitutes for human rubric grading.',
    ],
    cases,
  };
}
