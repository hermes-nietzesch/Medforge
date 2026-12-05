/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {ExtractedPage} from '@medforge/schemas';

export interface SpanPageRange {
  pageStart: number;
  pageEnd: number;
}

/**
 * Resolves the exact [pageStart, pageEnd] range covered by a document-normalized
 * UTF-16 span, skipping empty pages whose startOffset === endOffset.
 */
export function resolveSpanPageRange(
  pages: readonly ExtractedPage[],
  startOffset: number,
  endOffset: number,
): SpanPageRange | null {
  if (endOffset <= startOffset) {
    return null;
  }

  let pageStart: number | undefined;
  let pageEnd: number | undefined;

  for (const page of pages) {
    if (page.endOffset === page.startOffset) {
      continue;
    }
    if (page.endOffset > startOffset && page.startOffset < endOffset) {
      if (pageStart === undefined || page.pageNumber < pageStart) {
        pageStart = page.pageNumber;
      }
      if (pageEnd === undefined || page.pageNumber > pageEnd) {
        pageEnd = page.pageNumber;
      }
    }
  }

  if (pageStart === undefined || pageEnd === undefined) {
    return null;
  }

  return {pageStart, pageEnd};
}

/**
 * Builds truthful page attribution fields for an EvidenceReference: sets single `pageNumber`
 * ONLY when the evidence span lies completely on a single page, and omits `pageNumber`
 * while preserving `pageStart`..`pageEnd` for multi-page spans.
 */
export function buildEvidencePageFields(range: SpanPageRange): {
  pageNumber?: number;
  pageStart: number;
  pageEnd: number;
} {
  if (range.pageStart === range.pageEnd) {
    return {
      pageNumber: range.pageStart,
      pageStart: range.pageStart,
      pageEnd: range.pageEnd,
    };
  }
  return {
    pageStart: range.pageStart,
    pageEnd: range.pageEnd,
  };
}
