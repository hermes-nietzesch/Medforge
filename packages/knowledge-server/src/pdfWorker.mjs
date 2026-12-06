/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {parentPort, workerData} from 'node:worker_threads';

if (!parentPort) {
  throw new Error('pdfWorker.mjs must run inside a Node worker_threads Worker.');
}

function extractPageStrings(items, remainingChars) {
  const parts = [];
  let chars = 0;

  for (const item of items) {
    if (!item || typeof item.str !== 'string') continue;
    const suffix = item.hasEOL ? '\n' : ' ';
    const pieceLength = item.str.length + suffix.length;
    chars += pieceLength;
    if (chars > remainingChars) {
      return {exceeded: true, chars, text: ''};
    }
    parts.push(item.str, suffix);
  }

  return {exceeded: false, chars, text: parts.join('')};
}

async function run() {
  const {data, maxPages, maxRawExtractedChars} = workerData;
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');

  let activeDoc;
  // Only options verified in installed pdfjs-dist@6.5.438 DocumentInitParameters
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(data),
    disableAutoFetch: true,
    disableRange: true,
    disableStream: true,
    useSystemFonts: false,
    useWorkerFetch: false,
    enableXfa: false,
    disableFontFace: true,
    isOffscreenCanvasSupported: false,
    isImageDecoderSupported: false,
    enableHWA: false,
    verbosity: 0,
  });

  try {
    activeDoc = await loadingTask.promise;

    if (activeDoc.numPages < 1) {
      parentPort.postMessage({
        type: 'error',
        code: 'CORRUPT_PDF',
        message: 'PDF contains zero pages.',
      });
      return;
    }

    if (activeDoc.numPages > maxPages) {
      parentPort.postMessage({
        type: 'error',
        code: 'PDF_PAGE_LIMIT_EXCEEDED',
        message: `PDF page count (${activeDoc.numPages}) exceeds maximum limit of ${maxPages} pages.`,
      });
      return;
    }

    let cumulativeRawChars = 0;

    for (let pageNum = 1; pageNum <= activeDoc.numPages; pageNum += 1) {
      const page = await activeDoc.getPage(pageNum);
      try {
        const textContent = await page.getTextContent();
        const remaining = maxRawExtractedChars - cumulativeRawChars;
        const pageRes = extractPageStrings(textContent.items, remaining);
        if (pageRes.exceeded) {
          parentPort.postMessage({
            type: 'error',
            code: 'EXTRACTION_CHAR_LIMIT_EXCEEDED',
            message: `Raw extracted PDF text exceeds limit of ${maxRawExtractedChars} characters.`,
          });
          return;
        }
        cumulativeRawChars += pageRes.chars;
        parentPort.postMessage({
          type: 'page',
          pageNumber: pageNum,
          rawText: pageRes.text,
        });
      } finally {
        page.cleanup();
      }
    }

    parentPort.postMessage({
      type: 'done',
      pageCount: activeDoc.numPages,
    });
  } catch (err) {
    const typedErr = typeof err === 'object' && err !== null ? err : {};
    if (
      typedErr.name === 'PasswordException' ||
      (typeof typedErr.message === 'string' && /password|encrypt/i.test(typedErr.message))
    ) {
      parentPort.postMessage({
        type: 'error',
        code: 'PDF_ENCRYPTED',
        message: 'Encrypted or password-protected PDFs cannot be ingested safely.',
      });
    } else {
      parentPort.postMessage({
        type: 'error',
        code: 'CORRUPT_PDF',
        message: 'PDF structure could not be parsed safely; file may be malformed or corrupted.',
      });
    }
  } finally {
    if (activeDoc) {
      await activeDoc.cleanup().catch(() => undefined);
    }
    await loadingTask.destroy().catch(() => undefined);
  }
}

run().catch(() => {
  parentPort.postMessage({
    type: 'error',
    code: 'CORRUPT_PDF',
    message: 'PDF worker terminated due to unexpected parsing failure.',
  });
});
