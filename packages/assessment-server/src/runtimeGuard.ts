/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {ProviderError} from '@medforge/providers';

/**
 * Runtime defense-in-depth safeguard blocking accidental execution of
 * server-only AI assessment generation or answer-key administration inside browser runtimes.
 */
export function assertAssessmentServerRuntime(context: string): void {
  const g = globalThis as Record<string, unknown>;
  if (typeof g.window !== 'undefined' || typeof g.document !== 'undefined') {
    throw new ProviderError({
      code: 'BROWSER_EXECUTION_FORBIDDEN',
      message: `${context} cannot execute in a browser environment; assessment generation and server-side answer keys run server-side only.`,
      category: 'configuration',
      retryable: false,
      details: {context},
    });
  }
}
