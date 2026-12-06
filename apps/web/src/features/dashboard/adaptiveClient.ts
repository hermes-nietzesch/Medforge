/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  AdaptiveStudyPlanSchema,
  KnowledgeGapSchema,
  LearnerKnowledgeStateSchema,
  LearnerProgressSnapshotSchema,
  LearningPrioritySchema,
  LearningRecommendationSchema,
  ReviewScheduleSchema,
  StableIdSchema,
  StructuredErrorSchema,
} from '@medforge/schemas';
import {z} from 'zod';
import {LabApiError} from '../lab/labClient';

export const CreatedLearnerSessionSchema = z.object({
  learnerId: StableIdSchema,
  learnerAccessToken: z.string().min(1),
  state: LearnerKnowledgeStateSchema,
  snapshot: LearnerProgressSnapshotSchema,
  expiresAt: z.string(),
});

export type CreatedLearnerSessionResponse = z.infer<typeof CreatedLearnerSessionSchema>;

export const AdaptiveRecommendationsResponseSchema = z.object({
  recommendations: z.array(LearningRecommendationSchema),
  gaps: z.array(KnowledgeGapSchema),
  priorities: z.array(LearningPrioritySchema),
  reviewSchedule: ReviewScheduleSchema,
});

export type AdaptiveRecommendationsResponse = z.infer<
  typeof AdaptiveRecommendationsResponseSchema
>;

export const AdaptiveStudyPlanResponseSchema = z.object({
  plan: AdaptiveStudyPlanSchema,
});

export type AdaptiveStudyPlanResponse = z.infer<typeof AdaptiveStudyPlanResponseSchema>;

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
      message: `Adaptive request failed with HTTP status ${res.status}.`,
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
        message: 'Adaptive API returned malformed non-JSON content.',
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
      message: `Adaptive request failed with HTTP status ${res.status}.`,
      category: res.status === 429 ? 'rate_limit' : 'validation',
      retryable: res.status === 429,
    });
  }

  return parsed;
}

function validateOrThrow<T>(schema: z.ZodType<T>, raw: unknown, label: string): T {
  const res = schema.safeParse(raw);
  if (!res.success) {
    throw new LabApiError({
      code: 'MALFORMED_API_RESPONSE',
      message: `${label} failed runtime schema validation.`,
      category: 'provider',
      retryable: false,
    });
  }
  return res.data;
}

export async function createAdaptiveLearnerApi(
  payload: {
    displayLabel?: string;
    trainingStage?: 'pre-clinical' | 'clinical-clerkship' | 'exam-candidate' | 'self-directed';
    targetSpecialties?: string[];
    preferences?: {
      dailyAvailableMinutes?: number;
      preferredGoal?:
        | 'foundation-building'
        | 'exam-preparation'
        | 'balanced-revision'
        | 'gap-remediation';
    };
    initialTopics?: Array<{topicId: string; specialty: string}>;
  },
  signal?: AbortSignal,
): Promise<CreatedLearnerSessionResponse> {
  const res = await fetch(`${resolveApiBaseUrl()}/api/v1/adaptive/learners`, {
    method: 'POST',
    headers: {'Content-Type': 'application/json', Accept: 'application/json'},
    body: JSON.stringify(payload),
    signal,
  });
  const data = await parseJsonOrThrow(res, 'ADAPTIVE_LEARNER_CREATE_FAILED');
  return validateOrThrow(CreatedLearnerSessionSchema, data, 'Adaptive learner session response');
}

export async function fetchAdaptiveRecommendationsApi(
  learnerId: string,
  learnerAccessToken: string,
  signal?: AbortSignal,
): Promise<AdaptiveRecommendationsResponse> {
  const res = await fetch(
    `${resolveApiBaseUrl()}/api/v1/adaptive/learners/${encodeURIComponent(learnerId)}/recommendations`,
    {
      method: 'GET',
      headers: {Accept: 'application/json', 'X-Learner-Token': learnerAccessToken},
      signal,
    },
  );
  const data = await parseJsonOrThrow(res, 'ADAPTIVE_RECOMMENDATIONS_FAILED');
  return validateOrThrow(
    AdaptiveRecommendationsResponseSchema,
    data,
    'Adaptive recommendations response',
  );
}

export async function generateAdaptiveStudyPlanApi(
  learnerId: string,
  learnerAccessToken: string,
  planDate: string,
  signal?: AbortSignal,
): Promise<AdaptiveStudyPlanResponse> {
  const res = await fetch(
    `${resolveApiBaseUrl()}/api/v1/adaptive/learners/${encodeURIComponent(learnerId)}/study-plan`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-Learner-Token': learnerAccessToken,
      },
      body: JSON.stringify({planDate}),
      signal,
    },
  );
  const data = await parseJsonOrThrow(res, 'ADAPTIVE_STUDY_PLAN_FAILED');
  return validateOrThrow(AdaptiveStudyPlanResponseSchema, data, 'Adaptive study plan response');
}

export async function deleteAdaptiveLearnerApi(
  learnerId: string,
  learnerAccessToken: string,
  signal?: AbortSignal,
): Promise<void> {
  const res = await fetch(
    `${resolveApiBaseUrl()}/api/v1/adaptive/learners/${encodeURIComponent(learnerId)}`,
    {
      method: 'DELETE',
      headers: {Accept: 'application/json', 'X-Learner-Token': learnerAccessToken},
      signal,
    },
  );
  await parseJsonOrThrow(res, 'ADAPTIVE_LEARNER_DELETE_FAILED');
}

export const AdaptiveStateUpdateSchema = z.object({
  state: LearnerKnowledgeStateSchema,
  snapshot: LearnerProgressSnapshotSchema,
});

export type AdaptiveStateUpdateResponse = z.infer<typeof AdaptiveStateUpdateSchema>;

export async function recordStudyCompletionApi(
  learnerId: string,
  learnerAccessToken: string,
  payload: {
    eventType:
      | 'material-viewed'
      | 'learning-objective-introduced'
      | 'study-session-completed';
    topicId: string;
    specialty: string;
    recommendationId?: string;
  },
  signal?: AbortSignal,
): Promise<AdaptiveStateUpdateResponse> {
  const res = await fetch(
    `${resolveApiBaseUrl()}/api/v1/adaptive/learners/${encodeURIComponent(learnerId)}/events`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-Learner-Token': learnerAccessToken,
      },
      body: JSON.stringify(payload),
      signal,
    },
  );
  const data = await parseJsonOrThrow(res, 'ADAPTIVE_STUDY_EVENT_FAILED');
  return validateOrThrow(AdaptiveStateUpdateSchema, data, 'Adaptive study event response');
}

export async function ingestAdaptiveAssessmentEvidenceApi(
  learnerId: string,
  learnerAccessToken: string,
  attemptId: string,
  attemptAccessToken: string,
  signal?: AbortSignal,
): Promise<AdaptiveStateUpdateResponse> {
  const res = await fetch(
    `${resolveApiBaseUrl()}/api/v1/adaptive/learners/${encodeURIComponent(learnerId)}/assessment-evidence`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-Learner-Token': learnerAccessToken,
        'X-Attempt-Token': attemptAccessToken,
      },
      body: JSON.stringify({attemptId}),
      signal,
    },
  );
  const data = await parseJsonOrThrow(res, 'ADAPTIVE_EVIDENCE_INGEST_FAILED');
  return validateOrThrow(AdaptiveStateUpdateSchema, data, 'Adaptive evidence ingestion response');
}

export const AdaptiveReviewResponseSchema = z.object({
  state: LearnerKnowledgeStateSchema,
  schedule: ReviewScheduleSchema,
});

export type AdaptiveReviewResponse = z.infer<typeof AdaptiveReviewResponseSchema>;

export async function recordSelfReportedReviewApi(
  learnerId: string,
  learnerAccessToken: string,
  payload: {
    card: {
      id: string;
      schemaVersion: '1.0.0';
      topicId: string;
      specialty: string;
      promptSummary: string;
      sourceDocumentIds: string[];
      evidenceReferences: [];
      estimatedMinutes: number;
      createdAt: string;
      medicallyReviewed: false;
      clinicallyValidated: false;
    };
    event: {
      eventId: string;
      cardId: string;
      quality: number;
      outcomeOrigin: 'self-reported-recall';
      reviewedAt: string;
    };
  },
  signal?: AbortSignal,
): Promise<AdaptiveReviewResponse> {
  const res = await fetch(
    `${resolveApiBaseUrl()}/api/v1/adaptive/learners/${encodeURIComponent(learnerId)}/reviews`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-Learner-Token': learnerAccessToken,
      },
      body: JSON.stringify(payload),
      signal,
    },
  );
  const data = await parseJsonOrThrow(res, 'ADAPTIVE_REVIEW_FAILED');
  return validateOrThrow(AdaptiveReviewResponseSchema, data, 'Adaptive review response');
}
