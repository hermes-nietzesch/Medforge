/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {createDefaultRegistry, ProviderError} from '@medforge/providers';

const registry = createDefaultRegistry();
const available = registry.listMetadata();
const resolvedDefault = registry.resolve();

let missingProviderError: string | null = null;
try {
  registry.resolve('anthropic');
} catch (err) {
  if (err instanceof ProviderError) {
    missingProviderError = `${err.structured.code}: ${err.structured.message}`;
  }
}

console.log(
  JSON.stringify(
    {
      example: 'provider-registry-selection',
      registeredCount: available.length,
      defaultProviderId: resolvedDefault.identity.id,
      availableProviders: available.map((p) => ({
        id: p.identity.id,
        isMock: p.identity.isMock,
        requiresCredentials: p.capabilities.requiresCredentials,
      })),
      missingExplicitLookupResult: missingProviderError,
    },
    null,
    2,
  ),
);
