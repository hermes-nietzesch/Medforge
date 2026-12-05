/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {ProviderError} from '@medforge/providers';

/**
 * Runtime defense-in-depth safeguard blocking accidental execution of
 * server-only document parsing or AI enrichment inside browser runtimes.
 */
export function assertKnowledgeServerRuntime(context: string): void {
  const g = globalThis as Record<string, unknown>;
  if (typeof g.window !== 'undefined' || typeof g.document !== 'undefined') {
    throw new ProviderError({
      code: 'BROWSER_EXECUTION_FORBIDDEN',
      message: `${context} cannot execute in a browser environment; binary parsing and AI enrichment run server-side only.`,
      category: 'configuration',
      retryable: false,
      details: {context},
    });
  }
}
