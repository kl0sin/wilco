import { expect, test, type Locator, type Page } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import { moving } from '../motion.js';
import { stampNow } from '../stamp.js';

// Epics plan task 3.5, delivery 3: the backlog grouped by epic, at 1440 and at 390 x 844 with touch, light and dark. Every gesture of the design's table by pointer (from 900 px), by Alt+Arrow and by Move to, each request read off the wire, each Undo; folds and the view remembered across a reload; a group that fails and its Try again; reduced motion. Its own project (Dispatch, a key new on every run), archived at the end, as the other flows do. Invented data: the prototype's Dispatch epics.
/** Taken by each test as it starts, so a repeat (`--repeat-each`) in the same worker makes a project of its own. */
const stamp = () => stampNow().toString(36).toUpperCase().slice(-6);
const DRIVER = 'Driver app works offline in tunnels and car parks';
const HANDOVER = 'Depot handover';
const BILLING = 'Billing export';
const STOP = 'Stop sheet redesign';

async function signIn(page: Page): Promise<void> {
  await page.goto('/sign-in');
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  await page.getByLabel('Email', { exact: true }).fill('anna@example.com');
  await page.getByLabel('Name', { exact: true }).fill('Anna K.');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
}

const origin = (page: Page) => ({ origin: new URL(page.url()).origin });

async function post(page: Page, path: string, data: object): Promise<Record<string, unknown>> {
  const answer = await page.request.post(`/api/v1${path}`, { data, headers: origin(page) });
  expect(answer.ok(), `${path} answered ${answer.status()}`).toBe(true);
  return answer.json() as Promise<Record<string, unknown>>;
}

interface Seeded {
  key: string;
  driver: string;
  handover: string;
  billing: string;
  stop: string;
  /** The driver app epic's 22 issues, in the one order: more than its group's first page. */
  d: string[];
  /** Depot handover's two, Billing export's two. */
  h: string[];
  b: string[];
  /** Three with no epic. */
  n: string[];
  /** No epic, ranked after everything: a keep-place join of it lies past the driver app group's first page. */
  late: string;
  /** The planned sprint's number. */
  sprint: number;
}

/** Dispatch with four epics (the last empty), a long first epic, two short ones, issues with no epic and a planned sprint holding one issue. */
async function seed(page: Page, key: string): Promise<Seeded> {
  await post(page, '/projects', {
    key,
    name: 'Dispatch',
    template: 'software',
    visibility: 'organisation',
  });
  const project = (await (await page.request.get(`/api/v1/projects/${key}`)).json()) as {
    types: { id: string; level: string }[];
  };
  const epicType = project.types.find((type) => type.level === 'epic')?.id;
  const create = async (title: string, typeId?: string) =>
    (await post(page, `/projects/${key}/issues`, { title, ...(typeId ? { typeId } : {}) }))
      .key as string;
  const driver = await create(DRIVER, epicType);
  const handover = await create(HANDOVER, epicType);
  const billing = await create(BILLING, epicType);
  const stop = await create(STOP, epicType);
  const d: string[] = [];
  for (let i = 1; i <= 22; i++) d.push(await create(`Offline queue step ${i}`));
  const h = [
    await create('Show who handed over on the stop'),
    await create('Print the handover list'),
  ];
  const b = [
    await create('Export in the customer’s time zone'),
    await create('Finance can rerun a month'),
  ];
  const n = [
    await create('Screen reader skips the stop count'),
    await create('Nightly sync log is too noisy'),
    await create('Upgrade the map library'),
  ];
  const planned = await create('Billing PDF shows the wrong month');
  const late = await create('Driver list sorts by surname');
  await post(page, `/projects/${key}/order`, { keys: d, parent: driver });
  await post(page, `/projects/${key}/order`, { keys: h, parent: handover });
  await post(page, `/projects/${key}/order`, { keys: [...b, planned], parent: billing });
  // A sprint a week ahead: planned, so its rows show in the backlog's sprint pane.
  const { today } = (await (await page.request.get(`/api/v1/projects/${key}/sprints`)).json()) as {
    today: string;
  };
  const ahead = new Date(`${today}T00:00:00Z`);
  ahead.setUTCDate(ahead.getUTCDate() + 7);
  await post(page, `/projects/${key}/sprints`, { startDate: ahead.toISOString().slice(0, 10) });
  await post(page, `/projects/${key}/order`, { keys: [planned], sprint: 1 });
  return { key, driver, handover, billing, stop, d, h, b, n, late, sprint: 1 };
}

/** The answer to the next `POST /order` or `/undo` of the project (registered before the gesture). */
const answered = (page: Page, key: string, what: 'order' | 'undo') =>
  page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      response.url().endsWith(`/api/v1/projects/${key}/${what}`),
  );

/** The next read of one group's rows: a keep-place join reads its group again after its answer and slides the rows in, and `lift`'s stillness check cannot see a read still on its way, so the next lift waits for it. */
const readBack = (page: Page, key: string, epic: string) =>
  page.waitForResponse(
    (response) =>
      response.request().method() === 'GET' &&
      response.url().includes(`/api/v1/projects/${key}/issues?`) &&
      response.url().includes(`epic=${epic}&`),
  );

/** After a goto or a reload: the view switch is drawn only once the project, its sprints and every list's first page are read. Those reads go one after another, and on a loaded machine they took over the usual five seconds (2026-12-09: four in a row at 0.5 to 2 s each, the page still loading at 5 s), so this one wait has the ceiling the styleguide's waits after a goto have. */
const loaded = (page: Page) =>
  expect(page.getByRole('group', { name: 'Backlog view' })).toBeVisible({ timeout: 15_000 });

/** A group by the start of its fold's name (the epic's name, or "No epic"). */
const group = (page: Page, name: string): Locator =>
  page.locator('app-backlog-group').filter({
    has: page.getByRole('button', { name: new RegExp(`^${name}`) }),
  });
const fold = (page: Page, name: string) =>
  group(page, name).getByRole('button', { name: new RegExp(`^${name}`) });
/** The keys a group shows, in order. */
const keysOf = (list: Locator) =>
  list
    .locator('li[data-key]')
    .evaluateAll((rows) => rows.map((row) => (row as HTMLElement).dataset['key']));
const folds = (page: Page) =>
  page
    .locator('app-backlog-group button.fold')
    .evaluateAll((buttons) => buttons.map((b) => b.querySelector('.name')?.textContent?.trim()));
const words = (page: Page) => page.locator('li.wl-lifted .wl-says');
const toast = (page: Page) => page.locator('app-toasts');

/** Picks the row `key` up by its body and brings it over (x, y) in one approach, as a hand does, holding it there; the caller reads the words under it, then lets go or presses Escape. Nothing the row passes makes room (the slot is a line that takes none), so the target stays where it was aimed at: no second approach. */
async function lift(page: Page, key: string, to: () => Promise<{ x: number; y: number }>) {
  // What the last step slid (an Undo's rows, a group read back) stands still before it is aimed at: no view transition and no animation running for five frames on end. A reorder's slide is a view transition that starts only after the motions before it end (the page's `settled`), so a moment with no animation is not yet the end; a press made during the slide is held until it ends (PointerDrag), and the moves after it went nowhere. Loops (the logo's beacon) never end and are left out.
  await expect
    .poll(() =>
      page.evaluate(async () => {
        for (let frame = 0; frame < 5; frame++) {
          const moving = document
            .getAnimations()
            .some(
              (animation) =>
                animation.playState === 'running' &&
                animation.effect?.getComputedTiming().iterations !== Infinity,
            );
          if (moving || document.activeViewTransition) return false;
          await new Promise(requestAnimationFrame);
        }
        return true;
      }),
    )
    .toBe(true);
  const from = await page.locator(`li[data-key="${key}"]`).boundingBox();
  expect(from).toBeTruthy();
  const x = from!.x + from!.width * 0.5;
  const y = from!.y + from!.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 8, { steps: 2 });
  await expect(page.locator('li.wl-ghost')).toHaveCount(1);
  const point = await to();
  await page.mouse.move(point.x, point.y, { steps: 20 });
  // Held still: the target has not moved from under the pointer.
  await expect.poll(to).toEqual(point);
}
/** Move to's search field: focused as the menu opens, except on a touch screen (it would raise the keyboard), where the keyboard's Tab user goes to it. */
async function find(page: Page, wide: boolean): Promise<void> {
  const field = page.getByRole('searchbox', { name: 'Find a sprint or an epic' });
  if (wide) await expect(field).toBeFocused();
  else await field.focus();
}

/** The top quarter of a row, or the middle of a group's head. */
const above = (page: Page, key: string) => async () => {
  const box = (await page.locator(`li[data-key="${key}"]`).boundingBox())!;
  return { x: box.x + 120, y: box.y + box.height / 4 };
};
const onHead = (page: Page, name: string) => async () => {
  const box = (await group(page, name).locator('div[listhead]').boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

for (const viewport of [
  { width: 1440, height: 1000, touch: false },
  { width: 390, height: 844, touch: true },
] as const)
  for (const colorScheme of ['light', 'dark'] as const)
    test(`the backlog grouped by epic: its moves, folds and view, ${colorScheme} at ${viewport.width}`, async ({
      browser,
    }) => {
      const context = await browser.newContext({
        viewport: { width: viewport.width, height: viewport.height },
        hasTouch: viewport.touch,
        colorScheme,
      });
      const page = await context.newPage();
      const key = `G${stamp()}${viewport.width === 390 ? 'N' : 'W'}${colorScheme === 'dark' ? 'D' : 'L'}`;
      try {
        await signIn(page);
        const seeded = await seed(page, key);
        await walk(page, seeded, viewport.width);
        const project = (await (await page.request.get(`/api/v1/projects/${key}`)).json()) as {
          configVersion: number;
        };
        await post(page, `/projects/${key}/archive`, { version: project.configVersion });
      } finally {
        await context.close();
      }
    });

async function walk(page: Page, s: Seeded, width: number): Promise<void> {
  const wide = width >= 900;
  const [d1, d2, d3, d4, d5, d6, d7] = s.d as [
    string,
    string,
    string,
    string,
    string,
    string,
    string,
  ];

  // 1. Grouped by epic by default: the switch, the heading, the groups in the epics' order and "No epic" last; the long group shows its first 20 and Show more.
  await page.goto(`/projects/${s.key}/backlog`);
  await loaded(page);
  await expect(page.getByRole('heading', { level: 1, name: 'Backlog' })).toBeVisible();
  const view = page.getByRole('group', { name: 'Backlog view' });
  await expect(view.getByRole('button', { name: 'Grouped by epic' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(
    page.getByRole('heading', { level: 2, name: 'Not in a sprint, by epic' }),
  ).toBeVisible();
  await expect.poll(() => folds(page)).toEqual([DRIVER, HANDOVER, BILLING, STOP, 'No epic']);
  await expect.poll(() => keysOf(group(page, DRIVER))).toEqual(s.d.slice(0, 20));
  await expect(group(page, DRIVER).getByRole('button', { name: 'Show more' })).toBeVisible();
  await expect(group(page, STOP)).toContainText(
    'No issues in this epic yet. Drag a row here, or use Move to on a row.',
  );
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    width,
  );
  await checkAccessibility(page, `the backlog grouped by epic at ${width}`);

  // 2. Alt+Arrow inside a group, and at its edge: the sentence, nothing sent.
  await page.getByRole('link', { name: new RegExp(`^${d2} `) }).focus();
  let move = answered(page, s.key, 'order');
  await page.keyboard.press('Alt+ArrowUp');
  expect((await move).request().postDataJSON()).toEqual({ keys: [d2], sprint: null, before: d1 });
  await expect(page.getByRole('link', { name: new RegExp(`^${d2} `) })).toBeFocused();
  await page.keyboard.press('Alt+ArrowUp');
  await expect(
    page.getByText(`${d2} is already at the top of ${DRIVER}. Move to sends it to another epic.`),
  ).toBeAttached();
  move = answered(page, s.key, 'order');
  await page.keyboard.press('Alt+ArrowDown');
  expect((await move).ok()).toBe(true);
  await expect.poll(() => keysOf(group(page, DRIVER)).then((k) => k.slice(0, 2))).toEqual([d1, d2]);

  // 3. Move to by keyboard into an epic: found by typing, parent only, the toast with Undo; Undo from the keyboard puts it back.
  await page.getByRole('link', { name: new RegExp(`^${d3} `) }).focus();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: `Move ${d3}` })).toBeFocused();
  await page.keyboard.press('Enter');
  const menu = page.getByRole('menu', { name: 'Move to' });
  await expect(menu).toBeVisible();
  await find(page, wide);
  await expect(
    page.getByText(
      'Into an epic keeps its place in your order. Alt+Arrow moves it inside its group.',
    ),
  ).toBeVisible();
  await checkAccessibility(page, `Move to of a group's row at ${width}`);
  await page.keyboard.type('Depot', { delay: 50 });
  await expect(menu.getByRole('menuitem')).toHaveCount(1);
  await page.keyboard.press('ArrowDown');
  move = answered(page, s.key, 'order');
  await page.keyboard.press('Enter');
  expect((await move).request().postDataJSON()).toEqual({
    keys: [d3],
    sprint: null,
    parent: s.handover,
  });
  await expect(toast(page)).toContainText(`${d3} joined ${HANDOVER}, at its place in your order.`);
  await expect.poll(() => keysOf(group(page, HANDOVER))).toEqual([d3, ...s.h]);
  await expect(page.getByRole('button', { name: `Move ${d3}` })).toBeFocused();
  const undo = answered(page, s.key, 'undo');
  await toast(page).getByRole('button', { name: 'Undo' }).focus();
  await page.keyboard.press('Enter');
  expect((await undo).ok()).toBe(true);
  await expect.poll(() => keysOf(group(page, HANDOVER))).toEqual(s.h);
  await expect
    .poll(() => keysOf(group(page, DRIVER)).then((k) => k.slice(0, 3)))
    .toEqual([d1, d2, d3]);

  // 4. Alt+Arrow on an epic's fold: the epic moves among the epics, focus stays on its fold.
  await fold(page, BILLING).focus();
  move = answered(page, s.key, 'order');
  await page.keyboard.press('Alt+ArrowUp');
  expect((await move).request().postDataJSON()).toEqual({ keys: [s.billing], before: s.handover });
  await expect.poll(() => folds(page)).toEqual([DRIVER, BILLING, HANDOVER, STOP, 'No epic']);
  await expect(fold(page, BILLING)).toBeFocused();
  move = answered(page, s.key, 'order');
  await page.keyboard.press('Alt+ArrowDown');
  expect((await move).ok()).toBe(true);
  await expect.poll(() => folds(page)).toEqual([DRIVER, HANDOVER, BILLING, STOP, 'No epic']);

  // 5. A keep-place join past the long group's first page: not shown there until Show more reaches it.
  await page.getByRole('link', { name: new RegExp(`^${s.late} `) }).focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await find(page, wide);
  await page.keyboard.type('Driver', { delay: 50 });
  await expect(page.getByRole('menu', { name: 'Move to' }).getByRole('menuitem')).toHaveCount(1);
  await page.keyboard.press('ArrowDown');
  move = answered(page, s.key, 'order');
  await page.keyboard.press('Enter');
  expect((await move).request().postDataJSON()).toEqual({
    keys: [s.late],
    sprint: null,
    parent: s.driver,
  });
  await expect(toast(page)).toContainText(
    `${s.late} joined ${DRIVER}, at its place in your order.`,
  );
  await expect.poll(() => keysOf(group(page, DRIVER))).toEqual(s.d.slice(0, 20));
  await group(page, DRIVER).getByRole('button', { name: 'Show more' }).click();
  await expect.poll(() => keysOf(group(page, DRIVER))).toEqual([...s.d, s.late]);

  if (wide) await pointer(page, s, [d1, d4, d5, d6, d7]);
  else {
    // Below 900 px drag is off: a long press lifts nothing, and Move to by touch is the way.
    const row = page.locator(`li[data-key="${d4}"]`);
    await row.locator('app-backlog-handle button').tap();
    await expect(page.getByRole('menu', { name: 'Move to' })).toBeVisible();
    move = answered(page, s.key, 'order');
    await page.getByRole('menuitem', { name: new RegExp(`^${STOP}`) }).tap();
    expect((await move).request().postDataJSON()).toEqual({
      keys: [d4],
      sprint: null,
      parent: s.stop,
    });
    // The empty epic's share appears without a reload.
    await expect(group(page, STOP)).not.toContainText('No issues yet');
    await expect.poll(() => keysOf(group(page, STOP))).toEqual([d4]);
  }

  // 6. Folds and the view are remembered in this browser across a reload; a closed fold reads nothing.
  await fold(page, BILLING).click();
  await expect(fold(page, BILLING)).toHaveAttribute('aria-expanded', 'false');
  let reads: string[] = [];
  page.on('request', (request) => reads.push(request.url()));
  await page.reload();
  await loaded(page);
  await expect(fold(page, BILLING)).toHaveAttribute('aria-expanded', 'false');
  expect(reads.filter((url) => url.includes(`epic=${s.billing}`))).toEqual([]);
  await expect(group(page, BILLING).locator('li[data-key]')).toHaveCount(0);
  await fold(page, BILLING).click();
  await expect.poll(() => keysOf(group(page, BILLING))).toEqual(s.b);
  await view.getByRole('button', { name: 'One list' }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Backlog' })).toBeVisible();
  await page.reload();
  await loaded(page);
  await expect(view.getByRole('button', { name: 'One list' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.locator('app-backlog-group')).toHaveCount(0);
  await checkAccessibility(page, `the backlog's One list at ${width}`);
  await view.getByRole('button', { name: 'Grouped by epic' }).click();
  await expect.poll(() => folds(page)).toEqual([DRIVER, HANDOVER, BILLING, STOP, 'No epic']);

  // 7. A group that does not load says so on its own, and Try again loads it.
  reads = [];
  const failing = (url: URL) =>
    url.pathname.endsWith(`/projects/${s.key}/issues`) &&
    url.searchParams.get('epic') === s.handover;
  await page.route(failing, (route) =>
    route.fulfill({ status: 500, json: { statusCode: 500, code: 'internal', message: 'x' } }),
  );
  await page.reload();
  await loaded(page);
  await expect(group(page, HANDOVER)).toContainText('This group did not load.');
  await expect.poll(() => keysOf(group(page, BILLING))).toEqual(s.b);
  await page.unroute(failing);
  await group(page, HANDOVER).getByRole('button', { name: 'Try again' }).click();
  await expect.poll(() => keysOf(group(page, HANDOVER))).toEqual(s.h);
}

/** Every pointer gesture of the design's table, from 900 px: the words under the lifted row, the request, the toast and its Undo. */
async function pointer(page: Page, s: Seeded, [d1, d4, d5, d6, d7]: string[]): Promise<void> {
  const [h1, h2] = s.h as [string, string];
  const [n1] = s.n as [string];
  // A window as tall as the groups, so every row and head a gesture reaches is on screen (the pointer works in the window's coordinates).
  await page.setViewportSize({ width: 1440, height: 2400 });
  // Within its group: "Before …", the place by the neighbour, today's toast with Undo.
  let move = answered(page, s.key, 'order');
  await lift(page, d4!, above(page, d1!));
  await expect(words(page)).toHaveText(`Before ${d1}`);
  await page.mouse.up();
  expect((await move).request().postDataJSON()).toEqual({ keys: [d4], sprint: null, before: d1 });
  await expect(toast(page)).toContainText(`Moved ${d4} above ${d1}.`);
  let undo = answered(page, s.key, 'undo');
  await toast(page).getByRole('button', { name: 'Undo' }).click();
  expect((await undo).ok()).toBe(true);

  // Between two rows of another group: parent and place in one request; the group lights; Undo takes it back out.
  move = answered(page, s.key, 'order');
  await lift(page, n1, above(page, h2));
  await expect(words(page)).toHaveText(`Joins ${HANDOVER}, above ${h2}`);
  await expect(group(page, HANDOVER).locator('.card.wl-lit')).toHaveCount(1);
  // The slot is the line on the top of the row below it; its "Lands here" shows whole once the copy stands clear of it (toBeVisible ignores opacity).
  const line = group(page, HANDOVER).locator('li.wl-line');
  const lands = line.locator('.wl-lands');
  const below = (await page.locator(`li[data-key="${h2}"]`).boundingBox())!;
  const mark = (await line.boundingBox())!;
  expect(Math.abs(mark.y + mark.height / 2 - below.y)).toBeLessThanOrEqual(2);
  await page.mouse.move(below.x + 90, below.y + below.height / 4, { steps: 4 });
  await expect(words(page)).toHaveText(`Joins ${HANDOVER}, above ${h2}`);
  await expect.poll(() => lands.evaluate((tag) => getComputedStyle(tag).opacity)).toBe('1');
  const copy = (await page.locator('li.wl-lifted:not(.wl-thin)').boundingBox())!;
  const tag = (await lands.boundingBox())!;
  expect(copy.x + copy.width <= tag.x || copy.y >= tag.y + tag.height).toBe(true);
  await checkAccessibility(page, 'a row lifted over another epic’s group');
  await page.mouse.up();
  expect((await move).request().postDataJSON()).toEqual({
    keys: [n1],
    sprint: null,
    before: h2,
    parent: s.handover,
  });
  await expect(toast(page)).toContainText(`${n1} joined ${HANDOVER}, above ${h2}.`);
  await expect.poll(() => keysOf(group(page, HANDOVER))).toEqual([h1, n1, h2]);
  await expect(page.locator('.wl-lifted, .wl-ghost, .wl-preview, .wl-lit')).toHaveCount(0);
  undo = answered(page, s.key, 'undo');
  await toast(page).getByRole('button', { name: 'Undo' }).click();
  expect((await undo).ok()).toBe(true);
  await expect.poll(() => keysOf(group(page, HANDOVER))).toEqual(s.h);

  // On another epic's head, keeping its place: parent only.
  move = answered(page, s.key, 'order');
  await lift(page, d5!, onHead(page, BILLING));
  await expect(words(page)).toHaveText(`Joins ${BILLING}, keeps its place`);
  await expect(page.locator('li.wl-preview')).toHaveCount(0);
  await page.mouse.up();
  expect((await move).request().postDataJSON()).toEqual({
    keys: [d5],
    sprint: null,
    parent: s.billing,
  });
  await expect(toast(page)).toContainText(`${d5} joined ${BILLING}, at its place in your order.`);
  // It was ranked before Billing export's own issues: it shows first there, after one read.
  await expect.poll(() => keysOf(group(page, BILLING))).toEqual([d5, ...s.b]);
  undo = answered(page, s.key, 'undo');
  await toast(page).getByRole('button', { name: 'Undo' }).click();
  expect((await undo).ok()).toBe(true);
  await expect.poll(() => keysOf(group(page, BILLING))).toEqual(s.b);

  // On a head closed after its rows came: it joins out of sight; opened, the group is read again and shows it where it is; its Undo puts it back.
  await fold(page, HANDOVER).click();
  await expect(fold(page, HANDOVER)).toHaveAttribute('aria-expanded', 'false');
  move = answered(page, s.key, 'order');
  await lift(page, d6!, onHead(page, HANDOVER));
  await expect(words(page)).toHaveText(`Joins ${HANDOVER}, keeps its place`);
  await page.mouse.up();
  expect((await move).request().postDataJSON()).toEqual({
    keys: [d6],
    sprint: null,
    parent: s.handover,
  });
  await expect(page.locator(`li[data-key="${d6}"]`)).toHaveCount(0);
  await fold(page, HANDOVER).click();
  await expect.poll(() => keysOf(group(page, HANDOVER))).toEqual([d6, ...s.h]);
  undo = answered(page, s.key, 'undo');
  await toast(page).getByRole('button', { name: 'Undo' }).click();
  expect((await undo).ok()).toBe(true);
  await expect.poll(() => keysOf(group(page, HANDOVER))).toEqual(s.h);
  await expect(group(page, DRIVER).locator(`li[data-key="${d6}"]`)).toHaveCount(1);

  // On a closed head, then Undo while it is still closed: the row is back at its place and both shares are as they were at once, with no list read again.
  const shares = async () => [
    await fold(page, DRIVER).getAttribute('aria-label'),
    await fold(page, HANDOVER).getAttribute('aria-label'),
  ];
  await fold(page, HANDOVER).click();
  await expect(fold(page, HANDOVER)).toHaveAttribute('aria-expanded', 'false');
  const was = { keys: await keysOf(group(page, DRIVER)), shares: await shares() };
  move = answered(page, s.key, 'order');
  await lift(page, d6!, onHead(page, HANDOVER));
  await page.mouse.up();
  expect((await move).ok()).toBe(true);
  await expect(group(page, DRIVER).locator(`li[data-key="${d6}"]`)).toHaveCount(0);
  const reads: string[] = [];
  const read = (request: { method(): string; url(): string }) => {
    if (request.method() === 'GET' && request.url().includes('/issues?')) reads.push(request.url());
  };
  page.on('request', read);
  undo = answered(page, s.key, 'undo');
  await toast(page).getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => keysOf(group(page, DRIVER))).toEqual(was.keys);
  expect(await shares()).toEqual(was.shares);
  expect((await undo).ok()).toBe(true);
  await expect.poll(() => keysOf(group(page, DRIVER))).toEqual(was.keys);
  expect(await shares()).toEqual(was.shares);
  page.off('request', read);
  expect(reads).toEqual([]);
  await fold(page, HANDOVER).click();
  await expect.poll(() => keysOf(group(page, HANDOVER))).toEqual(s.h);

  // Into the empty epic: its share replaces "No issues yet" without a reload.
  move = answered(page, s.key, 'order');
  // A join that keeps its place reads the group again and slides the answer in: the next lift waits for that read, then for the slide (`lift`).
  let back = readBack(page, s.key, s.stop);
  await lift(page, d6!, onHead(page, STOP));
  await expect(words(page)).toHaveText(`Joins ${STOP}, keeps its place`);
  await page.mouse.up();
  expect((await move).request().postDataJSON()).toEqual({
    keys: [d6],
    sprint: null,
    parent: s.stop,
  });
  expect((await back).ok()).toBe(true);
  await expect(group(page, STOP)).not.toContainText('No issues yet');
  await expect(group(page, STOP)).toContainText('0% done');

  // Into "No epic": it leaves its epic, keeping its place, so "No epic" is read again once the move answers and slides it in. The next lift waits for that read and the row: a press made during that slide is held until it ends, past the lift's two steps, and nothing lifted (2026-11-28 to 12-13).
  move = answered(page, s.key, 'order');
  await lift(page, d7!, onHead(page, 'No epic'));
  await expect(words(page)).toHaveText('Leaves its epic');
  await page.mouse.up();
  expect((await move).request().postDataJSON()).toEqual({ keys: [d7], sprint: null, parent: null });
  // Registered once the move answered: the read of an earlier live update is not this one.
  back = readBack(page, s.key, 'none');
  await expect(toast(page)).toContainText(`${d7} left its epic.`);
  expect((await back).ok()).toBe(true);
  await expect.poll(() => keysOf(group(page, 'No epic'))).toContain(d7);

  // Into the planned sprint: as today, the epic kept.
  move = answered(page, s.key, 'order');
  const sprintRow = page.locator('app-sprint-card li[data-key]').first();
  await lift(page, d1!, async () => {
    const box = (await sprintRow.boundingBox())!;
    return { x: box.x + 60, y: box.y + box.height / 4 };
  });
  await expect(words(page)).toHaveText('Into this sprint');
  await page.mouse.up();
  const into = (await move).request().postDataJSON() as { sprint: number; parent?: unknown };
  expect(into.sprint).toBe(s.sprint);
  expect(into.parent).toBeUndefined();

  // An epic's head between heads, picked up by its fold (the whole head is the surface): the epic before another, said under it.
  const head = group(page, BILLING).locator('div[listhead]');
  await head.hover();
  const grip = (await group(page, BILLING).locator('button.fold').boundingBox())!;
  const target = (await group(page, DRIVER).boundingBox())!;
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(grip.x + 40, target.y + 10, { steps: 20 });
  await expect(page.locator('.wl-epic-says')).toHaveText(`Before ${DRIVER}`);
  move = answered(page, s.key, 'order');
  await page.mouse.up();
  expect((await move).request().postDataJSON()).toEqual({ keys: [s.billing], before: s.driver });
  await expect.poll(() => folds(page)).toEqual([BILLING, DRIVER, HANDOVER, STOP, 'No epic']);
  await expect(page.locator('.wl-epic-ghost, .wl-epic-line')).toHaveCount(0);
  // Back to the seeded order with Alt+Arrow on its fold, twice.
  for (const order of [
    [DRIVER, BILLING, HANDOVER, STOP, 'No epic'],
    [DRIVER, HANDOVER, BILLING, STOP, 'No epic'],
  ]) {
    move = answered(page, s.key, 'order');
    await fold(page, BILLING).focus();
    await page.keyboard.press('Alt+ArrowDown');
    expect((await move).ok()).toBe(true);
    await expect.poll(() => folds(page)).toEqual(order);
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
}

test('the grouped backlog under reduced motion: a fold, a reorder and the switch run no animation', async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  const key = `G${stamp()}R`;
  try {
    await signIn(page);
    const s = await seed(page, key);
    await page.goto(`/projects/${key}/backlog`);
    await loaded(page);
    await expect.poll(() => folds(page)).toEqual([DRIVER, HANDOVER, BILLING, STOP, 'No epic']);
    await fold(page, HANDOVER).click();
    expect(await moving(page)).toEqual([]);
    await fold(page, HANDOVER).click();
    await page.getByRole('link', { name: new RegExp(`^${s.d[1]} `) }).focus();
    const move = answered(page, key, 'order');
    await page.keyboard.press('Alt+ArrowUp');
    expect((await move).ok()).toBe(true);
    expect(await moving(page)).toEqual([]);
    await page
      .getByRole('group', { name: 'Backlog view' })
      .getByRole('button', { name: 'One list' })
      .click();
    expect(await moving(page)).toEqual([]);
    const project = (await (await page.request.get(`/api/v1/projects/${key}`)).json()) as {
      configVersion: number;
    };
    await post(page, `/projects/${key}/archive`, { version: project.configVersion });
  } finally {
    await context.close();
  }
});

// Minors round 2, line 273: Back to the backlog keeps its place as the issue list does (list-spot.ts): the rows each list drew (Show more again), the folds, the scroll and focus on the row that was opened, by the issue's page from a row or from the pane's Open, grouped and in One list.
for (const viewport of [
  { width: 1440, height: 900, touch: false },
  { width: 390, height: 844, touch: true },
] as const)
  test(`Back from an issue opened on the backlog lands on its row, the folds and the scroll kept, at ${viewport.width}`, async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
      hasTouch: viewport.touch,
    });
    const page = await context.newPage();
    const key = `K${stamp()}${viewport.width === 390 ? 'N' : 'W'}`;
    const wide = viewport.width >= 900;
    try {
      await signIn(page);
      const s = await seed(page, key);
      const backlog = new RegExp(`/projects/${key}/backlog$`);
      const link = (issue: string) => page.getByRole('link', { name: new RegExp(`^${issue} `) });
      /** Where the row stands in the window, and the window's scroll. */
      const spot = (issue: string) =>
        link(issue).evaluate((row) => ({
          top: Math.round(row.getBoundingClientRect().top),
          scrollY: Math.round(window.scrollY),
        }));
      /** Opens the issue's page from its row: Enter, or a tap below 900 px. */
      const open = async (issue: string) => {
        if (wide) {
          await link(issue).focus();
          await page.keyboard.press('Enter');
        } else await link(issue).tap();
        await expect(page).toHaveURL(new RegExp(`/issues/${issue}$`));
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      };
      const back = async (issue: string, was: { top: number; scrollY: number }) => {
        await page.goBack();
        await expect(page).toHaveURL(backlog);
        await expect(link(issue)).toBeFocused();
        const now = await spot(issue);
        expect(Math.abs(now.top - was.top)).toBeLessThanOrEqual(2);
        expect(Math.abs(now.scrollY - was.scrollY)).toBeLessThanOrEqual(2);
      };

      // Grouped: Depot handover folded, the driver app group past its first page, a row of its second page opened.
      await page.goto(`/projects/${key}/backlog`);
      await loaded(page);
      await expect.poll(() => folds(page)).toEqual([DRIVER, HANDOVER, BILLING, STOP, 'No epic']);
      await fold(page, HANDOVER).click();
      await expect(fold(page, HANDOVER)).toHaveAttribute('aria-expanded', 'false');
      await group(page, DRIVER).getByRole('button', { name: 'Show more' }).click();
      await expect.poll(() => keysOf(group(page, DRIVER))).toEqual(s.d);
      const opened = s.d[20]!;
      await link(opened).scrollIntoViewIfNeeded();
      const was = await spot(opened);
      expect(was.scrollY).toBeGreaterThan(200);
      await open(opened);
      await back(opened, was);
      await expect.poll(() => keysOf(group(page, DRIVER))).toEqual(s.d);
      await expect(fold(page, HANDOVER)).toHaveAttribute('aria-expanded', 'false');

      // From the pane (from 900 px): a click previews, Open goes to the page in its step; Back lands on the row where it stood with the pane open.
      if (wide) {
        const peeked = s.d[21]!;
        await link(peeked).click();
        await expect(page).toHaveURL(new RegExp(`[?&]peek=${peeked}$`));
        const pane = page.getByRole('region', { name: /^Preview of / });
        await expect(pane.locator('app-details-rail')).toBeVisible();
        const before = await spot(peeked);
        await pane.getByRole('button', { name: `Open ${peeked}` }).click();
        await expect(page).toHaveURL(new RegExp(`/issues/${peeked}$`));
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await back(peeked, before);
      }

      // One list: a row low on the page.
      const toggle = page
        .getByRole('group', { name: 'Backlog view' })
        .getByRole('button', { name: 'One list' });
      await toggle.click();
      await expect(toggle).toHaveAttribute('aria-pressed', 'true');
      await expect(page.locator('app-backlog-group')).toHaveCount(0);
      const low = s.n[2]!;
      await link(low).scrollIntoViewIfNeeded();
      const there = await spot(low);
      expect(there.scrollY).toBeGreaterThan(200);
      await open(low);
      await back(low, there);

      const project = (await (await page.request.get(`/api/v1/projects/${key}`)).json()) as {
        configVersion: number;
      };
      await post(page, `/projects/${key}/archive`, { version: project.configVersion });
    } finally {
      await context.close();
    }
  });
