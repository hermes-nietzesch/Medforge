/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {ProviderError} from '@medforge/providers';

/**
 * Runtime guard preventing server-only provider adapters or orchestration
 * from executing inside browser or DOM-like global environments.
 */
export function assertServerRuntime(componentName: string): void {
  const g = globalThis as {
    window?: unknown;
    document?: unknown;
    process?: {versions?: {node?: string}};
  };

  if (typeof g.window !== 'undefined' || typeof g.document !== 'undefined') {
    throw new ProviderError({
      code: 'BROWSER_EXECUTION_FORBIDDEN',
      message: `${componentName} is restricted to server-side Node.js runtimes and cannot execute in a browser environment.`,
      category: 'configuration',
      retryable: false,
      details: {component: componentName},
    });
  }

  if (typeof g.process?.versions?.node !== 'string') {
    throw new ProviderError({
      code: 'SERVER_RUNTIME_REQUIRED',
      message: `${componentName} requires a server-side Node.js runtime.`,
      category: 'configuration',
      retryable: false,
      details: {component: componentName},
    });
  }
}
