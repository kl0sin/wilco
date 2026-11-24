// Shots and a scripted check for command-menu/c-actions. Run: node c-actions-shots.mjs [check]
import { chromium } from '../../../../../../e2e/node_modules/@playwright/test/index.mjs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../c-actions');
const url = pathToFileURL(path.join(dir, 'index.html')).href;
const browser = await chromium.launch({ channel: 'chrome' });
const errors = [];

async function page(w = 1440, h = 900, opts = {}) {
  const p = await browser.newPage({ viewport: { width: w, height: h }, ...opts });
  p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  p.on('pageerror', e => errors.push(String(e)));
  await p.goto(url);
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(400);
  return p;
}
const shot = (p, name) => p.screenshot({ path: path.join(dir, name), animations: 'disabled' });

if (process.argv[2] !== 'check') {
  let p = await page();
  await shot(p, 'open-light.png');
  await p.evaluate(() => { cmdk.close(); cmdk.setTheme('dark'); cmdk.open(); });
  await p.waitForTimeout(300);
  await shot(p, 'open-dark.png');
  await p.close();

  p = await page();
  await p.click('[data-ctx="board"]');
  await p.keyboard.type('time');
  await p.keyboard.press('ArrowDown');
  await p.waitForTimeout(300);
  await shot(p, 'typed-light.png');
  await p.keyboard.press('ControlOrMeta+a'); await p.keyboard.press('Backspace');
  await p.keyboard.type('zzq');
  await p.waitForTimeout(300);
  await shot(p, 'empty-light.png');
  await p.close();

  p = await page();
  await p.keyboard.press('Enter'); // Move DSP-14 to…
  await p.waitForTimeout(300);
  await shot(p, 'step-light.png');
  await p.keyboard.press('ArrowDown'); // to Done
  await p.keyboard.press('ArrowDown');
  await p.keyboard.press('Enter');
  await p.waitForTimeout(300);
  await shot(p, 'step-resolution-light.png');
  await p.close();

  p = await page(1440, 900);
  await p.click('[data-ctx="board"]');
  await p.keyboard.press('ArrowDown'); // Move an issue to…
  await p.keyboard.press('Enter');
  await p.keyboard.type('sign');
  await p.waitForTimeout(300);
  await shot(p, 'step-pick-light.png');
  await p.close();

  p = await page();
  await p.keyboard.press('Enter'); await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter');
  await p.waitForTimeout(400);
  await shot(p, 'after-move-light.png');
  await p.click('[data-ctx="backlog"]'); await p.click('#jump'); await p.waitForTimeout(300);
  await shot(p, 'backlog-light.png');
  await p.close();

  p = await page(390, 844, { deviceScaleFactor: 2 });
  await p.keyboard.press('Enter'); await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter');
  await p.waitForTimeout(400);
  await shot(p, 'narrow-after-light.png');
  await p.close();

  p = await page(390, 844, { deviceScaleFactor: 2 });
  await shot(p, 'narrow-light.png');
  await p.keyboard.press('ArrowDown');
  await p.keyboard.press('Enter'); // Assign to…
  await p.waitForTimeout(300);
  await shot(p, 'narrow-step-light.png');
  await p.close();
} else {
  const results = [];
  const ok = (name, cond, extra = '') => results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${extra ? ' (' + extra + ')' : ''}`);
  const p = await page();
  const isOpen = () => p.evaluate(() => document.getElementById('pos').classList.contains('on'));
  ok('open on load', await isOpen());
  await p.keyboard.press('Escape');
  ok('Escape closes', !(await isOpen()));
  await p.click('#jump');
  ok('sidebar field opens', await isOpen());
  ok('focus in the input', await p.evaluate(() => document.activeElement.id === 'q'));
  await p.keyboard.press('Escape');
  ok('focus back on the sidebar field', await p.evaluate(() => document.activeElement.id === 'jump'));
  await p.keyboard.press('ControlOrMeta+k');
  ok('Ctrl/Cmd+K opens', await isOpen());
  await p.keyboard.press('ControlOrMeta+k');
  ok('Ctrl/Cmd+K toggles closed', !(await isOpen()));
  await p.keyboard.press('ControlOrMeta+k');
  const before = await p.locator('[role=option]').count();
  await p.keyboard.type('route');
  await p.waitForTimeout(100);
  const after = await p.locator('[role=option]').count();
  const marks = await p.locator('#list mark').count();
  ok('typing filters', after > 0 && after !== before, `${before} -> ${after} options, ${marks} marks`);
  const a0 = await p.getAttribute('#q', 'aria-activedescendant');
  await p.keyboard.press('ArrowDown');
  const a1 = await p.getAttribute('#q', 'aria-activedescendant');
  ok('ArrowDown moves aria-activedescendant', a0 && a1 && a0 !== a1, `${a0} -> ${a1}`);
  ok('active option is aria-selected', await p.evaluate(id => document.getElementById(id).getAttribute('aria-selected') === 'true', a1));
  await p.keyboard.press('Enter');
  const said = await p.textContent('#said');
  ok('Enter runs the row and closes', !(await isOpen()) && said.length > 0, said.trim());
  // second step and back
  await p.keyboard.press('ControlOrMeta+k');
  await p.keyboard.press('Enter');
  const crumbs = await p.locator('.crumb').count();
  ok('Enter on an action opens a second step', crumbs === 1, await p.getAttribute('#q', 'aria-label'));
  await p.keyboard.press('Backspace');
  ok('Backspace on empty input steps back', (await p.locator('.crumb').count()) === 0);
  await p.keyboard.press('Enter');
  await p.keyboard.press('Escape');
  ok('Escape steps back first', (await isOpen()) && (await p.locator('.crumb').count()) === 0);
  await p.keyboard.press('Escape');
  ok('then Escape closes', !(await isOpen()));
  const live = await p.textContent('#live');
  ok('live region announces a count', /result/.test(live), live);
  await p.close();
  const n = await page(390, 844);
  ok('no horizontal scroll at 390', await n.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.body.scrollWidth <= innerWidth));
  const box = await n.locator('#cmdk').boundingBox();
  ok('panel fits at 390', box.x >= 0 && box.x + box.width <= 390, `${box.x}..${box.x + box.width}`);
  await n.close();
  // the paths the first pass did not drive
  const x = await page();
  const sel = () => x.evaluate(() => { const r = document.querySelector('[aria-selected=true]'), l = document.getElementById('list'); const a = r.getBoundingClientRect(), b = l.getBoundingClientRect(); return { id: r.id, inside: a.top >= b.top - 1 && a.bottom <= b.bottom + 1 }; });
  await x.keyboard.press('ArrowUp');
  const up = await sel();
  ok('ArrowUp from the first row wraps to the last, in view', up.inside && up.id !== 'o-a-move', up.id);
  await x.click('#o-a-copy');
  ok('a click runs the row', !(await x.evaluate(() => document.getElementById('pos').classList.contains('on'))) && /Copied/.test(await x.textContent('#said')));
  await x.click('#jump');
  await x.mouse.click(1300, 800);
  ok('mousedown on the scrim closes', !(await x.evaluate(() => document.getElementById('pos').classList.contains('on'))));
  await x.click('[data-ctx="backlog"]'); await x.click('#jump');
  await x.keyboard.type('add an');
  await x.keyboard.press('Enter'); await x.keyboard.press('Enter'); await x.keyboard.press('ArrowDown'); await x.keyboard.press('Enter');
  ok('backlog: add an issue to a sprint runs', /Added DSP-\d+ to Depot handover/.test(await x.textContent('#said')), (await x.textContent('#said')).trim());
  await x.click('[data-ctx="board"]'); await x.click('#jump');
  await x.keyboard.type('assign an'); await x.keyboard.press('Enter'); await x.keyboard.press('Enter'); await x.keyboard.type('jan'); await x.keyboard.press('Enter');
  ok('board: assign an issue runs', /Assigned DSP-\d+ to Jan S\./.test(await x.textContent('#said')), (await x.textContent('#said')).trim());
  await x.click('#jump'); await x.keyboard.type('end'); await x.keyboard.press('Enter'); await x.keyboard.press('ArrowDown'); await x.keyboard.press('Enter');
  ok('end sprint: Keep it running steps back', (await x.evaluate(() => document.getElementById('pos').classList.contains('on'))) && (await x.locator('.crumb').count()) === 0);
  await x.keyboard.press('ControlOrMeta+a'); await x.keyboard.press('Backspace'); await x.keyboard.type('DPF-7');
  ok('a full key from Depot floor is found', (await x.locator('#o-is-DPF-7').count()) === 1, await x.textContent('#gl0'));
  await x.keyboard.press('ControlOrMeta+a'); await x.keyboard.press('Backspace'); await x.keyboard.type('14');
  ok('a bare number marks only its digits', (await x.locator('#o-is-DSP-14 .key mark').allTextContents()).join('') === '14');
  await x.close();
  const rm = await page(1440, 900, { reducedMotion: 'reduce' });
  ok('reduced motion: no opening animation', await rm.evaluate(() => getComputedStyle(document.getElementById('cmdk')).animationName === 'none' && getComputedStyle(document.querySelector('.hl')).transitionDuration.split(',').every(d => parseFloat(d) === 0)));
  await rm.close();
  ok('no console errors', errors.length === 0, errors.join(' | '));
  console.log(results.join('\n'));
}
await browser.close();
if (errors.length) console.log('console errors:', errors);
