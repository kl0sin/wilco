// The public site (scripts/site.mjs): it builds; every link and picture inside it lands on a file and an id that exist; nothing is addressed from a root, so the site works under GitHub's project folder (/wilco/); its search ranks with the app's scorer; and the version it shows is the one every package carries.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, posix } from 'node:path';
import { after, test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { REPO, SITE, build } from './site.mjs';

const OUT = mkdtempSync(join(tmpdir(), 'wilco-site-'));
const files = build(OUT);
after(() => rmSync(OUT, { recursive: true, force: true }));
const pages = files.filter((f) => f.endsWith('.html'));
const read = (f) => readFileSync(join(OUT, f), 'utf8');
const ids = (html) => new Set([...html.matchAll(/\sid="([^"]+)"/g)].map(([, id]) => id));
const targets = (html) =>
  [...html.matchAll(/\s(?:href|src|poster)="([^"]*)"/g)].map(([, t]) => t.replace(/&amp;/g, '&'));

test('the site builds the product page, the changelog and every page of the guide', () => {
  assert.ok(pages.includes('index.html'));
  assert.ok(pages.includes('changelog.html'));
  assert.ok(pages.includes('docs/index.html'));
  assert.ok(pages.includes('docs/self-host/install.html'));
  assert.ok(pages.includes('docs/plan/plan-and-ship-a-release.html'));
  assert.ok(files.includes('.nojekyll'));
});

test('every page names its picture for a link preview, at an address that exists', () => {
  for (const page of pages) {
    const image = /<meta property="og:image" content="([^"]+)">/.exec(read(page))?.[1];
    assert.equal(image, `${SITE}assets/social-preview.jpg`, page);
    assert.match(read(page), /<meta name="twitter:card" content="summary_large_image">/, page);
    assert.match(
      read(page),
      /<meta name="twitter:image" content="[^"]+social-preview\.jpg">/,
      page,
    );
  }
  assert.ok(files.includes('assets/social-preview.jpg'));
});

test('every link and picture inside the site exists, with its #id', () => {
  const broken = [];
  for (const page of pages) {
    const html = read(page);
    for (const target of targets(html)) {
      if (/^(https?:|mailto:)/.test(target)) continue;
      const [path, hash] = target.split('#');
      const file = path ? posix.normalize(posix.join(posix.dirname(page), path)) : page;
      if (!existsSync(join(OUT, file))) broken.push(`${page}: ${target}`);
      else if (hash && file.endsWith('.html') && !ids(read(file)).has(decodeURIComponent(hash)))
        broken.push(`${page}: ${target} (no id)`);
    }
  }
  assert.deepEqual(broken, []);
});

test('nothing is addressed from a root, and every link stays inside /wilco/', () => {
  const outside = [];
  for (const page of pages)
    for (const target of targets(read(page))) {
      if (/^(https?:|mailto:|#)/.test(target)) continue;
      const url = new URL(target, `https://owner.github.io/wilco/${page}`);
      if (target.startsWith('/') || !url.pathname.startsWith('/wilco/'))
        outside.push(`${page}: ${target}`);
    }
  assert.deepEqual(outside, []);
});

test('links to the repository use the one address, and only it', () => {
  for (const page of pages)
    for (const target of targets(read(page)).filter((t) => t.startsWith('https://github.com/')))
      assert.ok(target.startsWith(REPO), `${page}: ${target}`);
});

test('search ranks the pages with the app’s scorer', async () => {
  const { searchHelp } = await import(pathToFileURL(join(OUT, 'assets/help-search.js')).href);
  const { default: index } = await import(pathToFileURL(join(OUT, 'assets/search-index.js')).href);
  // As apps/api/src/help/guide.spec.ts asks of the shipped guide: the page in the first two.
  const top = (q) =>
    searchHelp(index, q)
      .slice(0, 2)
      .map((hit) => hit.page.path);
  assert.ok(top('fix version').includes('plan/plan-and-ship-a-release'));
  assert.ok(top('sprint').includes('plan/plan-a-sprint'));
  assert.ok(index.some((p) => p.category === 'self-host'));
});

test('the site, the packages and the MCP server say the same version', () => {
  const version = JSON.parse(readFileSync('package.json', 'utf8')).version;
  for (const pkg of [
    'apps/api/package.json',
    'apps/web/package.json',
    'packages/contracts/package.json',
    'e2e/package.json',
  ])
    assert.equal(JSON.parse(readFileSync(pkg, 'utf8')).version, version, pkg);
  assert.match(
    readFileSync('apps/api/src/mcp/mcp.handler.ts', 'utf8'),
    new RegExp(`const INFO = \\{[^}]*version: '${version.replace(/\./g, '\\.')}'`),
  );
  assert.match(read('index.html'), new RegExp(`${version}, the first release`));
  assert.match(readFileSync('CHANGELOG.md', 'utf8'), new RegExp(`^## \\[${version}\\]`, 'm'));
});
