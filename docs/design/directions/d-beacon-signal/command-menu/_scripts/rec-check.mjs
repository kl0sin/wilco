// Shots and a scripted check for command-menu/recommended. Run: node rec-check.mjs [shots|check]
import { chromium } from '../../../../../../e2e/node_modules/@playwright/test/index.mjs';
import AxeMod from '../../../../../../e2e/node_modules/@axe-core/playwright/dist/index.mjs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const AxeBuilder = AxeMod.default || AxeMod.AxeBuilder || AxeMod;
const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../recommended');
const url = pathToFileURL(path.join(dir, 'index.html')).href;
const browser = await chromium.launch({ channel: 'chrome' });
const errors = [];
const mode = process.argv[2] || 'all';

async function page(w = 1440, h = 900, opts = {}) {
  const context = await browser.newContext({ viewport: { width: w, height: h }, ...opts });
  const p = await context.newPage();
  p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  p.on('pageerror', e => errors.push(String(e)));
  await p.goto(url);
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(300);
  return p;
}
const shot = (p, name) => p.screenshot({ path: path.join(dir, name), animations: 'disabled' });
const said = p => p.$eval('#said', e => e.textContent.trim());
const sel = p => p.evaluate(() => window.cmdk.sel);
const isOpen = p => p.$eval('#pos', e => e.classList.contains('on'));
const rows = p => p.$$eval('#lb .r', rs => rs.map(r => r.textContent.replace(/\s+/g, ' ').trim()));
async function ctx(p, c) { await p.click(`[data-ctx="${c}"]`); await p.waitForTimeout(150); }
async function reopen(p, c) { await ctx(p, c); }
async function typeWait(p, s) { await p.keyboard.type(s); await p.waitForTimeout(450); }
async function clear(p) { await p.evaluate(() => { const i = document.querySelector('#q'); i.value = ''; i.dispatchEvent(new Event('input')); }); await p.waitForTimeout(50); }

if (mode !== 'check') {
  let p = await page();
  await shot(p, 'open-light.png');
  await p.evaluate(() => { window.cmdk.close(); window.cmdk.setTheme('dark'); window.cmdk.open(); });
  await p.waitForTimeout(300);
  await shot(p, 'open-dark.png');
  await p.evaluate(() => { window.cmdk.close(); window.cmdk.setTheme('light'); window.cmdk.open(); });
  await typeWait(p, 'route');
  await shot(p, 'typed-light.png');
  await clear(p); await typeWait(p, 'DSP-99');
  await shot(p, 'missing-key-light.png');
  await clear(p); await typeWait(p, 'zebra crossing');
  await shot(p, 'no-match-light.png');
  await ctx(p, 'issue');
  await shot(p, 'issue-light.png');
  await p.keyboard.press('Enter'); await p.waitForTimeout(300);
  await shot(p, 'step-light.png');
  await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
  await shot(p, 'step-resolution-light.png');
  await ctx(p, 'backlog');
  await shot(p, 'backlog-light.png');
  await typeWait(p, 'end sprint'); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
  await shot(p, 'confirm-light.png');
  await p.close();

  p = await page(390, 844, { hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await shot(p, 'narrow-light.png');
  await typeWait(p, 'route');
  await shot(p, 'narrow-typed-light.png');
  await p.close();
}

if (mode !== 'shots') {
  const R = [];
  const ok = (name, cond, detail = '') => R.push(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`);
  let p = await page();

  // opens on load, the combobox wiring
  ok('opens on load', await isOpen(p));
  const aria = await p.evaluate(() => { const i = document.querySelector('#q'), id = i.getAttribute('aria-activedescendant'), o = id && document.getElementById(id);
    return { role: o && o.getAttribute('role'), n: document.querySelectorAll('#lb [aria-selected=true]').length, exp: i.getAttribute('aria-expanded'), w: document.querySelector('#cmdk').getBoundingClientRect() }; });
  ok('activedescendant is an option, one aria-selected', aria.role === 'option' && aria.n === 1 && aria.exp === 'true');
  ok('panel 620 wide at top 96', Math.round(aria.w.width) === 620 && Math.round(aria.w.top) === 96, `${Math.round(aria.w.width)}x${Math.round(aria.w.height)} at top ${Math.round(aria.w.top)}`);
  const rowH = await p.$eval('#lb .r', r => [r.getBoundingClientRect().height, getComputedStyle(r).borderRadius]);
  ok('rows 38 px, radius 9', rowH[0] === 38 && rowH[1] === '9px', rowH.join(' '));
  ok('board: row 1 is New issue', (await sel(p)) === 'a-new');

  // Escape clears, then closes; Cmd/Ctrl+K opens; focus goes back
  await typeWait(p, 'xy');
  await p.keyboard.press('Escape');
  ok('Escape clears the query first', (await isOpen(p)) && (await p.inputValue('#q')) === '');
  await p.keyboard.press('Escape');
  ok('second Escape closes', !(await isOpen(p)));
  await p.keyboard.press('ControlOrMeta+k');
  ok('Cmd/Ctrl+K opens', await isOpen(p));
  await p.keyboard.press('Escape');
  await p.click('#jump');
  ok('sidebar field opens', await isOpen(p));
  await p.keyboard.press('Escape');
  ok('focus returns to the sidebar field', await p.evaluate(() => document.activeElement.id === 'jump'));
  await p.keyboard.press('ControlOrMeta+k');

  // board goals
  await typeWait(p, 'new');
  ok('"new" ranks New issue first', (await sel(p)) === 'a-new', (await rows(p))[0]);
  await clear(p); await typeWait(p, 'board');
  const br = await rows(p);
  ok('"board" on the board: Board in Dispatch first, marked Current', br[0].startsWith('Board in Dispatch') && br[0].includes('Current'), br.slice(0, 2).join(' | '));
  await p.keyboard.press('Enter');
  ok('Enter on the current page only closes', !(await isOpen(p)) && !(await said(p)).includes('New issue'));
  await p.keyboard.press('ControlOrMeta+k');
  await typeWait(p, 'route'); await p.keyboard.press('Enter'); await p.waitForTimeout(100);
  const r1 = await said(p);
  if (!(await isOpen(p))) await p.keyboard.press('ControlOrMeta+k');
  await p.keyboard.press('Enter'); await p.waitForTimeout(100);
  ok('route Enter Enter never ends the sprint', !(await said(p)).includes('end') && !r1.includes('end'), r1);
  if (await isOpen(p)) await p.keyboard.press('Escape'), await p.keyboard.press('Escape');
  await p.keyboard.press('ControlOrMeta+k');
  await p.keyboard.type('d'); await p.keyboard.press('Enter'); await p.waitForTimeout(80);
  ok('d Enter opens Depot floor keeping the board', (await said(p)).includes('/projects/DPF/board'), await said(p));
  await p.keyboard.press('ControlOrMeta+k');
  await p.keyboard.type('22'); await p.keyboard.press('Enter'); await p.waitForTimeout(80);
  ok('22 Enter opens DSP-22', (await said(p)).includes('/issues/DSP-22'), await said(p));
  await p.keyboard.press('ControlOrMeta+k');
  await p.keyboard.type('DPF-11'); await p.keyboard.press('Enter'); await p.waitForTimeout(80);
  ok('DPF-11 with a fast Enter opens it (lookup row)', (await said(p)).includes('/issues/DPF-11'), await said(p));
  await p.keyboard.press('ControlOrMeta+k');
  await p.keyboard.type('DSP-99');
  const pend = await rows(p);
  await p.waitForTimeout(450);
  const miss = await p.evaluate(() => ({ msg: document.querySelector('#cm-msg').textContent, sel: window.cmdk.sel }));
  ok('DSP-99: a Looking up row, then the missing message and nothing selected', pend[0].includes('Looking up') && miss.msg.includes('does not exist, or you cannot see it') && miss.sel === null, miss.msg.slice(0, 60));
  await p.keyboard.press('Enter');
  ok('Enter on a missing key does nothing', await isOpen(p));
  await clear(p); await typeWait(p, 'zzqx');
  ok('no match: New issue “zzqx” preselected', (await sel(p)) === 'a-newtitled');
  await clear(p); await typeWait(p, 'new');
  await clear(p);

  // async rows never move the selection
  await p.keyboard.type('dis');
  const before = await sel(p);
  await p.waitForTimeout(450);
  ok('issue rows arriving keep the selected row', before && before === (await sel(p)), before);

  // card height while typing DSP-14
  await clear(p);
  const hs = [Math.round((await p.$eval('#cmdk', e => e.getBoundingClientRect().height)))];
  for (const ch of 'DSP-14') { await p.keyboard.type(ch); await p.waitForTimeout(400); hs.push(Math.round(await p.$eval('#cmdk', e => e.getBoundingClientRect().height))); }
  R.push(`INFO  card height while typing DSP-14 on the board: ${hs.join(', ')}`);
  ok('DSP-14 typed: a short list, no permutations', (await rows(p)).length <= 4, (await rows(p)).join(' | '));

  // hover then arrow
  await clear(p);
  const third = await p.$$('#lb .r');
  const bb = await third[2].boundingBox();
  await p.mouse.move(bb.x + 40, bb.y + 10); await p.mouse.move(bb.x + 60, bb.y + 12);
  const hov = await sel(p);
  await p.keyboard.press('ArrowDown');
  const idx = await p.evaluate(() => window.cmdk.sel);
  ok('hover selects, an arrow moves on from there', hov !== 'a-new' && idx !== hov, `${hov} -> ${idx}`);

  // issue page goals
  await ctx(p, 'issue');
  ok('issue page: row 1 stays on DSP-14', (await sel(p)) === 'a-move');
  await p.keyboard.press('Enter'); await p.waitForTimeout(250);
  const stepSel = await sel(p);
  const locked = await p.$$eval('#lb [aria-disabled=true]', rs => rs.map(r => r.textContent.trim()));
  ok('Move step preselects the forward status (Ready for QA)', stepSel === 'st-readyqa', stepSel);
  ok('locked statuses are aria-disabled', locked.length === 2, locked.join(', '));
  await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowDown');
  ok('the highlight skips locked rows', (await p.evaluate(() => document.querySelector('#lb [aria-selected=true]').getAttribute('aria-disabled'))) === null);
  await p.keyboard.press('Escape');
  ok('Escape in a step goes back to the root with its highlight', (await sel(p)) === 'a-move' && (await isOpen(p)));
  await p.keyboard.type('mo'); await p.waitForTimeout(400);
  await p.keyboard.press('Enter'); await p.keyboard.press('Backspace'); await p.waitForTimeout(150);
  ok('Backspace on an empty step field goes back with the query restored', (await p.inputValue('#q')) === 'mo');
  await p.keyboard.press('Enter'); await p.keyboard.press('Enter'); await p.waitForTimeout(150);
  ok('mo Enter Enter moves forward', (await said(p)).includes('Ready for QA'), await said(p));
  await p.keyboard.press('ControlOrMeta+k');
  await typeWait(p, 'done');
  ok('"done" finds Move', (await sel(p)) === 'a-move', (await rows(p))[0]);
  await p.keyboard.press('Escape'); await p.keyboard.press('Escape');

  // axe in four states
  const axe = async label => {
    const r = await new AxeBuilder({ page: p }).include('#cmdk').analyze();
    R.push(`${r.violations.length ? 'FAIL' : 'PASS'}  axe (${label})${r.violations.length ? ': ' + r.violations.map(v => v.id + ' x' + v.nodes.length).join(', ') : ''}`);
  };
  await p.keyboard.press('ControlOrMeta+k'); await p.waitForTimeout(300);
  await axe('issue page, open');
  await typeWait(p, 'DSP-99'); await axe('missing key');
  await clear(p); await p.keyboard.press('Enter'); await p.waitForTimeout(300); await axe('Move step');
  await p.keyboard.press('Tab');
  ok('Tab reaches Back, then returns to the field', await p.evaluate(() => document.activeElement.matches('[data-back]')));
  await p.keyboard.press('Tab');
  ok('Tab wraps to the field', await p.evaluate(() => document.activeElement.id === 'q'));
  await p.keyboard.press('Escape'); await p.keyboard.press('Escape');
  await p.close();

  // reduced motion
  p = await page(1440, 900, { reducedMotion: 'reduce' });
  const anim = await p.evaluate(() => [getComputedStyle(document.querySelector('#cmdk')).animationName, getComputedStyle(document.querySelector('#hl')).transitionDuration]);
  ok('reduced motion: no card animation, no highlight transition', anim[0] === 'none' && /^0s$|e-/.test(anim[1]), anim.join(' / '));
  await p.close();

  // 390 with touch
  p = await page(390, 844, { hasTouch: true, isMobile: true });
  const n = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth, close: getComputedStyle(document.querySelector('#closeb')).display, hints: getComputedStyle(document.querySelector('.hints')).display,
    card: document.querySelector('#cmdk').getBoundingClientRect().toJSON(), ph: document.querySelector('#q').placeholder, phFits: document.querySelector('#q').scrollWidth <= document.querySelector('#q').clientWidth }));
  ok('390: no horizontal scroll', n.sw <= n.iw, `${n.sw} <= ${n.iw}`);
  ok('390: a real Close button, no key-hint footer', n.close !== 'none' && n.hints === 'none');
  ok('390: sheet inset 8 px, scrim left below it', Math.round(n.card.left) === 8 && n.card.bottom < 844 - 60, `left ${Math.round(n.card.left)}, bottom ${Math.round(n.card.bottom)}`);
  R.push(`INFO  390 placeholder: "${n.ph}"`);
  await p.tap('#closeb');
  ok('390: tapping Close closes', !(await isOpen(p)));
  await p.tap('.top [data-cmdk-open]');
  await typeWait(p, 'route');
  const sw2 = await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  ok('390 typed: no horizontal scroll', sw2);
  await p.tap('#scrim', { position: { x: 200, y: 830 } }).catch(() => {});
  await p.close();

  ok('no console errors', errors.length === 0, errors.join(' | '));
  console.log(R.join('\n'));
}
await browser.close();
