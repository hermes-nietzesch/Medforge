/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {execFileSync} from 'node:child_process';
import path from 'node:path';
import {describe, expect, it} from 'vitest';

const repoRoot = path.resolve(import.meta.dirname, '../../..');
const tsxCli = path.join(repoRoot, 'node_modules/tsx/dist/cli.mjs');

function runExample(
  relativeScriptPath: string,
  envOverrides: Record<string, string> = {},
): Record<string, unknown> {
  const stdout = execFileSync(process.execPath, [tsxCli, path.join(repoRoot, relativeScriptPath)], {
    cwd: repoRoot,
    encoding: 'utf8',
    env: {...process.env, ...envOverrides},
  });
  return JSON.parse(stdout) as Record<string, unknown>;
}

describe('Executable developer examples', () => {
  it('runs examples/study-time-calculator.ts and outputs deterministic available blocks', () => {
    const output = runExample('examples/study-time-calculator.ts');

    expect(output.example).toBe('study-time-calculator');
    expect(output.educationalUseOnly).toBe(true);
    expect(output.normalizedTopicCount).toBe(2);
    expect(output.totalCommittedMinutes).toBe(480);
    expect(output.totalAvailableMinutes).toBe(510);
    expect(output.availableSlots).toEqual([
      {startTime: '05:00', endTime: '08:00', durationMinutes: 180},
      {startTime: '15:00', endTime: '15:30', durationMinutes: 30},
      {startTime: '16:30', endTime: '21:30', durationMinutes: 300},
    ]);
  });

  it('runs examples/assessment-scorer.ts and validates + scores synthetic responses', () => {
    const output = runExample('examples/assessment-scorer.ts');

    expect(output.example).toBe('assessment-scorer');
    expect(output.educationalUseOnly).toBe(true);
    expect(output.clinicallyValidated).toBe(false);
    expect(output.totalQuestions).toBe(2);
    expect(output.correctCount).toBe(1);
    expect(output.incorrectCount).toBe(1);
    expect(output.scorePercent).toBe(50);
  });

  it('runs offline provider examples without credentials or network access', () => {
    const mockOut = runExample('examples/provider-mock-execution.ts');
    expect(mockOut.example).toBe('provider-mock-execution');
    expect(mockOut.executionMode).toBe('mock');
    expect(mockOut.simulated).toBe(true);

    const regOut = runExample('examples/provider-registry-selection.ts');
    expect(regOut.example).toBe('provider-registry-selection');
    expect(regOut.defaultProviderId).toBe('mock');
    expect(String(regOut.missingExplicitLookupResult)).toMatch(/PROVIDER_NOT_FOUND/);

    const errOut = runExample('examples/provider-errors-and-cancellation.ts');
    expect(errOut.example).toBe('provider-errors-and-cancellation');
    expect(errOut.cancelledError).toMatchObject({code: 'REQUEST_CANCELLED', category: 'cancelled'});
    expect(errOut.validationError).toMatchObject({
      code: 'INVALID_PROVIDER_REQUEST',
      category: 'validation',
    });
  });

  it('keeps examples/provider-live-server-execution.ts safely disabled without explicit opt-in', () => {
    const liveGuardOut = runExample('examples/provider-live-server-execution.ts', {
      ENABLE_LIVE_AI: 'false',
      AI_PROVIDER: 'mock',
    });
    expect(liveGuardOut.example).toBe('provider-live-server-execution');
    expect(liveGuardOut.executed).toBe(false);
  });

  it('runs all seven Sprint 2 deterministic & mock knowledge engine examples offline', () => {
    const mdOut = runExample('examples/knowledge-markdown-ingestion.ts');
    expect(mdOut.example).toBe('knowledge-markdown-ingestion');
    expect(mdOut.status).toBe('ok');
    expect(mdOut.clinicallyValidated).toBe(false);

    const pdfOut = runExample('examples/knowledge-pdf-ingestion.ts');
    expect(pdfOut.example).toBe('knowledge-pdf-ingestion');
    expect(pdfOut.status).toBe('ok');
    expect(pdfOut.pageCount).toBe(2);

    const normOut = runExample('examples/knowledge-normalize-and-chunk.ts');
    expect(normOut.example).toBe('knowledge-normalize-and-chunk');
    expect(normOut.allSpansSliceExact).toBe(true);

    const retOut = runExample('examples/knowledge-bm25-retrieval.ts');
    expect(retOut.example).toBe('knowledge-bm25-retrieval');
    expect(retOut.rankingMethod).toBe('bm25-lexical');
    expect(retOut.returnedCount).toBe(1);
    expect(retOut.syntheticBenchmark).toMatchObject({
      evaluationScope: 'synthetic-software-evaluation-not-clinical-validation',
      queryCount: 10,
      datasetSize: {documentCount: 8},
    });

    const valOut = runExample('examples/knowledge-object-validation.ts');
    expect(valOut.example).toBe('knowledge-object-validation');
    expect(valOut.valid).toBe(true);
    expect(valOut.evidenceVerified).toBe(true);
    expect(valOut.allClaimsEvidenceVerified).toBe(true);
    expect(valOut.medicallyValidated).toBe(false);

    const fabOut = runExample('examples/knowledge-fabricated-evidence-check.ts');
    expect(fabOut.example).toBe('knowledge-fabricated-evidence-check');
    expect(fabOut.valid).toBe(false);
    expect(fabOut.evidenceVerified).toBe(false);
    expect(fabOut.findingCodes).toEqual(
      expect.arrayContaining(['UNDECLARED_EVIDENCE_DOCUMENT', 'MISSING_DOCUMENT']),
    );

    const enrichOut = runExample('examples/knowledge-mock-enrichment.ts');
    expect(enrichOut.example).toBe('knowledge-mock-enrichment');
    expect(enrichOut.executionMode).toBe('mock');
    expect(enrichOut.simulated).toBe(true);
    expect(enrichOut.sourceExtracted).toBe(false);
    expect(enrichOut.allClaimsEvidenceVerified).toBe(true);
    expect(enrichOut.medicallyValidated).toBe(false);
  }, 20000);

  it('runs all ten Sprint 3 deterministic & mock assessment engine examples offline', () => {
    const mcqOut = runExample('examples/assessment-mcq-build-validate.ts');
    expect(mcqOut.example).toBe('assessment-mcq-build-validate');
    expect(mcqOut.valid).toBe(true);
    expect(mcqOut.evidenceVerified).toBe(true);
    expect(mcqOut.medicallyValidated).toBe(false);

    const seqOut = runExample('examples/assessment-seq-rubric-score.ts');
    expect(seqOut.example).toBe('assessment-seq-rubric-score');
    expect(seqOut.pendingStatus).toBe('pending-manual-grading');
    expect(seqOut.evaluatedStatus).toBe('manually-evaluated');
    expect(seqOut.marksAwarded).toBe(2);

    const osceOut = runExample('examples/assessment-osce-checklist-score.ts');
    expect(osceOut.example).toBe('assessment-osce-checklist-score');
    expect(osceOut.gradingStatus).toBe('manually-evaluated');
    expect(osceOut.criticalActionOmissions).toEqual(['chk-murphy']);
    expect(osceOut.clinicallyValidated).toBe(false);

    const bpOut = runExample('examples/assessment-blueprint-assembly.ts');
    expect(bpOut.example).toBe('assessment-blueprint-assembly');
    expect(bpOut.satisfied).toBe(true);
    expect(bpOut.impossibleSatisfied).toBe(false);

    const genOut = runExample('examples/assessment-offline-generation.ts');
    expect(genOut.example).toBe('assessment-offline-generation');
    expect(genOut.status).toBe('ok');
    expect(genOut.generatedCount).toBe(2);
    expect(genOut.medicallyReviewed).toBe(false);

    const fabOut = runExample('examples/assessment-fabricated-evidence-rejection.ts');
    expect(fabOut.example).toBe('assessment-fabricated-evidence-rejection');
    expect(fabOut.valid).toBe(false);
    expect(fabOut.evidenceVerified).toBe(false);

    const lifeOut = runExample('examples/assessment-attempt-lifecycle.ts');
    expect(lifeOut.example).toBe('assessment-attempt-lifecycle');
    expect(lifeOut.learnerSnapshotHasCorrectOptionId).toBe(false);
    expect(lifeOut.finalGradingStatus).toBe('complete');
    expect(lifeOut.explanationsReleased).toBe(true);

    const perfOut = runExample('examples/assessment-performance-summary.ts');
    expect(perfOut.example).toBe('assessment-performance-summary');
    expect(perfOut.attemptCount).toBe(1);
    expect(perfOut.medicallyReviewed).toBe(false);

    const benchOut = runExample('examples/assessment-quality-benchmark.ts');
    expect(benchOut.example).toBe('assessment-quality-benchmark');
    expect(benchOut.evaluationScope).toBe(
      'synthetic-software-evaluation-not-clinical-validation',
    );
    expect(benchOut.failedCases).toBe(0);
    expect(benchOut.expectedValidAcceptanceRate).toBe(1);
    expect(benchOut.expectedInvalidRejectionRate).toBe(1);
    expect(benchOut.evidenceVerificationAccuracy).toBe(1);
    expect(benchOut.scoringCorrectnessRate).toBe(1);
    expect(benchOut.answerKeyIsolationPassed).toBe(true);
    expect(benchOut.medicallyValidated).toBe(false);

    const mockAiOut = runExample('examples/assessment-mock-ai-proposal.ts');
    expect(mockAiOut.example).toBe('assessment-mock-ai-proposal');
    expect(mockAiOut.executionMode).toBe('mock');
    expect(mockAiOut.simulated).toBe(true);
    expect(mockAiOut.medicallyReviewed).toBe(false);
  }, 30000);

  it('runs all thirteen Sprint 4 deterministic offline adaptive learning examples', () => {
    const begOut = runExample('examples/adaptive-beginner-init.ts');
    expect(begOut.example).toBe('adaptive-beginner-init');
    expect(begOut.unassessedMasteryIsNull).toBe(true);
    expect(begOut.clinicallyValidated).toBe(false);

    const mcqOut = runExample('examples/adaptive-mcq-evidence.ts');
    expect(mcqOut.example).toBe('adaptive-mcq-evidence');
    expect((mcqOut.acceptedEvidenceIds as string[]).length).toBe(1);

    const manOut = runExample('examples/adaptive-manual-evaluation.ts');
    expect(manOut.example).toBe('adaptive-manual-evaluation');
    expect(manOut.pendingMasteryIsNull).toBe(true);
    expect(manOut.pendingCountAfterGrading).toBe(0);

    const revOut = runExample('examples/adaptive-score-revision.ts');
    expect(revOut.example).toBe('adaptive-score-revision');
    expect(revOut.activeObservationCount).toBe(1);
    expect((revOut.supersededEvidenceIds as string[]).length).toBe(1);

    const dupOut = runExample('examples/adaptive-duplicate-detection.ts');
    expect(dupOut.example).toBe('adaptive-duplicate-detection');
    expect((dupOut.secondSkippedDuplicates as string[]).length).toBe(1);

    const graphOut = runExample('examples/adaptive-learning-graph.ts');
    expect(graphOut.example).toBe('adaptive-learning-graph');
    expect(graphOut.valid).toBe(true);
    expect(graphOut.recommendedFirstNodeId).toBe('node-cardiac-anatomy');

    const gapsOut = runExample('examples/adaptive-knowledge-gaps.ts');
    expect(gapsOut.example).toBe('adaptive-knowledge-gaps');
    expect((gapsOut.gapCount as number) > 0).toBe(true);

    const srOut = runExample('examples/adaptive-spaced-repetition.ts');
    expect(srOut.example).toBe('adaptive-spaced-repetition');
    expect(srOut.intervalDays).toBe(6);

    const recOut = runExample('examples/adaptive-recommendations.ts');
    expect(recOut.example).toBe('adaptive-recommendations');
    expect((recOut.recommendationCount as number) > 0).toBe(true);

    const schedOut = runExample('examples/adaptive-study-schedule.ts');
    expect(schedOut.example).toBe('adaptive-study-schedule');
    expect((schedOut.scheduledStudyMinutes as number) <= (schedOut.availableStudyMinutes as number)).toBe(true);

    const reassOut = runExample('examples/adaptive-reassessment.ts');
    expect(reassOut.example).toBe('adaptive-reassessment');
    expect(reassOut.answerKeysExposed).toBe(false);

    const repOut = runExample('examples/adaptive-history-replay.ts');
    expect(repOut.example).toBe('adaptive-history-replay');
    expect(repOut.exactMatch).toBe(true);

    const benchOut = runExample('examples/adaptive-benchmark.ts');
    expect(benchOut.example).toBe('adaptive-benchmark');
    expect(benchOut.evaluatedCaseCount).toBe(33);
    expect(benchOut.passedCases).toBe(33);
    expect(benchOut.failedCases).toBe(0);
    expect(benchOut.humanLearningEfficacyProven).toBe(false);
  }, 45000);

  it('runs all ten Sprint 5 offline medical & educational evaluation examples', () => {
    const dsOut = runExample('examples/eval-load-validate-dataset.ts');
    expect(dsOut.example).toBe('eval-load-validate-dataset');
    expect(dsOut.valid).toBe(true);
    expect(dsOut.caseCount).toBe(64);
    expect(dsOut.medicallyReviewed).toBe(false);

    const regOut = runExample('examples/eval-source-registry-integrity.ts');
    expect(regOut.example).toBe('eval-source-registry-integrity');
    expect(regOut.valid).toBe(true);
    expect(regOut.sourceCount).toBe(12);

    const evOut = runExample('examples/eval-reject-fabricated-evidence.ts');
    expect(evOut.example).toBe('eval-reject-fabricated-evidence');
    expect(evOut.grounded).toMatchObject({validSourceId: true, exactExcerptMatched: true});
    expect(evOut.fabricated).toMatchObject({validSourceId: false, fabricatedCitationRejected: true});

    const asOut = runExample('examples/eval-assessment-structure.ts');
    expect(asOut.example).toBe('eval-assessment-structure');
    expect(asOut.structuralValid).toBe(true);
    expect(asOut.establishesClinicalCompetency).toBe(false);

    const seqOut = runExample('examples/eval-educational-sequencing.ts');
    expect(seqOut.example).toBe('eval-educational-sequencing');
    expect(seqOut.beginnerStartsAtFoundation).toBe(true);
    expect(seqOut.provesLearningEfficacy).toBe(false);

    const halOut = runExample('examples/eval-hallucination-fixtures.ts');
    expect(halOut.example).toBe('eval-hallucination-fixtures');
    expect(halOut.totalCases).toBe(10);
    expect(halOut.passedCases).toBe(10);

    const provOut = runExample('examples/eval-mock-provider-comparison.ts');
    expect(provOut.example).toBe('eval-mock-provider-comparison');
    expect(provOut.liveBillableRequestsMade).toBe(0);

    const repOut = runExample('examples/eval-generate-report.ts');
    expect(repOut.example).toBe('eval-generate-report');
    expect(repOut.failedCount).toBe(0);
    expect(repOut.medicallyReviewed).toBe(false);
    expect(repOut.humanLearningEfficacyProven).toBe(false);

    const pendOut = runExample('examples/eval-pending-human-review.ts');
    expect(pendOut.example).toBe('eval-pending-human-review');
    expect(pendOut.grantsMedicalReviewStatus).toBe(false);

    const invOut = runExample('examples/eval-invalidate-review-on-change.ts');
    expect(invOut.example).toBe('eval-invalidate-review-on-change');
    expect(invOut.stillValidAfterEdit).toBe(false);
    expect(invOut.updatedState).toBe('superseded');
  }, 45000);
});
