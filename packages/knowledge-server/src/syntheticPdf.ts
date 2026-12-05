/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface SyntheticPdfOptions {
  title?: string;
  encrypted?: boolean;
  imageOnly?: boolean;
}

function escapePdfLiteralString(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

/**
 * Generates a compact, standards-compliant PDF 1.4 byte buffer in memory for
 * reproducible offline testing and developer examples. Never uses real patient records.
 */
export function createSyntheticPdfBytes(
  pages: readonly string[],
  options: SyntheticPdfOptions = {},
): Uint8Array {
  const safePages = pages.length > 0 ? pages : [''];
  const objects: string[] = [];

  const catalogId = 1;
  const pagesId = 2;
  const fontId = 3;
  const firstPageId = 4;

  const pageKids: string[] = [];

  for (let i = 0; i < safePages.length; i += 1) {
    const pageObjId = firstPageId + i * 2;
    const contentObjId = pageObjId + 1;
    pageKids.push(`${pageObjId} 0 R`);

    let streamBody: string;
    if (options.imageOnly) {
      // Minimal valid vector graphics rectangle simulating a scanned page with zero text operators
      streamBody = 'q 0.9 w 50 700 400 40 re S Q';
    } else {
      const lines = safePages[i]
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      const commands = lines.map(
        (line, lineIdx) =>
          `BT /F1 11 Tf 50 ${Math.max(40, 740 - lineIdx * 16)} Td (${escapePdfLiteralString(line)}) Tj ET`,
      );
      streamBody = commands.join('\n') || 'BT /F1 11 Tf 50 740 Td () Tj ET';
    }

    const pageResources = options.imageOnly
      ? '<< >>'
      : `<< /Font << /F1 ${fontId} 0 R >> >>`;

    objects.push(
      `${pageObjId} 0 obj\n<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 612 792] /Resources ${pageResources} /Contents ${contentObjId} 0 R >>\nendobj\n`,
    );
    objects.push(
      `${contentObjId} 0 obj\n<< /Length ${Buffer.byteLength(streamBody, 'latin1')} >>\nstream\n${streamBody}\nendstream\nendobj\n`,
    );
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
