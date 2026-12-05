/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {StructuredError, StructuredErrorSchema} from '@medforge/schemas';

export class ProviderError extends Error {
  readonly structured: StructuredError;

  constructor(error: StructuredError) {
    const validated = StructuredErrorSchema.parse(error);
    super(validated.message);
    this.name = 'ProviderError';
    this.structured = validated;
  }
}
