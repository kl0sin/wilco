// Renders every mockup to PNG at 1440x900, full page, light and dark.
// node render.mjs [name ...]
import { chromium } from '/path/to/wilco/e2e/node_modules/@playwright/test/index.mjs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const dir = path.dirname(fileURLToPath(import.meta.url));
const names = process.argv.slice(2).length ? process.argv.slice(2) : ['board', 'issue', 'backlog-new-issue', 'overlays'];
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
for (const name of names) {
  for (const theme of ['light', 'dark']) {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('file://' + path.join(dir, name + '.html'));
    await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
    await page.evaluate(() => document.fonts.ready);
    // grow the viewport to the page so sticky and fixed parts sit where they would after scrolling
    await page.setViewportSize({ width: 1440, height: Math.max(900, await page.evaluate(() => document.documentElement.scrollHeight)) });
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(dir, `${name}-${theme}.png`), fullPage: true, animations: 'disabled' });
  }
}
await browser.close();
