// Builds the self-contained pages from _src/ and renders each to PNG in light and dark.
// Run: source ~/.nvm/nvm.sh && nvm use 24 >/dev/null && node render.mjs [page ...]
import { chromium } from '/path/to/wilco/e2e/node_modules/@playwright/test/index.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const dir = dirname(fileURLToPath(import.meta.url));
const src = (f) => readFileSync(join(dir, '_src', f), 'utf8');
const FONTS = 'https://fonts.googleapis.com/css2?family=Schibsted+Grotesk:wght@400..800&family=Martian+Mono:wdth,wght@87.5,400..700&family=Big+Shoulders:wght@800&display=swap';
const head = `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="${FONTS}"><style>\n${src('base.css')}</style>`;
const toggle = `<input type="checkbox" id="tt" class="sr" aria-label="Dark theme"><label for="tt" class="tt" title="Switch theme"><svg class="i sun"><use href="#i-sun"/></svg><svg class="i moon"><use href="#i-moon"/></svg></label>`;

const pages = process.argv.slice(2).length ? process.argv.slice(2) : ['board', 'issue', 'backlog-new-issue', 'overlays'];
for (const p of pages) {
  const html = src(`${p}.html`)
    .replace('<!--@head-->', head)
    .replace('<!--@toggle-->', toggle)
    .replace('<!--@sprite-->', src('sprite.html'))
    .replace(/<!--@sidebar:(\w+)-->/g, (_, n) => src('sidebar.html').replace(`data-n="${n}"`, `data-n="${n}" aria-current="page"`));
  writeFileSync(join(dir, `${p}.html`), html);
}

const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
for (const p of pages) {
  for (const theme of ['light', 'dark']) {
    await page.goto(pathToFileURL(join(dir, `${p}.html`)).href);
    await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
    await page.evaluate(() => document.fonts.ready);
    const ok = await page.evaluate(() => Promise.race([new Promise((r) => setTimeout(() => r([false]), 15000)), Promise.all(['600 14px "Schibsted Grotesk"', '600 12px "Martian Mono"', '800 12px "Big Shoulders"'].map(async (f) => (await document.fonts.load(f)).length > 0))]));
    if (ok.includes(false)) throw new Error(`fonts missing on ${p}: ${ok}`);
    await page.waitForTimeout(400); // let theme transitions finish
    await page.screenshot({ path: join(dir, `${p}-${theme}.png`), fullPage: true });
    console.log(`${p}-${theme}.png`);
  }
}
await browser.close();
