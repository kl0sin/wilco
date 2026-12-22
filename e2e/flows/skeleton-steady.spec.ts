import { expect, test, type Browser, type Page } from '@playwright/test';
import { heldAtMost } from '../issues.js';
import { stampNow } from '../stamp.js';

// Nothing jumps when a page's answer arrives (design system, motion and loading; minors round 2, skeletons): the answer is held while the skeleton stands, the blocks under the head are measured, then again once the answer is drawn. Each test makes its own person and project (a key new on every run) and archives it at the end. Invented data: Dispatch, Rosa T.

let made = 0;
const stamp = () => (stampNow() + 8 * made++).toString(36).toUpperCase().slice(-6);

const origin = (page: Page) => ({ origin: new URL(page.url()).origin });

async function api<T = Record<string, unknown>>(
  page: Page,
  method: 'get' | 'post' | 'put',
  path: string,
  data?: object,
): Promise<T> {
  const answer = await page.request[method](`/api/v1${path}`, { data, headers: origin(page) });
  expect(answer.ok(), `${method} ${path} answered ${answer.status()}`).toBe(true);
  return (await answer.json()) as T;
}

/** Someone signed in at a width (touch under 640): Anna K., the Owner, who makes the projects, or a person of this run. */
async function person(browser: Browser, width: number, run: string | null = null) {
  const touch = width < 640;
  const context = await browser.newContext({
    viewport: { width, height: touch ? 844 : 900 },
    ...(touch ? { hasTouch: true, isMobile: true } : {}),
  });
  const page = await context.newPage();
  await page.goto('/sign-in');
  await page
    .getByLabel('Email', { exact: true })
    .fill(run ? `rosa.${run.toLowerCase()}@example.com` : 'anna@example.com');
  await page.getByLabel('Name', { exact: true }).fill(run ? `Rosa T. ${run}` : 'Anna K.');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
  const me = (await api<{ user: { id: string } }>(page, 'get', '/me')).user.id;
  return { context, page, me };
}

async function archive(page: Page, key: string): Promise<void> {
  const answer = await page.request.get(`/api/v1/projects/${key}`);
  if (!answer.ok()) return;
  const { configVersion } = (await answer.json()) as { configVersion: number };
  await page.request.post(`/api/v1/projects/${key}/archive`, {
    data: { version: configVersion },
    headers: origin(page),
  });
}

/** Holds every answer `match` picks until the returned call lets them go (or 7 s, inside the client's own 10). */
async function hold(page: Page, match: (url: URL) => boolean): Promise<() => Promise<void>> {
  let release = () => undefined as void;
  const held = new Promise<void>((done) => (release = done));
  const handler = async (route: Parameters<Parameters<Page['route']>[1]>[0]) => {
    await heldAtMost(held);
    await route.continue().catch(() => undefined);
  };
  await page.route(match, handler);
  return async () => {
    release();
    await page.unroute(match, handler);
  };
}

const frames = (page: Page) =>
  page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );

/** The first element's left, width and top in the page (scrolling left out), rounded; null when there is none. */
const box = (page: Page, selector: string) =>
  page.evaluate((selector) => {
    const el = document.querySelector(selector);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: Math.round(r.left), w: Math.round(r.width), y: Math.round(r.top + scrollY) };
  }, selector);

/** Every element's left, width and top, those that start inside the window. */
const boxes = (page: Page, selector: string) =>
  page.evaluate(
    (selector) =>
      [...document.querySelectorAll(selector)]
        .map((el) => el.getBoundingClientRect())
        .filter((r) => r.left < innerWidth && r.width > 0)
        .map((r) => ({
          x: Math.round(r.left),
          w: Math.round(r.width),
          y: Math.round(r.top + scrollY),
        })),
    selector,
  );

/** A measured move, kept for the report and checked softly, so one run gives every number; `checked` false only reports it (a path the page cannot know in advance). */
function moved(name: string, by: number, checked = true): void {
  test.info().annotations.push({ type: 'shift', description: `${name}: ${by}px` });
  console.log(`[shift] ${name}: ${by}px${checked ? '' : ' (reported, not checked)'}`);
  if (checked) expect.soft(by, name).toBe(0);
}

/* ===== The board: its lanes and its Done column stand where the skeleton drew them ===== */

for (const width of [1440, 1920, 390])
  test(`the board's lanes and Done column do not move when the board arrives, at ${width}`, async ({
    browser,
  }) => {
    const keys: string[] = [];
    const { context, page } = await person(browser, width);
    try {
      const lanes = 'app-board-skeleton .column';
      const done = 'app-board-skeleton :is(.panel, .rail)';
      /** Opens a new project's board with the answers `held` picks held (a first visit; `returning`, once drawn before and its visit stamped); answers the lanes' and Done's moves. */
      const open = async (
        how: string,
        held: (board: string, project: string) => (url: URL) => boolean,
        { returning = false, checked = true } = {},
      ) => {
        const key = `SK${stamp()}`;
        keys.push(key);
        await api(page, 'post', '/projects', { key, name: 'Dispatch', template: 'software' });
        for (const title of ['Driver app drops the route after a phone call', 'Retry queue stalls'])
          await api(page, 'post', `/projects/${key}/issues`, { title });
        if (returning) {
          const stamped = page.waitForResponse(
            (answer) =>
              answer.url().endsWith(`/projects/${key}/board/visit`) && answer.status() === 204,
          );
          await page.goto(`/projects/${key}/board`);
          await stamped;
        }
        const release = await hold(
          page,
          held(`/api/v1/projects/${key}/board`, `/api/v1/projects/${key}`),
        );
        await page.goto(`/projects/${key}/board`);
        await expect(page.locator(lanes).first()).toBeAttached();
        await frames(page);
        await frames(page);
        const before = { lanes: await boxes(page, lanes), done: await box(page, done) };
        await release();
        await expect(page.locator('app-board-column').first()).toBeVisible();
        if (returning) await expect(page.locator('app-board-since')).toBeVisible();
        await frames(page);
        const after = {
          lanes: await boxes(page, 'app-board-column'),
          done: await box(page, 'app-board-done-rail'),
        };
        const shown = Math.min(before.lanes.length, after.lanes.length);
        const name = `board ${width} ${how}`;
        for (let at = 0; at < shown; at++) {
          moved(`${name}: lane ${at + 1} left`, after.lanes[at]!.x - before.lanes[at]!.x, checked);
          moved(`${name}: lane ${at + 1} width`, after.lanes[at]!.w - before.lanes[at]!.w, checked);
          moved(`${name}: lane ${at + 1} top`, after.lanes[at]!.y - before.lanes[at]!.y, checked);
        }
        moved(`${name}: lanes in sight`, after.lanes.length - before.lanes.length, checked);
        if (width >= 600)
          moved(`${name}: Done's left`, (after.done?.x ?? 0) - (before.done?.x ?? 0), checked);
      };
      const board = (board: string) => (url: URL) => url.pathname === board;
      const both = (board: string, project: string) => (url: URL) =>
        [board, project].includes(url.pathname);
      // A first visit, the board's answer held (the project's lands first, as it usually does).
      await open('first visit', board);
      // A return (the since-line), both answers held: the lanes this browser drew last time.
      await open('returning, both held', both, { returning: true });
      // A first visit with both answers held: nothing tells the lanes before the board; reported.
      await open('first visit, both held', both, { checked: false });
      // The person opened Done before: their choice.
      await page.evaluate(() => localStorage.setItem('wilco.board-done', 'open'));
      await open('Done kept open', board);
    } finally {
      for (const key of keys) await archive(page, key);
      await context.close();
    }
  });

/* ===== The issue page and the frames: the blocks under the head stand where the skeleton drew them ===== */

const TITLES = {
  one: 'Retry queue stalls',
  two: 'Driver app drops the route after a phone call while the depot tablet syncs',
  three:
    'Driver app drops the route after a phone call while the depot tablet syncs the night shift’s pick list and the handover checklist for the whole yard',
} as const;

/** Under the head: Details and the body (the description, then Activity), the skeleton's and the drawn ones, inside `scope`. */
async function underHead(
  page: Page,
  scope: string,
  name: string,
  open: () => Promise<void>,
  { details = true, checked = true } = {},
): Promise<void> {
  const issueRead = (url: URL) => /^\/api\/v1\/issues\/[A-Z0-9]+-\d+$/.test(url.pathname);
  const release = await hold(page, issueRead);
  await open();
  await expect(page.locator(`${scope} app-issue-skeleton .body`)).toBeAttached();
  await frames(page);
  const before = {
    rail: await box(page, `${scope} app-issue-skeleton .rail`),
    body: await box(page, `${scope} app-issue-skeleton .body`),
  };
  await release();
  await expect(page.locator(`${scope} .layout > app-details-rail`)).toBeVisible();
  await expect(page.locator(`${scope} .layout > .body`)).toBeVisible();
  await frames(page);
  const after = {
    rail: await box(page, `${scope} .layout > app-details-rail`),
    body: await box(page, `${scope} .layout > .body`),
  };
  if (details) moved(`${name}: Details top`, after.rail!.y - before.rail!.y, checked);
  moved(`${name}: body top`, after.body!.y - before.body!.y, checked);
}

for (const width of [1440, 1920, 390])
  test(`an issue opened from the list, For you or a pasted link keeps its blocks under the head, at ${width}`, async ({
    browser,
  }) => {
    const run = stamp();
    const key = `SI${run}`;
    // Rosa T. measures (For you shows her own work); Anna makes the project and gives her the issues.
    const { context, page, me } = await person(browser, width, run);
    const anna = await person(browser, 1440);
    const setup = anna.page;
    try {
      await api(setup, 'post', '/projects', { key, name: 'Dispatch', template: 'software' });
      await api(setup, 'put', `/projects/${key}/members/${me}`, { role: 'Member' });
      const keys: Record<string, string> = {};
      for (const [lines, title] of Object.entries(TITLES))
        keys[lines] = (
          await api<{ key: string }>(setup, 'post', `/projects/${key}/issues`, {
            title,
            assigneeId: me,
          })
        ).key;
      const project = await api<{ statuses: { id: string; name: string }[] }>(
        setup,
        'get',
        `/projects/${key}`,
      );
      const doneId = project.statuses.find((status) => status.name === 'Done')!.id;
      const doneKey = (
        await api<{ key: string; version: number }>(setup, 'post', `/projects/${key}/issues`, {
          title: 'Depot handover checklist on the tablet',
          assigneeId: me,
        })
      ).key;
      const { version } = await api<{ version: number }>(setup, 'get', `/issues/${doneKey}`);
      await api(setup, 'post', `/issues/${doneKey}/transition`, { version, toStatusId: doneId });
      keys['done'] = doneKey;

      // From the issue list: below 900 px a tap goes to the page; above it Enter on the row does.
      for (const [shape, issue] of Object.entries(keys)) {
        await page.goto(`/projects/${key}/issues`);
        const row = page.locator(`a[data-peek="${issue}"]`);
        await expect(row).toBeVisible();
        await underHead(page, 'main', `issue ${width} list→page ${shape}`, async () => {
          if (width < 900) await row.tap();
          else {
            await row.focus();
            await page.keyboard.press('Enter');
          }
        });
      }
      // A pasted link: nothing is known before the read (a title of two lines, an open issue); reported.
      for (const [shape, issue] of Object.entries(keys))
        await underHead(
          page,
          'main',
          `issue ${width} pasted ${shape}`,
          async () => {
            await page.goto(`/issues/${issue}`);
          },
          { checked: false },
        );
      // For you: a click opens the pane from 900 px, the page under it.
      for (const [shape, issue] of Object.entries(keys)) {
        if (shape === 'done') continue;
        await page.goto('/for-you');
        const opener = page.locator(`tr[data-for-you="${issue}"] a[data-peek="${issue}"]`);
        await expect(opener).toBeVisible();
        const scope = width < 900 ? 'main' : 'app-issue-preview';
        await underHead(page, scope, `issue ${width} For you ${shape}`, async () => {
          if (width < 900) await opener.tap();
          else await opener.click();
        });
      }
    } finally {
      await archive(setup, key);
      await anna.context.close();
      await context.close();
    }
  });

/* ===== Details with custom fields: the body stays where it was ===== */

for (const width of [1440, 768])
  test(`an issue with custom fields keeps its body when Details arrives, at ${width}`, async ({
    browser,
  }) => {
    const run = stamp();
    const key = `SF${run}`;
    const { context, page } = await person(browser, width);
    const fields: string[] = [];
    try {
      await api(page, 'post', '/projects', { key, name: 'Dispatch', template: 'software' });
      for (const [name, type] of [
        [`Depot ${run}`, 'text'],
        [`Route length ${run}`, 'number'],
      ] as const) {
        const field = await api<{ id: string }>(page, 'post', '/fields', { name, type });
        fields.push(field.id);
        const { configVersion } = await api<{ configVersion: number }>(
          page,
          'get',
          `/projects/${key}`,
        );
        await api(page, 'put', `/projects/${key}/fields/${field.id}`, {
          version: configVersion,
          enabled: true,
          required: false,
          typeIds: null,
        });
      }
      const { key: issue } = await api<{ key: string }>(page, 'post', `/projects/${key}/issues`, {
        title: TITLES.two,
      });
      await page.goto(`/projects/${key}/issues`);
      const row = page.locator(`a[data-peek="${issue}"]`);
      await expect(row).toBeVisible();
      const scope = width < 900 ? 'main' : 'app-issue-preview';
      await underHead(page, scope, `fields ${width} list`, async () => {
        await row.click();
      });
    } finally {
      for (const id of fields)
        await page.request.post(`/api/v1/fields/${id}/retire`, { headers: origin(page) });
      await archive(page, key);
      await context.close();
    }
  });

/* ===== An idea: the blocks under its header stand where the skeleton drew them ===== */

for (const width of [1440, 768, 390])
  test(`an idea opened from the Ideas list or a pasted link keeps its blocks under the header, at ${width}`, async ({
    browser,
  }) => {
    const run = stamp();
    const key = `SD${run}`;
    const { context, page } = await person(browser, width);
    try {
      // The organisation's Ideas first, as on every real database (ideas-per-project.spec.ts).
      const org = await page.request.post('/api/v1/projects', {
        data: { key: 'IDEA', name: 'Ideas', template: 'ideas' },
        headers: origin(page),
      });
      expect([201, 409]).toContain(org.status());
      await api(page, 'post', '/projects', { key, name: 'Dispatch', template: 'software' });
      const board = await api<{ key: string }>(page, 'post', `/projects/${key}/ideas`, {});
      const ideas: Record<string, string> = {};
      for (const [shape, title, description, update] of [
        ['short, no pitch', 'Offline maps', '', ''],
        [
          'long, pitch',
          'Drivers see the whole day’s route on the tablet before they leave the depot',
          'Drivers lose the route in tunnels. Keep the whole day on the tablet so the route survives a dead zone and the night shift sees what is left.',
          '',
        ],
        [
          'update said',
          'Photo proof at the gate',
          'A photo at the gate settles a missed delivery.',
          'Tunnel test passed at the Northgate depot. Two drivers kept the photos through the dead zone, and the night shift read every stop the next morning without calling the yard.',
        ],
      ] as const) {
        ideas[shape] = (
          await api<{ key: string }>(page, 'post', `/projects/${board.key}/issues`, {
            title,
            description,
          })
        ).key;
        if (update)
          await api(page, 'post', `/issues/${ideas[shape]}/updates`, {
            health: 'on_track',
            body: update,
          });
      }
      for (const [shape, idea] of Object.entries(ideas)) {
        await page.goto(`/projects/${key}/ideas`);
        const row = page.locator(`[role="tabpanel"]:not([hidden]) a[data-peek="${idea}"]`);
        await expect(row).toBeVisible();
        const scope = width < 900 ? 'main' : 'app-issue-preview';
        await underHead(page, scope, `idea ${width} list ${shape}`, async () => {
          if (width < 640) await row.tap();
          else await row.click();
        });
        // A pasted link knows nothing of the idea: the header's default (a title and a pitch of two lines each, "Not in delivery yet", an update with its sentence) is a guess, reported.
        await underHead(
          page,
          'main',
          `idea ${width} pasted ${shape}`,
          async () => {
            await page.goto(`/issues/${idea}`);
          },
          { checked: false },
        );
      }
    } finally {
      await archive(page, key);
      await context.close();
    }
  });
