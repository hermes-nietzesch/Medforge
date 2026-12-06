/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  AIProviderRequest,
  AIProviderRequestSchema,
  AIProviderResponse,
  AIProviderResponseSchema,
  AIProviderTask,
  DEFAULT_EDUCATIONAL_DISCLAIMER,
  StructuredEducationalContent,
} from '@medforge/schemas';
import {ProviderError} from './errors.js';
import {
  AIProvider,
  ProviderCapabilities,
  ProviderConfigBoundary,
  ProviderExecutionOptions,
  ProviderIdentity,
} from './types.js';

export interface MockProviderOptions {
  id?: string;
  displayName?: string;
  modelId?: string;
}

const TASK_CONTENT: Record<
  AIProviderTask,
  (prompt: string) => StructuredEducationalContent
> = {
  'study-plan': (prompt) => ({
    summary: `[SIMULATED MOCK OUTPUT] Sample study block outline generated offline for "${prompt}". No live AI model was called.`,
    keyPoints: [
      'Protect fixed clinical posting hours before allocating deep-study intervals.',
      'Pair pre-posting review with short active-recall blocks after rounds.',
    ],
    studyQuestions: [
      'Which high-yield rotation topics require active recall before tomorrow morning rounds?',
    ],
    cautions: [
      'Simulated offline demonstration output only; verify schedules against your curriculum.',
    ],
  }),
  'note-summary': (prompt) => ({
    summary: `[SIMULATED MOCK OUTPUT] Sample structured surgical note summary generated offline for "${prompt}". No live AI model was called.`,
    keyPoints: [
      'Identify core anatomical landmarks before reviewing procedural variations.',
      'Separate red-flag complications from routine post-operative monitoring.',
    ],
    studyQuestions: [
      'What anatomical boundaries define the primary surgical safety zone in this topic?',
    ],
    cautions: [
      'Simulated offline demonstration output only; not medically reviewed or clinically validated.',
    ],
  }),
  'mcq-generation': (prompt) => ({
    summary: `[SIMULATED MOCK OUTPUT] Sample educational MCQ scaffold generated offline for "${prompt}". No live AI model was called.`,
    keyPoints: [
      'Focus stem vignettes on presentation, differential diagnosis, and initial workup.',
      'Review rationales for both correct and distractor options.',
    ],
    studyQuestions: [
      'Which clinical finding best differentiates the primary diagnosis from key mimics?',
    ],
    cautions: [
      'Simulated offline demonstration output only; validate questions against accredited textbooks.',
    ],
  }),
  'mentor-guidance': (prompt) => ({
    summary: `[SIMULATED MOCK OUTPUT] Sample Socratic study guidance generated offline for "${prompt}". No live AI model was called.`,
    keyPoints: [
      'Break the clinical topic into presentation, pathophysiology, diagnostics, and management principles.',
      'Test recall without looking at notes before consulting reference summaries.',
    ],
    studyQuestions: [
      'What are the top three urgent differentials to rule out first in this presentation?',
      'Which bedside or imaging finding would shift management priorities?',
    ],
    cautions: [
      'Simulated offline demonstration output only; not a substitute for faculty supervision or clinical guidelines.',
    ],
  }),
  'knowledge-extraction': (prompt) => ({
    summary: `[SIMULATED MOCK OUTPUT] Sample structured knowledge enrichment outline generated offline for "${prompt}". No live AI model was called.`,
    keyPoints: [
      'Extracted concepts must remain anchored to verbatim source document chunks.',
      'Exact excerpt matching checks text existence only and never confirms medical accuracy.',
    ],
    studyQuestions: [
      'Which source document span supports each proposed investigation or management principle?',
    ],
    cautions: [
      'Simulated offline demonstration output only; verify all claims against source excerpts and accredited guidelines.',
    ],
  }),
  'assessment-mcq-generation': (prompt) => ({
    summary: `[SIMULATED MOCK OUTPUT] Sample single-best-answer MCQ proposal generated offline for "${prompt}". No live AI model was called.`,
    keyPoints: [
      'Proposed MCQ requires educator review and verbatim source verification prior to use.',
      'Simulated difficulty labels are not calibrated psychometric parameters.',
    ],
    studyQuestions: [
      'Does each distractor remain unambiguously distinguishable from the documented best answer?',
    ],
    cautions: [
      'Simulated offline assessment demonstration only; medicallyReviewed=false and clinicallyValidated=false.',
    ],
  }),
  'assessment-seq-generation': (prompt) => ({
    summary: `[SIMULATED MOCK OUTPUT] Sample structured short-essay proposal with marking criteria generated offline for "${prompt}".`,
    keyPoints: [
      'Criterion-based rubrics require human evaluator scoring rather than naive keyword grading.',
    ],
    studyQuestions: [
      'Do all marking criteria reconcile cleanly to item maxMarks?',
    ],
    cautions: [
      'Simulated offline assessment demonstration only; requires educator review.',
    ],
  }),
  'assessment-osce-generation': (prompt) => ({
    summary: `[SIMULATED MOCK OUTPUT] Sample fictional educational OSCE station proposal generated offline for "${prompt}".`,
    keyPoints: [
      'Checklist outcomes distinguish not-performed, partially-performed, and performed-adequately.',
    ],
    studyQuestions: [
      'Are critical actions explicitly identified and anchored to examiner checklist criteria?',
    ],
    cautions: [
      'Fictional educational OSCE station only; not clinical certification or real patient examination.',
    ],
  }),
};

/**
 * Deterministic, credential-free mock provider for local development and automated testing.
 * Performs zero network calls and explicitly marks all outputs as simulated demonstration data.
 */
export class MockAIProvider implements AIProvider {
  readonly identity: ProviderIdentity;
  readonly capabilities: ProviderCapabilities;
  readonly configBoundary: ProviderConfigBoundary;
  private readonly modelId: string;

  constructor(options: MockProviderOptions = {}) {
    this.identity = {
      id: options.id ?? 'mock',
      displayName: options.displayName ?? 'MedForge Deterministic Mock Provider',
      vendor: 'medforge-local',
      isMock: true,
    };
    this.modelId = options.modelId ?? 'medforge-mock-v1';
    this.capabilities = {
      supportedTasks: [
        'study-plan',
        'note-summary',
        'mcq-generation',
        'mentor-guidance',
        'knowledge-extraction',
        'assessment-mcq-generation',
        'assessment-seq-generation',
        'assessment-osce-generation',
      ],
      supportsStreaming: false,
      supportsCancellation: true,
      requiresCredentials: false,
      maxContextTokens: 8192,
    };
    this.configBoundary = {
      serverSideOnly: false,
      credentialEnvVar: null,
      allowsClientExecution: true,
    };
  }

  async execute(
    request: AIProviderRequest,
    options?: ProviderExecutionOptions,
  ): Promise<AIProviderResponse> {
    if (options?.signal?.aborted) {
      throw new ProviderError({
        code: 'REQUEST_CANCELLED',
        message: 'Provider request was cancelled via AbortSignal.',
        category: 'cancelled',
        retryable: true,
        details: {providerId: this.identity.id},
      });
    }

    const parsed = AIProviderRequestSchema.safeParse(request);
    if (!parsed.success) {
      throw new ProviderError({
        code: 'INVALID_PROVIDER_REQUEST',
        message: 'AIProviderRequest failed schema validation.',
        category: 'validation',
        retryable: false,
        details: {issues: parsed.error.issues.length},
      });
    }

    const req = parsed.data;
    const structuredContent = TASK_CONTENT[req.task](req.prompt);

    return AIProviderResponseSchema.parse({
      requestId: req.requestId,
      providerId: this.identity.id,
      modelId: this.modelId,
      executionMode: 'mock',
      simulated: true,
      outputText: structuredContent.summary,
      structuredContent,
      structuredPayload: {
        simulated: true,
        liveAiUsed: false,
        task: req.task,
        topicCount: req.topicIds.length,
      },
      durationMs: 0,
      validationStatus: 'schema-valid',
      provenance: {
        schemaValid: true,
        aiGenerated: false,
        sourceGrounded: false,
        medicallyReviewed: false,
        clinicallyValidated: false,
      },
      sourceReferences: [],
      metadata: {
        educationalUseOnly: true,
        clinicallyValidated: false,
        contentOrigin: 'synthetic',
        disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
      },
    });
  }
}

export function createMockProvider(options?: MockProviderOptions): AIProvider {
  return new MockAIProvider(options);
}
