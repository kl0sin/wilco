// The user guide's screenshots (docs/superpowers/specs/2026-12-04-wilco-user-guide-design.md, "Screenshots"). Run against a test stack filled by scripts/demo-seed.mjs after e2e/demo-people.mjs gave its people their fixed ids (so each has the same face in every picture), never port 3000:
//   WILCO_URL=http://localhost:3340 node e2e/guide/shots.mjs [category ...]
// Each category of the guide has a module in e2e/guide/shots/ that makes the state its pages show (through the app or the public API) and writes docs/guide/images/<page>-<what>.png: light theme, 1440 wide, at 2x, reduced motion, each cropped to the part the page talks about. Numbered marks are drawn into the page with its own colours before the shot. The categories run in the guide's order, so the state one makes is there for the next; give names to run only some.
import { existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { checkId } from '../demo-people.mjs';

const BASE = process.env.WILCO_URL ?? '';
if (!/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(BASE) || BASE.endsWith(':3000'))
  throw new Error('Set WILCO_URL to a test stack, such as http://localhost:3340. Never port 3000.');
const OUT = join(dirname(fileURLToPath(import.meta.url)), '../../docs/guide/images');
mkdirSync(OUT, { recursive: true });
const CATEGORIES = ['start', 'issues', 'views', 'plan', 'ideas', 'assistants', 'admin'];
const people = {
  anna: 'Anna K.',
  piotr: 'Piotr',
  jan: 'Jan S.',
  tom: 'Tom R.',
  maja: 'Maja W.',
  olek: 'Olek B.',
  ewa: 'Ewa N.',
};

/** Signs a seeded person in through the development sign-in; answers a fetch that carries their session. */
async function as(who) {
  const signed = await fetch(`${BASE}/api/auth/dev/sign-in`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: BASE },
    body: JSON.stringify({ email: `${who}@example.com`, name: people[who] }),
  });
  if (!signed.ok) throw new Error(`Sign-in of ${who}: ${signed.status}`);
  checkId(who, (await signed.json()).userId);
  const cookie = signed.headers
    .getSetCookie()
    .map((line) => line.split(';')[0])
    .join('; ');
  return async (method, path, body) => {
    const response = await fetch(BASE + path, {
      method,
      headers: { cookie, origin: BASE, ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${text}`);
    return text ? JSON.parse(text) : null;
  };
}

/** Draws numbered marks on the page, each at the top left of its target, in the page's ink. */
async function mark(page, targets) {
  const boxes = [];
  for (const target of targets) boxes.push(await target.boundingBox());
  await page.evaluate((boxes) => {
    for (const [index, box] of boxes.entries()) {
      const mark = document.createElement('span');
      mark.textContent = String(index + 1);
      mark.setAttribute('aria-hidden', 'true');
      mark.dataset.guideMark = '';
      Object.assign(mark.style, {
        position: 'absolute',
        left: `${box.x + scrollX - 12}px`,
        top: `${box.y + scrollY - 12}px`,
        inlineSize: '22px',
        blockSize: '22px',
        display: 'grid',
        placeItems: 'center',
        borderRadius: '50%',
        background: 'var(--ink)',
        color: 'var(--on-ink)',
        boxShadow: '0 0 0 2px var(--card)',
        font: '650 12px/1 var(--font-sans)',
        zIndex: '10000',
        pointerEvents: 'none',
      });
      document.body.append(mark);
    }
  }, boxes);
}

/** Takes the marks off again. */
const unmark = (page) =>
  page.evaluate(() => document.querySelectorAll('[data-guide-mark]').forEach((m) => m.remove()));

/** A shot of the area that holds every locator given, with some room around it. The clip and boundingBox both count from the window, so the area must be in view. `bottom` sets the room under it (0 ends on the last row's edge, so the next row is not cut through); `alone` paints only the locators (a dialog or menu without the page behind it: the page's background stays). */
async function area(page, name, locators, pad = 16, { bottom: under = pad, alone = false } = {}) {
  const boxes = [];
  for (const locator of locators) boxes.push(await locator.boundingBox());
  const x = Math.max(0, Math.min(...boxes.map((b) => b.x)) - pad);
  const y = Math.max(0, Math.min(...boxes.map((b) => b.y)) - pad);
  const right = Math.max(...boxes.map((b) => b.x + b.width)) + pad;
  const bottom = Math.max(...boxes.map((b) => b.y + b.height)) + under;
  const handles = alone ? await Promise.all(locators.map((l) => l.elementHandle())) : [];
  const paint = (on) =>
    page.evaluate(
      ([on, elements]) => {
        document.documentElement.style.visibility = on ? 'hidden' : '';
        // A menu's card is its panel, around the list.
        for (const element of elements)
          (element.closest('.wl-menu-panel') ?? element).style.visibility = on ? 'visible' : '';
      },
      [on, handles],
    );
  if (alone) await paint(true);
  await page.screenshot({
    path: join(OUT, `${name}.png`),
    clip: { x, y, width: right - x, height: bottom - y },
  });
  if (alone) await paint(false);
  console.log(`  ${name}.png`);
}

const settle = async (page) => {
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready);
};

const browser = await chromium.launch({ channel: process.env.WILCO_E2E_CHANNEL || undefined });

/** A page in a context of its own, signed in as a seeded person (Piotr unless named). */
async function open(who = 'piotr', viewport = { width: 1440, height: 900 }) {
  const context = await browser.newContext({
    baseURL: BASE,
    viewport,
    deviceScaleFactor: 2,
    reducedMotion: 'reduce',
    colorScheme: 'light',
    // Times and "Use your time zone" read the same on every machine that runs the shots.
    timezoneId: 'UTC',
  });
  await context.addInitScript(() => localStorage.setItem('wilco.theme', 'light'));
  const page = await context.newPage();
  const signed = await page.request.post('/api/auth/dev/sign-in', {
    data: { email: `${who}@example.com`, name: people[who] },
    headers: { origin: BASE },
  });
  if (!signed.ok()) throw new Error(`Sign-in of ${who}: ${signed.status()}`);
  checkId(who, (await signed.json()).userId);
  return page;
}

const wanted = process.argv.slice(2);
for (const name of wanted) if (!CATEGORIES.includes(name)) throw new Error(`No category ${name}.`);
try {
  for (const name of CATEGORIES) {
    const file = join(dirname(fileURLToPath(import.meta.url)), `shots/${name}.mjs`);
    if ((wanted.length && !wanted.includes(name)) || !existsSync(file)) continue;
    console.log(name);
    const { default: shots } = await import(file);
    await shots({ BASE, as, open, area, mark, unmark, settle });
  }
} finally {
  await browser.close();
}
