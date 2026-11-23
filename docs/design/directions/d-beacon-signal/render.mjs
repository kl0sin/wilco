// node render.mjs            renders every page to PNG, 1440x900, full page, light and dark, plus the mid-drag board
// node render.mjs test       drives the prototypes with the mouse and keyboard and asserts what happened
// node render.mjs board ...  renders only the named pages
import { chromium } from '/path/to/wilco/e2e/node_modules/@playwright/test/index.mjs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';

const dir = path.dirname(fileURLToPath(import.meta.url));
const url = (name, hash = '') => 'file://' + path.join(dir, name + '.html') + hash;
const args = process.argv.slice(2);
const all = ['board', 'issue', 'backlog-new-issue', 'issues', 'settings', 'overlays'];
const browser = await chromium.launch({ channel: 'chrome' });

async function open(page, name, theme, hash) {
  await page.goto(url(name, hash));
  await page.evaluate(t => { document.documentElement.dataset.theme = t; }, theme);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(900); // the board's arrival sweep
}
const center = async (page, sel) => { const b = await page.locator(sel).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, b }; };
const zoneOf = (page, k) => page.evaluate(k => document.querySelector(`#board [data-key="${k}"]`).parentElement.dataset.zone, k);
const idle = page => page.waitForFunction(() => document.documentElement.dataset.drag === 'idle');

// mouse down on FLT-441 (In progress), move in steps over Code review, stop just above FLT-439
async function liftOver(page, toKey = 'FLT-439', key = 'FLT-441') {
  // picked up near its bottom edge, so the card hangs above the pointer and the preview below stays in view
  const a = await center(page, `[data-key="${key}"]`);
  await page.mouse.move(a.x - 24, a.b.y + a.b.height - 16);
  await page.mouse.down();
  const t = (await page.locator(`#board [data-key="${toKey}"]`).boundingBox());
  await page.mouse.move(t.x + t.width / 2 - 12, t.y - 30, { steps: 24 });
  await page.mouse.move(t.x + t.width / 2, t.y - 36, { steps: 4 });
  await page.waitForTimeout(450);
}

if (args[0] !== 'test') {
  const names = args.length ? args : all;
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  for (const name of names) for (const theme of ['light', 'dark']) {
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page, name, theme, name === 'backlog-new-issue' ? '#new' : '');
    const h = await page.evaluate(() => document.documentElement.scrollHeight);
    if (h > 900) { await page.setViewportSize({ width: 1440, height: h }); await page.waitForTimeout(200); }
    await page.screenshot({ path: path.join(dir, `${name}-${theme}.png`), fullPage: true });
    if (name === 'board') {
      await page.setViewportSize({ width: 1440, height: 900 });
      await open(page, 'board', theme);
      await liftOver(page);
      await page.screenshot({ path: path.join(dir, `board-drag-${theme}.png`) });
      await page.mouse.up(); await idle(page);
    }
    console.log('rendered', name, theme);
  }
} else {
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', e => errors.push(e.message));
  const ok = m => console.log('  ok', m);

  await open(page, 'board', 'light');
  // 1. drag In progress -> Code review, lands before FLT-439
  await liftOver(page);
  assert.equal(await page.evaluate(() => document.documentElement.dataset.drag), 'lifted');
  assert.equal(await page.evaluate(() => document.documentElement.dataset.over), 'Code review');
  assert.ok(await page.locator('#board .card.preview .lands').isVisible(), 'preview with Lands here');
  assert.ok(await page.locator('.col[data-status=readyqa]').evaluate(e => e.classList.contains('refused')), 'Ready for QA refuses at once');
  await page.mouse.up(); await idle(page);
  assert.equal(await zoneOf(page, 'FLT-441'), 'Code review');
  assert.equal(await page.evaluate(() => document.querySelector('[data-key="FLT-441"]').nextElementSibling.dataset.key), 'FLT-439');
  assert.equal(await page.locator('.card.preview, .card.lifted, .card.ghost').count(), 0);
  assert.match(await page.locator('#toast').innerText(), /FLT-441[\s\S]*Code review/);
  ok('a card dragged to Code review lands at the previewed slot, toast says where');

  // 2. undo with Z
  await page.waitForTimeout(400); await page.keyboard.press('z'); await page.waitForTimeout(300);
  assert.equal(await zoneOf(page, 'FLT-441'), 'In progress');
  ok('Z undoes the move');

  // 3. refused: In progress -> Ready for QA goes back
  await liftOver(page, 'FLT-433');
  assert.equal(await page.evaluate(() => document.documentElement.dataset.over), 'refused');
  assert.equal(await page.locator('#board .card.preview').count(), 0, 'no slot offered');
  assert.ok(await page.locator('.col[data-status=readyqa] .why').isVisible());
  await page.mouse.up(); await idle(page);
  assert.equal(await zoneOf(page, 'FLT-441'), 'In progress');
  ok('Ready for QA refuses a card from In progress, it goes back');

  // 4. positive: Code review -> Ready for QA is accepted; reorder inside Ready for QA too
  await liftOver(page, 'FLT-433', 'FLT-438');
  assert.equal(await page.evaluate(() => document.documentElement.dataset.over), 'Ready for QA');
  await page.mouse.up(); await idle(page);
  assert.equal(await zoneOf(page, 'FLT-438'), 'Ready for QA');
  await liftOver(page, 'FLT-430', 'FLT-433');
  await page.mouse.up(); await idle(page);
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.col[data-status=readyqa] .card')].map(c => c.dataset.key)), ['FLT-433', 'FLT-430', 'FLT-438']);
  ok('Code review to Ready for QA is accepted, reordering inside Ready for QA works');

  // 5. Escape mid-drag puts it back; the click after it does not navigate
  await liftOver(page, 'FLT-436', 'FLT-452');
  await page.keyboard.press('Escape'); await idle(page);
  assert.equal(await zoneOf(page, 'FLT-452'), 'To do');
  await page.mouse.up(); await page.waitForTimeout(100);
  assert.ok(page.url().endsWith('board.html'), 'no navigation after Escape');
  ok('Escape mid-drag returns the card');

  // 6. release outside every column returns it
  const a = await center(page, '[data-key="FLT-455"]');
  await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(120, 400, { steps: 16 });
  assert.equal(await page.evaluate(() => document.documentElement.dataset.over), 'none');
  await page.mouse.up(); await idle(page);
  assert.equal(await zoneOf(page, 'FLT-455'), 'To do');
  ok('release over the sidebar returns the card');

  // 7. drop on Done
  const d = await center(page, '.done [data-key="FLT-418"]');
  const s = await center(page, '[data-key="FLT-450"]');
  await page.mouse.move(s.x, s.y); await page.mouse.down(); await page.mouse.move(d.x, d.b.y + 4, { steps: 20 }); await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => document.documentElement.dataset.over), 'Done');
  await page.mouse.up(); await idle(page);
  assert.equal(await zoneOf(page, 'FLT-450'), 'Done');
  ok('dropping on Done finishes the card');

  // 8. a plain click on the title still opens the issue
  await page.locator('[data-key="FLT-447"] h3 a').click(); await page.waitForURL(/issue\.html/);
  ok('a click on the title opens the issue (no drag started)');

  // 9. keyboard: Alt+Arrow
  await open(page, 'board', 'light');
  await page.locator('[data-key="FLT-447"]').focus();
  await page.keyboard.press('Alt+ArrowRight'); await page.waitForTimeout(250);
  assert.equal(await zoneOf(page, 'FLT-447'), 'Code review');
  assert.equal(await page.evaluate(() => document.activeElement.dataset.key), 'FLT-447', 'focus stays on the card');
  await page.keyboard.press('Alt+ArrowUp'); await page.waitForTimeout(250);
  await page.locator('[data-key="FLT-427"]').focus();
  await page.keyboard.press('Alt+ArrowLeft'); await page.waitForTimeout(250);
  assert.equal(await zoneOf(page, 'FLT-427'), 'In QA', 'In QA to Ready for QA is refused by keyboard too');
  assert.match(await page.locator('#toast').innerText(), /can't go to/);
  await page.keyboard.press('Alt+ArrowRight'); await page.waitForTimeout(250);
  assert.equal(await zoneOf(page, 'FLT-427'), 'Done');
  ok('Alt+Arrow moves a focused card, keeps focus, respects the workflow');

  // 10. Done collapse, theme toggle, command menu
  await page.locator('.done .toggle').click(); await page.waitForTimeout(300);
  assert.ok(await page.locator('.done').evaluate(e => e.classList.contains('shut')));
  await page.locator('.done .rail').click();
  assert.ok(!(await page.locator('.done').evaluate(e => e.classList.contains('shut'))));
  await page.locator('.brand [data-theme-toggle]').click();
  await page.waitForTimeout(800);
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark');
  await page.locator('.brand [data-theme-toggle]').click(); await page.waitForTimeout(800);
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'light');
  await page.keyboard.press('Control+k');
  assert.ok(await page.locator('#cmdk .cmdk').isVisible());
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Escape');
  assert.ok(!(await page.locator('#cmdk .cmdk').isVisible()));
  await page.locator('.jump').click(); assert.ok(await page.locator('#cmdk .cmdk').isVisible());
  await page.keyboard.press('Meta+k'); assert.ok(!(await page.locator('#cmdk .cmdk').isVisible()));
  ok('Done collapses and opens, theme toggles both ways, command menu opens and closes');

  // 11. backlog: modal by button and by C, Escape and Cancel close it; row drag onto a sprint
  await open(page, 'backlog-new-issue', 'light');
  await page.locator('[data-new]').first().click();
  assert.ok(await page.locator('.modal').isVisible());
  await page.keyboard.press('Escape'); await page.waitForTimeout(250);
  assert.ok(!(await page.locator('.modal').isVisible()));
  await page.keyboard.press('c'); assert.ok(await page.locator('.modal').isVisible());
  await page.keyboard.press('Meta+k'); await page.keyboard.press('Escape');
  assert.ok(await page.locator('.modal').isVisible(), 'Escape closes only the topmost layer');
  await page.locator('.modal .btn[data-cancel]').click(); await page.waitForTimeout(250);
  assert.ok(!(await page.locator('.modal').isVisible()));
  const r = await center(page, '#board [data-key="FLT-461"]');
  const sp = await page.locator('#board [data-zone="Depot handover"]').boundingBox();
  await page.mouse.move(r.x, r.y); await page.mouse.down(); await page.mouse.move(sp.x + 60, sp.y + 10, { steps: 20 }); await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => document.documentElement.dataset.over), 'Depot handover');
  await page.mouse.up(); await idle(page);
  assert.equal(await zoneOf(page, 'FLT-461'), 'Depot handover');
  const r2 = await center(page, '#board [data-key="FLT-470"]');
  const r3 = await page.locator('#board [data-key="FLT-459"]').boundingBox();
  await page.mouse.move(r2.x, r2.y); await page.mouse.down(); await page.mouse.move(r3.x + 200, r3.y + 4, { steps: 16 }); await page.waitForTimeout(250);
  await page.mouse.up(); await idle(page);
  assert.equal(await page.evaluate(() => document.querySelector('[data-zone="Not in a sprint"] .row').dataset.key), 'FLT-470');
  ok('backlog: modal opens with the button and C, closes with Escape and Cancel; rows reorder and drop onto a sprint');

  // 12. reduced motion: same results, no flights
  const rctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  const rp = await rctx.newPage();
  rp.on('console', m => m.type() === 'error' && errors.push(m.text())); rp.on('pageerror', e => errors.push(e.message));
  await open(rp, 'board', 'light');
  await liftOver(rp);
  assert.ok(['none', 'matrix(1, 0, 0, 1, 0, 0)'].includes(await rp.locator('.card.lifted').evaluate(e => getComputedStyle(e).transform)), 'no tilt or scale');
  await rp.mouse.up();
  assert.equal(await rp.evaluate(() => document.documentElement.dataset.drag), 'idle', 'placed at once');
  assert.equal(await zoneOf(rp, 'FLT-441'), 'Code review');
  await rp.locator('.brand [data-theme-toggle]').click();
  assert.equal(await rp.evaluate(() => document.documentElement.dataset.theme), 'dark', 'instant theme');
  ok('reduced motion: no tilt, instant placement, instant theme');

  for (const n of all) { await open(page, n, 'dark'); }
  assert.deepEqual(errors, [], 'no console errors');
  ok('no console errors on any page');
  console.log('all tests passed');
}
await browser.close();
