/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface TextNormalizationResult {
  normalizedText: string;
  transformationsApplied: string[];
  /**
   * True only when no whitespace collapse, hyphen repair, or empty-section removal
   * altered raw character offsets. Whenever false, evidence spans reference
   * `utf16-document-normalized` rather than raw source coordinates.
   */
  exactRawMappingPreserved: boolean;
  mappingLimitations: string[];
}

/**
 * Deterministically normalizes educational medical text while preserving decimals,
 * dosage units, medical symbols (e.g., µg, °C, ≤, ≥, ±), abbreviations, and inline hyphens.
 */
export function normalizeEducationalText(rawText: string): TextNormalizationResult {
  const transformationsApplied: string[] = [];
  const mappingLimitations: string[] = [];

  let text = rawText.normalize('NFC');
  if (text !== rawText) {
    transformationsApplied.push('unicode-nfc');
  }

  const beforeLineEndings = text;
  text = text.replace(/\r\n?/g, '\n');
  if (text !== beforeLineEndings) {
    transformationsApplied.push('normalize-line-endings');
  }

  // Repair unambiguous lowercase word hyphenation split across line breaks in PDFs,
  // preserving inline medical terms (e.g., beta-blocker, T-cell, COVID-19, 5-FU).
  const beforeHyphenRepair = text;
  text = text.replace(/([a-z]{2,})-\n([a-z]{2,})/g, '$1$2');
  if (text !== beforeHyphenRepair) {
    transformationsApplied.push('repair-pdf-line-break-hyphenation');
    mappingLimitations.push(
      'Hyphenated line breaks removed 2 characters per join; character offsets track normalized text.',
    );
  }

  // Normalize horizontal spaces/tabs/NBSP cleanly line-by-line without stripping medical symbols.
  const beforeWhitespace = text;
  const cleanedLines = text
    .split('\n')
    .map((line) => line.replace(/[\t\u00A0 ]+/g, ' ').trim());

  // Drop empty Markdown headings (e.g. "##" with no body/heading text)
  const nonEmptyHeadingLines = cleanedLines.filter((line) => !/^#{1,6}\s*$/.test(line));
  if (nonEmptyHeadingLines.length !== cleanedLines.length) {
    transformationsApplied.push('remove-empty-headings');
    mappingLimitations.push('Empty Markdown headings were removed.');
  }

  text = nonEmptyHeadingLines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  if (text !== beforeWhitespace) {
    transformationsApplied.push('collapse-whitespace-and-blank-sections');
    if (mappingLimitations.length === 0) {
      mappingLimitations.push(
        'Whitespace collapsing and trimming altered character counts; spans reference utf16-document-normalized coordinates.',
      );
    }
  }

  return {
    normalizedText: text,
    transformationsApplied,
    exactRawMappingPreserved: text === rawText,
    mappingLimitations,
  };
}
