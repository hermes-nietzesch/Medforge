/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  AIProviderRequest,
  AIProviderResponse,
  AIProviderResponseSchema,
  StructuredError,
  StructuredErrorSchema,
} from '@medforge/schemas';

export interface ApiProviderSummary {
  id: string;
  displayName: string;
  mode: 'mock' | 'live';
  configured: boolean;
  enabled: boolean;
  requiresCredentials: boolean;
  model: string | null;
}

export interface ProvidersListResponse {
  status: string;
  educationalUseOnly: boolean;
  clinicallyValidated: boolean;
  liveAiEnabled: boolean;
  defaultProvider: string;
  providers: ApiProviderSummary[];
}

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

export async function fetchAvailableProviders(signal?: AbortSignal): Promise<ProvidersListResponse> {
  const res = await fetch(`${resolveApiBaseUrl()}/api/v1/providers`, {
    method: 'GET',
    headers: {Accept: 'application/json'},
    signal,
  });

  if (!res.ok) {
    throw new MentorApiError({
      code: 'PROVIDERS_FETCH_FAILED',
      message: `Unable to load provider availability (HTTP ${res.status}).`,
      category: 'provider',
      retryable: true,
    });
  }

  return (await res.json()) as ProvidersListResponse;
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

  const payload = (await res.json()) as {error?: unknown} | unknown;

  if (!res.ok) {
    const errPayload = (payload as {error?: unknown})?.error;
    const parsedErr = StructuredErrorSchema.safeParse(errPayload);
    if (parsedErr.success) {
      throw new MentorApiError(parsedErr.data);
    }
    throw new MentorApiError({
      code: 'API_REQUEST_FAILED',
      message: `Mentor request failed with HTTP status ${res.status}.`,
      category: 'provider',
      retryable: false,
    });
  }

  return AIProviderResponseSchema.parse(payload);
}
