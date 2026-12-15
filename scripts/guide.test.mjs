// The user guide in docs/guide/ (docs/superpowers/specs/2026-12-04-wilco-user-guide-design.md): every page has its front matter, every link and picture resolves, every picture is used, no page links into the self-host documents, and no page is over about 1,200 words.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const GUIDE = join(ROOT, 'docs/guide');
const CATEGORIES = ['start', 'issues', 'views', 'plan', 'ideas', 'assistants', 'admin'];
const KEYS = ['title', 'summary', 'for', 'also'];
const MAX_WORDS = 1200;

const pages = [
  'README.md',
  ...CATEGORIES.flatMap((folder) =>
    readdirSync(join(GUIDE, folder))
      .filter((file) => file.endsWith('.md'))
      .map((file) => `${folder}/${file}`),
  ),
];
const read = (page) => readFileSync(join(GUIDE, page), 'utf8');

/** The front matter as key → value, and the body after it; null when the page has none. */
export function frontMatter(text) {
  const match = /^---\n([\s\S]*?)\n---\n/.exec(text);
  if (!match) return null;
  const fields = match[1].split('\n').map((line) => {
    const at = line.indexOf(': ');
    return at < 0 ? [line, undefined] : [line.slice(0, at), line.slice(at + 2)];
  });
  return { fields, body: text.slice(match[0].length) };
}

/** The body without fenced code, which carries commands, not words to read. */
const prose = (body) => body.replace(/^```[\s\S]*?^```/gm, '');

/** Words as a reader counts them: runs of letters or digits, table rules and markup left out. */
export const words = (body) => (prose(body).match(/[\p{L}\p{N}][\p{L}\p{N}’'.-]*/gu) ?? []).length;

/** GitHub's anchor for a heading: lower case, markup and punctuation dropped, spaces to hyphens. */
export const anchor = (heading) =>
  heading
    .replace(/[*_`]/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .toLowerCase()
    .replace(/[^\p{L}\p{N} -]/gu, '')
    .replace(/ /g, '-');

const anchors = (text) =>
  new Set(
    prose(text)
      .split('\n')
      .filter((line) => /^#{1,6} /.test(line))
      .map((line) => anchor(line.replace(/^#+ /, '').trim())),
  );

/** Every link and picture target of a page's prose: [text, target, isPicture]. */
const links = (body) =>
  [...prose(body).matchAll(/(!?)\[([^[\]\n]*)\]\(([^)\s]+)\)/g)].map(([, bang, text, target]) => [
    text,
    target,
    bang === '!',
  ]);

test('the guide has its pages, a folder per category', () => {
  assert.ok(pages.length > 30, `${pages.length} pages`);
  for (const folder of CATEGORIES) assert.ok(pages.some((page) => page.startsWith(`${folder}/`)));
  assert.deepEqual(
    readdirSync(GUIDE).filter(
      (name) =>
        !['README.md', 'images', 'covers.json', 'words-ok.txt', ...CATEGORIES].includes(name),
    ),
    [],
    'nothing else in docs/guide/',
  );
});

for (const page of pages) {
  test(`${page}: front matter, links, pictures and length`, () => {
    const text = read(page);
    const parsed = frontMatter(text);
    assert.ok(parsed, 'starts with front matter between --- lines');
    assert.deepEqual(
      parsed.fields.map(([key]) => key),
      KEYS,
      `the keys are ${KEYS.join(', ')}, in that order`,
    );
    for (const [key, value] of parsed.fields) {
      assert.ok(value?.trim(), `${key} has a value`);
      assert.ok(!/^["'[{>|&*!%@`]/.test(value), `${key} is a plain scalar: ${value}`);
      assert.ok(!/: | #/.test(value), `${key} holds no ": " or " #": ${value}`);
    }
    const body = parsed.body;
    const h1 = body.match(/^# (.+)$/m)?.[1];
    assert.equal(h1, parsed.fields[0][1], 'the first heading is the title');
    const count = words(body);
    assert.ok(count <= MAX_WORDS, `${count} words, at most ${MAX_WORDS}`);
    for (const [text, target, picture] of links(body)) {
      assert.ok(
        !/self-host|deploy\.md/.test(target),
        `${target}: no link into the self-host documents`,
      );
      if (/^(https?:|mailto:)/.test(target)) continue;
      const [file, hash] = target.split('#');
      const path = file ? resolve(dirname(join(GUIDE, page)), file) : join(GUIDE, page);
      assert.ok(relative(GUIDE, path).split('/')[0] !== '..', `${target} stays in docs/guide/`);
      assert.ok(existsSync(path), `${target} exists`);
      if (picture) {
        assert.ok(path.startsWith(join(GUIDE, 'images/')), `${target} is in docs/guide/images/`);
        assert.ok(text.length >= 20, `${target} has alt text that says what is in it`);
      } else if (hash) {
        assert.ok(anchors(readFileSync(path, 'utf8')).has(hash), `${target}: no heading #${hash}`);
      }
    }
  });
}

test('every picture in docs/guide/images/ is used by a page', () => {
  const used = new Set(
    pages.flatMap((page) =>
      links(read(page))
        .filter(([, , picture]) => picture)
        .map(([, target]) => resolve(dirname(join(GUIDE, page)), target)),
    ),
  );
  const unused = readdirSync(join(GUIDE, 'images')).filter(
    (file) => !used.has(join(GUIDE, 'images', file)),
  );
  assert.deepEqual(unused, []);
});

test('the home page links every page of the guide', () => {
  const home = new Set(links(read('README.md')).map(([, target]) => target.split('#')[0]));
  assert.deepEqual(
    pages.filter((page) => page !== 'README.md' && !home.has(page)),
    [],
  );
});

test('anchor follows GitHub: markup and punctuation dropped', () => {
  assert.equal(anchor('Use a token'), 'use-a-token');
  assert.equal(anchor('The Claude Code plugin'), 'the-claude-code-plugin');
  assert.equal(anchor('Find anything with ⌘K'), 'find-anything-with-k');
  assert.equal(anchor('Change an issue’s **Details**'), 'change-an-issues-details');
});

test('every screen’s help in the app’s routes is a page of the guide', () => {
  // Help in the app (help prototype, recommendation 8): a route's `data: { help: '<category>/<page>' }`; apps/web/src/app/app.config.spec.ts lists them.
  const routes = readFileSync(join(ROOT, 'apps/web/src/app/app.routes.ts'), 'utf8');
  const named = [...routes.matchAll(/\bhelp: '([^']+)'/g)].map(([, path]) => path);
  assert.ok(named.length > 10, `${named.length} screens with help`);
  assert.deepEqual(
    named.filter((path) => !pages.includes(`${path}.md`)),
    [],
  );
});

// The docs drift map (docs/superpowers/specs/2026-12-14-wilco-docs-drift-design.md): which docs show or describe a source path.
const covers = JSON.parse(read('covers.json'));
const named = new Set(
  Object.entries(covers)
    .filter(([key]) => key !== '//')
    .flatMap(([, docs]) => docs.map((doc) => relative(ROOT, resolve(GUIDE, doc)))),
);

/** The README's pictures: every docs/readme/ PNG README.md shows (src or srcset). */
export const readmePictures = (readme) =>
  [...new Set(readme.match(/docs\/readme\/[a-z0-9-]+\.png/g) ?? [])].sort();

test('covers.json names every guide and README picture, and only docs that exist', () => {
  const pictures = [
    ...readdirSync(join(GUIDE, 'images'))
      .filter((file) => file.endsWith('.png'))
      .map((file) => `docs/guide/images/${file}`),
    ...readmePictures(readFileSync(join(ROOT, 'README.md'), 'utf8')),
  ];
  assert.ok(pictures.length > 60, `${pictures.length} pictures`);
  assert.deepEqual(
    pictures.filter((picture) => !named.has(picture)),
    [],
    'pictures no key of docs/guide/covers.json names',
  );
  assert.deepEqual(
    [...named].filter((doc) => !existsSync(join(ROOT, doc))),
    [],
    'docs covers.json names that do not exist',
  );
});

test('covers.json maps every web folder that has a screen with help', () => {
  // A route's `data: { help }` comes before its loadComponent, whose import names the folder.
  const routes = readFileSync(join(ROOT, 'apps/web/src/app/app.routes.ts'), 'utf8');
  const folders = new Set(
    [...routes.matchAll(/\bhelp: '[^']+'[\s\S]*?import\('\.\/([a-z-]+)\//g)].map(
      ([, folder]) => `apps/web/src/app/${folder}/`,
    ),
  );
  assert.ok(folders.size > 5, `${folders.size} folders`);
  assert.deepEqual(
    [...folders].filter((folder) => !covers[folder]?.length),
    [],
  );
});

// README, CHANGELOG and the self-host pages: their relative links and anchors resolve (the guide's own are checked page by page above).
for (const doc of [
  'README.md',
  'CHANGELOG.md',
  ...readdirSync(join(ROOT, 'docs/self-host')).map((file) => `docs/self-host/${file}`),
].filter((doc) => doc.endsWith('.md'))) {
  test(`${doc}: relative links and anchors resolve`, () => {
    // Inline code carries examples (`mention:user/…`), not links.
    const body = readFileSync(join(ROOT, doc), 'utf8').replace(/`[^`\n]*`/g, '');
    for (const [, target] of links(body)) {
      if (/^[a-z][a-z0-9+.-]*:/i.test(target)) continue;
      const [file, hash] = target.split('#');
      const path = file ? resolve(dirname(join(ROOT, doc)), file) : join(ROOT, doc);
      assert.ok(existsSync(path), `${target} exists`);
      if (hash && path.endsWith('.md'))
        assert.ok(anchors(readFileSync(path, 'utf8')).has(hash), `${target}: no heading #${hash}`);
    }
  });
}
