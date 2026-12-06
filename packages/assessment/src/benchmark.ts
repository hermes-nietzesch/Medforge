/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {ingestTextDocument} from '@medforge/knowledge';
import {
  ASSESSMENT_SCHEMA_VERSION,
  AssessmentItem,
  DEFAULT_EDUCATIONAL_DISCLAIMER,
  OSCEStation,
  SEQItem,
} from '@medforge/schemas';
import {
  cancelAssessmentAttempt,
  createAssessmentAttempt,
  recordAssessmentResponse,
  submitAssessmentAttempt,
  toLearnerVisibleItem,
} from './attempts.js';
import {assembleAssessmentFromBlueprint} from './blueprints.js';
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
    actualOutcomeMatched: !rDup.valid && rDup.findings.some((f) => f.code === 'DUPLICATE_OPTION_TEXT'),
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
  cancelAssessmentAttempt(attemptToCancel);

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
