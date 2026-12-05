/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  AIProviderResponse,
  AIProviderResponseSchema,
  DocumentChunk,
  KnowledgeIngestApiResponse,
  KnowledgeIngestApiResponseSchema,
  RetrievalResult,
  RetrievalResultSchema,
  SourceDocument,
  StructuredError,
  StructuredErrorSchema,
} from '@medforge/schemas';

export type LabIngestSuccessPayload = KnowledgeIngestApiResponse;

export class LabApiError extends Error {
  readonly structured: StructuredError;

  constructor(structured: StructuredError) {
    super(structured.message);
    this.name = 'LabApiError';
    this.structured = structured;
  }
}

function resolveApiBaseUrl(): string {
  const configured = (import.meta as unknown as {env?: {VITE_API_BASE_URL?: string}}).env
    ?.VITE_API_BASE_URL;
  return configured ? configured.replace(/\/+$/, '') : '';
}

async function parseJsonSafely(res: Response): Promise<{ok: true; data: unknown} | {ok: false}> {
  let rawText: string;
  try {
    rawText = await res.text();
  } catch {
    return {ok: false};
  }
  if (!rawText.trim()) {
    return {ok: false};
  }
  try {
    return {ok: true, data: JSON.parse(rawText) as unknown};
  } catch {
    return {ok: false};
  }
}

export async function ingestLabDocument(
  payload: {
    fileName?: string;
    mimeType?: string;
    title?: string;
    specialty?: string;
    contentText?: string;
    contentBase64?: string;
  },
  signal?: AbortSignal,
): Promise<LabIngestSuccessPayload> {
  const res = await fetch(`${resolveApiBaseUrl()}/api/v1/knowledge/ingest`, {
    method: 'POST',
    headers: {'Content-Type': 'application/json', Accept: 'application/json'},
    body: JSON.stringify(payload),
    signal,
  });

  const parsedJson = await parseJsonSafely(res);

  if (!res.ok) {
    if (res.status === 422 && parsedJson.ok) {
      const ingestionAttempt = KnowledgeIngestApiResponseSchema.safeParse(parsedJson.data);
      if (ingestionAttempt.success) {
        return ingestionAttempt.data;
      }
    }
    if (parsedJson.ok && typeof parsedJson.data === 'object' && parsedJson.data !== null) {
      const errObj = StructuredErrorSchema.safeParse((parsedJson.data as {error?: unknown}).error);
      if (errObj.success) {
        throw new LabApiError(errObj.data);
      }
    }
    throw new LabApiError({
      code: 'INGESTION_REQUEST_FAILED',
      message: `Document ingestion failed with HTTP status ${res.status}.`,
      category: 'validation',
      retryable: false,
    });
  }

  if (!parsedJson.ok) {
    throw new LabApiError({
      code: 'MALFORMED_API_RESPONSE',
      message: 'Backend returned malformed non-JSON ingestion data.',
      category: 'provider',
      retryable: false,
    });
  }

  const validated = KnowledgeIngestApiResponseSchema.safeParse(parsedJson.data);
  if (!validated.success) {
    throw new LabApiError({
      code: 'MALFORMED_API_RESPONSE',
      message: 'Ingestion response failed runtime schema validation.',
      category: 'provider',
      retryable: false,
    });
  }

  return validated.data;
}

export async function retrieveLabChunks(
  input: {
    documents: SourceDocument[];
    chunks: DocumentChunk[];
    query: string;
    limit?: number;
  },
  signal?: AbortSignal,
): Promise<RetrievalResult> {
  const res = await fetch(`${resolveApiBaseUrl()}/api/v1/knowledge/retrieve`, {
    method: 'POST',
    headers: {'Content-Type': 'application/json', Accept: 'application/json'},
    body: JSON.stringify(input),
    signal,
  });

  const parsedJson = await parseJsonSafely(res);

  if (!res.ok) {
    if (parsedJson.ok && typeof parsedJson.data === 'object' && parsedJson.data !== null) {
      const errObj = StructuredErrorSchema.safeParse((parsedJson.data as {error?: unknown}).error);
      if (errObj.success) {
        throw new LabApiError(errObj.data);
      }
    }
    throw new LabApiError({
      code: 'RETRIEVAL_REQUEST_FAILED',
      message: `Retrieval failed with HTTP status ${res.status}.`,
      category: 'provider',
      retryable: false,
    });
  }

  if (!parsedJson.ok) {
    throw new LabApiError({
      code: 'MALFORMED_API_RESPONSE',
      message: 'Backend returned malformed non-JSON retrieval data.',
      category: 'provider',
      retryable: false,
    });
  }

  const validated = RetrievalResultSchema.safeParse(parsedJson.data);
  if (!validated.success) {
    throw new LabApiError({
      code: 'MALFORMED_API_RESPONSE',
      message: 'Retrieval response failed runtime schema validation.',
      category: 'provider',
      retryable: false,
    });
  }

  return validated.data;
}

export async function runMockKnowledgeEnrichment(
  requestId: string,
  documentTitle: string,
  excerptText: string,
  signal?: AbortSignal,
): Promise<AIProviderResponse> {
  const res = await fetch(`${resolveApiBaseUrl()}/api/v1/ai/execute`, {
    method: 'POST',
    headers: {'Content-Type': 'application/json', Accept: 'application/json'},
    body: JSON.stringify({
      requestId,
      providerId: 'mock',
      task: 'knowledge-extraction',
      prompt: `Summarize educational study concepts from "${documentTitle}"`,
      contextText: excerptText.slice(0, 1200),
      topicIds: [],
    }),
    signal,
  });

  const parsedJson = await parseJsonSafely(res);

  if (!res.ok) {
    if (parsedJson.ok && typeof parsedJson.data === 'object' && parsedJson.data !== null) {
      const errObj = StructuredErrorSchema.safeParse((parsedJson.data as {error?: unknown}).error);
      if (errObj.success) {
        throw new LabApiError(errObj.data);
      }
    }
    throw new LabApiError({
      code: 'ENRICHMENT_REQUEST_FAILED',
      message: `Mock enrichment failed with HTTP status ${res.status}.`,
      category: 'provider',
      retryable: false,
    });
  }

  if (!parsedJson.ok) {
    throw new LabApiError({
      code: 'MALFORMED_API_RESPONSE',
      message: 'Backend returned non-JSON mock enrichment output.',
      category: 'provider',
      retryable: false,
    });
  }

  const validated = AIProviderResponseSchema.safeParse(parsedJson.data);
  if (!validated.success || validated.data.requestId !== requestId) {
    throw new LabApiError({
      code: 'MALFORMED_API_RESPONSE',
      message: 'Mock enrichment payload failed runtime schema or request correlation check.',
      category: 'provider',
      retryable: false,
    });
  }

  return validated.data;
}
