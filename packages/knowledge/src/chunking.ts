/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {DocumentChunk, DocumentChunkSchema, ExtractedPage, SourceDocument} from '@medforge/schemas';
import {sha256Hex} from './hash.js';

export interface ChunkingOptions {
  maxChunkChars?: number;
  overlapChars?: number;
}

const DEFAULT_MAX_CHUNK_CHARS = 900;
const DEFAULT_OVERLAP_CHARS = 120;

const NON_SPLITTING_ABBREVIATIONS = [
  'dr.',
  'mr.',
  'mrs.',
  'ms.',
  'prof.',
  'vs.',
  'e.g.',
  'i.e.',
  'approx.',
  'fig.',
  'etc.',
  'no.',
];

interface TextUnit {
  start: number;
  end: number;
  heading?: string;
}

function endsWithMedicalAbbreviation(sliceLower: string): boolean {
  return NON_SPLITTING_ABBREVIATIONS.some((abbr) => sliceLower.endsWith(abbr));
}

function findParagraphRanges(text: string): Array<{start: number; end: number}> {
  const ranges: Array<{start: number; end: number}> = [];
  const separatorRegex = /\n\s*\n+/g;
  let cursor = 0;

  let match: RegExpExecArray | null;
  while ((match = separatorRegex.exec(text)) !== null) {
    const segStart = cursor;
    const segEnd = match.index;
    const trimmed = trimRange(text, segStart, segEnd);
    if (trimmed) {
      ranges.push(trimmed);
    }
    cursor = match.index + match[0].length;
  }

  const tail = trimRange(text, cursor, text.length);
  if (tail) {
    ranges.push(tail);
  }

  return ranges;
}

function trimRange(
  text: string,
  start: number,
  end: number,
): {start: number; end: number} | null {
  let s = start;
  let e = end;
  while (s < e && /\s/.test(text[s])) s += 1;
  while (e > s && /\s/.test(text[e - 1])) e -= 1;
  return e > s ? {start: s, end: e} : null;
}

function splitLongSpanHard(
  text: string,
  start: number,
  end: number,
  maxChars: number,
): Array<{start: number; end: number}> {
  const result: Array<{start: number; end: number}> = [];
  let cursor = start;
  while (cursor < end) {
    while (cursor < end && /\s/.test(text[cursor])) cursor += 1;
    if (cursor >= end) break;

    if (end - cursor <= maxChars) {
      const trimmed = trimRange(text, cursor, end);
      if (trimmed) result.push(trimmed);
      break;
    }

    let splitAt = cursor + maxChars;
    const lastSpace = text.lastIndexOf(' ', splitAt);
    if (lastSpace > cursor + Math.floor(maxChars * 0.4)) {
      splitAt = lastSpace;
    }

    const trimmed = trimRange(text, cursor, splitAt);
    if (trimmed) {
      result.push(trimmed);
      cursor = trimmed.end;
    } else {
      result.push({start: cursor, end: cursor + maxChars});
      cursor += maxChars;
    }
  }
  return result;
}

function splitParagraphIntoSentenceRanges(
  text: string,
  paraStart: number,
  paraEnd: number,
  maxChars: number,
): Array<{start: number; end: number}> {
  const rawParagraph = text.slice(paraStart, paraEnd);
  if (rawParagraph.length <= maxChars) {
    return [{start: paraStart, end: paraEnd}];
  }

  const sentenceRanges: Array<{start: number; end: number}> = [];
  let segStart = paraStart;

  for (let i = paraStart; i < paraEnd; i += 1) {
    const ch = text[i];
    const isLineBreak = ch === '\n';
    const isPunctuationEnd =
      (ch === '.' || ch === '?' || ch === '!') &&
      (i + 1 === paraEnd || /\s/.test(text[i + 1]));

    if (isPunctuationEnd && ch === '.') {
      const prevChar = i > paraStart ? text[i - 1] : '';
      const nextChar = i + 1 < paraEnd ? text[i + 1] : '';
      // Never split inside decimal numbers like "3.5" or abbreviations like "e.g." / "Dr."
      if (/\d/.test(prevChar) && /\d/.test(nextChar)) {
        continue;
      }
      const prefixLower = text.slice(Math.max(paraStart, i - 10), i + 1).toLowerCase();
      if (endsWithMedicalAbbreviation(prefixLower)) {
        continue;
      }
    }

    if (isLineBreak || isPunctuationEnd) {
      const seg = trimRange(text, segStart, i + (isLineBreak ? 0 : 1));
      if (seg) {
        if (seg.end - seg.start > maxChars) {
          sentenceRanges.push(...splitLongSpanHard(text, seg.start, seg.end, maxChars));
        } else {
          sentenceRanges.push(seg);
        }
      }
      segStart = i + 1;
    }
  }

  const tail = trimRange(text, segStart, paraEnd);
  if (tail) {
    if (tail.end - tail.start > maxChars) {
      sentenceRanges.push(...splitLongSpanHard(text, tail.start, tail.end, maxChars));
    } else {
      sentenceRanges.push(tail);
    }
  }

  return sentenceRanges;
}

function resolvePageRange(
  pages: readonly ExtractedPage[],
  startOffset: number,
  endOffset: number,
): {pageStart: number; pageEnd: number} {
  let pageStart: number | undefined;
  let pageEnd: number | undefined;

  for (const page of pages) {
    if (page.endOffset > startOffset && page.startOffset < endOffset) {
      if (pageStart === undefined || page.pageNumber < pageStart) {
        pageStart = page.pageNumber;
      }
      if (pageEnd === undefined || page.pageNumber > pageEnd) {
        pageEnd = page.pageNumber;
      }
    }
  }

  if (pageStart !== undefined && pageEnd !== undefined) {
    return {pageStart, pageEnd};
  }

  return {
    pageStart: pages[0]?.pageNumber ?? 1,
    pageEnd: pages[0]?.pageNumber ?? 1,
  };
}

function countRoughTokens(text: string): number {
  const matches = text.match(/[a-zA-Z0-9]+(?:-[a-zA-Z0-9]+)*/g);
  return matches && matches.length > 0 ? matches.length : Math.max(1, text.split(/\s+/).length);
}

/**
 * deterministically splits a SourceDocument into bounded chunks whose `span` coordinates
 * always slice exact substrings from `document.normalizedText`, preserving section headings
 * and page attribution across multi-page documents.
 */
export function chunkSourceDocument(
  document: SourceDocument,
  options: ChunkingOptions = {},
): DocumentChunk[] {
  const maxChunkChars = Math.min(4000, Math.max(100, options.maxChunkChars ?? DEFAULT_MAX_CHUNK_CHARS));
  const overlapChars = Math.max(0, Math.min(options.overlapChars ?? DEFAULT_OVERLAP_CHARS, maxChunkChars - 20));

  const text = document.normalizedText;
  const paragraphRanges = findParagraphRanges(text);

  const units: TextUnit[] = [];
  let activeHeading: string | undefined;

  for (const para of paragraphRanges) {
    const paraText = text.slice(para.start, para.end);
    const firstLine = paraText.split('\n')[0]?.trim() ?? '';
    const headingMatch = /^#{1,6}\s+(.+)$/.exec(firstLine);
    if (headingMatch) {
      activeHeading = headingMatch[1].trim();
    }

    const sentenceRanges = splitParagraphIntoSentenceRanges(text, para.start, para.end, maxChunkChars);
    for (const seg of sentenceRanges) {
      units.push({
        start: seg.start,
        end: seg.end,
        heading: activeHeading,
      });
    }
  }

  if (units.length === 0) {
    return [];
  }

  const chunkBounds: Array<{start: number; end: number; heading?: string}> = [];
  let windowStartUnitIdx = 0;

  while (windowStartUnitIdx < units.length) {
    const startOffset = units[windowStartUnitIdx].start;
    let endOffset = units[windowStartUnitIdx].end;
    let heading = units[windowStartUnitIdx].heading;
    let endUnitIdx = windowStartUnitIdx;

    while (endUnitIdx + 1 < units.length) {
      const candidateEnd = units[endUnitIdx + 1].end;
      if (candidateEnd - startOffset <= maxChunkChars) {
        endUnitIdx += 1;
        endOffset = candidateEnd;
        heading = heading ?? units[endUnitIdx].heading;
      } else {
        break;
      }
    }

    chunkBounds.push({start: startOffset, end: endOffset, heading});

    if (endUnitIdx >= units.length - 1) {
      break;
    }

    if (overlapChars === 0) {
      windowStartUnitIdx = endUnitIdx + 1;
      continue;
    }

    // Step backward across units inside this chunk so overlap never breaks
    // provenance or invents unaligned substrings.
    let nextStartIdx = endUnitIdx + 1;
    const minAllowedStartOffset = Math.max(startOffset + 1, endOffset - overlapChars);
    while (
      nextStartIdx - 1 > windowStartUnitIdx &&
      units[nextStartIdx - 1].start >= minAllowedStartOffset &&
      units[endUnitIdx + 1].end - units[nextStartIdx - 1].start <= maxChunkChars
    ) {
      nextStartIdx -= 1;
    }

    if (nextStartIdx <= windowStartUnitIdx) {
      nextStartIdx = windowStartUnitIdx + 1;
    }
    windowStartUnitIdx = nextStartIdx;
  }

  return chunkBounds.map((bound, index) => {
    const chunkText = text.slice(bound.start, bound.end);
    const chunkHash = sha256Hex(chunkText);
    const {pageStart, pageEnd} = resolvePageRange(document.pages, bound.start, bound.end);

    return DocumentChunkSchema.parse({
      id: `chunk-${index}-${chunkHash.slice(0, 12)}`,
      documentId: document.id,
      documentHash: document.contentHash,
      chunkHash,
      chunkIndex: index,
      text: chunkText,
      span: {
        startOffset: bound.start,
        endOffset: bound.end,
        coordinateSystem: 'utf16-document-normalized',
      },
      pageStart,
      pageEnd,
      sectionHeading: bound.heading,
      tokenCount: countRoughTokens(chunkText),
      specialty: document.metadata.specialty,
    });
  });
}
