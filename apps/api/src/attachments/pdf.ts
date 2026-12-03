import { fork } from 'node:child_process';

/** What MCP's get_attachment shows of a PDF: page one as PNG (null when it could not be drawn), the text of its first PDF_PAGES pages, and whether it has more pages. */
export type PdfRead = { png: Buffer | null; text: string; more: boolean };

export const PDF_PAGES = 3;
const WIDTH = 1024;
const TALLEST = 4096;
const TIME_MS = 15_000;
// Reads in line, the running one included: past it a read answers null at once, and get_attachment falls back to the poster or the kind and size (review of MCP gaps 2: one token could queue PDFs faster than they drain and stall every PDF read on the server).
const IN_LINE = 4;

// The child as compiled next to this file, or its source when vitest runs this one from source (Node strips its types).
const CHILD = new URL(
  import.meta.url.endsWith('.ts') ? './pdf-child.ts' : './pdf-child.js',
  import.meta.url,
);

let queue: Promise<unknown> = Promise.resolve();
let inLine = 0;

/** Reads a stored PDF in a process of its own (pdf-child.ts), which ends itself past its memory cap and is killed after TIME_MS: an untrusted file never runs in, or grows, the process that answers requests. Null when it cannot be read in time, for any reason. ponytail: one process per call (about a second to load pdf.js); keep a warm one if get_attachment on PDFs is measured slow. */
export function readPdf(path: string): Promise<PdfRead | null> {
  if (inLine >= IN_LINE) return Promise.resolve(null);
  inLine++;
  // One PDF at a time, as one image at a time goes through sharp: each read may take the child's memory cap.
  const run = queue.then(() => readOne(path)).finally(() => inLine--);
  queue = run;
  return run;
}

// Never rejects: any failure is null.
function readOne(path: string): Promise<PdfRead | null> {
  return new Promise((resolve) => {
    const child = fork(
      CHILD,
      [JSON.stringify({ path, pages: PDF_PAGES, width: WIDTH, tallest: TALLEST })],
      // No flags of this process and none of its environment (secrets among it) reach the parser of an untrusted file; the PNG crosses as bytes.
      {
        execArgv: [],
        env: {},
        serialization: 'advanced',
        stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
      },
    );
    const timer = setTimeout(() => child.kill('SIGKILL'), TIME_MS);
    const settle = (read: PdfRead | null) => {
      clearTimeout(timer);
      resolve(read);
      child.kill('SIGKILL');
    };
    child.once('message', (sent: { png: Uint8Array | null; text: string; more: boolean }) =>
      settle({ png: sent.png && Buffer.from(sent.png), text: sent.text, more: sent.more }),
    );
    child.once('error', () => settle(null));
    child.once('exit', () => settle(null)); // after a message, a second resolve is a no-op
  });
}
