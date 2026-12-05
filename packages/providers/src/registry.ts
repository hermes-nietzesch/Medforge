/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {ProviderError} from './errors.js';
import {createMockProvider} from './mockProvider.js';
import {
  AIProvider,
  ProviderCapabilities,
  ProviderConfigBoundary,
  ProviderIdentity,
} from './types.js';

export interface ProviderMetadataSummary {
  identity: ProviderIdentity;
  capabilities: ProviderCapabilities;
  configBoundary: ProviderConfigBoundary;
}

/**
 * Explicit registry for provider selection without silent cross-provider fallbacks.
 */
export class ProviderRegistry {
  private readonly providers = new Map<string, AIProvider>();
  private defaultProviderId: string | undefined;

  constructor(initialProviders: readonly AIProvider[] = [], defaultProviderId?: string) {
    for (const provider of initialProviders) {
      this.register(provider);
    }
    if (defaultProviderId !== undefined) {
      if (!this.providers.has(defaultProviderId)) {
        throw new ProviderError({
          code: 'PROVIDER_NOT_FOUND',
          message: `Default provider "${defaultProviderId}" is not registered.`,
          category: 'configuration',
          retryable: false,
        });
      }
      this.defaultProviderId = defaultProviderId;
    } else if (initialProviders.length > 0) {
      this.defaultProviderId = initialProviders[0].identity.id;
    }
  }

  register(provider: AIProvider): void {
    this.providers.set(provider.identity.id, provider);
    if (!this.defaultProviderId) {
      this.defaultProviderId = provider.identity.id;
    }
  }

  setDefault(providerId: string): void {
    if (!this.providers.has(providerId)) {
      throw new ProviderError({
        code: 'PROVIDER_NOT_FOUND',
        message: `Cannot set default provider: "${providerId}" is not registered.`,
        category: 'configuration',
        retryable: false,
      });
    }
    this.defaultProviderId = providerId;
  }

  getDefaultId(): string | undefined {
    return this.defaultProviderId;
  }

  has(providerId: string): boolean {
    return this.providers.has(providerId);
  }

  get(providerId: string): AIProvider | undefined {
    return this.providers.get(providerId);
  }

  /**
   * Resolves an explicit provider ID (or the configured default if omitted).
   * Never silently falls back to a different provider when an explicit ID is missing.
   */
  resolve(providerId?: string): AIProvider {
    const targetId = providerId ?? this.defaultProviderId;
    if (!targetId) {
      throw new ProviderError({
        code: 'PROVIDER_NOT_CONFIGURED',
        message: 'No AI provider is registered in ProviderRegistry.',
        category: 'configuration',
        retryable: false,
      });
    }

    const provider = this.providers.get(targetId);
    if (!provider) {
      throw new ProviderError({
        code: 'PROVIDER_NOT_FOUND',
        message: `Requested AI provider "${targetId}" is not registered or enabled.`,
        category: 'configuration',
        retryable: false,
        details: {requestedProviderId: targetId},
      });
    }

    return provider;
  }

  listMetadata(): ProviderMetadataSummary[] {
    return Array.from(this.providers.values()).map((provider) => ({
      identity: provider.identity,
      capabilities: provider.capabilities,
      configBoundary: provider.configBoundary,
    }));
  }
}

export function createDefaultRegistry(): ProviderRegistry {
  return new ProviderRegistry([createMockProvider()], 'mock');
}
