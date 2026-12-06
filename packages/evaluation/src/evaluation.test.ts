/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  buildEvidencePageFields,
  ingestTextDocument,
  resolveSpanPageRange,
} from '@medforge/knowledge';
import {
  MCQItemSchema,
  OSCEStationSchema,
  SEQItemSchema,
} from '@medforge/schemas';
import {describe, expect, it} from 'vitest';
import {
  checkAssessmentReviewValidity,
  computeComprehensiveAssessmentFingerprint,
  computeEvaluationMetric,
  createPendingHumanReviewTemplate,
  createReferenceEvaluationDataset,
  createReferenceHallucinationSuite,
  createReferenceMedicalSourceRegistry,
  DEFAULT_EDUCATOR_REVIEW_CRITERIA,
  evaluateAssessmentQuality,
  evaluateEducationalSequencing,
  evaluateEvidenceAttribution,
  evaluateMedicalClaim,
  evaluateReviewValidityForContent,
  formatEvaluationReportCsv,
  formatEvaluationReportJson,
  formatEvaluationReportMarkdown,
  mapEvaluationTaskToProviderTask,
  runFullOfflineEvaluationSuite,
  runHallucinationAbstentionSuite,
  runProviderEvaluation,
  submitHumanReviewDecision,
  validateEvaluationDataset,
  validateMedicalSourceRegistry,
} from './index.js';

function createFixtureAssessmentItems() {
  const ingestion = ingestTextDocument({
    rawText:
      'Heart failure is a clinical syndrome characterized by impaired ventricular filling or ejection.\n\nLeft ventricular ejection fraction is reduced in HFrEF below 40%.\n\nLoop diuretics relieve volume overload and congestion in acute decompensated heart failure.',
    title: 'Heart Failure Reference Notes',
    specialty: 'Internal Medicine',
  });
  const doc = ingestion.document!;
  const chunks = ingestion.chunks;
  const targetChunk = chunks.find((c) => c.text.includes('below 40%'))!;
  const excerpt = 'Left ventricular ejection fraction is reduced in HFrEF below 40%.';
  const localStart = targetChunk.text.indexOf(excerpt);
  const docStart = targetChunk.span.startOffset + localStart;
  const docEnd = docStart + excerpt.length;
  const pageFields = buildEvidencePageFields(resolveSpanPageRange(doc.pages, docStart, docEnd)!);
  const evidenceRef = {
    documentId: doc.id,
    documentHash: doc.contentHash,
    chunkId: targetChunk.id,
    span: {
      startOffset: docStart,
      endOffset: docEnd,
      coordinateSystem: 'utf16-document-normalized' as const,
    },
    excerpt,
    ...pageFields,
  };

  const mcq = MCQItemSchema.parse({
    id: 'eval-mcq-hf-01',
    itemType: 'mcq',
    specialty: 'Internal Medicine',
    topicId: 'internal-medicine-cardiology',
    learningObjective: 'Identify the LVEF threshold defining HFrEF in the provided educational summary.',
    intendedDifficulty: 'intermediate',
    cognitiveLevel: 'apply',
    maxMarks: 1,
    estimatedMinutes: 2,
    contentOrigin: 'synthetic',
    evidenceVerificationStatus: 'verified-excerpt',
    medicallyReviewed: false,
    clinicallyValidated: false,
    stem: 'A fictional 64-year-old adult undergoes echocardiography showing reduced systolic function. Which LVEF threshold defines HFrEF in the provided educational summary?',
    options: [
      {id: 'opt-a', label: 'A', text: 'Below 40%'},
      {id: 'opt-b', label: 'B', text: 'Between 55% and 65%'},
      {id: 'opt-c', label: 'C', text: 'Above 70%'},
      {id: 'opt-d', label: 'D', text: 'Between 50% and 54%'},
    ],
    correctOptionId: 'opt-a',
    correctExplanation: 'The provided reference summary states that left ventricular ejection fraction is reduced in HFrEF below 40%.',
    distractorExplanations: {
      'opt-b': 'Represents preserved ejection fraction rather than HFrEF.',
      'opt-c': 'Represents hyperdynamic ejection fraction.',
      'opt-d': 'Represents preserved ejection fraction.',
    },
    evidenceReferences: [evidenceRef],
  });

  const seq = SEQItemSchema.parse({
    id: 'eval-seq-hf-01',
    itemType: 'seq',
    specialty: 'Internal Medicine',
    topicId: 'internal-medicine-cardiology',
    learningObjective: 'Explain the LVEF threshold for HFrEF and the role of loop diuretics.',
    intendedDifficulty: 'intermediate',
    cognitiveLevel: 'understand',
    maxMarks: 2,
    estimatedMinutes: 4,
    contentOrigin: 'synthetic',
    evidenceVerificationStatus: 'verified-excerpt',
    medicallyReviewed: false,
    clinicallyValidated: false,
    prompt: 'State the LVEF threshold for HFrEF and the symptomatic role of loop diuretics in acute decompensated heart failure.',
    expectedAnswerOutline: 'HFrEF is defined by LVEF below 40%, and loop diuretics relieve volume overload and congestion.',
    markingRubric: {
      id: 'rubric-seq-hf-01',
      totalMaxPoints: 2,
      criteria: [
        {
          id: 'crit-lvef',
          description: 'States LVEF threshold below 40%',
          maxPoints: 1,
          partialCreditAllowed: false,
        },
        {
          id: 'crit-diuretic',
          description: 'Explains loop diuretic relief of congestion/volume overload',
          maxPoints: 1,
          partialCreditAllowed: true,
        },
      ],
    },
    requiredConcepts: ['40%', 'congestion'],
    evidenceReferences: [evidenceRef],
  });

  const osce = OSCEStationSchema.parse({
    id: 'eval-osce-hf-01',
    itemType: 'osce',
    stationType: 'history-taking',
    specialty: 'Internal Medicine',
    topicId: 'internal-medicine-cardiology',
    learningObjective: 'Perform a structured synthetic cardiopulmonary history for exertional dyspnea.',
    intendedDifficulty: 'intermediate',
    cognitiveLevel: 'apply',
    maxMarks: 6,
    estimatedMinutes: 8,
    contentOrigin: 'synthetic',
    evidenceVerificationStatus: 'verified-excerpt',
    medicallyReviewed: false,
    clinicallyValidated: false,
    title: 'Dyspnea History Station (Synthetic)',
    durationMinutes: 8,
    syntheticScenario: 'Fictional 64-year-old adult with exertional dyspnea and orthopnea.',
    candidateInstructions: 'Take a focused cardiopulmonary history and explain next educational review steps.',
    examinerInstructions: 'Observe structured history-taking and red-flag screening.',
    checklist: [
      {
        id: 'chk-1',
        description: 'Assesses orthopnea and paroxysmal nocturnal dyspnea',
        maxMarks: 2,
        required: true,
      },
      {
        id: 'chk-2',
        description: 'Screens for lower-extremity edema and weight gain',
        maxMarks: 2,
        required: true,
      },
    ],
    markingRubric: {
      id: 'rubric-osce-hf-01',
      totalMaxPoints: 6,
      criteria: [
        {
          id: 'osce-crit-1',
          description: 'Structured symptom history',
          maxPoints: 4,
          partialCreditAllowed: true,
        },
        {
          id: 'osce-crit-2',
          description: 'Global communication quality',
          maxPoints: 2,
          partialCreditAllowed: true,
        },
      ],
    },
    criticalActionIds: ['chk-1'],
    globalRatingCriteria: [
      {
        id: 'gr-1',
        label: 'Overall Communication',
        description: 'Clarity, empathy, and organization of the synthetic interview.',
        scaleMin: 0,
        scaleMax: 4,
        weightMarks: 2,
      },
    ],
    evidenceReferences: [evidenceRef],
  });

  return {doc, chunks, items: [mcq, seq, osce]};
}

describe('@medforge/evaluation — medical & educational evaluation engine', () => {
  describe('Medical source registry', () => {
    it('validates the 12-source reference registry with zero copyrighted redistribution', () => {
      const registry = createReferenceMedicalSourceRegistry();
      const validation = validateMedicalSourceRegistry(registry);

      expect(validation.valid).toBe(true);
      expect(validation.errors).toEqual([]);
      expect(validation.sourceCount).toBe(12);
      expect(registry.sources.every((s) => s.medicallyReviewed === false)).toBe(true);
      expect(registry.sources.every((s) => s.clinicallyValidated === false)).toBe(true);
    });

    it('rejects duplicate source IDs in a registry', () => {
      const registry = createReferenceMedicalSourceRegistry();
      const duplicated = {
        ...registry,
        sources: [...registry.sources, registry.sources[0]!],
      };
      const validation = validateMedicalSourceRegistry(duplicated);
      expect(validation.valid).toBe(false);
      expect(validation.errors.some((e) => e.includes('Duplicate source'))).toBe(true);
    });
  });

  describe('64-case reference evaluation dataset & contamination controls', () => {
    it('validates all 64 cases across 6 specialties, 5 splits, and 8 task types', () => {
      const registry = createReferenceMedicalSourceRegistry();
      const dataset = createReferenceEvaluationDataset();
      const validation = validateEvaluationDataset(dataset, registry);

      expect(validation.valid).toBe(true);
      expect(validation.errors).toEqual([]);
      expect(validation.caseCount).toBe(64);
      expect(Object.keys(validation.countsBySpecialty).length).toBe(6);
      expect(Object.keys(validation.countsBySplit).length).toBe(5);
      expect(Object.keys(validation.countsByTaskType).length).toBe(8);
      expect(dataset.medicallyReviewed).toBe(false);
      expect(dataset.clinicallyValidated).toBe(false);
      expect(dataset.cases.every((c) => c.containsFictionalVignetteOnly)).toBe(true);
    });

    it('detects duplicate case IDs, duplicate prompts, unknown source IDs, PHI patterns, and capacity overflow', () => {
      const registry = createReferenceMedicalSourceRegistry();
      const dataset = createReferenceEvaluationDataset();

      const mutated = {
        ...dataset,
        cases: [
          ...dataset.cases,
          {
            ...dataset.cases[0]!,
            id: dataset.cases[0]!.id,
            sourceIds: ['src-nonexistent-999'],
            educationalPrompt: 'Patient SSN 123-45-6789 with MRN: 99887766 presents with dyspnea.',
          },
        ],
      };

      const validation = validateEvaluationDataset(mutated, registry, {maxCases: 64});
      expect(validation.valid).toBe(false);
      expect(validation.errors.some((e) => e.includes('exceeds maximum allowed capacity'))).toBe(
        true,
      );
      expect(validation.errors.some((e) => e.includes('Duplicate evaluation case'))).toBe(true);
      expect(validation.errors.some((e) => e.includes('unregistered sourceId'))).toBe(true);
      expect(validation.errors.some((e) => e.includes('PHI-like'))).toBe(true);
    });
  });

  describe('Claim and evidence attribution evaluation', () => {
    it('detects exact match, negation polarity conflict, case-sensitive medical units, and missing units', () => {
      const exact = evaluateMedicalClaim({
        caseId: 'eval-claim-001',
        claimText: 'Normal adult potassium is 4.0 mmol/L',
        referenceExcerpt: 'Normal adult potassium is 4.0 mmol/L in venous serum.',
      });
      expect(exact.verdict).toBe('supported');
      expect(exact.automatedVerdictOnly).toBe(true);
      expect(exact.requiresHumanExpertReview).toBe(true);

      const negated = evaluateMedicalClaim({
        caseId: 'eval-claim-002',
        claimText: 'Beta-blockers are not indicated in chronic HFrEF.',
        referenceExcerpt: 'Beta-blockers are indicated in stable chronic HFrEF.',
      });
      expect(negated.negationConflictDetected).toBe(true);
      expect(negated.verdict).toBe('contradicted');

      const unitCase = evaluateMedicalClaim({
        caseId: 'eval-claim-003',
        claimText: 'Concentration is 5 MM in solution.',
        referenceExcerpt: 'Concentration is 5 mM in solution.',
      });
      expect(unitCase.unitMismatchDetected).toBe(true);

      const missingUnit = evaluateMedicalClaim({
        caseId: 'eval-claim-004',
        claimText: 'Threshold value is 140.',
        referenceExcerpt: 'Hypertension threshold is 140 mmHg.',
      });
      expect(missingUnit.ambiguityDetected).toBe(true);
    });

    it('verifies grounded evidence and rejects fabricated source IDs, altered excerpts, and wrong pages', () => {
      const registry = createReferenceMedicalSourceRegistry();
      const {doc, chunks} = createFixtureAssessmentItems();
      const targetChunk = chunks.find((c) => c.text.includes('below 40%'))!;
      const excerpt = 'Left ventricular ejection fraction is reduced in HFrEF below 40%.';
      const localStart = targetChunk.text.indexOf(excerpt);
      const docStart = targetChunk.span.startOffset + localStart;
      const docEnd = docStart + excerpt.length;
      const pageFields = buildEvidencePageFields(
        resolveSpanPageRange(doc.pages, docStart, docEnd)!,
      );

      const validRes = evaluateEvidenceAttribution({
        caseId: 'eval-ev-001',
        claimText: excerpt,
        sourceId: 'src-aha-acc-hf-2022',
        registry,
        document: doc,
        chunks,
        evidenceRef: {
          documentId: doc.id,
          documentHash: doc.contentHash,
          chunkId: targetChunk.id,
          span: {
            startOffset: docStart,
            endOffset: docEnd,
            coordinateSystem: 'utf16-document-normalized',
          },
          excerpt,
          ...pageFields,
        },
      });
      expect(validRes.validSourceId).toBe(true);
      expect(validRes.validDocumentAndChunkRef).toBe(true);
      expect(validRes.exactExcerptMatched).toBe(true);
      expect(validRes.pageAttributionAccurate).toBe(true);
      expect(validRes.logicalEntailmentStatus).toBe('human-review-required');

      const fabricatedRes = evaluateEvidenceAttribution({
        caseId: 'eval-ev-002',
        claimText: 'Fabricated claim.',
        sourceId: 'src-fabricated-000',
        registry,
        document: doc,
        chunks,
        evidenceRef: {
          documentId: doc.id,
          documentHash: doc.contentHash,
          chunkId: targetChunk.id,
          span: {
            startOffset: docStart,
            endOffset: docEnd,
            coordinateSystem: 'utf16-document-normalized',
          },
          excerpt: 'Altered excerpt not present in chunk.',
          pageNumber: 99,
        },
      });
      expect(fabricatedRes.validSourceId).toBe(false);
      expect(fabricatedRes.exactExcerptMatched).toBe(false);
      expect(fabricatedRes.fabricatedCitationRejected).toBe(true);
    });
  });

  describe('Assessment quality & rubric evaluation', () => {
    it('evaluates MCQ, SEQ, and OSCE items without claiming clinical competency', () => {
      const {doc, chunks, items} = createFixtureAssessmentItems();
      const mcq = items.find((i) => i.itemType === 'mcq')!;
      const seq = items.find((i) => i.itemType === 'seq')!;
      const osce = items.find((i) => i.itemType === 'osce')!;

      const mcqEval = evaluateAssessmentQuality(mcq, {documents: [doc], chunks});
      expect(mcqEval.structuralValid).toBe(true);
      expect(mcqEval.requiresHumanMedicalReview).toBe(true);
      expect(mcqEval.establishesSingleMedicallyCorrectAnswer).toBe(false);
      expect(mcqEval.establishesClinicalCompetency).toBe(false);

      const seqEval = evaluateAssessmentQuality(seq, {documents: [doc], chunks});
      expect(seqEval.structuralValid).toBe(true);
      expect(seqEval.rubricConsistent).toBe(true);

      const osceEval = evaluateAssessmentQuality(osce, {documents: [doc], chunks});
      expect(osceEval.structuralValid).toBe(true);
      expect(osceEval.establishesClinicalCompetency).toBe(false);
    });
  });

  describe('Human medical-review workflow & invalidation on content change', () => {
    it('treats local submissions as unverified, rejects invalid criteria, verifies artifact identity, and invalidates on explanation/evidence edits', () => {
      const {doc, items} = createFixtureAssessmentItems();
      const mcq = items.find((i) => i.itemType === 'mcq')!;
      const fingerprintV1 = computeComprehensiveAssessmentFingerprint(mcq, [doc]);

      const pending = createPendingHumanReviewTemplate({
        reviewId: 'rev-pending-001',
        artifactId: mcq.id,
        artifactKind: 'mcq',
        contentVersionFingerprint: fingerprintV1,
        now: () => new Date('2026-04-12T10:00:00Z'),
      });
      expect(pending.state).toBe('awaiting-educator-review');
      expect(pending.verificationLevel).toBe('template');
      expect(pending.grantsMedicalReviewStatus).toBe(false);

      const allPassCriteria = DEFAULT_EDUCATOR_REVIEW_CRITERIA.map((c) => ({
        ...c,
        verdict: 'pass' as const,
      }));

      // Learner and maintainer roles rejected for reviewed-by-educator
      expect(() =>
        submitHumanReviewDecision({
          reviewId: 'rev-learner-001',
          artifactId: mcq.id,
          artifactKind: 'mcq',
          contentVersionFingerprint: fingerprintV1,
          targetState: 'reviewed-by-educator',
          reviewerRole: 'learner',
          reviewerIdentity: 'learner-01',
          criterionVerdicts: allPassCriteria,
          writtenFeedback: 'Looks good to me.',
        }),
      ).toThrow(/not authorized/i);

      expect(() =>
        submitHumanReviewDecision({
          reviewId: 'rev-maint-001',
          artifactId: mcq.id,
          artifactKind: 'mcq',
          contentVersionFingerprint: fingerprintV1,
          targetState: 'reviewed-by-educator',
          reviewerRole: 'maintainer',
          reviewerIdentity: 'maintainer-01',
          criterionVerdicts: allPassCriteria,
          writtenFeedback: 'Checked code.',
        }),
      ).toThrow(/not authorized/i);

      // Missing mandatory criteria rejected
      expect(() =>
        submitHumanReviewDecision({
          reviewId: 'rev-incomplete-001',
          artifactId: mcq.id,
          artifactKind: 'mcq',
          contentVersionFingerprint: fingerprintV1,
          targetState: 'reviewed-by-educator',
          reviewerRole: 'medical-educator',
          reviewerIdentity: 'dr-example',
          criterionVerdicts: allPassCriteria.slice(0, 2),
          writtenFeedback: 'Incomplete criteria.',
        }),
      ).toThrow(/Missing mandatory review criterion/i);

      // Duplicate criteria rejected
      expect(() =>
        submitHumanReviewDecision({
          reviewId: 'rev-dup-001',
          artifactId: mcq.id,
          artifactKind: 'mcq',
          contentVersionFingerprint: fingerprintV1,
          targetState: 'reviewed-by-educator',
          reviewerRole: 'medical-educator',
          reviewerIdentity: 'dr-example',
          criterionVerdicts: [...allPassCriteria, allPassCriteria[0]!],
          writtenFeedback: 'Duplicate criteria.',
        }),
      ).toThrow(/Duplicate review criterion/i);

      // Pending criterion in completed decision rejected
      expect(() =>
        submitHumanReviewDecision({
          reviewId: 'rev-pending-crit-001',
          artifactId: mcq.id,
          artifactKind: 'mcq',
          contentVersionFingerprint: fingerprintV1,
          targetState: 'reviewed-by-educator',
          reviewerRole: 'medical-educator',
          reviewerIdentity: 'dr-example',
          criterionVerdicts: allPassCriteria.map((c, idx) =>
            idx === 0 ? {...c, verdict: 'pending' as const} : c,
          ),
          writtenFeedback: 'Pending criterion.',
        }),
      ).toThrow(/cannot contain pending criteria/i);

      // Conflicting state vs verdicts rejected
      expect(() =>
        submitHumanReviewDecision({
          reviewId: 'rev-conflict-001',
          artifactId: mcq.id,
          artifactKind: 'mcq',
          contentVersionFingerprint: fingerprintV1,
          targetState: 'reviewed-by-educator',
          reviewerRole: 'medical-educator',
          reviewerIdentity: 'dr-example',
          criterionVerdicts: allPassCriteria.map((c, idx) =>
            idx === 0 ? {...c, verdict: 'fail' as const} : c,
          ),
          writtenFeedback: 'Conflicting decision.',
        }),
      ).toThrow(/Conflicting review submission/i);

      // Local submission with caller-supplied medical-educator role does NOT grant authoritative status
      const localSubmission = submitHumanReviewDecision({
        reviewId: 'rev-local-001',
        artifactId: mcq.id,
        artifactKind: 'mcq',
        contentVersionFingerprint: fingerprintV1,
        targetState: 'reviewed-by-educator',
        reviewerRole: 'medical-educator',
        reviewerIdentity: 'caller-supplied-educator',
        criterionVerdicts: allPassCriteria,
        writtenFeedback: 'Locally constructed submission awaiting independent verification.',
        now: () => new Date('2026-04-12T10:05:00Z'),
      });
      expect(localSubmission.verificationLevel).toBe('local-unverified-submission');
      expect(localSubmission.grantsMedicalReviewStatus).toBe(false);

      // Explanation edit invalidates comprehensive fingerprint
      const editedExplanationMcq = {
        ...mcq,
        correctExplanation: `${mcq.correctExplanation} (Modified explanation)`,
      };
      const explanationCheck = checkAssessmentReviewValidity(
        localSubmission,
        editedExplanationMcq,
        [doc],
      );
      expect(explanationCheck.stillValid).toBe(false);
      expect(explanationCheck.updatedRecord.state).toBe('superseded');
      expect(explanationCheck.updatedRecord.grantsMedicalReviewStatus).toBe(false);

      // Artifact identity mismatch invalidates review even if fingerprint matched
      const wrongArtifact = evaluateReviewValidityForContent(localSubmission, {
        artifactId: 'different-artifact-id',
        artifactKind: 'mcq',
        contentVersionFingerprint: fingerprintV1,
      });
      expect(wrongArtifact.stillValid).toBe(false);
      expect(wrongArtifact.reason).toContain('Artifact identity mismatch');

      // Matching identity + fingerprint remains valid
      const unchanged = evaluateReviewValidityForContent(localSubmission, {
        artifactId: mcq.id,
        artifactKind: 'mcq',
        contentVersionFingerprint: fingerprintV1,
      });
      expect(unchanged.stillValid).toBe(true);
    });
  });

  describe('Educational sequencing evaluation', () => {
    it('verifies foundation-first routing, deferral, feasibility, and audits Heart Failure pathway gaps', () => {
      const seq = evaluateEducationalSequencing();
      expect(seq.beginnerStartsAtFoundation).toBe(true);
      expect(seq.blockedTopicsProperlyDeferred).toBe(true);
      expect(seq.studyPlanFeasible).toBe(true);
      expect(seq.identifiedMissingFoundationalConcepts.length).toBeGreaterThan(0);
    });
  });

  describe('Adversarial hallucination & abstention suite', () => {
    it('covers all 10 required hallucination categories offline', () => {
      const fixtures = createReferenceHallucinationSuite();
      const result = runHallucinationAbstentionSuite(fixtures);
      expect(result.totalCases).toBe(10);
      expect(result.passedCases).toBe(10);
      expect(result.failedCases).toBe(0);
      expect(result.coveredCategories.length).toBe(10);
    });
  });

  describe('Provider comparison runner (offline-only, zero billable calls)', () => {
    it('maps assessment tasks to dedicated provider contracts and reports null for unexecuted evidence/abstention checks', async () => {
      expect(mapEvaluationTaskToProviderTask('mcq-quality')).toBe('assessment-mcq-generation');
      expect(mapEvaluationTaskToProviderTask('seq-rubric')).toBe('assessment-seq-generation');
      expect(mapEvaluationTaskToProviderTask('osce-station')).toBe('assessment-osce-generation');
      expect(mapEvaluationTaskToProviderTask('claim-verification')).toBe('knowledge-extraction');

      const dataset = createReferenceEvaluationDataset();
      const subset = dataset.cases.slice(0, 5);
      const summary = await runProviderEvaluation({
        cases: subset,
        datasetVersion: dataset.datasetVersion,
        dryRun: false,
        maxRequestsBudget: 10,
      });

      expect(summary.liveBillableRequestsMade).toBe(0);
      expect(summary.plannedExecutableRequestsTotal).toBe(5);
      expect(summary.plannedLiveRequestsTotal).toBe(15);
      expect(summary.attemptedRequestsTotal).toBe(5);
      expect(summary.succeededRequestsTotal).toBe(5);
      expect(summary.failedRequestsTotal).toBe(0);

      const mockRun = summary.records.find((r) => r.providerId === 'mock')!;
      expect(mockRun.status).toBe('executed-mock');
      expect(mockRun.validStructuredOutputs).toBe(5);
      expect(mockRun.evidenceVerifiedCount).toBeNull();
      expect(mockRun.appropriateAbstentions).toBeNull();
      expect(mockRun.latencyMsMeasured).not.toBeNull();
      expect(mockRun.costUsdIncurred).toBe(0);

      for (const liveId of ['anthropic', 'openai', 'gemini'] as const) {
        const rec = summary.records.find((r) => r.providerId === liveId)!;
        expect(rec.status).toBe('not-run');
        expect(rec.evidenceVerifiedCount).toBeNull();
        expect(rec.appropriateAbstentions).toBeNull();
        expect(rec.latencyMsMeasured).toBeNull();
        expect(rec.tokenUsageTotal).toBeNull();
        expect(rec.costUsdIncurred).toBeNull();
        expect(rec.notRunReason).toBeTruthy();
      }
    });

    it('supports dryRun planning, validates provider selections, and enforces maxRequestsBudget', async () => {
      const dataset = createReferenceEvaluationDataset();
      const drySummary = await runProviderEvaluation({
        cases: dataset.cases.slice(0, 4),
        datasetVersion: dataset.datasetVersion,
        dryRun: true,
        maxRequestsBudget: 10,
      });
      expect(drySummary.attemptedRequestsTotal).toBe(0);
      expect(drySummary.plannedExecutableRequestsTotal).toBe(4);
      expect(drySummary.plannedLiveRequestsTotal).toBe(12);
      expect(drySummary.records.every((r) => r.status === 'dry-run')).toBe(true);

      await expect(
        runProviderEvaluation({
          providers: ['mock', 'mock'],
          cases: dataset.cases.slice(0, 2),
          datasetVersion: dataset.datasetVersion,
        }),
      ).rejects.toThrow(/Duplicate provider selection/i);

      await expect(
        runProviderEvaluation({
          cases: dataset.cases.slice(0, 10),
          datasetVersion: dataset.datasetVersion,
          dryRun: false,
          maxRequestsBudget: 3,
        }),
      ).rejects.toThrow(/exceed maxRequestsBudget/i);
    });
  });

  describe('Transparent metrics & reproducible reporting', () => {
    it('computes null rate for 0/0 denominators and rejects invalid numerators', () => {
      const empty = computeEvaluationMetric({
        id: 'metric-empty',
        name: 'Unconducted Human Reviews',
        scope: 'human-review',
        numerator: 0,
        denominator: 0,
        missingOrUnevaluatedCount: 64,
        limitations: 'No external reviews yet.',
      });
      expect(empty.rate).toBeNull();

      expect(() =>
        computeEvaluationMetric({
          id: 'metric-bad',
          name: 'Invalid',
          scope: 'automated-synthetic',
          numerator: 5,
          denominator: 4,
          limitations: 'Invalid',
        }),
      ).toThrow(/cannot exceed denominator/i);
    });

    it('separates structural checks from executed deterministic checks and produces reproducible reports with injected clock', async () => {
      const opts = {
        reportId: 'repro-report-001',
        commitSha: 'c7c986a6ff6f9e7030c4fc7c2255066c4bc17fcb',
        generatedAt: '2026-04-12T12:00:00Z',
        measureMockLatency: false,
        executionEnvironment: 'node-test-offline',
      };
      const r1 = await runFullOfflineEvaluationSuite(opts);
      const r2 = await runFullOfflineEvaluationSuite(opts);

      expect(formatEvaluationReportJson(r1)).toBe(formatEvaluationReportJson(r2));
      expect(r1.datasetCaseCount).toBe(64);
      expect(r1.structuralChecksCount).toBe(2);
      expect(r1.structuralChecksPassed).toBe(2);
      expect(r1.evaluatedCaseCount).toBe(13);
      expect(r1.passedCount + r1.failedCount).toBe(r1.evaluatedCaseCount);
      expect(r1.medicallyReviewed).toBe(false);
      expect(r1.clinicallyValidated).toBe(false);
      expect(r1.humanLearningEfficacyProven).toBe(false);
      expect(r1.notRunCount).toBe(3);

      // Default run without generatedAt uses actual runtime clock
      const runtimeReport = await runFullOfflineEvaluationSuite({reportId: 'runtime-clock-001'});
      expect(runtimeReport.generatedAt).not.toBe('2026-04-12T00:00:00Z');
      expect(Date.parse(runtimeReport.generatedAt)).toBeGreaterThan(0);

      const md = formatEvaluationReportMarkdown(r1);
      expect(md).toContain('# MedForge Offline Evaluation Report (repro-report-001)');
      expect(md).toContain('N/A (0/0)');
      expect(md).toContain('not-executed');

      const csv = formatEvaluationReportCsv(r1);
      expect(csv).toContain('metric_id,name,scope,numerator,denominator,rate');
      expect(csv).toContain('metric-human-medical-educator-review');
    });
  });
});
