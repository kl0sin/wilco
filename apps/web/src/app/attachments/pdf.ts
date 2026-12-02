import { GlobalWorkerOptions, getDocument, type PDFDocumentProxy } from 'pdfjs-dist';

// pdf.js, loaded only when a PDF is drawn (the viewer's pages, the uploader's poster): its worker, character maps and standard fonts are served from the app itself (angular.json's assets), never a frame, which the app's CSP forbids.
GlobalWorkerOptions.workerSrc = 'pdfjs/pdf.worker.min.mjs';

/** Opens a PDF from its bytes (pdf.js 6 evaluates no code from a file: its `isEvalSupported` switch is gone). */
export function openPdf(data: ArrayBuffer): Promise<PDFDocumentProxy> {
  return getDocument({
    data,
    cMapUrl: 'pdfjs/cmaps/',
    cMapPacked: true,
    standardFontDataUrl: 'pdfjs/standard_fonts/',
  }).promise;
}

/** Draws page `n` (from 1) on a canvas `width` CSS pixels wide, sharp on this screen. */
export async function drawPage(
  pdf: PDFDocumentProxy,
  n: number,
  width: number,
): Promise<HTMLCanvasElement> {
  const page = await pdf.getPage(n);
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const viewport = page.getViewport({
    scale: (width / page.getViewport({ scale: 1 }).width) * ratio,
  });
  const canvas = document.createElement('canvas');
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  await page.render({ canvas, viewport }).promise;
  return canvas;
}
