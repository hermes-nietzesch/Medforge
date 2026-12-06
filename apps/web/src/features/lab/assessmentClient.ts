/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  AssessmentFeedback,
  AssessmentGenerationRequest,
  AssessmentGenerationResult,
  AssessmentGenerationResultSchema,
  AssessmentItem,
  AssessmentResponse,
  AssessmentScore,
  DocumentChunk,
  KnowledgeObject,
  LearnerVisibleAssessmentItem,
  SourceDocument,
  StructuredErrorSchema,
} from '@medforge/schemas';
import {LabApiError} from './labClient';

export interface ServerLearnerAttemptSnapshot {
  id: string;
  title: string;
  status: 'created' | 'in-progress' | 'submitted' | 'evaluated' | 'cancelled';
  items: LearnerVisibleAssessmentItem[];
  responses: AssessmentResponse[];
  createdAt: string;
  startedAt?: string;
  submittedAt?: string;
  evaluatedAt?: string;
  cancelledAt?: string;
  elapsedSeconds?: number;
  medicallyReviewed: false;
  clinicallyValidated: false;
  disclaimer: string;
}

export interface CreatedServerAttemptResponse {
  attemptId: string;
  snapshot: ServerLearnerAttemptSnapshot;
  learnerAccessToken: string;
  expiresAt: string;
}

export interface ReleasedExplanationEntry {
  itemId: string;
  itemType: 'mcq' | 'seq' | 'osce';
  correctOptionId?: string;
  correctExplanation?: string;
  distractorExplanations?: Record<string, string>;
  expectedAnswerOutline?: string;
  examinerInstructions?: string;
}

export interface AssessmentAttemptResultsResponse {
  attemptId: string;
  status: 'created' | 'in-progress' | 'submitted' | 'evaluated' | 'cancelled';
  score: AssessmentScore;
  feedback: AssessmentFeedback;
  explanationsReleased: boolean;
  releasedExplanations: ReleasedExplanationEntry[];
}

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
      parsed = null;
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

export async function generateAssessmentItemsApi(
  payload: {
    document: SourceDocument;
    chunks: readonly DocumentChunk[];
    knowledgeObjects?: readonly KnowledgeObject[];
    request: AssessmentGenerationRequest;
  },
  signal?: AbortSignal,
): Promise<AssessmentGenerationResult> {
  const res = await fetch(`${resolveApiBaseUrl()}/api/v1/assessment/generate`, {
    method: 'POST',
    headers: {'Content-Type': 'application/json', Accept: 'application/json'},
    body: JSON.stringify(payload),
    signal,
  });
  const data = await parseJsonOrThrow(res, 'ASSESSMENT_GENERATION_FAILED');
  return AssessmentGenerationResultSchema.parse(data);
}

export async function createAssessmentAttemptApi(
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
    body: JSON.stringify(payload),
    signal,
  });
  return (await parseJsonOrThrow(res, 'ATTEMPT_CREATE_FAILED')) as CreatedServerAttemptResponse;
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
  return (await parseJsonOrThrow(
    res,
    'ATTEMPT_SUBMIT_FAILED',
  )) as AssessmentAttemptResultsResponse;
}
