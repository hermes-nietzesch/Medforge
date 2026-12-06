/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  AssessmentFeedbackSchema,
  AssessmentGenerationRequest,
  AssessmentGenerationResultSchema,
  AssessmentItem,
  AssessmentResponse,
  AssessmentResponseSchema,
  AssessmentScoreSchema,
  AssessmentValidationResultSchema,
  DocumentChunk,
  ExecutionModeSchema,
  KnowledgeObject,
  LearnerVisibleAssessmentItemSchema,
  SourceDocument,
  StableIdSchema,
  StructuredErrorSchema,
} from '@medforge/schemas';
import {z} from 'zod';
import {LabApiError} from './labClient';

export const ServerLearnerAttemptSnapshotSchema = z.object({
  id: StableIdSchema,
  title: z.string().trim().min(1),
  status: z.enum(['created', 'in-progress', 'submitted', 'evaluated', 'cancelled']),
  items: z.array(LearnerVisibleAssessmentItemSchema),
  responses: z.array(AssessmentResponseSchema),
  createdAt: z.string(),
  startedAt: z.string().optional(),
  submittedAt: z.string().optional(),
  evaluatedAt: z.string().optional(),
  cancelledAt: z.string().optional(),
  elapsedSeconds: z.number().optional(),
  medicallyReviewed: z.literal(false),
  clinicallyValidated: z.literal(false),
  disclaimer: z.string(),
});

export type ServerLearnerAttemptSnapshot = z.infer<typeof ServerLearnerAttemptSnapshotSchema>;

export const AdministeredGenerateResponseSchema = z.object({
  status: z.enum(['ok', 'insufficient_source_material']),
  code: z.string().min(1),
  message: z.string().min(1),
  mode: z.literal('administered'),
  answerKeysRetainedServerSide: z.literal(true),
  requestedCount: z.number().int().positive().optional(),
  generatedCount: z.number().int().nonnegative().optional(),
  fulfillmentStatus: z.enum(['complete', 'partial', 'insufficient']).optional(),
  executionMode: ExecutionModeSchema.optional(),
  simulated: z.boolean().default(false),
  draftId: StableIdSchema.optional(),
  draftAccessToken: z.string().min(1).optional(),
  expiresAt: z.string().optional(),
  learnerPreviewItems: z.array(LearnerVisibleAssessmentItemSchema).default([]),
  validations: z.array(AssessmentValidationResultSchema).default([]),
  warnings: z.array(z.string()).default([]),
  medicallyReviewed: z.literal(false),
  clinicallyValidated: z.literal(false),
});

export type AdministeredGenerateResponse = z.infer<typeof AdministeredGenerateResponseSchema>;

export const AuthoringGenerateResponseSchema = AssessmentGenerationResultSchema.extend({
  mode: z.literal('authoring'),
  securityDisclosure: z.string().min(1),
});

export type AuthoringGenerateResponse = z.infer<typeof AuthoringGenerateResponseSchema>;

export const CreatedServerAttemptResponseSchema = z
  .object({
    attemptId: StableIdSchema,
    draftId: StableIdSchema.optional(),
    mode: z.enum(['administered', 'practice']).default('administered'),
    snapshot: ServerLearnerAttemptSnapshotSchema,
    learnerAccessToken: z.string().min(1),
    expiresAt: z.string(),
    securityDisclosure: z.string().optional(),
  })
  .strict();

export type CreatedServerAttemptResponse = z.infer<typeof CreatedServerAttemptResponseSchema>;

export const ReleasedExplanationEntrySchema = z.object({
  itemId: StableIdSchema,
  itemType: z.enum(['mcq', 'seq', 'osce']),
  correctOptionId: StableIdSchema.optional(),
  correctExplanation: z.string().optional(),
  distractorExplanations: z.record(StableIdSchema, z.string()).optional(),
  expectedAnswerOutline: z.string().optional(),
  examinerInstructions: z.string().optional(),
});

export type ReleasedExplanationEntry = z.infer<typeof ReleasedExplanationEntrySchema>;

export const AssessmentAttemptResultsResponseSchema = z.object({
  attemptId: StableIdSchema,
  role: z.enum(['learner', 'examiner']).default('learner'),
  status: z.enum(['created', 'in-progress', 'submitted', 'evaluated', 'cancelled']),
  policy: z
    .object({
      correctnessReleased: z.boolean(),
      explanationsReleased: z.boolean(),
      examinerNotesVisible: z.boolean(),
      rubricDetailsReleased: z.boolean(),
    })
    .optional(),
  score: AssessmentScoreSchema,
  feedback: AssessmentFeedbackSchema,
  explanationsReleased: z.boolean(),
  releasedExplanations: z.array(ReleasedExplanationEntrySchema),
});

export type AssessmentAttemptResultsResponse = z.infer<
  typeof AssessmentAttemptResultsResponseSchema
>;

function resolveApiBaseUrl(): string {
  const configured = (import.meta as unknown as {env?: {VITE_API_BASE_URL?: string}}).env
    ?.VITE_API_BASE_URL;
  return configured ? configured.replace(/\/+$/, '') : '';
}

async function parseJsonOrThrow(res: Response, fallbackCode: string): Promise<unknown> {
  let rawText = '';
  try {
    rawText = await res.text();
  } catch {
    throw new LabApiError({
      code: fallbackCode,
      message: `Request failed with HTTP status ${res.status}.`,
      category: 'provider',
      retryable: false,
    });
  }

  let parsed: unknown = null;
  if (rawText.trim().length > 0) {
    try {
      parsed = JSON.parse(rawText) as unknown;
    } catch {
      throw new LabApiError({
        code: 'MALFORMED_API_RESPONSE',
        message: 'Assessment API returned malformed non-JSON content.',
        category: 'provider',
        retryable: false,
      });
    }
  }

  if (!res.ok) {
    if (parsed && typeof parsed === 'object') {
      const errParsed = StructuredErrorSchema.safeParse((parsed as {error?: unknown}).error);
      if (errParsed.success) {
        throw new LabApiError(errParsed.data);
      }
    }
    throw new LabApiError({
      code: fallbackCode,
      message: `Assessment request failed with HTTP status ${res.status}.`,
      category: res.status === 429 ? 'rate_limit' : 'validation',
      retryable: res.status === 429,
    });
  }

  return parsed;
}

function validateSchemaOrThrow<T>(schema: z.ZodType<T>, raw: unknown, label: string): T {
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new LabApiError({
      code: 'MALFORMED_API_RESPONSE',
      message: `${label} failed runtime schema validation.`,
      category: 'provider',
      retryable: false,
    });
  }
  return parsed.data;
}

export async function generateAdministeredDraftApi(
  payload: {
    title?: string;
    document: SourceDocument;
    chunks: readonly DocumentChunk[];
    knowledgeObjects?: readonly KnowledgeObject[];
    request: AssessmentGenerationRequest;
  },
  signal?: AbortSignal,
): Promise<AdministeredGenerateResponse> {
  const res = await fetch(`${resolveApiBaseUrl()}/api/v1/assessment/generate`, {
    method: 'POST',
    headers: {'Content-Type': 'application/json', Accept: 'application/json'},
    body: JSON.stringify({...payload, mode: 'administered'}),
    signal,
  });
  const data = await parseJsonOrThrow(res, 'ASSESSMENT_GENERATION_FAILED');
  return validateSchemaOrThrow(
    AdministeredGenerateResponseSchema,
    data,
    'Administered assessment generation response',
  );
}

export async function generateAuthoringDraftApi(
  payload: {
    title?: string;
    document: SourceDocument;
    chunks: readonly DocumentChunk[];
    knowledgeObjects?: readonly KnowledgeObject[];
    request: AssessmentGenerationRequest;
  },
  signal?: AbortSignal,
): Promise<AuthoringGenerateResponse> {
  const res = await fetch(`${resolveApiBaseUrl()}/api/v1/assessment/generate`, {
    method: 'POST',
    headers: {'Content-Type': 'application/json', Accept: 'application/json'},
    body: JSON.stringify({...payload, mode: 'authoring'}),
    signal,
  });
  const data = await parseJsonOrThrow(res, 'ASSESSMENT_GENERATION_FAILED');
  return validateSchemaOrThrow(
    AuthoringGenerateResponseSchema,
    data,
    'Authoring assessment generation response',
  );
}

export async function createAdministeredAttemptApi(
  payload: {
    draftId: string;
    draftAccessToken: string;
    title?: string;
    releaseExplanationsOnSubmit?: boolean;
    releaseCorrectnessOnSubmit?: boolean;
  },
  signal?: AbortSignal,
): Promise<CreatedServerAttemptResponse> {
  const res = await fetch(`${resolveApiBaseUrl()}/api/v1/assessment/attempts`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-Draft-Token': payload.draftAccessToken,
    },
    body: JSON.stringify({
      mode: 'administered',
      draftId: payload.draftId,
      title: payload.title,
      releaseExplanationsOnSubmit: payload.releaseExplanationsOnSubmit,
      releaseCorrectnessOnSubmit: payload.releaseCorrectnessOnSubmit,
    }),
    signal,
  });
  const data = await parseJsonOrThrow(res, 'ATTEMPT_CREATE_FAILED');
  return validateSchemaOrThrow(
    CreatedServerAttemptResponseSchema,
    data,
    'Server-administered attempt creation response',
  );
}

export async function createPracticeAttemptApi(
  payload: {
    title?: string;
    items: readonly AssessmentItem[];
    releaseExplanationsOnSubmit?: boolean;
  },
  signal?: AbortSignal,
): Promise<CreatedServerAttemptResponse> {
  const res = await fetch(`${resolveApiBaseUrl()}/api/v1/assessment/attempts`, {
    method: 'POST',
    headers: {'Content-Type': 'application/json', Accept: 'application/json'},
    body: JSON.stringify({...payload, mode: 'practice'}),
    signal,
  });
  const data = await parseJsonOrThrow(res, 'ATTEMPT_CREATE_FAILED');
  return validateSchemaOrThrow(
    CreatedServerAttemptResponseSchema,
    data,
    'Practice attempt creation response',
  );
}

export async function submitAssessmentAttemptApi(
  attemptId: string,
  learnerAccessToken: string,
  responses: readonly AssessmentResponse[],
  signal?: AbortSignal,
): Promise<AssessmentAttemptResultsResponse> {
  const res = await fetch(
    `${resolveApiBaseUrl()}/api/v1/assessment/attempts/${encodeURIComponent(attemptId)}/submit`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-Attempt-Token': learnerAccessToken,
      },
      body: JSON.stringify({responses}),
      signal,
    },
  );
  const data = await parseJsonOrThrow(res, 'ATTEMPT_SUBMIT_FAILED');
  return validateSchemaOrThrow(
    AssessmentAttemptResultsResponseSchema,
    data,
    'Assessment submission results response',
  );
}
