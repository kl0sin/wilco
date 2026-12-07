// Shots and a scripted check of a-one-list/index.html. Run: node shoot-a.mjs [shots|check|all]
import { chromium } from '../../../../../../e2e/node_modules/@playwright/test/index.mjs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../a-one-list');
const url = pathToFileURL(path.join(dir, 'index.html')).href;
const mode = process.argv[2] || 'all';
const browser = await chromium.launch({ channel: 'chrome' });

async function page(width = 1440, height = 900, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, ...opts });
  const p = await ctx.newPage();
  const errors = [];
  p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  p.on('pageerror', e => errors.push(String(e)));
  await p.goto(url);
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(400);
  return { p, errors, ctx };
}
const shot = (p, name) => p.screenshot({ path: path.join(dir, name) });

if (mode !== 'check') {
  let { p, ctx } = await page();
  await shot(p, 'open-light.png');
  await p.click('.proto [data-theme-toggle]'); await p.waitForTimeout(250);
  await shot(p, 'open-dark.png');
  await p.click('[data-ctx=issue]'); await p.waitForTimeout(250);
  await shot(p, 'open-issue-dark.png');
  await p.click('.proto [data-theme-toggle]');
  await p.click('[data-ctx=board]');
  await p.fill('#q', 'route'); await p.waitForTimeout(250);
  await shot(p, 'typed-light.png');
  await p.fill('#q', 'dpf-108'); await p.waitForTimeout(250);
  await shot(p, 'key-light.png');
  await p.fill('#q', 'dsp-99'); await p.waitForTimeout(250);
  await shot(p, 'missing-key-light.png');
  await p.fill('#q', 'zebra crossing'); await p.waitForTimeout(250);
  await shot(p, 'empty-light.png');
  await p.fill('#q', 'route'); await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
  await shot(p, 'ran-light.png');
  await ctx.close();
  ({ p, ctx } = await page(390, 844, { hasTouch: true, isMobile: true }));
  await p.fill('#q', 'board'); await p.waitForTimeout(250);
  await shot(p, 'narrow-light.png');
  await ctx.close();
}

if (mode !== 'shots') {
  const { p, errors, ctx } = await page();
  const results = [];
  const check = async (name, fn) => { try { await fn(); results.push('ok   ' + name); } catch (e) { results.push('FAIL ' + name + ': ' + e.message); } };
  const mod = process.platform === 'darwin' ? 'Meta' : 'Control';
  await check('open on load, focus in the combobox', async () => {
    assert.equal(await p.evaluate(() => document.activeElement.id), 'q');
    assert.equal(await p.getAttribute('#q', 'role'), 'combobox');
    assert.ok(await p.getAttribute('#q', 'aria-activedescendant'));
  });
  await check('Escape on an empty field closes, focus back to the sidebar field', async () => {
    await p.keyboard.press('Escape');
    assert.equal(await p.evaluate(() => cmdk.isOpen()), false);
    assert.equal(await p.evaluate(() => document.activeElement.id), 'jump');
  });
  await check('Mod+K opens', async () => {
    await p.keyboard.press(mod + '+k');
    assert.equal(await p.evaluate(() => cmdk.isOpen()), true);
    assert.equal(await p.evaluate(() => document.activeElement.id), 'q');
  });
  await check('Ctrl+K toggles too', async () => {
    await p.keyboard.press('Control+k'); assert.equal(await p.evaluate(() => cmdk.isOpen()), false);
    await p.keyboard.press('Control+k'); assert.equal(await p.evaluate(() => cmdk.isOpen()), true);
  });
  await check('typing filters and announces', async () => {
    const before = await p.locator('#list [role=option]').count();
    await p.keyboard.type('route');
    const after = await p.locator('#list [role=option]').count();
    assert.ok(after > 0 && after !== before, `${before} -> ${after}`);
    assert.ok(await p.locator('#list mark').count() > 0, 'marks');
    await p.waitForTimeout(450);
    assert.match(await p.textContent('#live'), /\d+ results?/);
  });
  await check('ArrowDown moves aria-activedescendant and aria-selected', async () => {
    const a = await p.getAttribute('#q', 'aria-activedescendant');
    await p.keyboard.press('ArrowDown');
    const b = await p.getAttribute('#q', 'aria-activedescendant');
    assert.notEqual(a, b);
    assert.equal(await p.getAttribute('#' + b, 'aria-selected'), 'true');
  });
  await check('Enter runs the row: closes and leaves a line', async () => {
    await p.keyboard.press('Enter');
    assert.equal(await p.evaluate(() => cmdk.isOpen()), false);
    assert.match(await p.textContent('#wouldText'), /Would open \/issues\/DSP-\d+/);
  });
  await check('exact key jumps: DSP-14 is first, Enter opens it', async () => {
    await p.click('#jump'); await p.keyboard.type('dsp-14');
    assert.equal(await p.getAttribute('#q', 'aria-activedescendant'), 'o-issue-DSP-14');
    await p.keyboard.press('Enter');
    assert.equal(await p.textContent('#wouldText'), 'Would open /issues/DSP-14');
  });
  await check('Escape steps back: clears, then closes', async () => {
    await p.keyboard.press(mod + '+k'); await p.keyboard.type('xyzzy');
    assert.match(await p.textContent('#list'), /Nothing matches/);
    await p.keyboard.press('Escape');
    assert.equal(await p.inputValue('#q'), ''); assert.equal(await p.evaluate(() => cmdk.isOpen()), true);
    await p.keyboard.press('Escape');
    assert.equal(await p.evaluate(() => cmdk.isOpen()), false);
  });
  await check('ranking samples', async () => {
    const r = q => p.evaluate(q => cmdk.rank(q), q);
    assert.equal((await r('board'))[0], 'page-DPF-board', 'on the Dispatch board, the other board comes first');
    await p.evaluate(() => cmdk.setCtx('issue'));
    assert.equal((await r('board'))[0], 'page-DSP-board');
    await p.evaluate(() => cmdk.setCtx('board'));
    assert.equal((await r('depot'))[0], 'project-DPF');
    assert.equal((await r('14'))[0], 'issue-DSP-14');
    assert.ok(!(await r('scanner')).length, 'DPF title not searched across projects');
    assert.ok((await r('pick list')).includes('issue-DPF-108'), 'recent DPF issue found by title');
    assert.equal((await r('dark'))[0], 'act-theme-dark');
  });
  await check('a partial key shows matches, not a missing-key line', async () => {
    await p.click('#jump'); await p.keyboard.type('dsp-1');
    assert.doesNotMatch(await p.textContent('#list'), /No DSP-1/);
    assert.ok(await p.locator('#list [role=option]').count() >= 5);
    await p.fill('#q', 'dsp-99');
    assert.match(await p.textContent('#list'), /No DSP-99/);
    assert.equal(await p.locator('#list [role=option]').count(), 0);
    await p.keyboard.press('Escape'); await p.keyboard.press('Escape');
  });
  await check('ArrowDown scrolls the highlighted row into view', async () => {
    await p.click('#jump'); await p.keyboard.type('dsp');
    for (let k = 0; k < 11; k++) await p.keyboard.press('ArrowDown');
    const ok = await p.evaluate(() => { const w = document.getElementById('listWrap').getBoundingClientRect(); const r = document.querySelector('#list [aria-selected=true]').getBoundingClientRect(); return r.top >= w.top && r.bottom <= w.bottom; });
    assert.ok(ok);
    await p.keyboard.press('Escape'); await p.keyboard.press('Escape');
  });
  await check('pointer: click a row runs it', async () => {
    await p.click('#jump'); await p.keyboard.type('people');
    await p.click('#o-page-people');
    assert.equal(await p.textContent('#wouldText'), 'Would open /people');
  });
  await check('scrim click closes', async () => {
    await p.click('#jump'); await p.mouse.click(1400, 400);
    assert.equal(await p.evaluate(() => cmdk.isOpen()), false);
  });
  await ctx.close();
  const n = await page(390, 844);
  await check('390 px: no horizontal scroll, panel inside the viewport', async () => {
    const m = await n.p.evaluate(() => ({ sw: document.documentElement.scrollWidth, w: innerWidth, r: document.getElementById('cmdk').getBoundingClientRect().right }));
    assert.ok(m.sw <= m.w && m.r <= m.w, JSON.stringify(m));
  });
  await check('390 px: first Escape returns focus to the visible search button', async () => {
    await n.p.keyboard.press('Escape');
    assert.equal(await n.p.evaluate(() => document.activeElement.matches('.topline [data-cmdk-open]')), true);
  });
  await check('390 px: slide-over field opens the menu, Escape returns to the menu button', async () => {
    await n.p.click('#menuBtn'); await n.p.waitForTimeout(250);
    await n.p.click('#jump');
    assert.equal(await n.p.evaluate(() => cmdk.isOpen()), true);
    await n.p.keyboard.press('Escape');
    assert.equal(await n.p.evaluate(() => document.activeElement.id), 'menuBtn');
  });
  await n.ctx.close();
  const rm = await page(1440, 900, { reducedMotion: 'reduce' });
  await check('reduced motion: no opening animation', async () => {
    assert.equal(await rm.p.evaluate(() => getComputedStyle(document.getElementById('cmdk')).animationName), 'none');
  });
  await rm.ctx.close();
  errors.push(...rm.errors);
  await check('no console errors', async () => { assert.deepEqual([...errors, ...n.errors], []); });
  console.log(results.join('\n'));
}
await browser.close();
