/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  AIProviderRequest,
  AIProviderResponse,
  AIProviderTask,
  StructuredError,
} from '@medforge/schemas';

export interface ProviderIdentity {
  id: string;
  displayName: string;
  vendor: string;
  isMock: boolean;
}

export interface ProviderCapabilities {
  supportedTasks: readonly AIProviderTask[];
  supportsStreaming: boolean;
  supportsCancellation: boolean;
  requiresCredentials: boolean;
  maxContextTokens: number;
}

/**
 * Declarative configuration metadata describing a provider's intended execution boundary.
 * Note: This interface is descriptive metadata only and does not itself enforce runtime
 * or bundler-level credential isolation. Enforceable server-only isolation is planned for Sprint 1.
 */
export interface ProviderConfigBoundary {
  serverSideOnly: boolean;
  credentialEnvVar: string | null;
  allowsClientExecution: boolean;
}

export interface ProviderExecutionOptions {
  signal?: AbortSignal;
}

export interface AIProvider {
  readonly identity: ProviderIdentity;
  readonly capabilities: ProviderCapabilities;
  readonly configBoundary: ProviderConfigBoundary;
  execute(
    request: AIProviderRequest,
    options?: ProviderExecutionOptions,
  ): Promise<AIProviderResponse>;
}

export type ProviderErrorDetails = StructuredError;
