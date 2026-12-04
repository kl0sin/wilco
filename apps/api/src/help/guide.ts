import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { Injectable, Logger } from '@nestjs/common';
import {
  HELP_CATEGORIES,
  type HelpCategory,
  type HelpDoc,
  type HelpIndex,
  type HelpPage,
} from '@wilco/contracts';

// The guide in the app (help prototype, notes.md "How the app gets the pages"): docs/guide ships in the image next to the API (the Dockerfile copies it), and is read once at start into a small index. Only the categories the app shows are read: self-host pages stay in the repository for whoever runs wilco. The same folder from src (tests) and dist (the image).
export const GUIDE_DIR = join(import.meta.dirname, '../../../../docs/guide');
/** A picture the guide may show: a lower-case name, PNG, JPEG or WebP. */
const IMAGE = /^[a-z0-9]+(?:-[a-z0-9]+)*\.(png|jpe?g|webp)$/;
const PAGE_FILE = /^[a-z0-9]+(?:-[a-z0-9]+)*\.md$/;
const TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
};

export type GuideImage = { file: string; type: string };

/** A page's front matter (`key: value` lines between two `---`) and the Markdown after it. Null without one: such a file is not a page. */
export function frontMatter(text: string): { meta: Record<string, string>; body: string } | null {
  const found = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(text);
  if (!found) return null;
  const meta: Record<string, string> = {};
  for (const line of (found[1] ?? '').split(/\r?\n/)) {
    const pair = /^(\w+):\s*(.*)$/.exec(line);
    if (pair) meta[pair[1] ?? ''] = (pair[2] ?? '').trim();
  }
  return { meta, body: text.slice(found[0].length) };
}

/** The page's h2s, outside code blocks, as plain words. */
export function headingsOf(markdown: string): string[] {
  const found: string[] = [];
  let fenced = false;
  for (const line of markdown.split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    else if (!fenced && line.startsWith('## '))
      found.push(line.slice(3).replace(/[*_`]/g, '').trim());
  }
  return found;
}

/** A PNG's size from its header, halved (the guide's shots are 2x); null for anything else. */
function pngSize(bytes: Buffer): [number, number] | null {
  if (bytes.length < 24 || bytes.toString('latin1', 1, 4) !== 'PNG') return null;
  return [Math.round(bytes.readUInt32BE(16) / 2), Math.round(bytes.readUInt32BE(20) / 2)];
}

/** The index and the pages of the guide in `dir`, each category's in the order its home lists them. A file without front matter or a title is left out, as are PROPOSAL.md and README.md. */
export function readGuide(dir: string): {
  index: HelpIndex;
  docs: Map<string, HelpDoc>;
  images: Map<string, GuideImage>;
} {
  const docs = new Map<string, HelpDoc>();
  const images = new Map<string, GuideImage>();
  const sizes: HelpIndex['images'] = {};
  if (!existsSync(dir)) return { index: { pages: [], images: sizes }, docs, images };
  for (const category of HELP_CATEGORIES) {
    const folder = join(dir, category);
    if (!existsSync(folder)) continue;
    for (const name of readdirSync(folder).sort()) {
      if (!PAGE_FILE.test(name)) continue;
      const read = frontMatter(readFileSync(join(folder, name), 'utf8'));
      if (!read?.meta['title']) continue;
      const { meta, body } = read;
      const page: HelpPage = {
        path: `${category}/${name.slice(0, -3)}`,
        category: category satisfies HelpCategory,
        title: meta['title'] ?? '',
        summary: meta['summary'] ?? '',
        for: meta['for'] ?? '',
        also: (meta['also'] ?? '')
          .split(',')
          .map((entry) => entry.trim())
          .filter(Boolean),
        headings: headingsOf(body),
      };
      // The title is drawn by the page's header: the Markdown starts after its `# Title` line.
      docs.set(page.path, { page, markdown: body.replace(/^\s*# .*\r?\n/, '').trimStart() });
    }
  }
  const pictures = join(dir, 'images');
  if (existsSync(pictures))
    for (const name of readdirSync(pictures)) {
      const kind = IMAGE.exec(name)?.[1];
      if (!kind) continue;
      images.set(name, { file: name, type: TYPES[kind] ?? 'application/octet-stream' });
      const size = pngSize(readFileSync(join(pictures, name)));
      if (size) sizes[name] = size;
    }
  // Within a category, the order the guide's home (README.md) lists them in, the reading order; a page it does not list comes after.
  const home = join(dir, 'README.md');
  const listed = existsSync(home)
    ? [...readFileSync(home, 'utf8').matchAll(/\]\(([a-z]+\/[a-z0-9-]+)\.md\)/g)].map(
        ([, path]) => path,
      )
    : [];
  const place = (page: HelpPage) => {
    const at = listed.indexOf(page.path);
    return at < 0 ? listed.length : at;
  };
  const pages = [...docs.values()]
    .map((doc) => doc.page)
    .sort(
      (a, b) =>
        HELP_CATEGORIES.indexOf(a.category) - HELP_CATEGORIES.indexOf(b.category) ||
        place(a) - place(b),
    );
  return {
    index: { pages, images: sizes },
    docs,
    images,
  };
}

/** The guide as the API serves it, read once when the API starts. */
@Injectable()
export class Guide {
  readonly dir = GUIDE_DIR;
  readonly index: HelpIndex;
  private readonly docs: Map<string, HelpDoc>;
  private readonly images: Map<string, GuideImage>;

  constructor() {
    ({ index: this.index, docs: this.docs, images: this.images } = readGuide(this.dir));
    if (this.index.pages.length === 0)
      new Logger('Guide').warn(`Help has no pages: nothing readable in ${this.dir}.`);
  }

  /** A page by its path, looked up in the index (never a path joined from the request); undefined when there is none. */
  doc(path: string): HelpDoc | undefined {
    return this.docs.get(path);
  }

  image(name: string): GuideImage | undefined {
    return this.images.get(name);
  }
}
