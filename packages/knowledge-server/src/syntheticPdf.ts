/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface SyntheticPdfOptions {
  title?: string;
  encrypted?: boolean;
  imageOnly?: boolean;
  /**
   * 1-based page numbers that render vector shapes only (zero text operators)
   * to test mixed text + scanned/image-only PDF handling.
   */
  emptyPageNumbers?: readonly number[];
}

function escapePdfLiteralString(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function hasNonAsciiChars(pages: readonly string[]): boolean {
  for (const page of pages) {
    for (let i = 0; i < page.length; i += 1) {
      if (page.charCodeAt(i) > 0x7e) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Generates a compact, standards-compliant PDF 1.4 byte buffer in memory for
 * reproducible offline testing and developer examples. Supports multi-page text,
 * mixed empty/vector-only pages, encrypted stubs, and non-Latin Unicode text
 * via a PDF /ToUnicode CMap stream. Never uses real patient records.
 */
export function createSyntheticPdfBytes(
  pages: readonly string[],
  options: SyntheticPdfOptions = {},
): Uint8Array {
  const safePages = pages.length > 0 ? pages : [''];
  const emptySet = new Set(options.emptyPageNumbers ?? []);
  const needsUnicodeFont = !options.imageOnly && hasNonAsciiChars(safePages);

  // Build dynamic 1-byte glyph mapping -> UTF-16BE hex for /ToUnicode when non-ASCII chars exist
  const codeByChar = new Map<string, string>();
  const cmapMappings: Array<{srcHex: string; dstHex: string}> = [];
  let nextGlyphCode = 1;

  const encodeUnicodeLineAsHex = (line: string): string => {
    let hexOut = '';
    for (const ch of line) {
      let srcHex = codeByChar.get(ch);
      if (!srcHex) {
        if (nextGlyphCode > 255) {
          throw new Error('Synthetic Unicode test PDF supports at most 255 distinct characters.');
        }
        srcHex = nextGlyphCode.toString(16).toUpperCase().padStart(2, '0');
        nextGlyphCode += 1;
        codeByChar.set(ch, srcHex);
        const codeUnits: string[] = [];
        for (let i = 0; i < ch.length; i += 1) {
          codeUnits.push(ch.charCodeAt(i).toString(16).toUpperCase().padStart(4, '0'));
        }
        cmapMappings.push({srcHex, dstHex: codeUnits.join('')});
      }
      hexOut += srcHex;
    }
    return hexOut;
  };

  const objects: string[] = [];

  const catalogId = 1;
  const pagesId = 2;
  const fontId = 3;
  const unicodeFontId = needsUnicodeFont ? 4 : undefined;
  const cmapStreamId = needsUnicodeFont ? 5 : undefined;
  const firstPageId = needsUnicodeFont ? 6 : 4;

  const pageKids: string[] = [];

  for (let i = 0; i < safePages.length; i += 1) {
    const pageNum = i + 1;
    const pageObjId = firstPageId + i * 2;
    const contentObjId = pageObjId + 1;
    pageKids.push(`${pageObjId} 0 R`);

    let streamBody: string;
    const isEmptyPage = options.imageOnly || emptySet.has(pageNum);
    if (isEmptyPage) {
      streamBody = 'q 0.9 w 50 700 400 40 re S Q';
    } else {
      const lines = safePages[i]
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      const commands = lines.map((line, lineIdx) => {
        const y = Math.max(40, 740 - lineIdx * 16);
        const lineHasNonAscii = /[^\x00-\x7e]/.test(line);
        if (lineHasNonAscii && unicodeFontId !== undefined) {
          const hexString = encodeUnicodeLineAsHex(line);
          return `BT /F2 11 Tf 50 ${y} Td <${hexString}> Tj ET`;
        }
        return `BT /F1 11 Tf 50 ${y} Td (${escapePdfLiteralString(line)}) Tj ET`;
      });
      streamBody = commands.join('\n') || 'BT /F1 11 Tf 50 740 Td () Tj ET';
    }

    const fontDict =
      isEmptyPage
        ? '<< >>'
        : unicodeFontId !== undefined
          ? `<< /Font << /F1 ${fontId} 0 R /F2 ${unicodeFontId} 0 R >> >>`
          : `<< /Font << /F1 ${fontId} 0 R >> >>`;

    objects.push(
      `${pageObjId} 0 obj\n<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 612 792] /Resources ${fontDict} /Contents ${contentObjId} 0 R >>\nendobj\n`,
    );
    objects.push(
      `${contentObjId} 0 obj\n<< /Length ${Buffer.byteLength(streamBody, 'latin1')} >>\nstream\n${streamBody}\nendstream\nendobj\n`,
    );
  }

  let unicodeObjects: string[] = [];
  if (unicodeFontId !== undefined && cmapStreamId !== undefined) {
    const bfCharLines = cmapMappings.map((m) => `<${m.srcHex}> <${m.dstHex}>`).join('\n');
    const cmapBody = [
      '/CIDInit /ProcSet findresource begin',
      '12 dict begin',
      'begincmap',
      '/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def',
      '/CMapName /MedForge-Synthetic-Unicode def',
      '/CMapType 2 def',
      '1 begincodespacerange',
      '<01> <FF>',
      'endcodespacerange',
      `${cmapMappings.length} beginbfchar`,
      bfCharLines,
      'endbfchar',
      'endcmap',
      'CMapName currentdict /CMap defineresource pop',
      'end',
      'end',
    ].join('\n');

    unicodeObjects = [
      `${unicodeFontId} 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /ToUnicode ${cmapStreamId} 0 R >>\nendobj\n`,
      `${cmapStreamId} 0 obj\n<< /Length ${Buffer.byteLength(cmapBody, 'latin1')} >>\nstream\n${cmapBody}\nendstream\nendobj\n`,
    ];
  }

  let encryptId: number | undefined;
  let extraObjects = '';
  if (options.encrypted) {
    encryptId = firstPageId + safePages.length * 2;
    extraObjects =
      `${encryptId} 0 obj\n` +
      `<< /Filter /Standard /V 1 /R 2 /O (0123456789abcdef0123456789abcdef) /U (0123456789abcdef0123456789abcdef) /P -4 >>\n` +
      `endobj\n`;
  }

  const allObjects = [
    `${catalogId} 0 obj\n<< /Type /Catalog /Pages ${pagesId} 0 R >>\nendobj\n`,
    `${pagesId} 0 obj\n<< /Type /Pages /Kids [${pageKids.join(' ')}] /Count ${pageKids.length} >>\nendobj\n`,
    `${fontId} 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n`,
    ...unicodeObjects,
    ...objects,
    ...(extraObjects ? [extraObjects] : []),
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];

  for (const obj of allObjects) {
    offsets.push(Buffer.byteLength(pdf, 'latin1'));
    pdf += obj;
  }

  const xrefStart = Buffer.byteLength(pdf, 'latin1');
  pdf += `xref\n0 ${offsets.length}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }

  const encryptTrailer = encryptId ? ` /Encrypt ${encryptId} 0 R` : '';
  pdf += `trailer\n<< /Size ${offsets.length} /Root ${catalogId} 0 R${encryptTrailer} >>\n`;
  pdf += `startxref\n${xrefStart}\n%%EOF\n`;

  return new Uint8Array(Buffer.from(pdf, 'latin1'));
}
