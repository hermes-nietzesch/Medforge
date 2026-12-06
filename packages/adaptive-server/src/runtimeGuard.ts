/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {ProviderError} from '@medforge/providers';

/**
 * Runtime guard preventing `@medforge/adaptive-server` from executing in browser
 * environments so server-side learner ownership stores remain isolated to Node.js.
 */
export function assertAdaptiveServerRuntime(operation: string): void {
  const g = globalThis as Record<string, unknown>;
  if (typeof g.window !== 'undefined' || typeof g.document !== 'undefined') {
    throw new ProviderError({
      code: 'BROWSER_EXECUTION_FORBIDDEN',
      message: `${operation} is restricted to server-side Node.js runtimes and cannot run in browser environments.`,
      category: 'configuration',
      retryable: false,
    });
  }
}
