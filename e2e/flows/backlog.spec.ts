import { expect, test, type Locator, type Page } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import { oneList } from '../backlog-view.js';
import { createIssue, heldAtMost } from '../issues.js';
import { stampNow } from '../stamp.js';
import { reduceMotion } from '../motion.js';

// The flows share one database during a run and nothing deletes a project: the flow makes a project of its own through the API, as the other flows do, and archives it at the end (the one tidying the product allows).
const KEY = `B${stampNow().toString(36).toUpperCase().slice(-7)}`;
const SYNC = 'Sync stalls when the device clock changes';
const CREW = 'Crew switcher in the header';
const MAP = 'Dark map style';
const ROUTE = 'Route sheet opens without a signal';
const DEPOT = 'Depot picker remembers the last depot';
const PLANNED = 'Fuel card report shows Sunday on Monday';

async function signIn(page: Page): Promise<void> {
  await page.goto('/sign-in');
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  await page.getByLabel('Email', { exact: true }).fill('anna@example.com');
  await page.getByLabel('Name', { exact: true }).fill('Anna K.');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
}

const origin = (page: Page) => ({ origin: new URL(page.url()).origin });

// One list's flows (epics plan Task 3.5): the view set to One list in the setup.
test.beforeEach(({ page }) => oneList(page));

/** Moves are shown at once and sent after: wait for the answer to the move a key press or a click sends (registered before it). */
const placed = (page: Page) =>
  page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      response.url().endsWith(`/api/v1/projects/${KEY}/order`),
  );
const sprintCommand = (page: Page) =>
  page.waitForResponse(
    (response) =>
      response.request().method() !== 'GET' &&
      response.url().includes(`/api/v1/projects/${KEY}/sprints`),
  );

/** The titles a list shows, in order: each row's link is named by its key and title. */
const titles = async (list: Locator): Promise<string[]> =>
  (await list.getByRole('link').allTextContents()).map((name) =>
    name.replace(new RegExp(`^\\s*${KEY}-\\d+\\s*`), '').trim(),
  );
/** The titles of a sprint's issues in the one order, read from the API: the active sprint is folded in the backlog, its rows on the board (plan P2B decision 33). */
const inSprint = async (page: Page, number: number): Promise<string[]> =>
  (
    (await (await page.request.get(`/api/v1/projects/${KEY}/issues?sprint=${number}`)).json()) as {
      items: { title: string }[];
    }
  ).items.map((item) => item.title);
const backlog = (page: Page) => page.getByRole('list', { name: 'Backlog' });
const row = (page: Page, title: string) =>
  page.getByRole('link', { name: new RegExp(`^${KEY}-\\d+ ${title}`) });

async function openBacklog(page: Page): Promise<void> {
  await page.goto(`/projects/${KEY}/backlog`);
  await expect(page.getByRole('heading', { level: 1, name: 'Backlog' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Sprints' })).toBeVisible();
}

test('the backlog: added, reordered with the keyboard, the mouse and Move to, planned into sprints, a sprint ended early, at 390 px, in light and dark', async ({
  page,
}) => {
  await signIn(page);
  const created = await page.request.post('/api/v1/projects', {
    data: { key: KEY, name: 'Fleet', template: 'software', visibility: 'organisation' },
    headers: origin(page),
  });
  expect(created.ok()).toBe(true);

  // 1. Backlog from the project nav; three issues through the New issue dialog land in that order.
  await page.goto(`/projects/${KEY}/issues`);
  await page
    .getByRole('navigation', { name: 'Project' })
    .getByRole('link', { name: 'Backlog' })
    .click();
  await expect(page).toHaveURL(new RegExp(`/projects/${KEY}/backlog$`));
  await expect(page.getByRole('heading', { level: 1, name: 'Backlog' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 3, name: 'No sprint planned' })).toBeVisible();
  for (const title of [SYNC, CREW, MAP]) {
    await createIssue(page, title);
    await expect(row(page, title)).toBeVisible();
  }
  await expect.poll(() => titles(backlog(page))).toEqual([SYNC, CREW, MAP]);
  await checkAccessibility(page, 'the backlog with three issues and no sprint');

  // 2. With the keyboard alone: Alt+ArrowUp twice on the third row's link moves it to the top, and it stays there.
  await row(page, MAP).focus();
  let move = placed(page);
  await page.keyboard.press('Alt+ArrowUp');
  expect((await move).ok()).toBe(true);
  await expect(row(page, MAP)).toBeFocused();
  move = placed(page);
  await page.keyboard.press('Alt+ArrowUp');
  expect((await move).ok()).toBe(true);
  await expect.poll(() => titles(backlog(page))).toEqual([MAP, SYNC, CREW]);
  // At the top, a third press sends nothing and says so.
  await page.keyboard.press('Alt+ArrowUp');
  await expect(page.getByText(`${KEY}-3 is already at the top.`)).toBeAttached();
  await page.reload();
  await expect.poll(() => titles(backlog(page))).toEqual([MAP, SYNC, CREW]);

  // 3. Plan a sprint from today (the organisation's day, as the server reads it), two weeks, with a goal.
  const today = (
    (await (await page.request.get(`/api/v1/projects/${KEY}/sprints`)).json()) as {
      today: string;
    }
  ).today;
  await page.getByRole('button', { name: 'Plan a sprint' }).click();
  const plan = page.getByRole('dialog', { name: 'Plan a sprint' });
  await expect(plan).toBeVisible();
  await plan.getByLabel('First day').fill(today);
  await plan.getByLabel('Goal').fill('First pilot');
  await checkAccessibility(page, 'the backlog with the plan dialog open');
  let command = sprintCommand(page);
  await plan.getByRole('button', { name: 'Plan sprint' }).click();
  expect((await command).ok()).toBe(true);
  await expect(plan).toHaveCount(0);
  const first = page
    .locator('app-sprint-card')
    .filter({ has: page.getByRole('heading', { name: 'Sprint 1', exact: true }) });
  await expect(first.getByText('active', { exact: true })).toBeVisible();
  await expect(first.getByText('First pilot')).toBeVisible();
  // One unit in the meter's name and the days left: a working day shows today's bar, a weekend says so.
  await expect(
    first.getByRole('img', {
      name: /^(Working day 1 of \d+|Weekend, \d+ of \d+ working days left)$/,
    }),
  ).toBeVisible();
  await expect(first.getByText(/^\d+ working days left$/)).toBeVisible();
  // Active, it is folded to its header: its rows are on the board.
  await expect(first.getByRole('link', { name: 'Open board' })).toHaveAttribute(
    'href',
    `/projects/${KEY}/board?scope=sprint`,
  );

  // 4. Move to: Tab from the row's link to its handle, Enter, the sprint; the row lands in the sprint and stays there, and focus goes to the folded sprint's heading.
  await row(page, CREW).focus();
  await page.keyboard.press('Tab');
  const handle = page.getByRole('button', { name: `Move ${KEY}-2` });
  await expect(handle).toBeFocused();
  await page.keyboard.press('Enter');
  const menu = page.getByRole('menu', { name: 'Move to' });
  await expect(menu).toBeVisible();
  await checkAccessibility(page, 'the backlog with Move to open');
  move = placed(page);
  await menu.getByRole('menuitem', { name: 'Sprint 1 · active' }).click();
  expect((await move).ok()).toBe(true);
  await expect.poll(() => titles(backlog(page))).toEqual([MAP, SYNC]);
  await expect(
    page.getByRole('heading', { level: 3, name: 'Sprint 1', exact: true }),
  ).toBeFocused();
  expect(await inSprint(page, 1)).toEqual([CREW]);
  await page.reload();
  await expect.poll(() => titles(backlog(page))).toEqual([MAP, SYNC]);

  // 5. Real pointer drags in the board's language: a row is picked up anywhere on its body (here on its title), its live preview stands at the slot under the pointer before the release, and the release writes; Escape and a release outside every list put it back and write nothing.
  let writes = 0;
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().endsWith(`/api/v1/projects/${KEY}/order`))
      writes++;
  });
  /** Picks the row `title` up by its body and moves the pointer to (x, y) in steps, holding it there; the caller lets go or presses Escape. */
  const liftRow = async (title: string, to: () => Promise<{ x: number; y: number }>) => {
    const from = await page
      .locator('li[data-key]')
      .filter({ has: row(page, title) })
      .boundingBox();
    expect(from).toBeTruthy();
    const x = from!.x + from!.width * 0.5;
    const y = from!.y + from!.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + 8, { steps: 2 });
    await expect(page.locator('li.wl-ghost')).toHaveCount(1);
    const point = await to();
    await page.mouse.move(point.x, point.y + 8, { steps: 20 });
    await page.mouse.move(point.x, point.y, { steps: 4 });
  };
  const rowBox = async (title: string) => {
    const box = await page
      .locator('li[data-key]')
      .filter({ has: row(page, title) })
      .boundingBox();
    expect(box).toBeTruthy();
    return box!;
  };
  // Within the backlog, Sync stalls held over the top half of Dark map style: its preview stands above that row, then the release lands it there.
  move = placed(page);
  await liftRow(SYNC, async () => {
    const box = await rowBox(MAP);
    return { x: box.x + 80, y: box.y + 6 };
  });
  const preview = page.locator('app-backlog-list li.wl-preview');
  await expect(preview).toHaveCount(1);
  await expect(preview.getByText('Lands here')).toBeVisible();
  expect(
    await preview.evaluate(
      (el) => (el.nextElementSibling as HTMLElement | null)?.dataset['key'] ?? null,
    ),
  ).toBe(`${KEY}-3`);
  await page.mouse.up();
  const above = await move;
  expect(above.ok()).toBe(true);
  expect(above.request().postDataJSON()).toEqual({
    keys: [`${KEY}-1`],
    sprint: null,
    before: `${KEY}-3`,
  });
  await expect.poll(() => titles(backlog(page))).toEqual([SYNC, MAP]);
  // The click the release makes opens nothing, and focus is on the row in its new place.
  await expect(page).toHaveURL(new RegExp(`/projects/${KEY}/backlog`));
  await expect(row(page, SYNC)).toBeFocused();
  await expect(page.locator('li.wl-preview, li.wl-ghost, li.wl-lifted')).toHaveCount(0);
  await page.reload();
  await expect.poll(() => titles(backlog(page))).toEqual([SYNC, MAP]);
  // Let go outside every list (over the page header): it flies back, nothing is written.
  const before = writes;
  await liftRow(MAP, async () => {
    const box = await page.getByRole('heading', { level: 1, name: 'Backlog' }).boundingBox();
    return { x: box!.x + 20, y: box!.y + box!.height / 2 };
  });
  await expect(preview).toHaveCount(0);
  await page.mouse.up();
  await expect(page.locator('li.wl-lifted')).toHaveCount(0);
  await expect(row(page, MAP)).toBeFocused();
  // Escape over the folded sprint, which lights and shows the row in it: it flies back, nothing is written.
  await liftRow(MAP, async () => {
    const box = await first.getByRole('heading', { name: 'Sprint 1', exact: true }).boundingBox();
    return { x: box!.x + 90, y: box!.y + box!.height / 2 };
  });
  await expect(first.locator('.card.wl-lit')).toHaveCount(1);
  await expect(first.locator('li.wl-preview').getByText('Lands here')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(page.locator('li.wl-lifted')).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`/projects/${KEY}/backlog`));
  await expect(row(page, MAP)).toBeFocused();
  await page.waitForTimeout(300);
  expect(writes).toBe(before);
  await expect.poll(() => titles(backlog(page))).toEqual([SYNC, MAP]);
  // Onto the folded sprint's header: it lands at the sprint's bottom.
  move = placed(page);
  await liftRow(SYNC, async () => {
    const box = await first.getByRole('heading', { name: 'Sprint 1', exact: true }).boundingBox();
    expect(box).toBeTruthy();
    return { x: box!.x + 90, y: box!.y + box!.height / 2 };
  });
  await page.mouse.up();
  expect((await move).ok()).toBe(true);
  await expect.poll(() => titles(backlog(page))).toEqual([MAP]);
  expect(await inSprint(page, 1)).toEqual([CREW, SYNC]);

  // 6. The moved issue says its sprint in the Details rail and the move in its activity; the Sprint row plans it with the keyboard.
  await page.goto(`/issues/${KEY}-1`);
  await expect(page.getByRole('heading', { level: 1, name: SYNC })).toBeVisible();
  const sprintRow = page.getByRole('button', { name: 'Sprint: Sprint 1 · active' });
  await expect(sprintRow).toBeVisible();
  const activity = page.getByRole('list', { name: 'Activity' });
  await expect(activity.getByText('moved this to Sprint 1', { exact: true })).toBeVisible();
  await sprintRow.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('option', { name: 'Sprint 1 · active' })).toBeFocused();
  await checkAccessibility(page, 'the issue page with the Sprint row open');
  move = placed(page);
  await page.keyboard.press('Home');
  await page.keyboard.press('Enter');
  expect((await move).ok()).toBe(true);
  await expect(page.getByRole('button', { name: 'Sprint: Backlog' })).toBeFocused();
  await expect(
    activity.getByText('moved this from Sprint 1 to the backlog', { exact: true }),
  ).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('option', { name: 'Backlog' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('option', { name: 'Sprint 1 · active' })).toBeFocused();
  move = placed(page);
  await page.keyboard.press('Enter');
  expect((await move).ok()).toBe(true);
  await expect(sprintRow).toBeFocused();

  // 7. Plan next sprint: it says when it begins; its tally shows once an issue with a size is in it.
  await openBacklog(page);
  command = sprintCommand(page);
  await page.getByRole('button', { name: 'Plan next sprint' }).click();
  const next = page.getByRole('dialog', { name: 'Plan next sprint' });
  await expect(next).toBeVisible();
  await next.getByRole('button', { name: 'Plan sprint' }).click();
  expect((await command).ok()).toBe(true);
  const second = page
    .locator('app-sprint-card')
    .filter({ has: page.getByRole('heading', { name: 'Sprint 2', exact: true }) });
  await expect(second.getByText(/^Begins when Sprint 1 ends on /)).toBeVisible();
  await expect(second.getByRole('img', { name: /^Sizes:/ })).toHaveCount(0);
  // Enter on the row's link goes to the page (a plain click previews it: issue preview, delivery 4a).
  await row(page, MAP).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: MAP })).toBeVisible();
  const sized = page.waitForResponse(
    (response) =>
      response.request().method() === 'PATCH' && response.url().includes(`/issues/${KEY}-3`),
  );
  await page.getByRole('button', { name: 'Size: None' }).click();
  await page.getByRole('option', { name: 'Medium' }).click();
  expect((await sized).ok()).toBe(true);
  await openBacklog(page);
  await row(page, MAP).focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  move = placed(page);
  await page
    .getByRole('menu', { name: 'Move to' })
    .getByRole('menuitem', { name: 'Sprint 2' })
    .click();
  expect((await move).ok()).toBe(true);
  await expect(second.getByRole('img', { name: 'Sizes: medium 1' })).toBeVisible();
  await checkAccessibility(page, 'the backlog with an active and a planned sprint');

  // 8. End sprint now: the next sprint runs from today with the unfinished issues, and the notice says the first ended.
  await first.getByRole('button', { name: 'More for Sprint 1' }).click();
  await page.getByRole('menuitem', { name: 'End sprint now' }).click();
  const confirm = page.getByRole('dialog', { name: 'End Sprint 1 now?' });
  await expect(confirm).toContainText(
    'Unfinished issues move to Sprint 2, and Sprint 2 begins today.',
  );
  await expect(confirm.getByRole('button', { name: 'Cancel' })).toBeFocused();
  command = sprintCommand(page);
  await confirm.getByRole('button', { name: 'End sprint' }).click();
  expect((await command).ok()).toBe(true);
  await expect(confirm).toHaveCount(0);
  // Ended early, it ended today, written as the backlog page writes a day (formatDay: "Mon 23 Nov").
  const day = new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).formatToParts(new Date(`${today}T00:00:00Z`));
  const part = (type: string) => day.find((each) => each.type === type)?.value ?? '';
  await expect(
    page
      .getByRole('region', { name: 'Sprints' })
      .getByText(`Sprint 1 ended on ${part('weekday')} ${part('day')} ${part('month')}.`, {
        exact: true,
      }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { level: 3, name: 'Sprint 1', exact: true })).toHaveCount(
    0,
  );
  await expect(second.getByText('active', { exact: true })).toBeVisible();
  await expect.poll(async () => (await inSprint(page, 2)).sort()).toEqual([CREW, MAP, SYNC].sort());
  await expect(second.getByRole('link', { name: 'Open board' })).toBeVisible();

  // 9. At 390 × 844: no sideways scroll, the handles are buttons, and Move up in a row's menu moves it one place (two new issues in the backlog: the running sprint is folded).
  await page.setViewportSize({ width: 390, height: 844 });
  for (const title of [ROUTE, DEPOT]) {
    await createIssue(page, title);
    await expect(row(page, title)).toBeVisible();
  }
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(390);
  const order = await titles(backlog(page));
  const last = order.at(-1) ?? '';
  await row(page, last).focus();
  await page.keyboard.press('Tab');
  await expect(page.locator(':focus')).toHaveAttribute('aria-haspopup', 'menu');
  await page.keyboard.press('Enter');
  move = placed(page);
  await page
    .getByRole('menu', { name: 'Move to' })
    .getByRole('menuitem', { name: 'Move up' })
    .click();
  expect((await move).ok()).toBe(true);
  await expect
    .poll(() => titles(backlog(page)))
    .toEqual([...order.slice(0, -2), last, order.at(-2)]);
  await checkAccessibility(page, 'the backlog at 390 px');

  // 10. New issue straight into a sprint: C opens the dialog, Escape after typing asks first and Keep writing stays, the Sprint row places it, Ctrl+Enter creates, the toast names it and focus goes back.
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.getByRole('heading', { level: 1, name: 'Backlog' }).click();
  await page.keyboard.press('c');
  const dialog = page.getByRole('dialog', { name: 'New issue' });
  await expect(dialog.getByRole('textbox', { name: 'Title' })).toBeFocused();
  await dialog.getByRole('textbox', { name: 'Title' }).fill(PLANNED);
  await page.keyboard.press('Escape');
  const guard = page.getByRole('dialog', { name: 'Discard this issue?' });
  await guard.getByRole('button', { name: 'Keep writing' }).click();
  await expect(guard).toHaveCount(0);
  await dialog.getByRole('button', { name: /^Sprint:/ }).click();
  await page.getByRole('option', { name: /^Sprint 2/ }).click();
  await expect(dialog.getByRole('button', { name: /^Sprint: Sprint 2/ })).toBeVisible();
  await checkAccessibility(page, 'the New issue dialog');
  const createdIssue = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      response.url().endsWith(`/api/v1/projects/${KEY}/issues`),
  );
  move = placed(page);
  await page.keyboard.press('Control+Enter');
  expect((await createdIssue).ok()).toBe(true);
  expect((await move).ok()).toBe(true);
  await expect(dialog).toHaveCount(0);
  const toast = page.getByRole('status').filter({ hasText: /Created \w+-\d+\./ });
  await expect(toast.getByRole('link', { name: 'Open' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'New issue' })).toBeFocused();
  await expect.poll(() => inSprint(page, 2)).toContain(PLANNED);

  // Tidy up: archive the flow's project, so it leaves the project list's active rows.
  const project = (await (await page.request.get(`/api/v1/projects/${KEY}`)).json()) as {
    configVersion: number;
  };
  const archived = await page.request.post(`/api/v1/projects/${KEY}/archive`, {
    data: { version: project.configVersion },
    headers: origin(page),
  });
  expect(archived.ok()).toBe(true);
});

test('scrolls the page while a row is dragged near the window’s edge, faster nearer it, never far from it, slowly under reduced motion, stopped by Escape, and drops where the preview showed', async ({
  page,
}) => {
  const key = `S${stampNow().toString(36).toUpperCase().slice(-7)}`;
  await signIn(page);
  const created = await page.request.post('/api/v1/projects', {
    data: { key, name: 'Depot floor', template: 'software', visibility: 'organisation' },
    headers: origin(page),
  });
  expect(created.ok()).toBe(true);
  try {
    for (let n = 1; n <= 16; n++) {
      const issue = await page.request.post(`/api/v1/projects/${key}/issues`, {
        data: { title: `Gate scanner reading ${n}` },
        headers: origin(page),
      });
      expect(issue.ok()).toBe(true);
    }
    // A window shorter than the list: the page is the scroller.
    await page.setViewportSize({ width: 1280, height: 520 });
    await page.goto(`/projects/${key}/backlog`);
    await expect(page.getByRole('heading', { level: 1, name: 'Backlog' })).toBeVisible();
    const rows = page.getByRole('list', { name: 'Backlog' }).locator('li[data-key]');
    await expect(rows).toHaveCount(16);
    const height = 520;
    const scrollY = () => page.evaluate(() => Math.round(window.scrollY));
    const end = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
    expect(end).toBeGreaterThan(200);
    let order: { keys: string[]; after?: string; before?: string } | null = null;
    page.on('request', (request) => {
      if (request.method() === 'POST' && request.url().endsWith(`/api/v1/projects/${key}/order`))
        order = request.postDataJSON();
    });
    const lift = async (rowKey: string) => {
      await page.locator(`li[data-key="${rowKey}"]`).scrollIntoViewIfNeeded();
      const box = await page.locator(`li[data-key="${rowKey}"]`).boundingBox();
      expect(box).toBeTruthy();
      const at = { x: box!.x + box!.width / 2, y: box!.y + box!.height / 2 };
      await page.mouse.move(at.x, at.y);
      await page.mouse.down();
      await page.mouse.move(at.x, at.y + 8, { steps: 2 });
      await expect(page.locator('li.wl-ghost')).toHaveCount(1);
      return at.x;
    };

    // Far from every edge (the window's middle), a held row scrolls nothing.
    const x = await lift(`${key}-1`);
    await page.mouse.move(x, height / 2, { steps: 10 });
    await page.waitForTimeout(800);
    expect(await scrollY()).toBe(0);
    // Near the window's bottom it scrolls down, faster nearer the edge.
    await page.mouse.move(x, height - 50, { steps: 6 });
    await expect.poll(scrollY).toBeGreaterThan(0);
    const slowFrom = await scrollY();
    await page.waitForTimeout(500);
    const slow = (await scrollY()) - slowFrom;
    await page.mouse.move(x, height - 4, { steps: 3 });
    const fastFrom = await scrollY();
    await page.waitForTimeout(500);
    const fast = (await scrollY()) - fastFrom;
    expect(fast).toBeGreaterThan(slow);
    // Out of the band it stops, and the drop lands where the preview stands.
    await page.mouse.move(x, height / 2, { steps: 6 });
    await page.waitForTimeout(400);
    const still = await scrollY();
    await page.waitForTimeout(400);
    expect(await scrollY()).toBe(still);
    const shown = await page.locator('app-backlog-list li.wl-preview').evaluate((preview) => {
      const near = (step: 'previousElementSibling' | 'nextElementSibling') => {
        let each = preview[step] as HTMLElement | null;
        while (each && (each.hidden || !each.matches('li[data-key]')))
          each = each[step] as HTMLElement | null;
        return each?.dataset['key'];
      };
      return { above: near('previousElementSibling'), below: near('nextElementSibling') };
    });
    expect(shown.above ?? shown.below).toBeTruthy();
    const sent = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        response.url().endsWith(`/api/v1/projects/${key}/order`),
    );
    await page.mouse.up();
    expect((await sent).ok()).toBe(true);
    expect(order).toMatchObject(
      shown.above
        ? { keys: [`${key}-1`], after: shown.above }
        : { keys: [`${key}-1`], before: shown.below },
    );
    // The drop's toast, with Undo, stays at the window's foot: dismissed, so no later pick-up lands on it.
    await page
      .getByRole('status')
      .filter({ hasText: `Moved ${key}-1` })
      .getByRole('button', { name: 'Dismiss' })
      .click();

    // Up at the window's top it scrolls back up; Escape stops it, puts the row back and writes nothing.
    order = null;
    const back = await lift(`${key}-8`);
    await page.mouse.move(back, 6, { steps: 10 });
    const from = await scrollY();
    await expect.poll(scrollY).toBeLessThan(from);
    await page.keyboard.press('Escape');
    await expect(page.locator('.wl-lifted')).toHaveCount(0);
    const stopped = await scrollY();
    await page.waitForTimeout(500);
    expect(await scrollY()).toBe(stopped);
    await page.mouse.up();
    expect(order).toBeNull();

    // Under reduced motion it goes no faster than a readable pace (240 px a second), even at the very edge.
    await reduceMotion(page);
    await page.evaluate(() => window.scrollTo(0, 0));
    const calm = await lift(`${key}-2`);
    await page.mouse.move(calm, height - 2, { steps: 10 });
    await expect.poll(scrollY).toBeGreaterThan(0);
    const calmFrom = await scrollY();
    await page.waitForTimeout(1000);
    expect((await scrollY()) - calmFrom).toBeLessThanOrEqual(260);
    await page.keyboard.press('Escape');
    await expect(page.locator('.wl-lifted')).toHaveCount(0);
    await page.mouse.up();
    await page.emulateMedia({ reducedMotion: null });
  } finally {
    const project = await page.request.get(`/api/v1/projects/${key}`);
    if (project.ok())
      await page.request.post(`/api/v1/projects/${key}/archive`, {
        data: { version: ((await project.json()) as { configVersion: number }).configVersion },
        headers: origin(page),
      });
  }
});

test('Undo after every drag on the backlog: a reorder, into a sprint, out of one and between two, pressed from the keyboard, sending only the drag’s own move, the order read from the API; refused after another person’s move', async ({
  page,
}) => {
  const key = `V${stampNow().toString(36).toUpperCase().slice(-7)}`;
  await signIn(page);
  const post = async (path: string, data: object) => {
    const answer = await page.request.post(`/api/v1/projects/${key}${path}`, {
      data,
      headers: origin(page),
    });
    expect(answer.ok()).toBe(true);
    return answer;
  };
  const created = await page.request.post('/api/v1/projects', {
    data: { key, name: 'Depot floor', template: 'software', visibility: 'organisation' },
    headers: origin(page),
  });
  expect(created.ok()).toBe(true);
  try {
    for (const title of ['Gate scanner', 'Shift handover note', 'Forklift log', 'Dock lights'])
      await post('/issues', { title });
    // Two planned sprints, from a week ahead: their lists show their rows.
    const { today } = (await (
      await page.request.get(`/api/v1/projects/${key}/sprints`)
    ).json()) as { today: string };
    const ahead = new Date(`${today}T00:00:00Z`);
    ahead.setUTCDate(ahead.getUTCDate() + 7);
    await post('/sprints', { startDate: ahead.toISOString().slice(0, 10) });
    await post('/sprints', {});
    await post('/order', { keys: [`${key}-3`], sprint: 1 });
    await post('/order', { keys: [`${key}-4`], sprint: 2 });
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto(`/projects/${key}/backlog`);
    await expect(page.getByRole('heading', { level: 1, name: 'Backlog' })).toBeVisible();

    /** The keys a list shows, in order, by its zone (an empty list's `ul` has no list role). */
    const shown = (zone: string) =>
      page
        .locator(`[data-zone="${zone}"] li[data-key]`)
        .evaluateAll((items) => items.map((item) => (item as HTMLElement).dataset['key']));
    /** A list's keys in the one order, as the API reads them. */
    const read = async (sprint: 'backlog' | number) =>
      (
        (await (
          await page.request.get(`/api/v1/projects/${key}/issues?sprint=${sprint}`)
        ).json()) as { items: { key: string }[] }
      ).items.map((item) => item.key);
    const snapshot = async () => [await read('backlog'), await read(1), await read(2)];
    const toast = page
      .getByRole('status')
      .filter({ has: page.getByRole('button', { name: 'Dismiss' }) });
    const ordered = () =>
      page.waitForResponse(
        (response) =>
          response.request().method() === 'POST' &&
          response.url().endsWith(`/api/v1/projects/${key}/order`),
      );
    const undone = () =>
      page.waitForResponse(
        (response) =>
          response.request().method() === 'POST' &&
          response.url().endsWith(`/api/v1/projects/${key}/undo`),
      );
    /** A real drag of the row `rowKey` by its body to the top (`edge` top) or the foot of the row `target`. */
    const dragTo = async (rowKey: string, target: string, edge: 'top' | 'foot') => {
      // An Undo slides its lists in a view transition, and until it ends a press goes to the document, not the row: pick up once it has ended.
      await page.waitForFunction(
        () => !document.documentElement.matches(':active-view-transition'),
      );
      const from = (await page.locator(`li[data-key="${rowKey}"]`).boundingBox())!;
      const x = from.x + from.width / 2;
      const y = from.y + from.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x, y + 8, { steps: 2 });
      await expect(page.locator('li.wl-ghost')).toHaveCount(1);
      const box = (await page.locator(`li[data-key="${target}"]`).boundingBox())!;
      const point = { x: box.x + 80, y: edge === 'top' ? box.y + 6 : box.y + box.height - 6 };
      await page.mouse.move(point.x, point.y + 8, { steps: 20 });
      await page.mouse.move(point.x, point.y, { steps: 4 });
      await expect(page.locator('li.wl-preview')).toHaveCount(1);
      const answer = ordered();
      await page.mouse.up();
      await expect(page.locator('li.wl-lifted')).toHaveCount(0);
      const sent = await answer;
      expect(sent.ok()).toBe(true);
      return ((await sent.json()) as { move: string }).move;
    };
    /** Undo from the keyboard: focus on the toast's button and Enter. */
    const undoByKeyboard = async (rowKey: string, move: string) => {
      const answer = undone();
      await toast.getByRole('button', { name: 'Undo' }).focus();
      await page.keyboard.press('Enter');
      const sent = await answer;
      expect(sent.ok()).toBe(true);
      expect(sent.request().postDataJSON()).toEqual({ key: rowKey, move });
      await expect(toast.getByRole('button', { name: 'Undo' })).toHaveCount(0);
      await expect(page.getByRole('button', { name: `Move ${rowKey}` })).toBeFocused();
    };
    await expect.poll(() => shown('backlog')).toEqual([`${key}-1`, `${key}-2`]);
    const start = await snapshot();
    const screen = async () => [await shown('backlog'), await shown('1'), await shown('2')];
    const onScreen = await screen();

    // 1. A reorder: the toast says it with Undo (the announcer does not say it again); Undo puts it back.
    let move = await dragTo(`${key}-2`, `${key}-1`, 'top');
    await expect(toast).toContainText(`Moved ${key}-2 above ${key}-1.`);
    await checkAccessibility(page, 'the backlog with a drag toast offering Undo');
    await undoByKeyboard(`${key}-2`, move);
    await expect(toast).toContainText(`Moved ${key}-2 back below ${key}-1.`);
    expect(await snapshot()).toEqual(start);
    await expect.poll(screen).toEqual(onScreen);

    // 2. Into a sprint.
    move = await dragTo(`${key}-1`, `${key}-3`, 'foot');
    await expect(toast).toContainText(`Moved ${key}-1 to Sprint 1.`);
    await undoByKeyboard(`${key}-1`, move);
    await expect(toast).toContainText(`Moved ${key}-1 back to the backlog.`);
    expect(await snapshot()).toEqual(start);
    await expect.poll(screen).toEqual(onScreen);

    // 3. Out of a sprint.
    move = await dragTo(`${key}-3`, `${key}-2`, 'foot');
    await expect(toast).toContainText(`Moved ${key}-3 to the backlog.`);
    await undoByKeyboard(`${key}-3`, move);
    await expect(toast).toContainText(`Moved ${key}-3 back to Sprint 1.`);
    expect(await snapshot()).toEqual(start);

    // 4. Between two sprints.
    move = await dragTo(`${key}-4`, `${key}-3`, 'foot');
    await expect(toast).toContainText(`Moved ${key}-4 to Sprint 1.`);
    await undoByKeyboard(`${key}-4`, move);
    await expect(toast).toContainText(`Moved ${key}-4 back to Sprint 2.`);
    expect(await snapshot()).toEqual(start);
    await page.reload();
    await expect.poll(screen).toEqual(onScreen);

    // 5. Another person moves the row on meanwhile: refused, said, and their move stays.
    await dragTo(`${key}-2`, `${key}-1`, 'top');
    await post('/order', { keys: [`${key}-2`], sprint: 2 });
    const answer = undone();
    await toast.getByRole('button', { name: 'Undo' }).click();
    expect((await answer).status()).toBe(409);
    await expect(
      page.getByRole('alert').filter({
        hasText: `${key}-2 was not put back: it was moved meanwhile. The backlog was loaded again.`,
      }),
    ).toBeVisible();
    expect(await read(2)).toContain(`${key}-2`);
    await expect.poll(() => shown('2')).toContain(`${key}-2`);
  } finally {
    const project = await page.request.get(`/api/v1/projects/${key}`);
    if (project.ok())
      await page.request.post(`/api/v1/projects/${key}/archive`, {
        data: { version: ((await project.json()) as { configVersion: number }).configVersion },
        headers: origin(page),
      });
  }
});

// Files D review minor 6: C pressed as soon as the heading shows, while the project is still read (New issue is drawn only once the person's rights are known), was lost. The page keeps the press and opens New issue as soon as it may.
test('C pressed before the project is read opens New issue once it is', async ({ page }) => {
  await signIn(page);
  const key = `BC${stampNow().toString(36).toUpperCase().slice(-6)}`;
  const made = await page.request.post('/api/v1/projects', {
    data: { key, name: 'Dispatch', template: 'software' },
    headers: origin(page),
  });
  expect(made.ok()).toBe(true);
  try {
    let release = () => undefined as void;
    const held = new Promise<void>((done) => (release = done));
    await page.route(
      (url) => url.pathname === `/api/v1/projects/${key}`,
      async (route) => {
        await heldAtMost(held);
        await route.continue().catch(() => undefined);
      },
    );
    await page.goto(`/projects/${key}/backlog`);
    await expect(page.getByRole('heading', { level: 1, name: 'Backlog' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'New issue' })).toHaveCount(0);
    await page.keyboard.press('c');
    release();
    const dialog = page.getByRole('dialog', { name: 'New issue' });
    await expect(dialog.getByRole('textbox', { name: 'Title' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
  } finally {
    const project = await page.request.get(`/api/v1/projects/${key}`);
    if (project.ok())
      await page.request.post(`/api/v1/projects/${key}/archive`, {
        data: { version: ((await project.json()) as { configVersion: number }).configVersion },
        headers: origin(page),
      });
  }
});
