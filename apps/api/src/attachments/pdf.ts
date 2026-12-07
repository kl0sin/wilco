import { fork } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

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

// A package's directory by its real path (pnpm links packages from its store, and a require reads both the link and its target), or none when it is not installed.
const packageDir = (from: string, name: string): string[] => {
  try {
    return [dirname(createRequire(join(from, 'package.json')).resolve(`${name}/package.json`))];
  } catch {
    return [];
  }
};
const PDFJS = packageDir(dirname(fileURLToPath(import.meta.url)), 'pdfjs-dist');
// pdf.js's canvas and its binary for this platform, one of its optional packages.
const CANVAS = PDFJS.flatMap((pdfjs) => packageDir(pdfjs, '@napi-rs/canvas'));
const CANVAS_BINARY = CANVAS.flatMap((canvas) =>
  Object.keys(
    (
      JSON.parse(readFileSync(join(canvas, 'package.json'), 'utf8')) as {
        optionalDependencies?: Record<string, string>;
      }
    ).optionalDependencies ?? {},
  ).flatMap((name) => packageDir(canvas, name)),
);
// Each by the node_modules that holds it: under pnpm that holds the package and the links to its own dependencies alone, which a require walks through.
const CODE = [
  dirname(fileURLToPath(CHILD)),
  ...[...PDFJS, ...CANVAS, ...CANVAS_BINARY].map((dir) =>
    dir.slice(0, dir.lastIndexOf(`${sep}node_modules${sep}`) + `${sep}node_modules`.length),
  ),
];

/** The child's Node flags: the permission model, with reads of its own code, pdf.js and its canvas (each with the links to its own dependencies) and the one file `path` only; its worker and the canvas's native addon; and the one write that hands it to the OOM killer first. A file that took over the parser reads no other attachment and nothing of the app's. ponytail: Node 24's permission model has no network permission, so the child could still open a socket; it holds no secret to send (no environment, no other file). Add the network flag once the Node in the image has one. */
export function childFlags(path: string): string[] {
  return [
    '--permission',
    '--allow-worker',
    '--allow-addons',
    ...[...CODE, path].map((read) => `--allow-fs-read=${read}`),
    '--allow-fs-write=/proc/self/oom_score_adj',
  ];
}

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
      // No flags of this process and none of its environment (secrets among it) reach the parser of an untrusted file, which reads nothing but its own code and the file; the PNG crosses as bytes.
      {
        execArgv: childFlags(path),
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
