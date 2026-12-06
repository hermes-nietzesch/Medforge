/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {randomBytes} from 'node:crypto';
import {ingestTextDocument} from '@medforge/knowledge';
import {MockAIProvider, ProviderError, ProviderRegistry} from '@medforge/providers';
import {AIOrchestrator, loadProviderConfig} from '@medforge/providers-server';
import {
  ASSESSMENT_SCHEMA_VERSION,
  DEFAULT_EDUCATIONAL_DISCLAIMER,
  MCQItemSchema,
  OSCEStationSchema,
} from '@medforge/schemas';
import {describe, expect, it} from 'vitest';
import {
  assertAssessmentServerRuntime,
  generateAssessmentWithOrchestrator,
  InMemoryAssessmentAttemptStore,
  InMemoryAssessmentDraftStore,
} from './index.js';

function createSampleSource(textOverride?: string) {
  const text =
    textOverride ??
    [
      'Heart failure is a clinical syndrome characterized by impaired ventricular filling or ejection.',
      'Loop diuretics such as furosemide relieve pulmonary congestion and peripheral edema by inhibiting Na-K-2Cl cotransport.',
      'ACE inhibitors reduce afterload and attenuate pathological neurohormonal remodeling in reduced ejection fraction.',
      'Beta-blockers including carvedilol and metoprolol succinate improve long-term survival in stabilized patients.',
      'Sodium-glucose cotransporter 2 inhibitors reduce heart failure hospitalizations regardless of diabetic status.',
    ].join('\n\n');

  const ingested = ingestTextDocument({
    title: 'Heart Failure Pharmacology Notes',
    specialty: 'cardiology',
    rawText: text,
    chunkOptions: {maxChunkChars: 130, overlapChars: 0},
    ingestedAt: '2026-12-06T06:00:00.000Z',
  });
  return {doc: ingested.document!, chunks: ingested.chunks};
}

function createFakeOrchestrator(mode: 'mock' | 'live', structuredPayload?: Record<string, unknown>) {
  const mockProvider = new MockAIProvider();
  const registry = new ProviderRegistry();

  if (mode === 'live') {
    const ephemeralCred = randomBytes(16).toString('hex');
    registry.register({
      identity: {
        id: 'openai',
        displayName: 'FakeLiveOpenAI',
        mode: 'live',
      },
      capabilities: {
        ...mockProvider.capabilities,
        supportedTasks: [
          'assessment-mcq-generation',
          'assessment-seq-generation',
          'assessment-osce-generation',
        ],
      },
      async execute(request) {
        return {
          requestId: request.requestId,
          providerId: 'openai',
          modelId: 'fake-live-model',
          executionMode: 'live',
          simulated: false,
          outputText: 'Live proposal',
          structuredContent: {
            summary: 'Live proposal summary',
            keyPoints: ['Point 1'],
            studyQuestions: ['Question 1'],
            cautions: ['Requires educational review.'],
          },
          structuredPayload,
          durationMs: 5,
          validationStatus: 'schema-valid',
          provenance: {
            schemaValid: true,
            aiGenerated: true,
            sourceGrounded: false,
            medicallyReviewed: false,
            clinicallyValidated: false,
          },
          sourceReferences: [],
          metadata: {
            educationalUseOnly: true,
            clinicallyValidated: false,
            contentOrigin: 'ai-generated',
            disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
          },
        };
      },
    });
    const config = loadProviderConfig({
      ENABLE_LIVE_AI: 'true',
      AI_PROVIDER: 'openai',
      OPENAI_API_KEY: ephemeralCred,
      OPENAI_MODEL: 'gpt-4o-mini',
    });
    return new AIOrchestrator({registry, config});
  }

  registry.register(mockProvider);
  const config = loadProviderConfig({});
  return new AIOrchestrator({registry, config});
}

describe('@medforge/assessment-server', () => {
  it('blocks execution inside browser globals', () => {
    const g = globalThis as Record<string, unknown>;
    const previousWindow = g.window;
    g.window = {};
    try {
      expect(() => assertAssessmentServerRuntime('unitTest')).toThrow(ProviderError);
      try {
        assertAssessmentServerRuntime('unitTest');
      } catch (err) {
        expect((err as ProviderError).structured.code).toBe('BROWSER_EXECUTION_FORBIDDEN');
      }
    } finally {
      if (previousWindow === undefined) {
        delete g.window;
      } else {
        g.window = previousWindow;
      }
    }
  });

  it('rejects tampered document integrity before invoking AI orchestration', async () => {
    const {doc, chunks} = createSampleSource();
    const tamperedDoc = {...doc, contentHash: '0'.repeat(64)};
    const orchestrator = createFakeOrchestrator('mock');

    await expect(
      generateAssessmentWithOrchestrator({
        document: tamperedDoc,
        chunks,
        orchestrator,
        request: {
          itemType: 'mcq',
          count: 1,
          specialty: 'cardiology',
          topicId: 'heart-failure',
          intendedDifficulty: 'intermediate',
          cognitiveLevel: 'understand',
          seed: 'tamper-seed',
        },
      }),
    ).rejects.toMatchObject({structured: {code: 'SOURCE_INTEGRITY_ERROR'}});
  });

  it('blocks potential PHI before sending text to AI providers', async () => {
    const {doc, chunks} = createSampleSource(
      'Patient Name: Jane Doe DOB: 01/02/1980 SSN: 123-45-6789 presented with heart failure symptoms.',
    );
    const orchestrator = createFakeOrchestrator('mock');

    await expect(
      generateAssessmentWithOrchestrator({
        document: doc,
        chunks,
        orchestrator,
        request: {
          itemType: 'seq',
          count: 1,
          specialty: 'cardiology',
          topicId: 'heart-failure',
          intendedDifficulty: 'intermediate',
          cognitiveLevel: 'understand',
          seed: 'phi-seed',
        },
      }),
    ).rejects.toMatchObject({structured: {code: 'POTENTIAL_PHI_DETECTED'}});
  });

  it('generates deterministic simulated MCQs in mock mode with unreviewed flags', async () => {
    const {doc, chunks} = createSampleSource();
    const orchestrator = createFakeOrchestrator('mock');

    const result = await generateAssessmentWithOrchestrator({
      document: doc,
      chunks,
      orchestrator,
      request: {
        itemType: 'mcq',
        count: 1,
        specialty: 'cardiology',
        topicId: 'heart-failure',
        intendedDifficulty: 'intermediate',
        cognitiveLevel: 'understand',
        seed: 'mock-seed-1',
      },
    });

    expect(result.status).toBe('ok');
    expect(result.executionMode).toBe('mock');
    expect(result.simulated).toBe(true);
    expect(result.medicallyReviewed).toBe(false);
    expect(result.clinicallyValidated).toBe(false);
    expect(result.items).toHaveLength(1);
    expect(result.items[0]!.reviewStatus).toBe('review-required');
  });

  it('validates live MCQ proposals strictly without falling back to mock on malformed payload', async () => {
    const {doc, chunks} = createSampleSource();
    const excerpt1 = 'Loop diuretics such as furosemide relieve pulmonary congestion';
    const matchingChunk = chunks.find((c) => c.text.includes(excerpt1)) ?? chunks[0]!;
    const start1 = doc.normalizedText.indexOf(excerpt1);

    const liveMcqOrchestrator = createFakeOrchestrator('live', {
      schema: 'AIMcqGenerationProposal',
      proposal: {
        items: [
          {
            specialty: 'cardiology',
            topicId: 'heart-failure',
            learningObjective: 'Describe loop diuretic mechanism in pulmonary congestion.',
            intendedDifficulty: 'intermediate',
            cognitiveLevel: 'understand',
            stem: 'Which educational statement accurately describes the mechanism documented in the study excerpt?',
            options: [
              {id: 'opt-a', label: 'A', text: excerpt1},
              {id: 'opt-b', label: 'B', text: 'Direct inhibition of alpha-1 receptors'},
              {id: 'opt-c', label: 'C', text: 'Activation of aldosterone synthase'},
              {id: 'opt-d', label: 'D', text: 'Blockade of muscarinic acetylcholine receptors'},
            ],
            correctOptionId: 'opt-a',
            correctExplanation: 'Grounded directly in the study source excerpt.',
            distractorExplanations: {
              'opt-b': 'Not supported by the provided excerpt.',
            },
            evidenceReferences: [
              {
                documentId: doc.id,
                documentHash: doc.contentHash,
                chunkId: matchingChunk.id,
                excerpt: excerpt1,
                span: {
                  coordinateSystem: 'utf16-document-normalized',
                  startOffset: start1,
                  endOffset: start1 + excerpt1.length,
                },
                pageStart: matchingChunk.pageStart,
                pageEnd: matchingChunk.pageEnd,
              },
            ],
          },
        ],
        cautions: ['Synthetic draft item only.'],
      },
    });

    const mcqResult = await generateAssessmentWithOrchestrator({
      document: doc,
      chunks,
      orchestrator: liveMcqOrchestrator,
      request: {
        itemType: 'mcq',
        count: 1,
        specialty: 'cardiology',
        topicId: 'heart-failure',
        intendedDifficulty: 'intermediate',
        cognitiveLevel: 'understand',
        seed: 'live-seed',
        providerId: 'openai',
      },
    });

    expect(mcqResult.status).toBe('ok');
    expect(mcqResult.executionMode).toBe('live');
    expect(mcqResult.simulated).toBe(false);
    expect(mcqResult.items[0]!.contentOrigin).toBe('ai-generated');
    expect(mcqResult.items[0]!.medicallyReviewed).toBe(false);

    const malformedLive = createFakeOrchestrator('live', {broken: true});
    await expect(
      generateAssessmentWithOrchestrator({
        document: doc,
        chunks,
        orchestrator: malformedLive,
        request: {
          itemType: 'mcq',
          count: 1,
          specialty: 'cardiology',
          topicId: 'heart-failure',
          intendedDifficulty: 'intermediate',
          cognitiveLevel: 'understand',
          seed: 'bad-live',
          providerId: 'openai',
        },
      }),
    ).rejects.toMatchObject({structured: {code: 'INVALID_ASSESSMENT_PROPOSAL'}});
  });

  it('rejects live items with fabricated evidence references', async () => {
    const {doc, chunks} = createSampleSource();
    const liveFabricated = createFakeOrchestrator('live', {
      schema: 'AISeqGenerationProposal',
      proposal: {
        items: [
          {
            specialty: 'cardiology',
            topicId: 'heart-failure',
            learningObjective: 'Outline neurohormonal blockade.',
            intendedDifficulty: 'intermediate',
            cognitiveLevel: 'understand',
            prompt: 'Outline two key therapies mentioned in the heart failure notes.',
            expectedAnswerOutline: 'Loop diuretics and ACE inhibitors.',
            requiredConcepts: ['furosemide', 'ACE inhibitors'],
            maxMarks: 4,
            criteria: [
              {
                id: 'c1',
                description: 'Identifies diuretic relief of congestion',
                maxPoints: 4,
                requiredConcepts: ['furosemide'],
                evidenceReferences: [],
              },
            ],
            evidenceReferences: [
              {
                documentId: doc.id,
                documentHash: doc.contentHash,
                chunkId: chunks[0]!.id,
                excerpt: 'Completely fabricated guideline citation not present anywhere in document.',
                span: {
                  coordinateSystem: 'utf16-document-normalized',
                  startOffset: 0,
                  endOffset: 75,
                },
              },
            ],
          },
        ],
        cautions: [],
      },
    });

    const res = await generateAssessmentWithOrchestrator({
      document: doc,
      chunks,
      orchestrator: liveFabricated,
      request: {
        itemType: 'seq',
        count: 1,
        specialty: 'cardiology',
        topicId: 'heart-failure',
        intendedDifficulty: 'intermediate',
        cognitiveLevel: 'understand',
        seed: 'fab-live',
        providerId: 'openai',
      },
    });

    expect(res.status).toBe('insufficient_source_material');
    expect(res.code).toBe('EVIDENCE_VERIFICATION_FAILED');
    expect(res.items).toHaveLength(0);
  });

  it('enforces answer-key isolation, capacity limits, TTL expiration, and examiner-only evaluation on AttemptStore', () => {
    let clockMs = 1_700_000_000_000;
    const serverExaminerToken = randomBytes(24).toString('hex');
    const store = new InMemoryAssessmentAttemptStore({
      maxAttempts: 2,
      ttlMs: 10_000,
      examinerAuthToken: serverExaminerToken,
      now: () => clockMs,
    });

    const mcq = MCQItemSchema.parse({
      id: 'mcq-store-1',
      schemaVersion: ASSESSMENT_SCHEMA_VERSION,
      itemType: 'mcq',
      specialty: 'cardiology',
      topicId: 'heart-failure',
      learningObjective: 'Identify first-line diuretic mechanism.',
      intendedDifficulty: 'foundational',
      cognitiveLevel: 'remember',
      maxMarks: 1,
      estimatedMinutes: 1.5,
      contentOrigin: 'synthetic',
      evidenceVerificationStatus: 'unverified',
      reviewStatus: 'review-required',
      medicallyReviewed: false,
      clinicallyValidated: false,
      stem: 'Synthetic stem for attempt store isolation test.',
      options: [
        {id: 'opt-1', label: 'A', text: 'Option A'},
        {id: 'opt-2', label: 'B', text: 'Option B'},
        {id: 'opt-3', label: 'C', text: 'Option C'},
      ],
      correctOptionId: 'opt-2',
      correctExplanation: 'Secret key explanation hidden before submit.',
      distractorExplanations: {'opt-1': 'Secret distractor explanation'},
      evidenceReferences: [],
      disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
    });

    const osce = OSCEStationSchema.parse({
      id: 'osce-store-1',
      schemaVersion: ASSESSMENT_SCHEMA_VERSION,
      itemType: 'osce',
      stationType: 'clinical-communication',
      specialty: 'cardiology',
      topicId: 'heart-failure',
      learningObjective: 'Demonstrate structured heart failure discharge counseling.',
      intendedDifficulty: 'intermediate',
      cognitiveLevel: 'apply',
      maxMarks: 6,
      estimatedMinutes: 8,
      contentOrigin: 'synthetic',
      evidenceVerificationStatus: 'unverified',
      reviewStatus: 'review-required',
      medicallyReviewed: false,
      clinicallyValidated: false,
      title: 'Heart Failure Counseling Station',
      candidateInstructions: 'Counsel the simulated patient.',
      syntheticScenario: 'Simulated 64-year-old discharge encounter.',
      examinerInstructions: 'Secret examiner instructions hidden from learner.',
      durationMinutes: 8,
      checklist: [
        {
          id: 'chk-1',
          description: 'Explains daily weight monitoring',
          maxMarks: 4,
          required: true,
          evidenceReferences: [],
        },
      ],
      markingRubric: {
        id: 'rubric-osce-1',
        totalMaxPoints: 6,
        criteria: [
          {
            id: 'chk-1',
            description: 'Explains daily weight monitoring',
            maxPoints: 4,
            partialCreditAllowed: false,
            requiredConcepts: [],
            evidenceReferences: [],
          },
          {
            id: 'gr-1',
            description: 'Communication global rating',
            maxPoints: 2,
            partialCreditAllowed: true,
            requiredConcepts: [],
            evidenceReferences: [],
          },
        ],
      },
      globalRatingCriteria: [
        {
          id: 'gr-1',
          label: 'Communication',
          description: 'Clear empathetic discharge guidance',
          scaleMin: 0,
          scaleMax: 4,
          weightMarks: 2,
        },
      ],
      criticalActionIds: ['chk-1'],
      evidenceReferences: [],
      disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
    });

    const created1 = store.createAttempt({
      items: [mcq, osce],
      releaseExplanationsOnSubmit: true,
    });

    // Attempt creation NEVER discloses any examiner credential
    expect('examinerAccessToken' in created1).toBe(false);
    expect(JSON.stringify(created1)).not.toContain(serverExaminerToken);

    // Verify learner snapshot strips answer keys, examiner instructions, and OSCE checklist preview
    expect('correctOptionId' in created1.snapshot.items[0]!).toBe(false);
    expect('correctExplanation' in created1.snapshot.items[0]!).toBe(false);
    expect('examinerInstructions' in created1.snapshot.items[1]!).toBe(false);
    expect('checklistPreview' in created1.snapshot.items[1]!).toBe(false);
    expect(JSON.stringify(created1.snapshot)).not.toContain('correctOptionId');
    expect(JSON.stringify(created1.snapshot)).not.toContain('Secret key explanation');
    expect(JSON.stringify(created1.snapshot)).not.toContain('Secret examiner instructions');
    expect(JSON.stringify(created1.snapshot)).not.toContain('Explains daily weight monitoring');

    // Results denied prior to submit
    expect(() => store.getResults(created1.attemptId, created1.learnerAccessToken, 'learner')).toThrow(
      /unavailable while attempt/i,
    );

    // Learner token rejected on examiner view and manual evaluation
    expect(() => store.getResults(created1.attemptId, created1.learnerAccessToken, 'examiner')).toThrow(
      /examiner authorization/i,
    );
    expect(() =>
      store.evaluateAttempt(created1.attemptId, created1.learnerAccessToken, [
        {
          itemId: 'osce-store-1',
          itemType: 'osce',
          evaluatorId: 'examiner-1',
          checklistOutcomes: [{checklistItemId: 'chk-1', outcome: 'performed-adequately'}],
          globalRatings: [{criterionId: 'gr-1', rating: 4}],
        },
      ]),
    ).toThrow(/examiner authorization/i);

    const afterSubmit = store.submitAttempt(created1.attemptId, created1.learnerAccessToken, [
      {
        id: 'resp-1',
        itemType: 'mcq',
        itemId: 'mcq-store-1',
        selectedOptionId: 'opt-2',
      },
    ]);
    expect(afterSubmit.score.gradingStatus).toBe('partially-graded');
    expect(afterSubmit.explanationsReleased).toBe(true);

    const evaluated = store.evaluateAttempt(created1.attemptId, serverExaminerToken, [
      {
        itemId: 'osce-store-1',
        itemType: 'osce',
        evaluatorId: 'examiner-1',
        checklistOutcomes: [{checklistItemId: 'chk-1', outcome: 'performed-adequately'}],
        globalRatings: [{criterionId: 'gr-1', rating: 4}],
      },
    ]);
    expect(evaluated.score.gradingStatus).toBe('complete');

    // Capacity bound enforcement
    store.createAttempt({items: [mcq]});
    expect(() => store.createAttempt({items: [mcq]})).toThrow(/capacity/i);

    // TTL pruning frees slots
    clockMs += 15_000;
    expect(store.activeCount).toBe(0);
    const createdAfterTtl = store.createAttempt({items: [mcq]});
    expect(createdAfterTtl.snapshot.items).toHaveLength(1);
  });

  it('fails closed when examinerAuthToken is unconfigured and isolates drafts in InMemoryAssessmentDraftStore', () => {
    let clockMs = 1_765_000_500_000;
    const unconfiguredStore = new InMemoryAssessmentAttemptStore({
      maxActiveAttempts: 4,
      ttlMs: 60_000,
      now: () => clockMs,
    });
    const mcq = MCQItemSchema.parse({
      id: 'mcq-fc-1',
      schemaVersion: ASSESSMENT_SCHEMA_VERSION,
      itemType: 'mcq',
      specialty: 'Cardiology',
      topicId: 'heart-failure',
      learningObjective: 'Identify loop diuretic.',
      intendedDifficulty: 'foundational',
      cognitiveLevel: 'remember',
      maxMarks: 1,
      estimatedMinutes: 1.5,
      contentOrigin: 'synthetic',
      evidenceVerificationStatus: 'unverified',
      reviewStatus: 'review-required',
      medicallyReviewed: false,
      clinicallyValidated: false,
      stem: 'Which agent inhibits Na-K-2Cl cotransport?',
      options: [
        {id: 'opt-1', label: 'A', text: 'Furosemide'},
        {id: 'opt-2', label: 'B', text: 'Metoprolol'},
        {id: 'opt-3', label: 'C', text: 'Lisinopril'},
      ],
      correctOptionId: 'opt-1',
      correctExplanation: 'SECRET_EXPLANATION_FOR_DRAFT_TEST',
      distractorExplanations: {},
      evidenceReferences: [],
      disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
    });

    const created = unconfiguredStore.createAttempt({items: [mcq]});
    const arbitraryToken = randomBytes(24).toString('hex');
    expect(() =>
      unconfiguredStore.getResults(created.attemptId, arbitraryToken, 'examiner'),
    ).toThrow(/not configured/i);
    expect(() =>
      unconfiguredStore.evaluateAttempt(created.attemptId, arbitraryToken, []),
    ).toThrow(/not configured/i);

    // Draft store isolates answer keys, verifies ownership token, enforces capacity/TTL, and clones items
    const draftStore = new InMemoryAssessmentDraftStore({
      maxDrafts: 2,
      ttlMs: 10_000,
      now: () => clockMs,
    });
    const draft = draftStore.storeDraft({title: 'Draft 1', items: [mcq]});
    expect(JSON.stringify(draft.learnerPreviewItems)).not.toContain('correctOptionId');
    expect(JSON.stringify(draft.learnerPreviewItems)).not.toContain('SECRET_EXPLANATION_FOR_DRAFT_TEST');

    // Wrong draft token fails closed
    expect(() =>
      draftStore.resolveDraftItems(draft.draftId, randomBytes(24).toString('hex')),
    ).toThrow(/draft authorization token/i);

    // Mutation of returned draft items does not corrupt stored draft
    const fetchedDraft = draftStore.resolveDraftItems(draft.draftId, draft.draftAccessToken);
    (fetchedDraft.items[0] as {specialty: string}).specialty = 'MUTATED';
    const refetchedDraft = draftStore.resolveDraftItems(draft.draftId, draft.draftAccessToken);
    expect(refetchedDraft.items[0]!.specialty).toBe('Cardiology');

    // Capacity bound & TTL pruning
    draftStore.storeDraft({title: 'Draft 2', items: [mcq]});
    expect(() => draftStore.storeDraft({title: 'Draft 3', items: [mcq]})).toThrow(/capacity/i);
    clockMs += 15_000;
    expect(draftStore.activeCount).toBe(0);
  });

  it('enforces immutable server draft policies, atomic single-use authorization consumption, expiration, and authorized re-issuance', () => {
    let clockMs = 1_765_001_000_000;
    const authorToken = randomBytes(24).toString('hex');
    const draftStore = new InMemoryAssessmentDraftStore({
      maxDrafts: 5,
      ttlMs: 30_000,
      authorAuthToken: authorToken,
      now: () => clockMs,
    });
    const attemptStore = new InMemoryAssessmentAttemptStore({
      maxAttempts: 1,
      ttlMs: 30_000,
      now: () => clockMs,
    });
    const mcq = MCQItemSchema.parse({
      id: 'mcq-reuse-1',
      schemaVersion: ASSESSMENT_SCHEMA_VERSION,
      itemType: 'mcq',
      specialty: 'Cardiology',
      topicId: 'heart-failure',
      learningObjective: 'Identify loop diuretic.',
      intendedDifficulty: 'foundational',
      cognitiveLevel: 'remember',
      maxMarks: 1,
      estimatedMinutes: 1.5,
      contentOrigin: 'synthetic',
      evidenceVerificationStatus: 'unverified',
      reviewStatus: 'review-required',
      medicallyReviewed: false,
      clinicallyValidated: false,
      stem: 'Which agent inhibits Na-K-2Cl cotransport?',
      options: [
        {id: 'opt-1', label: 'A', text: 'Furosemide'},
        {id: 'opt-2', label: 'B', text: 'Metoprolol'},
        {id: 'opt-3', label: 'C', text: 'Lisinopril'},
      ],
      correctOptionId: 'opt-1',
      correctExplanation: 'Furosemide inhibits NKCC2.',
      distractorExplanations: {},
      evidenceReferences: [],
      disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
    });

    // Store draft with immutable server-controlled policy (single-use default, negative marking)
    const draft = draftStore.storeDraft({
      title: 'Authoritative Policy Draft',
      items: [mcq],
      policy: {
        negativeMarking: {enabled: true, incorrectPenaltyRatio: 0.5, floorItemScoreAtZero: false},
        releaseCorrectnessOnSubmit: false,
        releaseExplanationsOnSubmit: false,
        releaseAggregateScoreWhenCorrectnessWithheld: false,
        attemptReusePolicy: 'single-use',
      },
    });
    expect(draft.policy.attemptReusePolicy).toBe('single-use');

    // Mutating returned summary policy does not mutate server-held draft policy
    draft.policy.releaseCorrectnessOnSubmit = true;
    const resolvedCheck = draftStore.resolveDraftItems(draft.draftId, draft.draftAccessToken);
    expect(resolvedCheck.policy.releaseCorrectnessOnSubmit).toBe(false);

    // Failed attempt creation (simulated throw) does NOT consume single-use token
    expect(() =>
      draftStore.consumeAuthorizationForAttempt(draft.draftId, draft.draftAccessToken, () => {
        throw new Error('Simulated capacity failure');
      }),
    ).toThrow(/Simulated capacity failure/);

    // Subsequent valid attempt creation succeeds with the still-unconsumed token
    const created1 = draftStore.consumeAuthorizationForAttempt(
      draft.draftId,
      draft.draftAccessToken,
      (resolved) =>
        attemptStore.createAttempt({
          title: resolved.title,
          items: resolved.items,
          mode: 'administered',
          negativeMarking: resolved.policy.negativeMarking,
          releaseCorrectnessOnSubmit: resolved.policy.releaseCorrectnessOnSubmit,
          releaseExplanationsOnSubmit: resolved.policy.releaseExplanationsOnSubmit,
          releaseAggregateScoreWhenCorrectnessWithheld:
            resolved.policy.releaseAggregateScoreWhenCorrectnessWithheld,
        }),
    );
    expect(created1.attemptId).toBeTruthy();

    // Repeated creation with the same consumed single-use token is rejected
    expect(() =>
      draftStore.consumeAuthorizationForAttempt(draft.draftId, draft.draftAccessToken, () => ({
        attemptId: 'never',
      })),
    ).toThrow(/already been consumed/i);

    // Even after submission, reusing the consumed single-use authorization remains blocked
    const sub = attemptStore.submitAttempt(created1.attemptId, created1.learnerAccessToken, [
      {id: 'r-1', itemType: 'mcq', itemId: mcq.id, selectedOptionId: 'opt-1'},
    ]);
    expect(sub.policy.correctnessReleased).toBe(false);
    expect(sub.policy.aggregateScoreReleased).toBe(false);
    expect(sub.score.marksAwarded).toBeNull();
    expect(() =>
      draftStore.consumeAuthorizationForAttempt(draft.draftId, draft.draftAccessToken, () => ({
        attemptId: 'never-post-submit',
      })),
    ).toThrow(/already been consumed/i);

    // Separately authorized issuance of a fresh single-use token with shorter TTL
    const reissued = draftStore.issueAttemptAuthorization(draft.draftId, authorToken, {
      ttlMs: 5_000,
    });
    expect(reissued.draftAccessToken).not.toBe(draft.draftAccessToken);

    // Expired authorization fails closed
    clockMs += 6_000;
    expect(() =>
      draftStore.consumeAuthorizationForAttempt(draft.draftId, reissued.draftAccessToken, () => ({
        attemptId: 'never-expired',
      })),
    ).toThrow(/expired/i);

    // Unconfigured authorAuthToken fails closed on issueAttemptAuthorization
    const unconfiguredDraftStore = new InMemoryAssessmentDraftStore({now: () => clockMs});
    const d2 = unconfiguredDraftStore.storeDraft({items: [mcq]});
    expect(() =>
      unconfiguredDraftStore.issueAttemptAuthorization(d2.draftId, authorToken),
    ).toThrow(/not configured/i);
  });

  it('prevents cross-mode draft token reuse, blocks consumed token resolution, bounds per-draft authorizations, and prunes expired tokens', () => {
    let clockMs = 1_765_002_000_000;
    const authorToken = randomBytes(24).toString('hex');
    const draftStore = new InMemoryAssessmentDraftStore({
      maxDrafts: 5,
      maxAuthorizationsPerDraft: 2,
      ttlMs: 60_000,
      authorAuthToken: authorToken,
      now: () => clockMs,
    });
    const mcq = MCQItemSchema.parse({
      id: 'mcq-xmode-1',
      schemaVersion: ASSESSMENT_SCHEMA_VERSION,
      itemType: 'mcq',
      specialty: 'Cardiology',
      topicId: 'heart-failure',
      learningObjective: 'Identify loop diuretic.',
      intendedDifficulty: 'foundational',
      cognitiveLevel: 'remember',
      maxMarks: 1,
      estimatedMinutes: 1.5,
      contentOrigin: 'synthetic',
      evidenceVerificationStatus: 'unverified',
      reviewStatus: 'review-required',
      medicallyReviewed: false,
      clinicallyValidated: false,
      stem: 'Which agent inhibits Na-K-2Cl cotransport?',
      options: [
        {id: 'opt-1', label: 'A', text: 'Furosemide'},
        {id: 'opt-2', label: 'B', text: 'Metoprolol'},
        {id: 'opt-3', label: 'C', text: 'Lisinopril'},
      ],
      correctOptionId: 'opt-1',
      correctExplanation: 'CROSS_MODE_PROTECTED_EXPLANATION',
      distractorExplanations: {},
      evidenceReferences: [],
      disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
    });

    const adminDraft = draftStore.storeDraft({
      title: 'Protected Administered Draft',
      items: [mcq],
      permittedWorkflow: 'administered',
    });

    // 1. Administered draft token CANNOT resolve items for practice workflow
    expect(() =>
      draftStore.resolveDraftItems(adminDraft.draftId, adminDraft.draftAccessToken, {
        requiredWorkflow: 'practice',
        allowAuthorToken: false,
      }),
    ).toThrow(/cannot be used for "practice" workflow/i);

    // 2. Consumed administered draft token CANNOT retrieve protected items even via resolveDraftItems
    draftStore.consumeAuthorizationForAttempt(
      adminDraft.draftId,
      adminDraft.draftAccessToken,
      () => ({attemptId: 'att-consumed-1'}),
      {requiredWorkflow: 'administered', allowAuthorToken: false},
    );
    expect(() =>
      draftStore.resolveDraftItems(adminDraft.draftId, adminDraft.draftAccessToken, {
        requiredWorkflow: 'administered',
        allowAuthorToken: false,
      }),
    ).toThrow(/already been consumed/i);

    // 3. Per-draft authorization cap (2) enforced; pruning expired authorizations frees capacity
    const auth2 = draftStore.issueAttemptAuthorization(adminDraft.draftId, authorToken, {
      ttlMs: 5_000,
    });
    expect(auth2.permittedWorkflow).toBe('administered');
    expect(() => draftStore.issueAttemptAuthorization(adminDraft.draftId, authorToken)).toThrow(
      /Maximum active authorizations per draft/i,
    );

    // Advance clock past auth2 TTL (5s) -> auth2 pruned -> issuing auth3 now succeeds
    clockMs += 6_000;
    const auth3 = draftStore.issueAttemptAuthorization(adminDraft.draftId, authorToken, {
      ttlMs: 10_000,
    });
    expect(auth3.draftAccessToken).toBeTruthy();

    // 4. Practice-specific draft works for practice resolution and cannot create administered attempts
    const practiceDraft = draftStore.storeDraft({
      title: 'Practice Draft',
      items: [mcq],
      permittedWorkflow: 'practice',
    });
    const resolvedPractice = draftStore.resolveDraftItems(
      practiceDraft.draftId,
      practiceDraft.draftAccessToken,
      {requiredWorkflow: 'practice', allowAuthorToken: false},
    );
    expect(resolvedPractice.items).toHaveLength(1);
    expect(() =>
      draftStore.consumeAuthorizationForAttempt(
        practiceDraft.draftId,
        practiceDraft.draftAccessToken,
        () => ({attemptId: 'never'}),
        {requiredWorkflow: 'administered', allowAuthorToken: false},
      ),
    ).toThrow(/cannot create a "administered" attempt/i);
  });
});
