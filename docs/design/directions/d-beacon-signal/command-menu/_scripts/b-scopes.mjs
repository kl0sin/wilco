// Shots and a scripted check of b-scopes/index.html. Run: node b-scopes.mjs
import { chromium } from '../../../../../../e2e/node_modules/@playwright/test/index.mjs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../b-scopes');
const url = q => pathToFileURL(path.join(dir, 'index.html')).href + (q ? '?' + q : '');
const browser = await chromium.launch({ channel: 'chrome' });
const errors = [];
const results = [];
const ok = (name, cond, extra = '') => results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${extra ? ' (' + extra + ')' : ''}`);

async function page(opts = {}, q = '') {
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1440, height: 900 }, deviceScaleFactor: opts.dpr || 1, reducedMotion: opts.motion ? 'no-preference' : 'reduce' });
  const p = await ctx.newPage();
  p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  p.on('pageerror', e => errors.push(String(e)));
  await p.goto(url(q));
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(150);
  return p;
}
const shot = async (p, name) => { await p.waitForTimeout(400); await p.screenshot({ path: path.join(dir, name) }); };
const only = process.argv[2];

if (!only || only === 'shots') {
  let p = await page();
  await shot(p, 'open-light.png');
  await p.close();
  p = await page({}, 'theme=dark');
  await shot(p, 'open-dark.png');
  await p.close();
  p = await page();
  await p.keyboard.type('sign');
  await shot(p, 'typed-light.png');
  await p.close();
  p = await page({ viewport: { width: 390, height: 844 }, dpr: 2 });
  await p.keyboard.type('route');
  await shot(p, 'narrow-light.png');
  ok('390 px: no horizontal scroll', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), await p.evaluate(() => document.documentElement.scrollWidth + ' <= ' + innerWidth));
  await p.fill('#q', '');
  await p.keyboard.press('Backspace'); // Only Dispatch state: everywhere
  await p.keyboard.press('Tab');       // + Issues chip, many rows
  await p.keyboard.press('ArrowUp');   // wraps to the last row
  const g = await p.evaluate(() => {
    const L = document.getElementById('list').getBoundingClientRect(), F = document.getElementById('foot').getBoundingClientRect();
    const sel = document.querySelector('#list [aria-selected=true]').getBoundingClientRect();
    const inRow = document.querySelector('.cmdk-in').getBoundingClientRect();
    return { rows: document.querySelectorAll('#list [role=option]').length, selIn: sel.top >= L.top - 1 && sel.bottom <= L.bottom + 1, footIn: F.bottom <= innerHeight, inRowH: Math.round(inRow.height), sw: document.documentElement.scrollWidth, scroll: document.getElementById('list').scrollTop };
  });
  ok('390 px, everywhere + Issues: last row scrolled into view, footer visible, no x-scroll', g.selIn && g.footIn && g.sw <= 390, JSON.stringify(g));
  await shot(p, 'narrow-scoped-light.png');
  await p.keyboard.press('Escape');
  ok('390 px: Escape returns focus to the top bar search button', await p.evaluate(() => document.activeElement.matches('.topline [data-cmdk-open]')));
  await p.close();
  // second step: issue page, Move DSP-14 to…
  p = await page({}, 'ctx=issue');
  await p.keyboard.type('move');
  await p.keyboard.press('Enter');
  await shot(p, 'step-light.png');
  await p.close();
  // a scope: @ then a person
  p = await page();
  await p.keyboard.type('@pio');
  await p.keyboard.press('Enter');
  await shot(p, 'scope-person-light.png');
  await p.close();
  // empty result
  p = await page();
  await p.keyboard.type('forklift');
  await shot(p, 'empty-light.png');
  await p.close();
}

if (!only || only === 'check') {
  const p = await page();
  const st = () => p.evaluate(() => ({ open: document.getElementById('scrim').classList.contains('on'), active: document.activeElement.id, ad: document.getElementById('q').getAttribute('aria-activedescendant'), opts: document.querySelectorAll('#list [role=option]').length, live: document.getElementById('live').textContent, would: document.getElementById('would').textContent, chips: document.getElementById('chips').textContent.trim() }));
  let s = await st();
  ok('open on load, focus in the field', s.open && s.active === 'q');
  await p.keyboard.press('Escape');
  s = await st();
  ok('Escape closes and focus goes to the sidebar field', !s.open && s.active === 'jump');
  await p.keyboard.press('Meta+K');
  s = await st();
  ok('Meta+K opens', s.open && s.active === 'q');
  await p.keyboard.press('Control+K');
  ok('Control+K toggles it closed', !(await st()).open);
  await p.keyboard.press('Control+K');
  ok('Control+K opens', (await st()).open);
  const before = (await st()).opts;
  await p.keyboard.type('signature');
  await p.waitForTimeout(450);
  s = await st();
  ok('typing filters', s.opts < before && s.opts > 0, `${before} -> ${s.opts}`);
  ok('live region announces the count', /result/.test(s.live), s.live);
  const ad0 = s.ad;
  await p.keyboard.type(''); await p.fill('#q', 'dsp-1'); await p.waitForTimeout(50);
  const ad1 = (await st()).ad;
  await p.keyboard.press('ArrowDown');
  const ad2 = (await st()).ad;
  ok('ArrowDown moves aria-activedescendant', ad1 !== ad2, `${ad1} -> ${ad2}`);
  const label = await p.evaluate(id => document.getElementById(id).textContent, ad2);
  await p.keyboard.press('Enter');
  s = await st();
  ok('Enter runs the row and closes', !s.open && /Would open/.test(s.would), s.would + ' / ' + label.slice(0, 40));
  // scopes
  await p.click('#jump');
  ok('clicking the sidebar field opens', (await st()).open);
  await p.keyboard.press('Backspace');
  ok('Backspace on empty removes the Dispatch chip', !(await st()).chips.includes('Dispatch'));
  await p.keyboard.press('Backspace');
  ok('Backspace again restores it', (await st()).chips.includes('Dispatch'));
  await p.keyboard.press('Tab');
  ok('Tab narrows to Issues', (await st()).chips.includes('Issues'));
  await p.keyboard.press('Backspace');
  await p.keyboard.type('>');
  s = await st();
  ok('">" narrows to Actions', s.chips.includes('Actions'), s.chips);
  await p.keyboard.press('Escape');
  // step back with Escape
  await p.keyboard.press('Meta+K');
  await p.keyboard.type('theme');
  await p.keyboard.press('Enter');
  s = await st();
  ok('an action with a step opens its step', s.chips.includes('Theme'), s.chips);
  await p.keyboard.press('Escape');
  s = await st();
  ok('Escape steps back before closing', s.open && !s.chips.includes('Theme'));
  await p.keyboard.press('Escape');
  ok('Escape then closes', !(await st()).open);
  // pointer
  await p.keyboard.press('Meta+K');
  await p.mouse.move(700, 300); await p.mouse.move(705, 305);
  const third = await p.$('#list [role=option]:nth-of-type(3)');
  await p.locator('#list [role=option]').nth(2).hover();
  const adHover = (await st()).ad;
  ok('hover moves the highlight', adHover === 'o-2', adHover);
  await p.locator('#list [role=option]').nth(2).click();
  ok('click runs the row', !(await st()).open);
  await p.keyboard.press('Meta+K');
  await p.mouse.click(1300, 860);
  ok('scrim click closes', !(await st()).open);
  // panel height stays put while the highlight moves between an issue and an action
  await p.keyboard.press('Meta+K');
  await p.keyboard.type('sign');
  const h = [];
  for (let k = 0; k < 4; k++) { h.push(await p.evaluate(() => Math.round(document.getElementById('cmdk').getBoundingClientRect().height))); await p.keyboard.press('ArrowDown'); }
  ok('panel height does not change as the highlight moves', new Set(h).size === 1, h.join(','));
  await p.close();
  // motion: without reduced motion the highlight slides
  const m = await page({ motion: true });
  await m.waitForTimeout(300);
  await m.keyboard.press('ArrowDown');
  await m.waitForTimeout(40);
  const mid = await m.evaluate(() => getComputedStyle(document.querySelector('.hl')).transform);
  await m.waitForTimeout(300);
  const end = await m.evaluate(() => getComputedStyle(document.querySelector('.hl')).transform);
  ok('highlight slides (sampled mid-move differs from the end)', mid !== end, mid + ' -> ' + end);
  const op = await (async () => { await m.keyboard.press('Escape'); await m.keyboard.press('Meta+K'); await m.waitForTimeout(60); return m.evaluate(() => getComputedStyle(document.getElementById('cmdk')).opacity); })();
  ok('opening fades in (opacity below 1 at 60 ms)', +op < 1, op);
  await m.close();
}
ok('no console errors or page errors', errors.length === 0, errors.join(' | '));
console.log(results.join('\n'));
await browser.close();
