// Screenshots of the compare page, for a look: node compare-shot.mjs
import { chromium } from '../../../../../../e2e/node_modules/@playwright/test/index.mjs';
import { pathToFileURL, fileURLToPath } from 'node:url';
import path from 'node:path';
const here = path.dirname(fileURLToPath(import.meta.url));
const url = pathToFileURL(path.join(here, '../index.html')).href;
const b = await chromium.launch({ channel: 'chrome' });
for (const [w, name] of [[1440, '/tmp/cmp-1440.png'], [390, '/tmp/cmp-390.png']]) {
  const p = await b.newPage({ viewport: { width: w, height: 900 } });
  const errs = []; p.on('pageerror', e => errs.push(String(e))); p.on('requestfailed', r => errs.push('failed ' + r.url()));
  await p.goto(url); await p.waitForTimeout(500);
  const sw = await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  await p.screenshot({ path: name, fullPage: true });
  console.log(w, 'no h-scroll', sw, 'errors', errs.filter(e => !e.includes('fonts.g')));
}
await b.close();
