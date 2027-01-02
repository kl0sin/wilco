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

/** Someone signed in at a width (touch under 640): Anna K., the Owner, who makes the projects, or a person of this run (Rosa T., or another `name`). */
async function person(
  browser: Browser,
  width: number,
  run: string | null = null,
  name = 'Rosa T.',
) {
  const touch = width < 640;
  const context = await browser.newContext({
    viewport: { width, height: touch ? 844 : 900 },
    ...(touch ? { hasTouch: true, isMobile: true } : {}),
  });
  const page = await context.newPage();
  await page.goto('/sign-in');
  await signIn(page, run, name);
  const me = (await api<{ user: { id: string } }>(page, 'get', '/me')).user.id;
  return { context, page, me };
}

/** Fills the sign-in page in the app, as `person` does. */
async function signIn(page: Page, run: string | null, name = 'Rosa T.'): Promise<void> {
  const email = run
    ? `${name.replace(/\W/g, '').toLowerCase()}.${run.toLowerCase()}@example.com`
    : 'anna@example.com';
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Name', { exact: true }).fill(run ? `${name} ${run}` : 'Anna K.');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
}

/** Moves an issue to the status of that name, as Anna. */
async function move(page: Page, key: string, issue: string, name: string): Promise<void> {
  const project = await api<{ statuses: { id: string; name: string }[] }>(
    page,
    'get',
    `/projects/${key}`,
  );
  const toStatusId = project.statuses.find((status) => status.name === name)!.id;
  const { version } = await api<{ version: number }>(page, 'get', `/issues/${issue}`);
  await api(page, 'post', `/issues/${issue}/transition`, { version, toStatusId });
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

/** Waits for whatever moves into place to stop (a dialog's entrance): every animation in the page that ends, so a box is measured where it stands, not on its way. */
const settled = (page: Page) =>
  page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((motion) => motion.effect?.getComputedTiming().iterations !== Infinity)
        .map((motion) => motion.finished.catch(() => undefined)),
    ),
  );

/** The first element's left, width, top in the page (scrolling left out) and height, rounded; null when there is none. A dialog in the overlay stands still while the page under it scrolls, so its top is the window's. */
const box = (page: Page, selector: string) =>
  page.evaluate((selector) => {
    const el = document.querySelector(selector);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const scrolled = el.closest('.cdk-overlay-container') ? 0 : scrollY;
    return {
      x: Math.round(r.left),
      w: Math.round(r.width),
      y: Math.round(r.top + scrolled),
      h: Math.round(r.height),
    };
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

/* ===== The board's header lines and its lane switcher stand where the outline drew them, at the bands' edges (minors round 6, fix round) ===== */

/** Where the strip holds one lane (600 to 751 px, 900 to 991 beside the open sidebar, 1180 with Done open), where the sprint's line goes under the title (to 1271 beside the open sidebar, 1087 folded, every width under 900 from 640) and on both sides of each edge. */
const BANDS: { width: number; folded?: boolean; done?: boolean }[] = [
  { width: 600 },
  { width: 700 },
  { width: 751 },
  { width: 752 },
  { width: 780 },
  { width: 960 },
  { width: 991 },
  { width: 992 },
  { width: 1020 },
  { width: 1180, done: true },
  { width: 1087, folded: true },
  { width: 1088, folded: true },
  { width: 1271 },
  { width: 1272 },
];

for (const { width, folded = false, done = false } of BANDS)
  test(`the board's lanes do not move when it arrives at ${width}${folded ? ', the sidebar folded' : ''}${done ? ', Done open' : ''}: the outline draws the header's lines and the lane switcher as the board will, with a sprint (a name of one line and of more) and without`, async ({
    browser,
  }) => {
    const keys: string[] = [];
    const { context, page } = await person(browser, width);
    try {
      await page.evaluate(
        ({ folded, done }) => {
          if (folded) localStorage.setItem('wilco.sidebar', 'collapsed');
          if (done) localStorage.setItem('wilco.board-done', 'open');
        },
        { folded, done },
      );
      // A name of 28 characters and a goal: the longest sprint line the header lays out on one line; a name of 60 takes lines of its own (round 7).
      for (const sprint of [
        'Route changes for the depots',
        'Morning handover for every depot manager and the night crews',
        null,
      ]) {
        const key = `SK${stamp()}`;
        keys.push(key);
        await api(page, 'post', '/projects', { key, name: 'Dispatch', template: 'software' });
        for (const title of ['Driver app drops the route after a phone call', 'Retry queue stalls'])
          await api(page, 'post', `/projects/${key}/issues`, { title });
        if (sprint) {
          const { today } = await api<{ today: string }>(page, 'get', `/projects/${key}/sprints`);
          await api(page, 'post', `/projects/${key}/sprints`, {
            name: sprint,
            startDate: today,
            goal: 'Crews see every route change within a minute of it',
          });
          const ordered = await page.request.post(`/api/v1/projects/${key}/order`, {
            data: { keys: [`${key}-1`, `${key}-2`], sprint: 1 },
            headers: origin(page),
          });
          expect(ordered.ok()).toBe(true);
        }
        // A first visit, the board's answer held (the project's lands first, as it usually does, and names the lanes).
        const release = await hold(page, (url) => url.pathname === `/api/v1/projects/${key}/board`);
        await page.goto(`/projects/${key}/board`);
        await expect(page.locator('app-board-skeleton .column').first()).toBeAttached();
        await frames(page);
        await frames(page);
        const before = await boxes(page, 'app-board-skeleton .column');
        const switcherBefore = await page
          .locator('app-board-skeleton app-board-lane-switch')
          .count();
        await release();
        await expect(page.locator('app-board-column').first()).toBeVisible();
        await frames(page);
        const after = await boxes(page, 'app-board-column');
        const name = `board ${width}${folded ? ' folded' : ''}${done ? ' Done open' : ''} ${sprint ? `sprint of ${sprint.length}` : 'no sprint'}`;
        moved(`${name}: lane 1 left`, after[0]!.x - before[0]!.x);
        moved(`${name}: lane 1 top`, after[0]!.y - before[0]!.y);
        moved(`${name}: lanes in sight`, after.length - before.length);
        moved(
          `${name}: the switcher drawn before and after`,
          (await page.locator('app-board-lane-switch').count()) - switcherBefore,
        );
      }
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
  {
    details = true,
    checked = true,
    body = checked,
  }: { details?: boolean; checked?: boolean; body?: boolean } = {},
): Promise<void> {
  const issueRead = (url: URL) => /^\/api\/v1\/issues\/[A-Z0-9]+-\d+$/.test(url.pathname);
  const release = await hold(page, issueRead);
  await open();
  await expect(page.locator(`${scope} app-issue-skeleton .body`)).toBeAttached();
  await settled(page);
  await frames(page);
  const before = {
    rail: await box(page, `${scope} app-issue-skeleton .rail`),
    body: await box(page, `${scope} app-issue-skeleton .body`),
  };
  await release();
  await expect(page.locator(`${scope} .layout > app-details-rail`)).toBeVisible();
  await expect(page.locator(`${scope} .layout > .body`)).toBeVisible();
  await settled(page);
  await frames(page);
  const after = {
    rail: await box(page, `${scope} .layout > app-details-rail`),
    body: await box(page, `${scope} .layout > .body`),
  };
  if (details) moved(`${name}: Details top`, after.rail!.y - before.rail!.y, checked);
  moved(`${name}: body top`, after.body!.y - before.body!.y, body);
  // Details beside the body (from 960 of sheet, and in a frame) holds as many rows as the drawn card: it does not grow when the issue lands (review-skeletons minor 16). Above the body, the body's top says it.
  if (details)
    moved(
      `${name}: Details height`,
      after.rail!.h - before.rail!.h,
      checked && (page.viewportSize()?.width ?? 0) >= 1280,
    );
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
      // Done, and In progress (Send to says Code review, wider than To do's In progress).
      for (const [shape, title, status] of [
        ['done', 'Depot handover checklist on the tablet', 'Done'],
        ['in progress', 'Gate scanner reads the wrong bay at night', 'In progress'],
      ] as const) {
        keys[shape] = (
          await api<{ key: string }>(setup, 'post', `/projects/${key}/issues`, {
            title,
            assigneeId: me,
          })
        ).key;
        await move(setup, key, keys[shape], status);
      }
      // An epic with issues and one without (round 7): For you names only its type, so the counts are not known; "50% done" is as wide as the usual share laid out for them.
      const { types } = await api<{ types: { id: string; level: string }[] }>(
        setup,
        'get',
        `/projects/${key}`,
      );
      for (const [shape, title] of [
        ['epic', 'Driver app works offline'],
        ['empty epic', 'Billing export'],
      ] as const) {
        const made = await api<{ id: string; key: string }>(
          setup,
          'post',
          `/projects/${key}/issues`,
          { title, assigneeId: me, typeId: types.find((type) => type.level === 'epic')!.id },
        );
        keys[shape] = made.key;
        if (shape === 'empty epic') continue;
        for (const status of ['Done', 'In progress']) {
          const { key: child } = await api<{ key: string }>(
            setup,
            'post',
            `/projects/${key}/issues`,
            { title: `Gate log, ${status}`, parentId: made.id },
          );
          await move(setup, key, child, status);
        }
      }
      // Assigned to someone with a long name: "Assigned to" wraps under 640, and at 1440 the row does.
      const long = await person(browser, 1440, run, 'Rosa Teodora Wiśniewska-Kowalczyk');
      await long.context.close();
      await api(setup, 'put', `/projects/${key}/members/${long.me}`, { role: 'Member' });
      keys['long name'] = (
        await api<{ key: string }>(setup, 'post', `/projects/${key}/issues`, {
          title: 'Night shift pick list misses the cold room',
          assigneeId: long.me,
        })
      ).key;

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
      // For you: a click opens the pane from 900 px, the page under it (Rosa's own open work).
      for (const [shape, issue] of Object.entries(keys)) {
        if (shape === 'done' || shape === 'long name') continue;
        await page.goto('/for-you');
        const opener = page.locator(`tr[data-for-you="${issue}"] a[data-peek="${issue}"]`);
        await expect(opener).toBeVisible();
        const scope = width < 900 ? 'main' : 'app-issue-preview';
        // An epic without issues draws "No issues yet", which For you's row does not say: reported.
        await underHead(
          page,
          scope,
          `issue ${width} For you ${shape}`,
          async () => {
            if (width < 900) await opener.tap();
            else await opener.click();
          },
          { checked: shape !== 'empty epic' },
        );
      }
      // A board card and a backlog row: the modal and the pane from 900 px, the page under it.
      for (const [view, issue] of [
        ['board', keys['one']!],
        ['backlog', keys['in progress']!],
      ] as const) {
        await page.goto(`/projects/${key}/${view}`);
        const opener = page.locator(`a[data-peek="${issue}"]`);
        await expect(opener).toBeVisible();
        // The board's modal is a dialog in the overlay, not inside the page.
        const scope =
          width < 900 ? 'main' : view === 'board' ? '.cdk-overlay-container' : 'app-issue-preview';
        await underHead(page, scope, `issue ${width} ${view}`, async () => {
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

/* ===== The phone: a page opened from a scrolled list opens at its top, and Back puts the row back ===== */

test('at 390 an issue opened from a scrolled list opens at its top from the skeleton on, and Back puts the row back where it stood', async ({
  browser,
}) => {
  const run = stamp();
  const key = `SP${run}`;
  const { context, page } = await person(browser, 390);
  try {
    await api(page, 'post', '/projects', { key, name: 'Dispatch', template: 'software' });
    const keys: string[] = [];
    for (let at = 0; at < 24; at++)
      keys.push(
        (
          await api<{ key: string }>(page, 'post', `/projects/${key}/issues`, {
            title: `Gate scanner reads the wrong bay at night, bay ${at + 1}`,
          })
        ).key,
      );
    await page.goto(`/projects/${key}/issues`);
    await expect(page.locator(`a[data-peek="${keys[0]}"]`)).toBeVisible();
    // The list's last row in sight, the window scrolled down to its end.
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    await frames(page);
    const low = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('a[data-peek]')]
        .filter((link) => link.getBoundingClientRect().bottom < innerHeight - 40)
        .at(-1)!
        .getAttribute('data-peek'),
    );
    const row = page.locator(`a[data-peek="${low}"]`);
    const stood = await row.evaluate((link) => ({
      top: Math.round(link.getBoundingClientRect().top),
      scrolled: scrollY,
    }));
    expect(stood.scrolled).toBeGreaterThan(400);
    const release = await hold(page, (url) => url.pathname === `/api/v1/issues/${low}`);
    await row.tap();
    await expect(page.locator('main app-issue-skeleton .body')).toBeAttached();
    await frames(page);
    const held = await page.evaluate(() => scrollY);
    await release();
    await expect(page.locator('main .layout > .body')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
    await settled(page);
    await frames(page);
    const drawn = await page.evaluate(() => scrollY);
    // Back: the list's own place (list-spot.ts), the row where it stood in the window, focused.
    await page.goBack();
    await expect(row).toBeFocused();
    await frames(page);
    const back = await row.evaluate((link) => Math.round(link.getBoundingClientRect().top));
    expect({ held, drawn, back }).toEqual({ held: 0, drawn: 0, back: stood.top });
  } finally {
    await archive(page, key);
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

/* ===== Details as the project draws it: an epic, a project from the Simple template, sprints off ===== */

// Review-phone minor 7: at 1440 the skeleton's Details guessed a plain issue's eleven rows, so an epic's card shrank 30 when it landed, a Simple project's 60 and a project with sprints off 30. What the list and the person's project list already say of the project and the issue shapes it.
// Minors round 5: an epic's header draws its share beside the status ("No issues yet", or the bar and "50% done"), which the skeleton's head did not, so the body moved 10 at 1440 (the copies took a second row), 40 at 390 (Send to did) and, with issues, 10 at 1920. The list row's counts now lay the share out in the skeleton: both shapes are checked at all three widths, from the list and from the backlog's group head.
for (const width of [1440, 1920, 390])
  test(`Details keeps its height for an epic, a Simple project's issue and a project with sprints off, at ${width}`, async ({
    browser,
  }) => {
    const keys: string[] = [];
    const { context, page } = await person(browser, width);
    try {
      const make = async (template: 'software' | 'simple') => {
        const key = `SS${stamp()}`;
        keys.push(key);
        await api(page, 'post', '/projects', { key, name: 'Dispatch', template });
        return key;
      };
      const opened: [string, string, string][] = [];
      // An epic of a software project, with no size.
      const software = await make('software');
      const { types } = await api<{ types: { id: string; level: string }[] }>(
        page,
        'get',
        `/projects/${software}`,
      );
      const epic = await api<{ key: string }>(page, 'post', `/projects/${software}/issues`, {
        title: TITLES.one,
        typeId: types.find((type) => type.level === 'epic')!.id,
      });
      opened.push(['an epic', software, epic.key]);
      // An epic with issues, one of them done and one in progress: its header draws the bar and "50% done".
      const { id: full, key: withIssues } = await api<{ id: string; key: string }>(
        page,
        'post',
        `/projects/${software}/issues`,
        { title: TITLES.one, typeId: types.find((type) => type.level === 'epic')!.id },
      );
      for (const [title, status] of [
        ['Gate scanner reads the wrong bay at night', 'Done'],
        ['Depot handover checklist on the tablet', 'In progress'],
      ] as const) {
        const { key: child } = await api<{ key: string }>(
          page,
          'post',
          `/projects/${software}/issues`,
          { title, parentId: full },
        );
        await move(page, software, child, status);
      }
      opened.push(['an epic with issues', software, withIssues]);
      // A task of a Simple project: no Sprint (sprints start off) and no Parent (no epic type).
      const simple = await make('simple');
      const task = await api<{ key: string }>(page, 'post', `/projects/${simple}/issues`, {
        title: TITLES.one,
      });
      opened.push(['a Simple project', simple, task.key]);
      // A software project with sprints switched off: no Sprint row.
      const off = await make('software');
      const { configVersion } = await api<{ configVersion: number }>(
        page,
        'get',
        `/projects/${off}`,
      );
      const switched = await page.request.patch(`/api/v1/projects/${off}`, {
        data: { version: configVersion, sprints: false },
        headers: origin(page),
      });
      expect(switched.ok()).toBe(true);
      const plain = await api<{ key: string }>(page, 'post', `/projects/${off}/issues`, {
        title: TITLES.one,
      });
      opened.push(['sprints off', off, plain.key]);
      for (const [shape, key, issue] of opened) {
        await page.goto(`/projects/${key}/issues`);
        const row = page.locator(`a[data-peek="${issue}"]`);
        await expect(row).toBeVisible();
        // Below 900 px a tap goes to the page; above it Enter on the row does.
        await underHead(page, 'main', `details ${width} list→page ${shape}`, async () => {
          if (width < 900) await row.tap();
          else {
            await row.focus();
            await page.keyboard.press('Enter');
          }
        });
      }
      // Minors round 5, review I2: the backlog opens grouped by epic, and there an epic opens from its group's head, which the epics answer draws (no list row says it): its counts lay the share out as a list row's do.
      for (const [shape, key, issue] of opened.slice(0, 2)) {
        await page.goto(`/projects/${key}/backlog`);
        const head = page.getByRole('link', { name: `Open ${issue}`, exact: true });
        await expect(head).toBeVisible();
        await underHead(page, 'main', `details ${width} group head→page ${shape}`, async () => {
          if (width < 640) await head.tap();
          else await head.click();
        });
      }
    } finally {
      for (const key of keys) await archive(page, key);
      await context.close();
    }
  });

/* ===== The crumbs: the skeleton lays them out from the project's known name, so the strip and the heading under it stand still ===== */

// Before the idea test on purpose: each project's Ideas made here keeps its fields' names for the rest of the run, so a later idea's fields are named "Horizon (Ideas 7)" and so on, which the idea skeleton lays out by name (review-phone fix round: a guess by length missed them, and this pin had to run last).

/** Project names of 25, 41 and 91 characters: one line at 1440 and 390, two at 390, and longer than the strip at 390 (review-phone I-2). */
const NAMES = [
  'Dispatch north yard crews',
  'Dispatch north yard crews and the drivers',
  'Dispatch central operations planning for the northern depots and the night shift yard crews',
] as const;
const EPIC =
  'Night shift handover for the whole yard, the cold room and the gate scanners at the depot';

/** The crumbs' strip (its width and height), the heading's top under it and the body's, as the skeleton draws them and as the page does, `open` opening the page with the issue's read held. */
async function crumbsStill(page: Page, name: string, open: () => Promise<void>): Promise<void> {
  const issueRead = (url: URL) => /^\/api\/v1\/issues\/[A-Z0-9]+-\d+$/.test(url.pathname);
  const release = await hold(page, issueRead);
  await open();
  await expect(page.locator('main app-issue-skeleton .body')).toBeAttached();
  await settled(page);
  await frames(page);
  const before = {
    strip: await box(page, 'main app-issue-skeleton-head .crumbs'),
    heading: await box(page, 'main app-issue-skeleton-head .crumbs + *'),
    body: await box(page, 'main app-issue-skeleton .body'),
  };
  await release();
  await expect(page.locator('main nav.wl-crumbs')).toBeVisible();
  await expect(page.locator('main .layout > .body')).toBeVisible();
  await settled(page);
  await frames(page);
  const after = {
    strip: await box(page, 'main nav.wl-crumbs'),
    heading: await box(page, 'main app-page-header .row'),
    body: await box(page, 'main .layout > .body'),
  };
  console.log(
    `[crumbs] ${name}: strip ${before.strip!.w}×${before.strip!.h} → ${after.strip!.w}×${after.strip!.h}`,
  );
  moved(`${name}: strip width`, after.strip!.w - before.strip!.w);
  moved(`${name}: strip height`, after.strip!.h - before.strip!.h);
  moved(`${name}: heading top`, after.heading!.y - before.heading!.y);
  moved(`${name}: body top`, after.body!.y - before.body!.y);
}

for (const width of [1440, 390])
  test(`the crumbs' strip and the heading do not move when an idea or an issue under a long epic arrives, at ${width}`, async ({
    browser,
  }) => {
    const keys: string[] = [];
    const { context, page } = await person(browser, width);
    try {
      for (const name of NAMES) {
        const key = `SC${stamp()}`;
        keys.push(key);
        await api(page, 'post', '/projects', { key, name, template: 'software' });
        const own = await api<{ key: string }>(page, 'post', `/projects/${key}/ideas`, {});
        const idea = await api<{ key: string }>(page, 'post', `/projects/${own.key}/issues`, {
          title: 'Drivers see the whole day’s route on the tablet before they leave the depot',
        });
        const project = await api<{ types: { id: string; level: string }[] }>(
          page,
          'get',
          `/projects/${key}`,
        );
        const epic = await api<{ id: string }>(page, 'post', `/projects/${key}/issues`, {
          title: EPIC,
          typeId: project.types.find((type) => type.level === 'epic')!.id,
        });
        const issue = await api<{ key: string }>(page, 'post', `/projects/${key}/issues`, {
          title: 'Gate scanner reads the wrong bay at night',
          parentId: epic.id,
        });
        // The idea from its project's Ideas list, by Enter on its title.
        await page.goto(`/projects/${key}/ideas`);
        const title = page.locator(`li[data-key="${idea.key}"] a.title`);
        await expect(title).toBeVisible();
        await crumbsStill(page, `idea ${width} name ${name.length}`, async () => {
          await title.focus();
          await page.keyboard.press('Enter');
        });
        // The issue under its epic from the issue list: below 900 px a tap goes to the page; above it Enter on the row does.
        await page.goto(`/projects/${key}/issues`);
        const row = page.locator(`a[data-peek="${issue.key}"]`);
        await expect(row).toBeVisible();
        await crumbsStill(page, `issue under an epic ${width} name ${name.length}`, async () => {
          if (width < 900) await row.tap();
          else {
            await row.focus();
            await page.keyboard.press('Enter');
          }
        });
      }
    } finally {
      for (const key of keys) await archive(page, key);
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
    let field: string | null = null;
    try {
      // The organisation's Ideas first, as on every real database (ideas-per-project.spec.ts).
      const org = await page.request.post('/api/v1/projects', {
        data: { key: 'IDEA', name: 'Ideas', template: 'ideas' },
        headers: origin(page),
      });
      expect([201, 409]).toContain(org.status());
      await api(page, 'post', '/projects', { key, name: 'Dispatch', template: 'software' });
      const board = await api<{ key: string }>(page, 'post', `/projects/${key}/ideas`, {});
      // A field whose name takes three lines of Details' term column, as a database with many Ideas names theirs ("Customer segments (Ideas 7)"): the skeleton lays a term out as the rail will, whatever its length, so its row is as tall (review-phone fix round, `wraps`).
      field = (
        await api<{ id: string }>(page, 'post', `/projects/${board.key}/ideas/fields`, {
          name: `Depots the night shift reaches ${run}`,
          type: 'text',
        })
      ).id;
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
        // Shipped: its note where the update was, and no "Post an update" bar.
        ['shipped', 'Depot handover checklist on the tablet', 'The night shift hands over.', ''],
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
      const { statuses } = await api<{ statuses: { id: string; name: string }[] }>(
        page,
        'get',
        `/projects/${board.key}`,
      );
      const { version } = await api<{ version: number }>(
        page,
        'get',
        `/issues/${ideas['shipped']}`,
      );
      await api(page, 'post', `/issues/${ideas['shipped']}/transition`, {
        version,
        toStatusId: statuses.find((status) => status.name === 'Shipped')!.id,
        note: 'Live in every depot.',
      });
      for (const [shape, idea] of Object.entries(ideas)) {
        await page.goto(`/projects/${key}/ideas`);
        const row = page.locator(`[role="tabpanel"]:not([hidden]) a[data-peek="${idea}"]`);
        // The Shipped group starts closed.
        if (shape === 'shipped')
          await page.getByRole('button', { name: 'Shipped', exact: true }).click();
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
      if (field)
        await page.request.post(`/api/v1/fields/${field}/retire`, { headers: origin(page) });
      await archive(page, key);
      await context.close();
    }
  });

/* ===== Another person on the same tab gets nothing of the last one's (review B1) ===== */

test('after a sign-out, the next person on the tab gets neither the last one’s issue titles nor their boards’ lanes', async ({
  browser,
}) => {
  const run = stamp();
  const key = `SO${run}`;
  // Anna on the tab that is measured, and Anna beside it, who makes the project and archives it.
  const { context, page } = await person(browser, 1440);
  const owner = await person(browser, 1440);
  try {
    await api(owner.page, 'post', '/projects', { key, name: 'Dispatch', template: 'software' });
    const { key: issue } = await api<{ key: string }>(
      owner.page,
      'post',
      `/projects/${key}/issues`,
      {
        title: 'Contract renewal for the depot lease',
      },
    );
    // Anna's board keeps its lanes; her list notes the title; Enter opens the page in the app.
    await page.goto(`/projects/${key}/board`);
    await expect(page.locator('app-board-column').first()).toBeVisible();
    await page.goto(`/projects/${key}/issues`);
    const row = page.locator(`a[data-peek="${issue}"]`);
    await expect(row).toBeVisible();
    await row.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp(`/issues/${issue}$`));
    const lanes = () =>
      page.evaluate(
        () =>
          Object.keys(localStorage).filter((name) => name.startsWith('wilco.board-lanes:')).length,
      );
    const kept = await lanes();
    // No reload from here on: what the app holds in memory would live on.
    await page.evaluate(() => Object.assign(window, { sameTab: true }));
    // The account menu's Sign out, at the sidebar's foot.
    await page.getByRole('button', { name: /Signed in as Anna K\./ }).click();
    await page.getByRole('menuitem', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/sign-in$/);
    const forgotten = await lanes();
    // Rosa signs in on the same tab and goes back through the history to Anna's issue, its read held.
    await signIn(page, run);
    const release = await hold(page, (url) => url.pathname === `/api/v1/issues/${issue}`);
    for (let back = 0; back < 4 && !page.url().endsWith(`/issues/${issue}`); back++)
      await page.goBack();
    await expect(page).toHaveURL(new RegExp(`/issues/${issue}$`));
    await expect(page.locator('main app-issue-skeleton-head')).toBeAttached();
    // Words laid out from what rows said (the title, the status row); the crumbs' are the address's key and Rosa's own project list.
    const title = await page
      .locator('main app-issue-skeleton-head app-skeleton-words')
      .evaluateAll(
        (words) => words.filter((each) => !each.closest('app-issue-crumbs-skeleton')).length,
      );
    // Still the document Anna signed out of: the app's memory lived through it all.
    const sameTab = await page.evaluate(() => 'sameTab' in window);
    await release();
    expect({ kept, forgotten, sameTab, title }).toEqual({
      kept: 1,
      forgotten: 0,
      sameTab: true,
      title: 0,
    });
  } finally {
    await archive(owner.page, key);
    await owner.context.close();
    await context.close();
  }
});
