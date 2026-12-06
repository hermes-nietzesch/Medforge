/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface TextNormalizationOptions {
  /**
   * Opt-in repair of lowercase hyphenated words split across line breaks (`word-\nnext`).
   * Disabled by default (`false`) because hyphenated medical terms split across line
   * breaks (e.g., `beta-\nblocker`) would otherwise lose meaningful hyphens.
   */
  repairPdfLineBreakHyphens?: boolean;
}

export interface TextNormalizationResult {
  normalizedText: string;
  transformationsApplied: string[];
  /**
   * True only when no whitespace collapse, hyphen repair, Unicode normalization,
   * line-ending change, or empty-section removal altered raw character offsets.
   * Whenever false, evidence spans reference `utf16-document-normalized` rather than
   * raw source coordinates.
   */
  exactRawMappingPreserved: boolean;
  mappingLimitations: string[];
}

/**
 * Conservatively normalizes educational medical text while preserving decimals,
 * negative numbers, dosage units, medical symbols (e.g., µg, °C, ≤, ≥, ±),
 * abbreviations, and inline hyphens (e.g., beta-blocker, T-cell, COVID-19, 5-FU).
 */
export function normalizeEducationalText(
  rawText: string,
  options: TextNormalizationOptions = {},
): TextNormalizationResult {
  const transformationsApplied: string[] = [];
  const mappingLimitations: string[] = [];

  let text = rawText.normalize('NFC');
  if (text !== rawText) {
    transformationsApplied.push('unicode-nfc');
    mappingLimitations.push(
      'Unicode NFC canonicalization altered UTF-16 code units; exact raw character offsets may differ.',
    );
  }

  const beforeLineEndings = text;
  text = text.replace(/\r\n?/g, '\n');
  if (text !== beforeLineEndings) {
    transformationsApplied.push('normalize-line-endings');
    if (text.length !== beforeLineEndings.length) {
      mappingLimitations.push(
        'CRLF line-ending normalization changed character counts; exact raw-to-normalized coordinate mapping is unavailable.',
      );
    }
  }

  if (options.repairPdfLineBreakHyphens === true) {
    const beforeHyphenRepair = text;
    text = text.replace(/([a-z]{2,})-\n([a-z]{2,})/g, '$1$2');
    if (text !== beforeHyphenRepair) {
      transformationsApplied.push('repair-pdf-line-break-hyphenation');
      mappingLimitations.push(
        'Opt-in PDF line-break dehyphenation joined lowercase hyphenated breaks (removing 2 characters per join and potentially merging hyphenated terms split across line breaks); character offsets track utf16-document-normalized.',
      );
    }
  }

  // Normalize horizontal spaces/tabs/NBSP cleanly line-by-line without altering medical symbols or hyphens.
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
    mappingLimitations.push(
      'Whitespace collapsing and trimming altered character counts; spans reference utf16-document-normalized coordinates rather than exact raw coordinates.',
    );
  }

  const exactRawMappingPreserved = text === rawText;
  if (!exactRawMappingPreserved && mappingLimitations.length === 0) {
    mappingLimitations.push(
      'Normalized text differs from raw source text; evidence spans reference utf16-document-normalized coordinates.',
    );
  }

  return {
    normalizedText: text,
    transformationsApplied,
    exactRawMappingPreserved,
    mappingLimitations,
  };
}
