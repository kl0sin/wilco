import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { parentPort, workerData } from 'node:worker_threads';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

// One PDF read for MCP's get_attachment, in a worker thread of pdf-child.ts's process (which caps its heap and memory; pdf.ts ends that process after a time): the text of the first `pages` pages and page one drawn `width` pixels wide as PNG. pdf.js 6 evaluates no code from a file; font faces are never loaded. Plain TypeScript only, so Node strips its types when vitest runs it from the source.
const { path, pages, width, tallest } = workerData as {
  path: string;
  pages: number;
  width: number;
  tallest: number;
};
const root = dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'));
const pdf = await getDocument({
  data: new Uint8Array(await readFile(path)),
  disableFontFace: true,
  standardFontDataUrl: join(root, 'standard_fonts/'),
  cMapUrl: join(root, 'cmaps/'),
  cMapPacked: true,
  verbosity: 0,
}).promise;

const texts: string[] = [];
for (let n = 1; n <= Math.min(pages, pdf.numPages); n++) {
  const { items } = await (await pdf.getPage(n)).getTextContent();
  texts.push(
    items
      .map((item) => ('str' in item ? `${item.str}${item.hasEOL ? '\n' : ''}` : ''))
      .join('')
      .trim(),
  );
}

// Page one, drawn by pdf.js's own canvas (@napi-rs/canvas, its optional dependency): when that cannot load, the text still goes back and the picture is null.
let png: Uint8Array | null = null;
try {
  const page = await pdf.getPage(1);
  const plain = page.getViewport({ scale: 1 });
  // A very tall page is drawn smaller, so no canvas passes width × tallest pixels.
  const viewport = page.getViewport({
    scale: Math.min(width / plain.width, tallest / plain.height),
  });
  const factory = pdf.canvasFactory as {
    create(
      width: number,
      height: number,
    ): {
      canvas: { toBuffer(type: 'image/png'): Uint8Array };
      context: CanvasRenderingContext2D;
    };
  };
  const { canvas, context } = factory.create(
    Math.floor(viewport.width),
    Math.floor(viewport.height),
  );
  await page.render({ canvasContext: context, canvas: null, viewport }).promise;
  png = canvas.toBuffer('image/png');
} catch {
  png = null;
}

parentPort?.postMessage({
  png,
  text: texts.filter((text) => text !== '').join('\n\n'),
  more: pdf.numPages > pages,
});
// pdf.ts ends this thread once the message comes.
