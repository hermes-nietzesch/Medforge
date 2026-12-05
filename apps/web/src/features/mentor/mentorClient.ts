/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  AIProviderRequest,
  AIProviderResponse,
  AIProviderResponseSchema,
  ProviderAvailabilitySummary,
  ProvidersListResponse,
  ProvidersListResponseSchema,
  StructuredError,
  StructuredErrorSchema,
} from '@medforge/schemas';

export type ApiProviderSummary = ProviderAvailabilitySummary;
export type {ProvidersListResponse};

export class MentorApiError extends Error {
  readonly structured: StructuredError;

  constructor(structured: StructuredError) {
    super(structured.message);
    this.name = 'MentorApiError';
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

export async function fetchAvailableProviders(signal?: AbortSignal): Promise<ProvidersListResponse> {
  const res = await fetch(`${resolveApiBaseUrl()}/api/v1/providers`, {
    method: 'GET',
    headers: {Accept: 'application/json'},
    signal,
  });

  const jsonResult = await parseJsonSafely(res);

  if (!res.ok) {
    if (jsonResult.ok && typeof jsonResult.data === 'object' && jsonResult.data !== null) {
      const parsedErr = StructuredErrorSchema.safeParse(
        (jsonResult.data as {error?: unknown}).error,
      );
      if (parsedErr.success) {
        throw new MentorApiError(parsedErr.data);
      }
    }
    throw new MentorApiError({
      code: 'PROVIDERS_FETCH_FAILED',
      message: `Unable to load provider availability (HTTP ${res.status}).`,
      category: 'provider',
      retryable: true,
    });
  }

  if (!jsonResult.ok) {
    throw new MentorApiError({
      code: 'MALFORMED_API_RESPONSE',
      message: 'Backend returned malformed non-JSON provider availability data.',
      category: 'provider',
      retryable: false,
    });
  }

  const validated = ProvidersListResponseSchema.safeParse(jsonResult.data);
  if (!validated.success) {
    throw new MentorApiError({
      code: 'MALFORMED_API_RESPONSE',
      message: 'Provider availability payload failed runtime schema validation.',
      category: 'provider',
      retryable: false,
    });
  }

  return validated.data;
}

export async function executeMentorRequest(
  request: AIProviderRequest,
  signal?: AbortSignal,
): Promise<AIProviderResponse> {
  const res = await fetch(`${resolveApiBaseUrl()}/api/v1/ai/execute`, {
    method: 'POST',
    headers: {'Content-Type': 'application/json', Accept: 'application/json'},
    body: JSON.stringify(request),
    signal,
  });

  const jsonResult = await parseJsonSafely(res);

  if (!res.ok) {
    if (jsonResult.ok && typeof jsonResult.data === 'object' && jsonResult.data !== null) {
      const errPayload = (jsonResult.data as {error?: unknown}).error;
      const parsedErr = StructuredErrorSchema.safeParse(errPayload);
      if (parsedErr.success) {
        throw new MentorApiError(parsedErr.data);
      }
    }
    throw new MentorApiError({
      code: 'API_REQUEST_FAILED',
      message: `Mentor request failed with HTTP status ${res.status}.`,
      category: 'provider',
      retryable: false,
    });
  }

  if (!jsonResult.ok) {
    throw new MentorApiError({
      code: 'MALFORMED_API_RESPONSE',
      message: 'Backend returned non-JSON output for AI execution.',
      category: 'provider',
      retryable: false,
    });
  }

  const parsedResponse = AIProviderResponseSchema.safeParse(jsonResult.data);
  if (!parsedResponse.success) {
    throw new MentorApiError({
      code: 'MALFORMED_API_RESPONSE',
      message: 'Backend AI response failed runtime schema validation.',
      category: 'provider',
      retryable: false,
    });
  }

  if (parsedResponse.data.requestId !== request.requestId) {
    throw new MentorApiError({
      code: 'MISMATCHED_RESPONSE_ID',
      message: 'Backend returned a response for a different request identifier.',
      category: 'provider',
      retryable: false,
    });
  }

  return parsedResponse.data;
}
