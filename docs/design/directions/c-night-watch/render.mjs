// Renders every mockup to PNG at 1440x900 (full page), light and dark, with Chrome.
import { chromium } from '/path/to/wilco/e2e/node_modules/@playwright/test/index.mjs';
const DIR = new URL('.', import.meta.url).pathname;
const only = process.argv.slice(2);
const names = ['board', 'issue', 'backlog-new-issue', 'overlays'].filter(n => !only.length || only.includes(n));
const browser = await chromium.launch({ channel: 'chrome' });
for (const n of names) for (const theme of ['light', 'dark']) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, colorScheme: theme });
  await page.goto(`file://${DIR}${n}.html?theme=${theme}`);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(2600); // let the one-off load sweep and card wake finish
  await page.screenshot({ path: `${DIR}${n}-${theme}.png`, fullPage: true });
  await page.close();
  console.log('rendered', `${n}-${theme}.png`);
}
await browser.close();
