import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import { createIssue } from '../issues.js';
import { moving } from '../motion.js';
import { stampNow } from '../stamp.js';

// Backlog filters plan task 3.5, delivery 3: the board's filter bar on the backlog, at 1440 and at 390 x 844 with touch, light and dark. The address opens filtered in both views and survives the switch, a reload, Back and Forward; the Showing line; both panes narrowed by one filter, a filtered-empty group and sprint, as Anna K. and as a Viewer; the Epic filter choosing the groups; every move under a filter with its request read off the wire, the row's place read from the API unfiltered afterwards, and its Undo; a filter change while Undo stands; New issue hidden by the filter; a failed update and its Try again; Open board with the filter; reduced motion. Its own project (Dispatch, a key new on every run), archived at the end, as the other flows do. Invented data only.
const stamp = stampNow().toString(36).toUpperCase().slice(-6);
const DRIVER = 'Driver app works offline in tunnels and car parks';
const HANDOVER = 'Depot handover';
const BILLING = 'Billing export';
const NOTHING = 'Nothing matches these filters.';

async function signIn(page: Page, email = 'anna@example.com', name = 'Anna K.'): Promise<void> {
  await page.goto('/sign-in');
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Name', { exact: true }).fill(name);
  // The server's answer first, then the page: on a busy machine the first sign-in of a run has taken more than the five seconds an expect waits.
  const signedIn = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' && response.url().endsWith('/api/auth/dev/sign-in'),
  );
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  expect((await signedIn).ok()).toBe(true);
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
}

const origin = (page: Page) => ({ origin: new URL(page.url()).origin });

async function post(page: Page, path: string, data: object): Promise<Record<string, unknown>> {
  const answer = await page.request.post(`/api/v1${path}`, { data, headers: origin(page) });
  expect(answer.ok(), `${path} answered ${answer.status()}`).toBe(true);
  return answer.json() as Promise<Record<string, unknown>>;
}

// maxRetries: the app closes a socket idle for 5 s (Node's keep-alive), and a request sent on it at about 6 s idle meets a reset (ECONNRESET, measured on the e2e stack: 2 or 3 in 5 at 6 s, none at 5.5 or 7). Playwright sends again on a new socket only for that error; GETs alone, which are safe to send twice.
async function get<T>(page: Page, path: string): Promise<T> {
  const answer = await page.request.get(`/api/v1${path}`, { maxRetries: 1 });
  expect(answer.ok(), `${path} answered ${answer.status()}`).toBe(true);
  return answer.json() as Promise<T>;
}

interface Seeded {
  key: string;
  driver: string;
  handover: string;
  billing: string;
  /** Driver app's six in the one order: 1, 3, 5 and 6 Anna K.'s (1 and 6 bugs), 2 and 4 nobody's. */
  d: [string, string, string, string, string, string];
  /** Depot handover's one, Anna K.'s. */
  h: string;
  /** Billing export's two, nobody's: its group is empty under "assigned to you". */
  b: [string, string];
  /** No epic: 1 and 3 Anna K.'s, 2 nobody's. */
  n: [string, string, string];
  /** The first planned sprint's two (Anna K.'s, then nobody's), the second's one (nobody's): empty under "assigned to you". */
  s: [string, string];
  t: string;
  /** The running sprint's one: Anna K.'s bug. */
  r: string;
  first: { number: number; name: string };
  second: { number: number; name: string };
}

/** Dispatch with three epics, issues of Anna K.'s and of nobody's among them, and two planned sprints. */
async function seed(page: Page, key: string): Promise<Seeded> {
  await post(page, '/projects', {
    key,
    name: 'Dispatch',
    template: 'software',
    visibility: 'organisation',
  });
  const project = await get<{ types: { id: string; name: string; level: string }[] }>(
    page,
    `/projects/${key}`,
  );
  const typeId = (name: string) => project.types.find((type) => type.name === name)?.id;
  const epicType = project.types.find((type) => type.level === 'epic')?.id;
  const anna = (await get<{ user: { id: string } }>(page, '/me')).user.id;
  const create = async (
    title: string,
    more: { mine?: boolean; type?: string; epic?: boolean } = {},
  ) =>
    (
      await post(page, `/projects/${key}/issues`, {
        title,
        ...(more.epic ? { typeId: epicType } : more.type ? { typeId: typeId(more.type) } : {}),
        ...(more.mine ? { assigneeId: anna } : {}),
      })
    ).key as string;
  const driver = await create(DRIVER, { epic: true });
  const handover = await create(HANDOVER, { epic: true });
  const billing = await create(BILLING, { epic: true });
  const d: Seeded['d'] = [
    await create('Offline banner covers the Next stop button', { mine: true, type: 'Bug' }),
    await create('Compress photos before they queue'),
    await create('Sign-in survives a day without signal', { mine: true }),
    await create('Send signatures before photos'),
    await create('Keep the last route on the device', { mine: true }),
    await create('Clear the queue after sign-out', { mine: true, type: 'Bug' }),
  ];
  const h = await create('Show who handed over on the stop', { mine: true });
  const b: Seeded['b'] = [
    await create('Export in the customer’s time zone'),
    await create('Finance can rerun a month'),
  ];
  const n: Seeded['n'] = [
    await create('Screen reader skips the stop count', { mine: true }),
    await create('Nightly sync log is too noisy'),
    await create('Upgrade the map library', { mine: true }),
  ];
  const s: Seeded['s'] = [
    await create('Conflict screen when a stop changes twice', { mine: true }),
    await create('Handover report as a PDF'),
  ];
  const t = await create('Billing PDF shows the wrong month');
  await post(page, `/projects/${key}/order`, { keys: d, parent: driver });
  await post(page, `/projects/${key}/order`, { keys: [h], parent: handover });
  await post(page, `/projects/${key}/order`, { keys: b, parent: billing });
  // A sprint running from today (folded on the backlog, with Open board), then two planned after it, each beginning the day after the one before ends: their rows show in the sprint pane.
  const { today } = await get<{ today: string }>(page, `/projects/${key}/sprints`);
  type Planned = { sprints: { number: number; name: string }[] };
  // Each later sprint begins the day after the one before ends, as the API plans it with no first day (the demo seed's way).
  await post(page, `/projects/${key}/sprints`, { startDate: today });
  await post(page, `/projects/${key}/sprints`, {});
  const two = (await post(page, `/projects/${key}/sprints`, {})) as Planned;
  const [running, first, second] = two.sprints as [
    Seeded['first'],
    Seeded['first'],
    Seeded['second'],
  ];
  // One of Anna K.'s bugs in the running sprint, so Open board under "Bug, assigned to you" opens a board that shows a card.
  const r = await create('Depot gate scan freezes the driver app', { mine: true, type: 'Bug' });
  await post(page, `/projects/${key}/order`, { keys: [r], sprint: running.number });
  await post(page, `/projects/${key}/order`, { keys: s, sprint: first.number });
  await post(page, `/projects/${key}/order`, { keys: [t], sprint: second.number });
  return { key, driver, handover, billing, d, h, b, n, s, t, r, first, second };
}

/** The answer to the next `POST /order` or `/undo` of the project (registered before the gesture). */
const answered = (page: Page, key: string, what: 'order' | 'undo') =>
  page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      response.url().endsWith(`/api/v1/projects/${key}/${what}`),
  );

/** A group by the start of its fold's name (the epic's name, or "No epic"). */
const group = (page: Page, name: string): Locator =>
  page.locator('app-backlog-group').filter({
    has: page.getByRole('button', { name: new RegExp(`^${name}`) }),
  });
const sprintCard = (page: Page, name: string): Locator =>
  page.locator('app-sprint-card').filter({ has: page.getByRole('heading', { name }) });
const keysOf = (list: Locator) =>
  list
    .locator('li[data-key]')
    .evaluateAll((rows) => rows.map((row) => (row as HTMLElement).dataset['key']));
const folds = (page: Page) =>
  page
    .locator('app-backlog-group button.fold')
    .evaluateAll((buttons) => buttons.map((b) => b.querySelector('.name')?.textContent?.trim()));
const showing = (page: Page) => page.locator('app-backlog-filters');
const toast = (page: Page) => page.locator('app-toasts');
const words = (page: Page) => page.locator('li.wl-lifted .wl-says');
const field = (page: Page) => page.getByRole('searchbox', { name: 'Filter by title or key' });
/** The backlog's rows in the one order, unfiltered, as the API holds them: where a move put a row among the rows the filter hid. */
const order = async (page: Page, key: string, query = 'sprint=backlog') =>
  (
    await get<{ items: { key: string }[] }>(page, `/projects/${key}/issues?${query}&limit=100`)
  ).items.map((item) => item.key);

/** Picks the row `key` up by its body and brings it over (x, y), held still there; the caller reads the words under it, then lets go. */
async function lift(page: Page, key: string, to: () => Promise<{ x: number; y: number }>) {
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          document
            .getAnimations()
            .filter(
              (animation) =>
                animation.playState === 'running' &&
                animation.effect?.getComputedTiming().iterations !== Infinity,
            ).length,
      ),
    )
    .toBe(0);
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
  await expect.poll(to).toEqual(point);
}
/** The bottom quarter of a row: a drop after it. */
const below = (page: Page, key: string) => async () => {
  const box = (await page.locator(`li[data-key="${key}"]`).boundingBox())!;
  return { x: box.x + 120, y: box.y + (box.height * 3) / 4 };
};
const onHead = (page: Page, name: string) => async () => {
  const box = (await group(page, name).locator('div[listhead]').boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};
const onCard = (page: Page, name: string) => async () => {
  const box = (await sprintCard(page, name).locator('.drop').boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};
/** Move to of a row, by its Move to button from the keyboard (from the split a mouse drags, and the button shows only while it holds keyboard focus): the menu's item named `item`. */
async function moveTo(page: Page, key: string, item: string | RegExp): Promise<void> {
  await page.getByRole('button', { name: `Move ${key}` }).focus();
  await page.keyboard.press('Enter');
  const menu = page.getByRole('menu', { name: 'Move to' });
  await expect(menu).toBeVisible();
  await menu
    .getByRole('menuitem', typeof item === 'string' ? { name: item, exact: true } : { name: item })
    .click();
}

for (const viewport of [
  { width: 1440, height: 1000, touch: false },
  { width: 390, height: 844, touch: true },
] as const)
  for (const colorScheme of ['light', 'dark'] as const)
    test(`the backlog under a filter: the address, the Showing line, both panes and every move, ${colorScheme} at ${viewport.width}`, async ({
      browser,
    }) => {
      const context = await browser.newContext({
        viewport: { width: viewport.width, height: viewport.height },
        hasTouch: viewport.touch,
        colorScheme,
      });
      const page = await context.newPage();
      const key = `F${stamp}${viewport.width === 390 ? 'N' : 'W'}${colorScheme === 'dark' ? 'D' : 'L'}`;
      try {
        await signIn(page);
        const seeded = await seed(page, key);
        await walk(page, seeded, viewport.width);
        await viewer(browser, page, seeded, viewport.width, viewport.touch);
        const project = await get<{ configVersion: number }>(page, `/projects/${key}`);
        await post(page, `/projects/${key}/archive`, { version: project.configVersion });
      } finally {
        await context.close();
      }
    });

async function walk(page: Page, s: Seeded, width: number): Promise<void> {
  const wide = width >= 900;
  const [d1, d2, d3, d4, d5, d6] = s.d;

  // 1. A filtered address opens filtered, grouped: the pills show its values, both panes narrowed, the Showing line under the header.
  await page.goto(`/projects/${s.key}/backlog?type=Bug&assignee=me`);
  await expect(page.getByRole('heading', { level: 1, name: 'Backlog' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Type: Bug' })).toBeVisible();
  await expect(showing(page)).toContainText('Showing issues matching your filters.');
  await expect.poll(() => keysOf(group(page, DRIVER))).toEqual([d1, d6]);
  // The filtered-empty group folds to its head (name, key, share); its run says the sentence once, under the run's last group (polish 2, point 6).
  await expect(group(page, BILLING).locator('button.fold')).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  await expect(group(page, BILLING).locator('.share')).toBeVisible();
  await expect(group(page, BILLING)).not.toContainText(NOTHING);
  await expect(page.locator('.groups > .run').first()).toHaveText(NOTHING);
  // Unfolded by its fold it says the sentence itself; folded again it is the head alone.
  await group(page, BILLING).locator('button.fold').click();
  await expect(group(page, BILLING)).toContainText(NOTHING);
  await group(page, BILLING).locator('button.fold').click();
  await expect(group(page, BILLING).locator('button.fold')).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  await expect(sprintCard(page, s.first.name)).toContainText(NOTHING);
  await expect(page.getByRole('button', { name: 'Status', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Sprint', exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    width,
  );
  await checkAccessibility(page, `the grouped backlog under a filter at ${width}`);

  // 2. The switch keeps the address; One list shows the backlog's matching rows; a reload keeps both.
  const view = page.getByRole('group', { name: 'Backlog view' });
  await view.getByRole('button', { name: 'One list' }).click();
  await expect(page).toHaveURL(new RegExp(`/projects/${s.key}/backlog\\?type=Bug&assignee=me$`));
  await expect.poll(() => keysOf(page.locator('app-backlog-list#backlog'))).toEqual([d1, d6]);
  await page.reload();
  await expect.poll(() => keysOf(page.locator('app-backlog-list#backlog'))).toEqual([d1, d6]);
  await expect(page.getByRole('button', { name: 'Type: Bug' })).toBeVisible();
  await view.getByRole('button', { name: 'Grouped by epic' }).click();
  await expect.poll(() => folds(page)).toEqual([DRIVER, HANDOVER, BILLING, 'No epic']);

  // 3. Back and Forward step through two filter changes: the type cleared by its pill, then a text typed.
  await page.getByRole('button', { name: 'Clear the type filter' }).click();
  await expect(page).toHaveURL(new RegExp(`\\?assignee=me$`));
  await expect(showing(page)).toContainText('Showing issues assigned to you.');
  await expect.poll(() => keysOf(group(page, DRIVER))).toEqual([d1, d3, d5, d6]);
  await field(page).fill('survives');
  await expect(page).toHaveURL(new RegExp(`\\?text=survives&assignee=me$`));
  await expect.poll(() => keysOf(group(page, DRIVER))).toEqual([d3]);
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`\\?assignee=me$`));
  await expect.poll(() => keysOf(group(page, DRIVER))).toEqual([d1, d3, d5, d6]);
  await page.goForward();
  await expect(page).toHaveURL(new RegExp(`\\?text=survives&assignee=me$`));
  await page.goBack();
  await expect.poll(() => keysOf(group(page, DRIVER))).toEqual([d1, d3, d5, d6]);

  // 4. One epic alone: its tag in the line, Show all and Open the epic; the groups are its group alone.
  await page.goto(`/projects/${s.key}/backlog?epic=${s.driver}`);
  await expect(showing(page).locator('app-epic-shown')).toBeVisible();
  await expect(showing(page).getByRole('link', { name: 'Open the epic' })).toHaveAttribute(
    'href',
    `/issues/${s.driver}`,
  );
  await expect.poll(() => folds(page)).toEqual([DRIVER]);
  await checkAccessibility(page, `one epic shown at ${width}`);
  await showing(page).getByRole('button', { name: 'Show all' }).click();
  await expect(page).toHaveURL(new RegExp(`/projects/${s.key}/backlog$`));
  await expect(showing(page)).toHaveCount(0);
  await expect(field(page)).toBeFocused();

  // 5. An epic that is not one: its pill says "(not found)", the pane says the sentence once; only epics in Type: the pane says why and offers One list.
  await page.goto(`/projects/${s.key}/backlog?epic=${s.key}-9999`);
  await expect(page.getByRole('button', { name: `Epic: ${s.key}-9999 (not found)` })).toBeVisible();
  await expect(page.locator('app-backlog-group')).toHaveCount(0);
  await expect(page.locator('.pane .epics-failed')).toHaveText(NOTHING);
  await page.goto(`/projects/${s.key}/backlog?type=Epic`);
  await expect(
    page.getByText(
      'Epics head the groups and are never rows of them. One list shows them as rows.',
    ),
  ).toBeVisible();
  await expect.poll(() => folds(page)).toEqual([DRIVER, HANDOVER, BILLING, 'No epic']);
  await expect(page.locator('app-backlog-group li[data-key]')).toHaveCount(0);
  await checkAccessibility(page, `only epics in Type at ${width}`);
  await page.getByRole('button', { name: 'Show One list' }).click();
  await expect(view.getByRole('button', { name: 'One list' })).toBeFocused();
  await expect
    .poll(() => keysOf(page.locator('app-backlog-list#backlog')))
    .toEqual([s.driver, s.handover, s.billing]);
  await view.getByRole('button', { name: 'Grouped by epic' }).click();

  // 6. Alt+Arrow over hidden rows: d3 above d1 passes nobody's d2; at the first row shown, the filtered sentence.
  await page.goto(`/projects/${s.key}/backlog?assignee=me`);
  await expect.poll(() => keysOf(group(page, DRIVER))).toEqual([d1, d3, d5, d6]);
  await page.getByRole('link', { name: new RegExp(`^${d3} `) }).focus();
  let move = answered(page, s.key, 'order');
  await page.keyboard.press('Alt+ArrowUp');
  expect((await move).request().postDataJSON()).toEqual({ keys: [d3], sprint: null, before: d1 });
  await page.keyboard.press('Alt+ArrowUp');
  await expect(
    page.getByText(
      `${d3} is the first issue your filters show in ${DRIVER}. Move to sends it to another epic.`,
    ),
  ).toBeAttached();
  expect(await order(page, s.key, `sprint=backlog&epic=${s.driver}`)).toEqual([
    d3,
    d1,
    d2,
    d4,
    d5,
    d6,
  ]);

  // 7. A group's first-row item from its third row shown: "Above <key>", before that row.
  move = answered(page, s.key, 'order');
  await moveTo(page, d5, `Above ${d3}`);
  expect((await move).request().postDataJSON()).toEqual({ keys: [d5], sprint: null, before: d3 });
  await expect(page.getByText(`Moved ${d5} above ${d3}.`)).toBeAttached();

  // 8. One list: "To the top" from the first row shown goes above every hidden row.
  await view.getByRole('button', { name: 'One list' }).click();
  // One list reads its rows after the switch: the first row shown is known once they are drawn.
  await expect(page.locator('app-backlog-list#backlog li[data-key]').first()).toBeVisible();
  const first = (await keysOf(page.locator('app-backlog-list#backlog')))[0] as string;
  move = answered(page, s.key, 'order');
  await moveTo(page, first, 'To the top');
  expect((await move).request().postDataJSON()).toEqual({ keys: [first], sprint: null, at: 'top' });
  await expect.poll(() => order(page, s.key).then((keys) => keys[0])).toBe(first);
  await view.getByRole('button', { name: 'Grouped by epic' }).click();

  if (wide) {
    // 9. A drag between two shown rows with hidden rows between them lands directly after the named row; Undo puts it back exactly. Steps 6 and 7 left Driver app as d5, d3, d1, d2, d4, d6: "assigned to you" shows d5, d3, d1, d6, and nobody's d2 and d4 lie hidden between d1 and d6.
    await page.goto(`/projects/${s.key}/backlog?assignee=me`);
    await expect.poll(() => keysOf(group(page, DRIVER))).toEqual([d5, d3, d1, d6]);
    const before = await order(page, s.key, `sprint=backlog&epic=${s.driver}`);
    expect(before).toEqual([d5, d3, d1, d2, d4, d6]);
    await lift(page, d5, below(page, d1));
    await expect(words(page)).toHaveText(`After ${d1}`);
    move = answered(page, s.key, 'order');
    await page.mouse.up();
    expect((await move).request().postDataJSON()).toEqual({ keys: [d5], sprint: null, after: d1 });
    await expect(toast(page)).toContainText(`Moved ${d5} below ${d1}.`);
    expect(await order(page, s.key, `sprint=backlog&epic=${s.driver}`)).toEqual([
      d3,
      d1,
      d5,
      d2,
      d4,
      d6,
    ]);
    const undo = answered(page, s.key, 'undo');
    await toast(page).getByRole('button', { name: 'Undo' }).click();
    expect((await undo).ok()).toBe(true);
    expect(await order(page, s.key, `sprint=backlog&epic=${s.driver}`)).toEqual(before);

    // 10. Into a planned sprint between shown rows: the ghost and the toast name the anchor; into the filtered-empty sprint, its bottom.
    await page.goto(`/projects/${s.key}/backlog?assignee=me`);
    await lift(page, d5, below(page, s.s[0]));
    await expect(words(page)).toHaveText(`Into ${s.first.name}, after ${s.s[0]}`);
    move = answered(page, s.key, 'order');
    await page.mouse.up();
    expect((await move).request().postDataJSON()).toEqual({
      keys: [d5],
      sprint: s.first.number,
      after: s.s[0],
    });
    await expect(toast(page)).toContainText(`Moved ${d5} to ${s.first.name}, below ${s.s[0]}.`);
    await lift(page, d1, onCard(page, s.second.name));
    await expect(words(page)).toHaveText(`Into ${s.second.name}, at its bottom`);
    move = answered(page, s.key, 'order');
    await page.mouse.up();
    expect((await move).request().postDataJSON()).toEqual({
      keys: [d1],
      sprint: s.second.number,
      at: 'bottom',
    });
    expect(await order(page, s.key, `sprint=${s.second.number}`)).toEqual([s.t, d1]);

    // 11. Into "No epic" between two shown rows: "Leaves its epic, above <key>".
    await lift(page, d3, async () => {
      const box = (await page.locator(`li[data-key="${s.n[2]}"]`).boundingBox())!;
      return { x: box.x + 120, y: box.y + box.height / 4 };
    });
    await expect(words(page)).toHaveText(`Leaves its epic, above ${s.n[2]}`);
    move = answered(page, s.key, 'order');
    await page.mouse.up();
    expect((await move).request().postDataJSON()).toEqual({
      keys: [d3],
      sprint: null,
      before: s.n[2],
      parent: null,
    });
    await expect(toast(page)).toContainText(`${d3} left its epic, above ${s.n[2]}.`);

    // 12. A join on the filtered-empty group's head keeps its place.
    await lift(page, s.n[0], onHead(page, BILLING));
    await expect(words(page)).toHaveText(`Joins ${BILLING}, keeps its place`);
    move = answered(page, s.key, 'order');
    await page.mouse.up();
    expect((await move).request().postDataJSON()).toEqual({
      keys: [s.n[0]],
      sprint: null,
      parent: s.billing,
    });
    await expect(toast(page)).toContainText(
      `${s.n[0]} joined ${BILLING}, at its place in your order.`,
    );
  }

  // 13. A filter change while Undo stands (Move to into another epic offers it at both widths): the toast goes with it, nothing is said.
  await page.goto(`/projects/${s.key}/backlog?assignee=me`);
  await expect.poll(() => keysOf(group(page, HANDOVER))).toEqual([s.h]);
  move = answered(page, s.key, 'order');
  await moveTo(page, s.h, new RegExp(`^${BILLING}`));
  await move;
  await expect(toast(page).getByRole('button', { name: 'Undo' })).toBeVisible();
  // The assignee pill is a group of faces with no clear button: Me's face turns the filter off.
  await page.getByRole('button', { name: 'Show issues assigned to Me' }).click();
  await expect(toast(page).getByRole('button', { name: 'Undo' })).toHaveCount(0);
  await expect(page.getByText(/changed meanwhile/)).toHaveCount(0);

  // 14. New issue under a filter that hides it: the issue list's toast, no row.
  await page.goto(`/projects/${s.key}/backlog?assignee=me`);
  await createIssue(page, 'Driver list sorts by surname');
  await expect(toast(page)).toContainText(/Created [A-Z0-9]+-\d+\. It is hidden by your filters\./);
  await expect(page.getByRole('link', { name: /Driver list sorts by surname/ })).toHaveCount(0);

  // 16. A failed update: the rows stay, the line says it with Try again, which recovers.
  let fail = true;
  await page.route(
    `**/api/v1/projects/${s.key}/issues?sprint=${s.first.number}&type=Bug*`,
    (route) =>
      fail
        ? route.fulfill({ status: 500, json: { statusCode: 500, code: 'internal', message: 'x' } })
        : route.continue(),
  );
  await page.getByRole('button', { name: 'Type', exact: true }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Bug', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(showing(page).getByRole('alert')).toHaveText('The backlog could not be updated.');
  await expect(showing(page)).toContainText('Showing issues assigned to you.');
  await checkAccessibility(page, `a failed update at ${width}`);
  fail = false;
  await showing(page).getByRole('button', { name: 'Try again' }).click();
  await expect(showing(page).getByRole('alert')).toHaveCount(0);
  await expect(showing(page)).toContainText('Showing issues matching your filters.');
  await page.unroute(`**/api/v1/projects/${s.key}/issues?sprint=${s.first.number}&type=Bug*`);

  // 17. Open board on the folded running sprint carries the filter: the board's keys of the address, and the board opens showing them, its Showing line saying so.
  const open = page.getByRole('link', { name: 'Open board' });
  await expect(open).toHaveAttribute('href', /\?scope=sprint&type=Bug&assignee=me$/);
  await open.click();
  await expect(page).toHaveURL(
    new RegExp(`/projects/${s.key}/board\\?scope=sprint&type=Bug&assignee=me$`),
  );
  await expect(page.getByRole('button', { name: 'Type: Bug' })).toBeVisible();
  await expect(page.locator(`li[data-key="${s.r}"]`)).toBeVisible();
  await expect(page.locator('p.summary')).toContainText('Showing issues matching your filters.');
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`/projects/${s.key}/backlog\\?type=Bug&assignee=me$`));
  await expect(showing(page)).toContainText('Showing issues matching your filters.');

  // 18. No horizontal scroll; Clear filters goes back to everything and puts focus in the field.
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    width,
  );
  await showing(page).getByRole('button', { name: 'Clear filters' }).click();
  await expect(page).toHaveURL(new RegExp(`/projects/${s.key}/backlog$`));
  await expect(showing(page)).toHaveCount(0);
  await expect(field(page)).toBeFocused();
}

/** A Viewer (Olek B.) reads a filtered-empty sprint's sentence, and moves nothing. */
async function viewer(
  browser: Browser,
  anna: Page,
  s: Seeded,
  width: number,
  touch: boolean,
): Promise<void> {
  const run = stampNow().toString(36);
  const context = await browser.newContext({
    viewport: { width, height: touch ? 844 : 1000 },
    hasTouch: touch,
  });
  try {
    const olek = await context.newPage();
    await signIn(olek, `olek.b.${run}@example.com`, `Olek B. ${run}`);
    const olekId = (await get<{ user: { id: string } }>(olek, '/me')).user.id;
    const set = await anna.request.put(`/api/v1/projects/${s.key}/members/${olekId}`, {
      data: { role: 'Viewer' },
      headers: origin(anna),
    });
    expect(set.ok()).toBe(true);
    await olek.goto(`/projects/${s.key}/backlog?assignee=me`);
    await expect(sprintCard(olek, s.second.name)).toContainText(NOTHING);
    await expect(olek.getByRole('button', { name: /^Move / })).toHaveCount(0);
    await checkAccessibility(olek, `a Viewer's filtered backlog at ${width}`);
  } finally {
    await context.close();
  }
}

test('the backlog under a filter and reduced motion: a filter change and a move run no animation', async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  const key = `F${stamp}R`;
  try {
    await signIn(page);
    const s = await seed(page, key);
    await page.goto(`/projects/${key}/backlog?assignee=me`);
    await expect.poll(() => keysOf(group(page, DRIVER))).toEqual([s.d[0], s.d[2], s.d[4], s.d[5]]);
    await page.getByRole('button', { name: 'Show issues assigned to Me' }).click();
    await expect.poll(() => keysOf(group(page, DRIVER))).toEqual([...s.d]);
    expect(await moving(page)).toEqual([]);
    await page.getByRole('link', { name: new RegExp(`^${s.d[1]} `) }).focus();
    const move = answered(page, key, 'order');
    await page.keyboard.press('Alt+ArrowUp');
    await move;
    expect(await moving(page)).toEqual([]);
    const project = await get<{ configVersion: number }>(page, `/projects/${key}`);
    await post(page, `/projects/${key}/archive`, { version: project.configVersion });
  } finally {
    await context.close();
  }
});

test('the backlog under a filter: Show more reads the next page of the filtered group, in the one order', async ({
  browser,
}) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  const key = `F${stamp}M`;
  try {
    await signIn(page);
    await post(page, '/projects', {
      key,
      name: 'Depot floor',
      template: 'software',
      visibility: 'organisation',
    });
    const project = await get<{ types: { id: string; level: string }[] }>(page, `/projects/${key}`);
    const epicType = project.types.find((type) => type.level === 'epic')?.id;
    const anna = (await get<{ user: { id: string } }>(page, '/me')).user.id;
    const create = async (title: string, more: object = {}) =>
      (await post(page, `/projects/${key}/issues`, { title, ...more })).key as string;
    const epic = await create('Floor scanners', { typeId: epicType });
    // Twenty-four of Anna K.'s with one of nobody's after every sixth: under "assigned to you" the group's first page is twenty rows, and four are left for Show more.
    const all: string[] = [];
    const mine: string[] = [];
    for (let index = 1; index <= 24; index++) {
      const own = await create(`Scanner bay ${index} reads the pallet label`, { assigneeId: anna });
      all.push(own);
      mine.push(own);
      if (index % 6 === 0) all.push(await create(`Scanner bay ${index} spare battery`));
    }
    await post(page, `/projects/${key}/order`, { keys: all, parent: epic });

    const more = page.waitForResponse(
      (response) =>
        response.url().includes(`/api/v1/projects/${key}/issues?sprint=backlog&epic=${epic}`) &&
        response.url().includes('cursor='),
    );
    await page.goto(`/projects/${key}/backlog?assignee=me`);
    const floor = group(page, 'Floor scanners');
    await expect.poll(() => keysOf(floor)).toEqual(mine.slice(0, 20));
    await floor.getByRole('button', { name: 'Show more' }).click();
    const answer = await more;
    expect(new URL(answer.url()).searchParams.get('assignee')).toBe('me');
    await expect.poll(() => keysOf(floor)).toEqual(mine);
    await expect(floor.getByRole('button', { name: 'Show more' })).toHaveCount(0);
    // Nobody's rows stay hidden, and the line still says the filter.
    await expect(showing(page)).toContainText('Showing issues assigned to you.');
    await post(page, `/projects/${key}/archive`, {
      version: (await get<{ configVersion: number }>(page, `/projects/${key}`)).configVersion,
    });
  } finally {
    await context.close();
  }
});
