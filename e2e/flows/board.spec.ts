import {
  expect,
  test,
  type APIResponse,
  type Locator,
  type Page,
  type Route,
} from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import { oneList } from '../backlog-view.js';
import { moving, reduceMotion } from '../motion.js';
import { stampNow } from '../stamp.js';

// The flows share one database during a run and nothing deletes a project: every test makes a project of its own through the API, writes only inside it, and archives it at the end (the one tidying the product allows), also when the test fails. The key is made inside the test, so a repeated run never meets a key it made before.
// The backlog's parts of these flows are One list's (epics plan Task 3.5): the view set to One list in the setup.
test.beforeEach(({ page }) => oneList(page));

let made = 0;
const keyFor = (letter: string) =>
  `${letter}${(stampNow() + 8 * made++).toString(36).toUpperCase().slice(-7)}`;

interface StatusRef {
  id: string;
  name: string;
}

async function signIn(page: Page, email: string, name: string): Promise<void> {
  await page.goto('/sign-in');
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
}

const origin = (page: Page) => ({ origin: new URL(page.url()).origin });

async function ok(response: Promise<APIResponse>): Promise<APIResponse> {
  const answer = await response;
  expect(answer.ok(), `${answer.url()} answered ${answer.status()}`).toBe(true);
  return answer;
}

/** A software-template project with its issues (KEY-1, KEY-2, … in that order), and with `sprint` issues in an active Sprint 1 from today (the organisation's day). */
async function seed(
  page: Page,
  key: string,
  titles: readonly string[],
  { sprint = [] as readonly number[], visibility = 'organisation' } = {},
): Promise<void> {
  await ok(
    page.request.post('/api/v1/projects', {
      data: { key, name: 'Fleet', template: 'software', visibility },
      headers: origin(page),
    }),
  );
  for (const title of titles)
    await ok(
      page.request.post(`/api/v1/projects/${key}/issues`, {
        data: { title },
        headers: origin(page),
      }),
    );
  if (!sprint.length) return;
  const { today } = (await (
    await ok(page.request.get(`/api/v1/projects/${key}/sprints`))
  ).json()) as { today: string };
  await ok(
    page.request.post(`/api/v1/projects/${key}/sprints`, {
      data: { startDate: today, goal: 'Crew app works offline on the depot Wi-Fi' },
      headers: origin(page),
    }),
  );
  await ok(
    page.request.post(`/api/v1/projects/${key}/order`, {
      data: { keys: sprint.map((n) => `${key}-${n}`), sprint: 1 },
      headers: origin(page),
    }),
  );
}

async function project(page: Page, key: string) {
  return (await (await ok(page.request.get(`/api/v1/projects/${key}`))).json()) as {
    configVersion: number;
    statuses: StatusRef[];
  };
}

async function statusOf(page: Page, key: string, name: string): Promise<StatusRef> {
  const found = (await project(page, key)).statuses.find((status) => status.name === name);
  expect(found, `${key} has a status named ${name}`).toBeTruthy();
  return found!;
}

/** Archives the test's project, so it leaves the project list's active rows. */
async function archive(page: Page, key: string): Promise<void> {
  const answer = await page.request.get(`/api/v1/projects/${key}`);
  if (!answer.ok()) return;
  const { configVersion } = (await answer.json()) as { configVersion: number };
  await page.request.post(`/api/v1/projects/${key}/archive`, {
    data: { version: configVersion },
    headers: origin(page),
  });
}

/** The answer to the next board move (moves are shown at once and sent after): registered before the key press, click or drop that sends it. */
const moved = (page: Page, key: string) =>
  page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      response.url().endsWith(`/api/v1/projects/${key}/board/move`),
  );
const visited = (page: Page, key: string) =>
  page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      response.url().endsWith(`/api/v1/projects/${key}/board/visit`),
  );
const boardRead = (page: Page, key: string) =>
  page.waitForResponse(
    (response) =>
      response.request().method() === 'GET' &&
      new URL(response.url()).pathname === `/api/v1/projects/${key}/board`,
  );

/** Every request that changes an issue, from the moment this is called: what "writes nothing" is checked against. The visit stamp is left out: it is the reader's own marker, sent by every entry that shows the whole board. */
function writes(page: Page): string[] {
  const sent: string[] = [];
  page.on('request', (request) => {
    const url = request.url();
    if (request.method() !== 'GET' && url.includes('/api/v1/') && !url.endsWith('/board/visit'))
      sent.push(`${request.method()} ${new URL(url).pathname}`);
  });
  return sent;
}

const card = (page: Page, key: string) => page.locator(`li[data-key="${key}"]`);
const handle = (page: Page, key: string) => page.getByRole('button', { name: `Move ${key}` });
const column = (page: Page, name: string) =>
  page.locator('app-board-column').filter({
    has: page.locator('h2 .name').getByText(name, { exact: true }),
  });
const section = (page: Page, name: string) =>
  page.locator('app-board-done-panel section').filter({
    has: page.locator('h2').getByText(name, { exact: true }),
  });
/** The keys a lane shows, in order. */
const keysIn = (lane: Locator) =>
  lane
    .locator('li[data-key]')
    .evaluateAll((items) => items.map((item) => (item as HTMLElement).dataset['key']));
const announced = (page: Page) => page.locator('#wl-announcer');
const noSidewaysScroll = (page: Page) =>
  expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    )
    .toBeLessThanOrEqual(0);

/** Opens the board; with `done` (the default), the Done column open too: a board whose lanes do not all fit beside it starts with the column folded (the owner, 2026-12-04), and a press on its rail opens it and is kept (in this browser) while a lane and a half fit beside it. */
async function openBoard(page: Page, key: string, query = '', done = true): Promise<void> {
  const read = boardRead(page, key);
  await page.goto(`/projects/${key}/board${query}`);
  expect((await read).ok()).toBe(true);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  // The fold is decided as the lanes are drawn (the room needs them), after the heading: read the rail only then.
  await expect(page.locator('app-board-column').first()).toBeVisible();
  const rail = page.getByRole('button', { name: 'Show the Done column' });
  if (done && (await rail.isVisible())) {
    await rail.click();
    await expect(page.locator('app-board-done-panel')).toBeVisible();
  }
}

/** Picks the card `key` up by its body (the title's area, `at` its title or its foot) with the real mouse, moves in steps to the point `to` gives, waits until `ready` says the drop is where it should be (the live preview in a lane, a refusal in a head), and lets go there; the lifted copy then flies into place and goes. No sleeps: every wait is for what the page shows. */
async function drag(
  page: Page,
  key: string,
  to: () => Promise<{ x: number; y: number }>,
  ready: () => Promise<void>,
  { at = 'title', release = true }: { at?: 'title' | 'body'; release?: boolean } = {},
): Promise<void> {
  // A keyboard move slides its lanes in a view transition, and a press during it waits for the slide to end (its rows are pictures then): read the card's box and pick up once it has ended.
  await page.waitForFunction(() => !document.documentElement.matches(':active-view-transition'));
  const item = card(page, key);
  await item.scrollIntoViewIfNeeded();
  const box = await item.boundingBox();
  expect(box).toBeTruthy();
  const start =
    at === 'title'
      ? { x: box!.x + box!.width / 2, y: box!.y + 40 }
      : { x: box!.x + 24, y: box!.y + box!.height - 14 };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x, start.y - 4, { steps: 2 });
  await page.mouse.move(start.x, start.y - 12, { steps: 3 });
  await expect(page.locator('.wl-lifted')).toBeVisible();
  const point = await to();
  await page.mouse.move(point.x, point.y + 12, { steps: 20 });
  await page.mouse.move(point.x, point.y, { steps: 5 });
  await ready();
  if (!release) return;
  await page.mouse.up();
  await expect(page.locator('.wl-lifted')).toHaveCount(0);
}

/** The key of the card right after the live preview in a lane (null: the preview is last, or not there); the card being dragged, hidden while it previews in its own lane, is left out. */
const afterPreview = (lane: Locator) =>
  lane.locator('ol').evaluate((list) => {
    let next = list.querySelector('.wl-preview')?.nextElementSibling as HTMLElement | null;
    while (next && next.hidden) next = next.nextElementSibling as HTMLElement | null;
    return next?.dataset['key'] ?? null;
  });

test('the Scrum and Kanban scopes, a card moved with Alt and the four arrows, Move to from a card and from a done row through the move panel, and the heads in view over a long column', async ({
  page,
}) => {
  const KEY = keyFor('K');
  await signIn(page, 'anna@example.com', 'Anna K.');
  try {
    await seed(
      page,
      KEY,
      [
        'Sync stalls when the device clock changes',
        'Crew switcher in the header',
        'Dark map style',
        'Route sheet opens without a signal',
        'Depot picker remembers the last depot',
      ],
      { sprint: [1, 2, 3, 4] },
    );

    // 1. The board from the project nav: the API chooses the running sprint (the Scrum scope), its four issues in To do, the fifth (in the backlog) not on it, no counts.
    await page.goto(`/projects/${KEY}/issues`);
    const read = boardRead(page, KEY);
    await page
      .getByRole('navigation', { name: 'Project' })
      .getByRole('link', { name: 'Board' })
      .click();
    expect((await read).ok()).toBe(true);
    await expect(page).toHaveURL(new RegExp(`/projects/${KEY}/board$`));
    await expect(page.getByRole('heading', { level: 1, name: 'Board' })).toBeVisible();
    // The sprint's line is drawn beside the title and under it; the sheet's width shows one (board-head.css).
    await expect(page.locator('app-page-header .sprint').filter({ visible: true })).toHaveText(
      'Sprint 1',
    );
    await expect(
      page.getByText('Crew app works offline on the depot Wi-Fi').filter({ visible: true }),
    ).toBeVisible();
    await expect(
      page
        .getByText(/^(\d+ working days left|Last day|No working days left)$/)
        .filter({ visible: true }),
    ).toBeVisible();
    const scope = page.getByRole('navigation', { name: 'Board scope' });
    await expect(scope.getByRole('link', { name: 'Sprint', exact: true })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect
      .poll(() => keysIn(column(page, 'To do')))
      .toEqual([1, 2, 3, 4].map((n) => `${KEY}-${n}`));
    await expect(card(page, `${KEY}-5`)).toHaveCount(0);
    for (const head of await page.locator('app-board-column h2').allTextContents())
      expect(head).not.toMatch(/\d/);
    await noSidewaysScroll(page);
    await checkAccessibility(page, 'the Scrum board');

    // 2. With the keyboard alone, on the first card's link: Alt+ArrowRight to Reopened, Alt+ArrowLeft back, Alt+ArrowDown and Alt+ArrowUp within To do. Each is said, keeps focus on the card's handle and never moves the browser back or forward.
    const url = page.url();
    await card(page, `${KEY}-1`).getByRole('link').first().focus();
    let move = moved(page, KEY);
    await page.keyboard.press('Alt+ArrowRight');
    expect((await move).ok()).toBe(true);
    await expect(announced(page)).toHaveText(`Moved ${KEY}-1 to Reopened.`);
    await expect(
      column(page, 'Reopened').getByRole('button', { name: `Move ${KEY}-1` }),
    ).toBeFocused();
    expect(page.url()).toBe(url);
    move = moved(page, KEY);
    await page.keyboard.press('Alt+ArrowLeft');
    expect((await move).ok()).toBe(true);
    await expect(announced(page)).toHaveText(`Moved ${KEY}-1 to To do.`);
    await expect(
      column(page, 'To do').getByRole('button', { name: `Move ${KEY}-1` }),
    ).toBeFocused();
    expect(page.url()).toBe(url);
    move = moved(page, KEY);
    await page.keyboard.press('Alt+ArrowDown');
    const down = await move;
    expect(down.ok()).toBe(true);
    expect(down.request().postDataJSON()).toMatchObject({ key: `${KEY}-1`, after: `${KEY}-2` });
    await expect(announced(page)).toHaveText(`Moved ${KEY}-1 below ${KEY}-2.`);
    await expect
      .poll(() => keysIn(column(page, 'To do')))
      .toEqual([2, 1, 3, 4].map((n) => `${KEY}-${n}`));
    move = moved(page, KEY);
    await page.keyboard.press('Alt+ArrowUp');
    expect((await move).ok()).toBe(true);
    await expect(announced(page)).toHaveText(`Moved ${KEY}-1 above ${KEY}-2.`);
    const atTop = writes(page);
    await page.keyboard.press('Alt+ArrowUp');
    await expect(announced(page)).toHaveText(`${KEY}-1 is already at the top.`);
    await page.reload();
    await expect
      .poll(() => keysIn(column(page, 'To do')))
      .toEqual([1, 2, 3, 4].map((n) => `${KEY}-${n}`));
    expect(atTop).toEqual([]);
    // The lanes do not all fit beside the open Done column: it starts folded; its rail opens it, and the choice is kept.
    await page.getByRole('button', { name: 'Show the Done column' }).click();
    await expect(page.locator('app-board-done-panel')).toBeVisible();

    // 3. Move to from a card: Closed asks for a resolution in the move panel, then takes the note; the card lands in the Done column with its resolution.
    await handle(page, `${KEY}-2`).focus();
    await page.keyboard.press('Enter');
    const menu = page.getByRole('menu', { name: 'Move to' });
    await expect(menu).toBeVisible();
    await expect(menu.getByRole('menuitem', { name: 'Copy line for assistant' })).toBeVisible();
    await checkAccessibility(page, 'the board with Move to open');
    await menu.getByRole('menuitem', { name: 'Closed', exact: true }).click();
    const panel = page.getByRole('dialog', { name: new RegExp(`^Move ${KEY}-2 to\\s*Closed$`) });
    await expect(panel).toBeVisible();
    await panel.getByRole('button', { name: 'Move', exact: true }).click();
    await expect(panel.getByText('Choose a resolution.')).toBeVisible();
    await panel.getByRole('radio', { name: "Won't do" }).check();
    await panel.getByRole('textbox', { name: /^Note/ }).fill('Dropped with the old map provider');
    await checkAccessibility(page, 'the board with the move panel open');
    move = moved(page, KEY);
    await panel.getByRole('button', { name: 'Move', exact: true }).click();
    const closed = await move;
    expect(closed.ok()).toBe(true);
    expect(closed.request().postDataJSON()).toMatchObject({
      key: `${KEY}-2`,
      resolution: "Won't do",
      note: 'Dropped with the old map provider',
    });
    await expect(panel).toHaveCount(0);
    const closedRow = section(page, 'Closed').locator(`li[data-key="${KEY}-2"]`);
    await expect(closedRow).toContainText("Won't do");
    await expect(closedRow.getByRole('button', { name: `Move ${KEY}-2` })).toBeFocused();

    // 4. Move to from the done row: Reopened, through the panel (a note is always possible), back among the columns.
    await page.keyboard.press('Enter');
    await expect(menu.getByRole('menuitem', { name: 'Move up' })).toHaveCount(0);
    await menu.getByRole('menuitem', { name: 'Reopened', exact: true }).click();
    const reopen = page.getByRole('dialog', { name: new RegExp(`^Move ${KEY}-2 to\\s*Reopened$`) });
    move = moved(page, KEY);
    await reopen.getByRole('button', { name: 'Move', exact: true }).click();
    expect((await move).ok()).toBe(true);
    await expect.poll(() => keysIn(column(page, 'Reopened'))).toEqual([`${KEY}-2`]);
    await expect(section(page, 'Closed').locator('li[data-key]')).toHaveCount(0);

    // 5. The issue's activity keeps the close with its note.
    await page.goto(`/issues/${KEY}-2`);
    const activity = page.getByRole('list', { name: 'Activity' });
    await expect(activity.getByText('Dropped with the old map provider')).toBeVisible();
    await expect(activity.getByText(/moved this from To do to Closed/)).toBeVisible();

    // 6. All open (the Kanban scope): "Board", the backlog's issue too, the Done column's 14 days; filtered by assignee through the address.
    await openBoard(page, KEY);
    await scope.getByRole('link', { name: 'All open' }).click();
    await expect(page).toHaveURL(/scope=open/);
    await expect(page.getByRole('heading', { level: 1, name: 'Board' })).toBeVisible();
    await expect(card(page, `${KEY}-5`)).toBeVisible();
    await expect(page.getByText('Done in the last 14 days')).toBeVisible();
    await checkAccessibility(page, 'the Kanban board');
    const me = (
      (await (await ok(page.request.get('/api/v1/me'))).json()) as { user: { id: string } }
    ).user.id;
    const five = (await (await ok(page.request.get(`/api/v1/issues/${KEY}-5`))).json()) as {
      version: number;
    };
    await ok(
      page.request.patch(`/api/v1/issues/${KEY}-5`, {
        data: { version: five.version, assigneeId: me },
        headers: origin(page),
      }),
    );
    await openBoard(page, KEY, '?scope=open&assignee=me');
    await expect(page.locator('app-board-column li[data-key]')).toHaveCount(1);
    await expect(card(page, `${KEY}-5`)).toBeVisible();
    await expect(page.getByRole('main').getByText('Showing issues assigned to you.')).toBeVisible();

    // 7. Twenty-five more in To do: the strip scrolls inside itself to the column's foot, and every head stays at its top.
    for (let n = 0; n < 25; n++)
      await ok(
        page.request.post(`/api/v1/projects/${KEY}/issues`, {
          data: { title: `Gate scanner reading ${n + 1}` },
          headers: origin(page),
        }),
      );
    await openBoard(page, KEY, '?scope=open');
    const strip = page.getByRole('region', { name: 'Board columns' });
    await expect(column(page, 'To do').locator('li[data-key]')).toHaveCount(29);
    await strip.evaluate((element) => (element.scrollTop = element.scrollHeight));
    await expect.poll(() => strip.evaluate((element) => element.scrollTop)).toBeGreaterThan(200);
    const stripBox = await strip.boundingBox();
    const head = await column(page, 'To do').locator('h2').boundingBox();
    expect(stripBox && head && head.y >= stripBox.y && head.y < stripBox.y + 4).toBe(true);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  } finally {
    await archive(page, KEY);
  }
});

test('drags a card within a column and across, through the move panel into Closed (its error, Cancel, Move), writes nothing for a release outside every lane, and is refused a column the workflow no longer allows', async ({
  page,
}) => {
  const KEY = keyFor('W');
  // Tall enough for the whole To do column in the strip: a drop target scrolled out of the strip is no target.
  await page.setViewportSize({ width: 1280, height: 1100 });
  await signIn(page, 'anna@example.com', 'Anna K.');
  try {
    await seed(page, KEY, [
      'Sync stalls when the device clock changes',
      'Crew switcher in the header',
      'Dark map style',
      'Route sheet opens without a signal',
    ]);
    await openBoard(page, KEY);
    await expect(page.getByRole('heading', { level: 1, name: 'Board' })).toBeVisible();
    const todo = column(page, 'To do');
    const reopened = column(page, 'Reopened');
    const box = async (locator: Locator) => {
      const found = await locator.boundingBox();
      expect(found).toBeTruthy();
      return found!;
    };

    // 1. Within To do: the fourth card dropped above the second lands after the first (the card above the gap is its place), and stays there.
    let move = moved(page, KEY);
    await drag(
      page,
      `${KEY}-4`,
      async () => {
        const target = await box(card(page, `${KEY}-2`));
        return { x: target.x + target.width / 2, y: target.y + 8 };
      },
      () => expect.poll(() => afterPreview(todo)).toBe(`${KEY}-2`),
    );
    const within = await move;
    expect(within.ok()).toBe(true);
    expect(within.request().postDataJSON()).toMatchObject({ key: `${KEY}-4`, after: `${KEY}-1` });
    await expect.poll(() => keysIn(todo)).toEqual([1, 4, 2, 3].map((n) => `${KEY}-${n}`));
    await page.reload();
    await expect.poll(() => keysIn(todo)).toEqual([1, 4, 2, 3].map((n) => `${KEY}-${n}`));

    // 2. Across: the third card into the empty Reopened, with no place.
    const toReopened = await statusOf(page, KEY, 'Reopened');
    move = moved(page, KEY);
    await drag(
      page,
      `${KEY}-3`,
      async () => {
        const target = await box(reopened);
        return { x: target.x + target.width / 2, y: target.y + 80 };
      },
      async () => {
        // The live preview stands in the lit lane before the release, and nothing is written yet.
        await expect(reopened.locator('.wl-preview')).toHaveCount(1);
        await expect(reopened.getByText('Lands here')).toBeVisible();
        await expect(reopened).toHaveClass(/wl-lit/);
      },
      { at: 'body' },
    );
    const across = await move;
    expect(across.ok()).toBe(true);
    const body = across.request().postDataJSON() as Record<string, unknown>;
    expect(body).toMatchObject({ key: `${KEY}-3`, toStatusId: toReopened.id });
    expect(body['before'] ?? body['after']).toBeUndefined();
    await expect.poll(() => keysIn(reopened)).toEqual([`${KEY}-3`]);

    // 3. Into Closed: the move panel asks for a resolution; Cancel puts the card back and sends nothing; then Move.
    const closed = section(page, 'Closed');
    const intoClosed = () =>
      drag(
        page,
        `${KEY}-2`,
        async () => {
          const target = await box(closed);
          return { x: target.x + target.width / 2, y: target.y + target.height / 2 };
        },
        () => expect(closed.locator('.wl-preview')).toHaveCount(1),
      );
    const sent = writes(page);
    await intoClosed();
    const panel = page.getByRole('dialog', { name: new RegExp(`^Move ${KEY}-2 to\\s*Closed$`) });
    await expect(panel).toBeVisible();
    await panel.getByRole('button', { name: 'Move', exact: true }).click();
    await expect(panel.getByText('Choose a resolution.')).toBeVisible();
    await panel.getByRole('button', { name: 'Cancel' }).click();
    await expect(panel).toHaveCount(0);
    await expect(todo.getByRole('button', { name: `Move ${KEY}-2` })).toBeFocused();
    await expect.poll(() => keysIn(todo)).toEqual([1, 4, 2].map((n) => `${KEY}-${n}`));
    expect(sent).toEqual([]);
    await intoClosed();
    await expect(panel).toBeVisible();
    await panel.getByRole('radio', { name: 'Duplicate' }).check();
    move = moved(page, KEY);
    await panel.getByRole('button', { name: 'Move', exact: true }).click();
    const into = await move;
    expect(into.ok()).toBe(true);
    expect(into.request().postDataJSON()).toMatchObject({
      key: `${KEY}-2`,
      resolution: 'Duplicate',
    });
    await expect(closed.locator(`li[data-key="${KEY}-2"]`)).toContainText('Duplicate');
    await expect(closed.getByRole('button', { name: `Move ${KEY}-2` })).toBeFocused();

    // 4. Let go over the top bar, outside every lane: the card goes back and nothing is written.
    sent.length = 0;
    await drag(
      page,
      `${KEY}-1`,
      async () => ({ x: 640, y: 20 }),
      () => expect(page.locator('.wl-lifted')).toBeVisible(),
    );
    await expect.poll(() => keysIn(todo)).toEqual([1, 4].map((n) => `${KEY}-${n}`));
    // Escape over a lane with the preview showing: the card flies back, nothing is written, axe finds nothing mid-drag before it.
    await drag(
      page,
      `${KEY}-1`,
      async () => {
        const target = await box(reopened);
        return { x: target.x + target.width / 2, y: target.y + 120 };
      },
      async () => {
        await expect(reopened.locator('.wl-preview')).toHaveCount(1);
        await expect(card(page, `${KEY}-1`)).toHaveClass(/wl-ghost/);
        await checkAccessibility(page, 'the board mid-drag');
      },
      { release: false },
    );
    await page.keyboard.press('Escape');
    await expect(page.locator('.wl-lifted')).toHaveCount(0);
    await expect(page.locator('.wl-preview')).toHaveCount(0);
    await page.mouse.up();
    await expect.poll(() => keysIn(todo)).toEqual([1, 4].map((n) => `${KEY}-${n}`));
    await expect(card(page, `${KEY}-1`)).not.toHaveClass(/wl-ghost/);
    // The server agrees after a fresh read.
    await openBoard(page, KEY);
    await expect.poll(() => keysIn(todo)).toEqual([1, 4].map((n) => `${KEY}-${n}`));
    expect(sent).toEqual([]);

    // 5. The workflow narrowed while the board is open (Reopened only from Closed): the next Alt+ArrowRight is refused by the server, said, and the board read again.
    const settings = await project(page, KEY);
    const closedStatus = settings.statuses.find((status) => status.name === 'Closed')!;
    await ok(
      page.request.put(`/api/v1/projects/${KEY}/workflow`, {
        data: {
          version: settings.configVersion,
          targets: settings.statuses.map((status) => ({
            toStatusId: status.id,
            from: status.id === toReopened.id ? [closedStatus.id] : 'any',
          })),
        },
        headers: origin(page),
      }),
    );
    await card(page, `${KEY}-1`).getByRole('link').first().focus();
    move = moved(page, KEY);
    const again = boardRead(page, KEY);
    await page.keyboard.press('Alt+ArrowRight');
    expect((await move).status()).toBe(422);
    expect((await again).ok()).toBe(true);
    await expect(
      page.getByRole('alert').filter({
        hasText: `Moving ${KEY}-1 to Reopened is not allowed from To do. The board was loaded again.`,
      }),
    ).toBeVisible();
    await expect.poll(() => keysIn(todo)).toEqual([1, 4].map((n) => `${KEY}-${n}`));
    await expect(todo.getByRole('button', { name: `Move ${KEY}-1` })).toBeFocused();

    // 6. Now the board knows: Alt+ArrowRight skips Reopened, and a drag over it says it is not allowed, and a release there writes nothing.
    move = moved(page, KEY);
    await page.keyboard.press('Alt+ArrowRight');
    expect((await move).ok()).toBe(true);
    await expect(announced(page)).toHaveText(`Moved ${KEY}-1 to In progress.`);
    sent.length = 0;
    await drag(
      page,
      `${KEY}-4`,
      async () => {
        const target = await box(reopened);
        return { x: target.x + target.width / 2, y: target.y + 80 };
      },
      async () => {
        await expect(reopened.locator('h2')).toContainText(
          'The workflow does not go here from To do.',
        );
        await expect(reopened.locator('.wl-preview')).toHaveCount(0);
      },
    );
    await expect.poll(() => keysIn(todo)).toEqual([`${KEY}-4`]);
    await expect(reopened.locator('h2')).not.toContainText('Not allowed');
    expect(sent).toEqual([]);
  } finally {
    await archive(page, KEY);
  }
});

test('Undo after every drop: into an empty column, within a column and next to a card in another, pressed from the keyboard, heard, sending only the drop’s own move, two honest history entries; refused after another person’s move and after their edit, and taken back by the next move', async ({
  page,
}) => {
  const KEY = keyFor('U');
  await page.setViewportSize({ width: 1280, height: 1100 });
  await signIn(page, 'anna@example.com', 'Anna K.');
  try {
    await seed(page, KEY, ['Depot gate scanner', 'Shift handover note', 'Dispatch board colours']);
    await openBoard(page, KEY);
    const todo = column(page, 'To do');
    const reopened = column(page, 'Reopened');
    const toast = page
      .getByRole('status')
      .filter({ has: page.getByRole('button', { name: 'Dismiss' }) });
    const intoReopened = (key: string) =>
      drag(
        page,
        key,
        async () => {
          const target = (await reopened.boundingBox())!;
          return { x: target.x + target.width / 2, y: target.y + 80 };
        },
        () => expect(reopened.locator('.wl-preview')).toHaveCount(1),
      );
    const undone = () =>
      page.waitForResponse(
        (response) =>
          response.request().method() === 'POST' &&
          response.url().endsWith(`/api/v1/projects/${KEY}/undo`),
      );
    /** The board's one order as the API reads it: the open cards, in order. */
    const apiOrder = async () =>
      (
        (await (await ok(page.request.get(`/api/v1/projects/${KEY}/board?scope=open`))).json()) as {
          cards: { key: string; status: { name: string } }[];
        }
      ).cards.map((each) => `${each.key} ${each.status.name}`);
    const order = [1, 2, 3].map((n) => `${KEY}-${n}`);
    await expect.poll(() => keysIn(todo)).toEqual(order);
    const before = await apiOrder();
    const toReopened = await statusOf(page, KEY, 'Reopened');

    // 1. The second card into the empty Reopened: the toast says where it went and offers Undo.
    let move = moved(page, KEY);
    await intoReopened(`${KEY}-2`);
    const drop = await move;
    expect(drop.ok()).toBe(true);
    // The drop sends no version: the Undo names the drop's own request.
    expect(drop.request().postDataJSON()).not.toHaveProperty('version');
    const named = ((await drop.json()) as { move: string }).move;
    expect(named).toEqual(expect.any(String));
    await expect(toast).toContainText(`Moved ${KEY}-2 to Reopened.`);
    const undo = toast.getByRole('button', { name: 'Undo' });
    await expect(undo).toBeVisible();
    await checkAccessibility(page, 'the board with a drop toast offering Undo');

    // 2. Undo from the keyboard: only the key and the drop's move are sent, the card is back between the first and the third, said, with focus on it.
    let back = undone();
    await undo.focus();
    await page.keyboard.press('Enter');
    const answer = await back;
    expect(answer.ok()).toBe(true);
    expect(answer.request().postDataJSON()).toEqual({ key: `${KEY}-2`, move: named });
    await expect(toast).toContainText(`Moved ${KEY}-2 back to To do.`);
    await expect(toast.getByRole('button', { name: 'Undo' })).toHaveCount(0);
    await expect(todo.getByRole('button', { name: `Move ${KEY}-2` })).toBeFocused();
    await expect.poll(() => keysIn(todo)).toEqual(order);
    expect(await apiOrder()).toEqual(before);
    await page.reload();
    await expect.poll(() => keysIn(todo)).toEqual(order);
    // Two honest entries, the move and the move back, never a rewritten one.
    const history = (await (
      await ok(page.request.get(`/api/v1/issues/${KEY}-2/history`))
    ).json()) as {
      items: {
        changes: { kind: string; oldDisplay: string | null; newDisplay: string | null }[];
      }[];
    };
    const moves = history.items
      .flatMap((entry) => entry.changes)
      .filter((change) => change.kind === 'transitioned')
      .map((change) => `${change.oldDisplay} → ${change.newDisplay}`);
    expect(moves).toEqual(['Reopened → To do', 'To do → Reopened']);

    // 3. Within a column, next to a card (a new rank): Undo is offered and puts the card back between the same two cards.
    move = moved(page, KEY);
    await drag(
      page,
      `${KEY}-3`,
      async () => {
        const target = (await card(page, `${KEY}-1`).boundingBox())!;
        return { x: target.x + target.width / 2, y: target.y + 8 };
      },
      () => expect.poll(() => afterPreview(todo)).toBe(`${KEY}-1`),
    );
    expect((await move).ok()).toBe(true);
    await expect(toast).toContainText(`Moved ${KEY}-3 above ${KEY}-1.`);
    back = undone();
    await toast.getByRole('button', { name: 'Undo' }).click();
    expect((await back).ok()).toBe(true);
    await expect(toast).toContainText(`Moved ${KEY}-3 back below ${KEY}-2.`);
    await expect.poll(() => keysIn(todo)).toEqual(order);
    expect(await apiOrder()).toEqual(before);

    // 4. Next to a card in another column: the first into Reopened, then the third next to it there; Undo puts the third back last in To do, the first stays.
    move = moved(page, KEY);
    await intoReopened(`${KEY}-1`);
    expect((await move).ok()).toBe(true);
    move = moved(page, KEY);
    await drag(
      page,
      `${KEY}-3`,
      async () => {
        const target = (await card(page, `${KEY}-1`).boundingBox())!;
        return { x: target.x + target.width / 2, y: target.y + 8 };
      },
      () => expect.poll(() => afterPreview(reopened)).toBe(`${KEY}-1`),
    );
    expect((await move).ok()).toBe(true);
    back = undone();
    await toast.getByRole('button', { name: 'Undo' }).click();
    expect((await back).ok()).toBe(true);
    await expect(toast).toContainText(`Moved ${KEY}-3 back to To do.`);
    await expect.poll(() => keysIn(todo)).toEqual([`${KEY}-2`, `${KEY}-3`]);
    await expect.poll(() => keysIn(reopened)).toEqual([`${KEY}-1`]);

    // 5. Another person moves the card on meanwhile: Undo is refused, said, and nothing changes.
    move = moved(page, KEY);
    await intoReopened(`${KEY}-2`);
    expect((await move).ok()).toBe(true);
    const inProgress = await statusOf(page, KEY, 'In progress');
    await ok(
      page.request.post(`/api/v1/projects/${KEY}/board/move`, {
        data: { key: `${KEY}-2`, fromStatusId: toReopened.id, toStatusId: inProgress.id },
        headers: origin(page),
      }),
    );
    back = undone();
    await toast.getByRole('button', { name: 'Undo' }).click();
    expect((await back).status()).toBe(409);
    await expect(
      page.getByRole('alert').filter({
        hasText: `${KEY}-2 was not put back: it was moved meanwhile. The board was loaded again.`,
      }),
    ).toBeVisible();
    await expect.poll(() => keysIn(column(page, 'In progress'))).toEqual([`${KEY}-2`]);

    // 6. Their edit that is not a move refuses it too, with its own sentence; their title stays.
    move = moved(page, KEY);
    await drag(
      page,
      `${KEY}-3`,
      async () => {
        const target = (await card(page, `${KEY}-1`).boundingBox())!;
        return { x: target.x + target.width / 2, y: target.y + 8 };
      },
      () => expect.poll(() => afterPreview(reopened)).toBe(`${KEY}-1`),
    );
    expect((await move).ok()).toBe(true);
    const three = (await (await ok(page.request.get(`/api/v1/issues/${KEY}-3`))).json()) as {
      version: number;
    };
    await ok(
      page.request.patch(`/api/v1/issues/${KEY}-3`, {
        data: { version: three.version, title: 'Dispatch board colours for night shifts' },
        headers: origin(page),
      }),
    );
    back = undone();
    await toast.getByRole('button', { name: 'Undo' }).click();
    expect((await back).status()).toBe(409);
    await expect(
      page.getByRole('alert').filter({
        hasText: `${KEY}-3 was not put back: it was edited meanwhile, and Undo never overwrites a change. The board was loaded again.`,
      }),
    ).toBeVisible();
    await expect.poll(() => keysIn(reopened)).toEqual([`${KEY}-3`, `${KEY}-1`]);

    // 7. The next move takes the offer back, a keyboard move too.
    move = moved(page, KEY);
    await drag(
      page,
      `${KEY}-1`,
      async () => {
        const target = (await todo.boundingBox())!;
        return { x: target.x + target.width / 2, y: target.y + 80 };
      },
      () => expect(todo.locator('.wl-preview')).toHaveCount(1),
    );
    expect((await move).ok()).toBe(true);
    await expect(toast.getByRole('button', { name: 'Undo' })).toBeVisible();
    await handle(page, `${KEY}-3`).focus();
    move = moved(page, KEY);
    await page.keyboard.press('Alt+ArrowRight');
    expect((await move).ok()).toBe(true);
    await expect(announced(page)).toContainText(`Moved ${KEY}-3 to `);
    await expect(toast.getByRole('button', { name: 'Undo' })).toHaveCount(0);
  } finally {
    await archive(page, KEY);
  }
});

test('since your last visit: another person changes two cards; the line, the marks, Next changed and J, the changed filter with Back and Forward; then that person, as a Viewer, reads the board without moving a card', async ({
  page,
  browser,
}) => {
  const KEY = keyFor('V');
  const run = stampNow().toString(36);
  const PIOTR = { email: `piotr.b.${run}@example.com`, name: `Piotr ${run}` };
  const second = await browser.newContext();
  await signIn(page, 'anna@example.com', 'Anna K.');
  try {
    const piotr = await second.newPage();
    await signIn(piotr, PIOTR.email, PIOTR.name);
    const piotrId = (
      (await (await ok(piotr.request.get('/api/v1/me'))).json()) as { user: { id: string } }
    ).user.id;
    // A private project, so a project role decides what Piotr may do (an organisation Member is a Member of every organisation project).
    await seed(
      page,
      KEY,
      [
        'Sync stalls when the device clock changes',
        'Crew switcher in the header',
        'Dark map style',
        'Route sheet opens without a signal',
      ],
      { visibility: 'private' },
    );
    await ok(
      page.request.put(`/api/v1/projects/${KEY}/members/${piotrId}`, {
        data: { role: 'Member' },
        headers: origin(page),
      }),
    );
    const todo = await statusOf(page, KEY, 'To do');
    const inProgress = await statusOf(page, KEY, 'In progress');
    await ok(
      page.request.post(`/api/v1/projects/${KEY}/board/move`, {
        data: { key: `${KEY}-3`, fromStatusId: todo.id, toStatusId: inProgress.id },
        headers: origin(page),
      }),
    );

    // 1. Anna's first visit: no line, no marks; the visit is stamped once the whole board was shown.
    const stamp = visited(page, KEY);
    await openBoard(page, KEY);
    expect((await stamp).ok()).toBe(true);
    await expect(page.getByText(/^Changed since your last visit,/)).toHaveCount(0);
    await expect(page.getByRole('img', { name: 'Changed since your last visit' })).toHaveCount(0);

    // 2. Piotr changes the titles of two cards in To do (the first and the last) and the priority of one in In progress.
    for (const [key, change] of [
      [`${KEY}-1`, { title: 'Sync stalls when the device clock jumps' }],
      [`${KEY}-4`, { title: 'Route sheet opens without any signal' }],
      [`${KEY}-3`, { priority: 'high' }],
    ] as const) {
      const { version } = (await (await ok(piotr.request.get(`/api/v1/issues/${key}`))).json()) as {
        version: number;
      };
      await ok(
        piotr.request.patch(`/api/v1/issues/${key}`, {
          data: { version, ...change },
          headers: origin(piotr),
        }),
      );
    }

    // 3. Anna's next visit (a full load): the line without a number, the marks on those three cards only.
    await openBoard(page, KEY);
    await expect(page.getByText(/^Changed since your last visit, .+\.$/)).toBeVisible();
    // The mark, the line's legend, stands on the sentence's first line (the owner, 2026-12-08: it sat above a one-line sentence).
    const legend = await page.locator('app-board-since').evaluate((since) => {
      const said = since.querySelector('.said')!;
      const line = parseFloat(getComputedStyle(said).lineHeight);
      const mark = since.querySelector('app-changed-mark')!.getBoundingClientRect();
      return Math.abs(mark.top + mark.height / 2 - (said.getBoundingClientRect().top + line / 2));
    });
    expect(legend).toBeLessThan(1.5);
    const mark = (key: string) =>
      card(page, key).getByRole('img', { name: 'Changed since your last visit' });
    await expect(mark(`${KEY}-1`)).toBeVisible();
    await expect(mark(`${KEY}-3`)).toBeVisible();
    await expect(mark(`${KEY}-4`)).toBeVisible();
    await expect(page.getByRole('img', { name: 'Changed since your last visit' })).toHaveCount(3);
    await checkAccessibility(page, 'the board since the last visit');

    // 4. Next changed goes to the first changed card in column order, then rank order (KEY-1, KEY-4 in To do, then KEY-3 in In progress); J goes on, and back at the round's start says there is no other, focus kept.
    const next = page.getByRole('button', { name: 'Next changed' });
    await expect(next).toHaveAttribute('aria-keyshortcuts', 'J');
    await next.click();
    const link = (key: string) => card(page, key).getByRole('link').first();
    await expect(link(`${KEY}-1`)).toBeFocused();
    await page.keyboard.press('j');
    await expect(link(`${KEY}-4`)).toBeFocused();
    await page.keyboard.press('j');
    await expect(link(`${KEY}-3`)).toBeFocused();
    await page.keyboard.press('j');
    await expect(announced(page)).toHaveText('No more changed cards.');
    await expect(link(`${KEY}-3`)).toBeFocused();
    // A round begun in the middle wraps past the board's end once: KEY-4, KEY-3, KEY-1, then no other.
    await link(`${KEY}-4`).focus();
    await page.keyboard.press('j');
    await expect(link(`${KEY}-3`)).toBeFocused();
    await page.keyboard.press('j');
    await expect(link(`${KEY}-1`)).toBeFocused();
    await page.keyboard.press('j');
    await expect(announced(page)).toHaveText('No more changed cards.');
    await expect(link(`${KEY}-1`)).toBeFocused();
    // 5. The changed filter, through the address: three cards; Back shows all four again, Forward the three.
    const all = page.locator('app-board-column li[data-key]');
    await expect(all).toHaveCount(4);
    const pill = page.getByRole('button', { name: 'Changed since my last visit' });
    await pill.click();
    await expect(page).toHaveURL(/changed=1/);
    await expect(pill).toHaveAttribute('aria-pressed', 'true');
    await expect(all).toHaveCount(3);
    await expect(
      page.getByRole('main').getByText('Showing issues changed since your last visit.'),
    ).toBeVisible();
    await checkAccessibility(page, 'the board with the changed filter on');
    await page.goBack();
    await expect(page).not.toHaveURL(/changed=1/);
    await expect(all).toHaveCount(4);
    await page.goForward();
    await expect(page).toHaveURL(/changed=1/);
    await expect(all).toHaveCount(3);
    await expect(mark(`${KEY}-1`)).toBeVisible();

    // 6. Piotr made a Viewer: the board with the since-line and the filters, and no handle, no Move to, no keyboard sentence; Alt+ArrowRight moves nothing.
    await ok(
      page.request.put(`/api/v1/projects/${KEY}/members/${piotrId}`, {
        data: { role: 'Viewer' },
        headers: origin(page),
      }),
    );
    await openBoard(piotr, KEY);
    await expect(piotr.getByRole('heading', { level: 1, name: 'Board' })).toBeVisible();
    await expect(card(piotr, `${KEY}-2`)).toBeVisible();
    await expect(piotr.getByRole('button', { name: /^Move / })).toHaveCount(0);
    await expect(piotr.getByText('Move a card with Alt')).toHaveCount(0);
    const viewerWrites = writes(piotr);
    // A Viewer picks nothing up: a press and a pull on a card lifts no copy.
    const viewed = await card(piotr, `${KEY}-2`).boundingBox();
    await piotr.mouse.move(viewed!.x + viewed!.width / 2, viewed!.y + 40);
    await piotr.mouse.down();
    // Let go in the gap beside the card, so the press makes no click on its link.
    await piotr.mouse.move(viewed!.x + viewed!.width + 6, viewed!.y + 80, { steps: 6 });
    await expect(piotr.locator('.wl-lifted')).toHaveCount(0);
    await piotr.mouse.up();
    await card(piotr, `${KEY}-2`).getByRole('link').first().focus();
    // The board acts on Alt+Arrow only after preventDefault: a key press that went through without it was handled and moved nothing.
    await piotr.evaluate(() =>
      window.addEventListener(
        'keydown',
        (event) =>
          setTimeout(() => (document.body.dataset['prevented'] = String(event.defaultPrevented))),
        { once: true },
      ),
    );
    await piotr.keyboard.press('Alt+ArrowRight');
    await expect(piotr.locator('body')).toHaveAttribute('data-prevented', 'false');
    expect(viewerWrites).toEqual([]);
    await openBoard(piotr, KEY);
    await expect(column(piotr, 'To do').locator(`li[data-key="${KEY}-2"]`)).toBeVisible();
    expect(viewerWrites).toEqual([]);
    await checkAccessibility(piotr, "a Viewer's board");
  } finally {
    await second.close();
    await archive(page, KEY);
  }
});

test("drops on the folded Done column: lit as a lane, written as the same drop on the open Done column, still folded with focus on its rail; the move panel for a status with resolutions; the workflow's refusal said beside it, nothing written", async ({
  page,
}) => {
  const KEY = keyFor('F');
  await page.setViewportSize({ width: 1280, height: 1000 });
  await signIn(page, 'anna@example.com', 'Anna K.');
  try {
    await seed(page, KEY, [
      'Proof of delivery photo is lost when the van drops signal',
      'Rename the export button',
      'Nightly sync of the depot floor plan',
      'Driver sign-in with a PIN',
    ]);
    // At 1280 the lanes do not all fit beside the open Done column: it starts folded, and a press on its rail opens it.
    await openBoard(page, KEY, '', false);
    await expect(page.getByRole('button', { name: 'Show the Done column' })).toBeVisible();
    await expect(page.locator('app-board-done-panel')).toHaveCount(0);
    await page.getByRole('button', { name: 'Show the Done column' }).click();
    await expect(page.locator('app-board-done-panel')).toBeVisible();
    // Measured again as the window changes: at 1000 it would leave less than a lane and a half, so it folds; back at 1280 the choice holds.
    await page.setViewportSize({ width: 1000, height: 1000 });
    await expect(page.getByRole('button', { name: 'Show the Done column' })).toBeVisible();
    await expect(page.locator('app-board-done-panel')).toHaveCount(0);
    await page.setViewportSize({ width: 1280, height: 1000 });
    await expect(page.locator('app-board-done-panel')).toBeVisible();
    const todo = column(page, 'To do');
    const done = await statusOf(page, KEY, 'Done');
    const box = async (locator: Locator) => {
      const found = await locator.boundingBox();
      expect(found).toBeTruthy();
      return found!;
    };
    const middle = async (locator: Locator) => {
      const found = await box(locator);
      return { x: found.x + found.width / 2, y: found.y + found.height / 2 };
    };

    // 0. The same drop on the open Done column first: what the rail must write too.
    let move = moved(page, KEY);
    await drag(
      page,
      `${KEY}-4`,
      () => middle(section(page, 'Done')),
      () => expect(section(page, 'Done').locator('.wl-preview')).toHaveCount(1),
    );
    const open = (await move).request().postDataJSON() as Record<string, unknown>;
    expect(open).toEqual({
      key: `${KEY}-4`,
      fromStatusId: expect.any(String),
      toStatusId: done.id,
    });

    await page.getByRole('button', { name: 'Fold the Done column' }).click();
    const lane = page.locator('app-board-done-rail');
    // The rail's name holds the status it shows: Done here, Closed once Closed comes first.
    const rail = lane.getByRole('button', { name: /^Show the .+ column$/ });
    await expect(rail).toHaveAccessibleName('Show the Done column');
    await expect(rail).toBeFocused();

    // 1. A card over the rail lights it as a lane, in Done's colour, and says where it lands (once the push has brought a board that scrolls to its end); the release writes what the open column wrote, and the column stays folded with focus on its rail.
    move = moved(page, KEY);
    await drag(
      page,
      `${KEY}-1`,
      () => middle(rail),
      async () => {
        await expect(lane).toHaveClass(/wl-lit/);
        await expect(lane.getByText('Lands in Done')).toBeVisible();
      },
    );
    const folded = (await move).request().postDataJSON() as Record<string, unknown>;
    expect(folded).toEqual({ ...open, key: `${KEY}-1` });
    await expect(rail).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('app-board-done-panel')).toHaveCount(0);
    await expect(rail).toBeFocused();
    await expect(
      page.getByRole('status').filter({ hasText: `Moved ${KEY}-1 to Done.` }),
    ).toBeVisible();
    await expect.poll(() => keysIn(todo)).toEqual([2, 3].map((n) => `${KEY}-${n}`));

    // 2. Closed first among the done statuses: the rail stands for it, so a drop asks for a resolution in the move panel beside it; Move writes it, and the column stays folded.
    const settings = await project(page, KEY);
    const ids = settings.statuses.map((status) => status.id);
    const closed = settings.statuses.find((status) => status.name === 'Closed')!;
    const order = [...ids.filter((id) => id !== closed.id)];
    order.splice(order.indexOf(done.id), 0, closed.id);
    await ok(
      page.request.put(`/api/v1/projects/${KEY}/statuses/order`, {
        data: { version: settings.configVersion, ids: order },
        headers: origin(page),
      }),
    );
    await openBoard(page, KEY, '', false);
    await expect(rail).toHaveAttribute('aria-expanded', 'false');
    await expect(rail).toHaveAccessibleName('Show the Closed column');
    const sent = writes(page);
    await drag(
      page,
      `${KEY}-2`,
      () => middle(rail),
      async () => {
        await expect(lane).toHaveClass(/wl-lit/);
        await expect(lane.getByText('Lands in Closed')).toBeVisible();
      },
    );
    const panel = page.getByRole('dialog', { name: new RegExp(`^Move ${KEY}-2 to\\s*Closed$`) });
    await expect(panel).toBeVisible();
    expect(sent).toEqual([]);
    await panel.getByRole('radio', { name: 'Duplicate' }).check();
    move = moved(page, KEY);
    await panel.getByRole('button', { name: 'Move', exact: true }).click();
    expect((await move).request().postDataJSON()).toMatchObject({
      key: `${KEY}-2`,
      toStatusId: closed.id,
      resolution: 'Duplicate',
    });
    await expect(rail).toHaveAttribute('aria-expanded', 'false');
    await expect(rail).toBeFocused();

    // 3. The workflow keeps To do out of Closed: the rail dims from pick-up, says why beside it while the card is over it, and a release there writes nothing.
    const now = await project(page, KEY);
    const progress = now.statuses.find((status) => status.name === 'In progress')!;
    await ok(
      page.request.put(`/api/v1/projects/${KEY}/workflow`, {
        data: {
          version: now.configVersion,
          targets: now.statuses.map((status) => ({
            toStatusId: status.id,
            from: status.id === closed.id ? [progress.id] : 'any',
          })),
        },
        headers: origin(page),
      }),
    );
    await openBoard(page, KEY, '', false);
    sent.length = 0;
    await drag(
      page,
      `${KEY}-3`,
      () => middle(rail),
      async () => {
        await expect(lane).toHaveClass(/refused/);
        await expect(lane.getByText('The workflow does not go here from To do.')).toBeVisible();
      },
    );
    await expect.poll(() => keysIn(todo)).toEqual([`${KEY}-3`]);
    await expect(rail).toHaveAttribute('aria-expanded', 'false');
    expect(sent).toEqual([]);

    // 4. Long names (a status's name takes up to 50 characters), a card in the last column: the tag stands on the rail's top edge, whole, inside the window, clear of the last column's name and its card.
    const named = await project(page, KEY);
    const inQa = named.statuses.find((status) => status.name === 'In QA')!;
    const toDo = named.statuses.find((status) => status.name === 'To do')!;
    for (const data of [
      { key: `${KEY}-1`, fromStatusId: done.id, toStatusId: inQa.id },
      { key: `${KEY}-3`, fromStatusId: toDo.id, toStatusId: progress.id },
    ])
      await ok(
        page.request.post(`/api/v1/projects/${KEY}/board/move`, { data, headers: origin(page) }),
      );
    for (const [id, name] of [
      [inQa.id, 'Waiting for the depot to confirm the fix'],
      [closed.id, 'Released to the depot floor and signed by the lead'],
    ] as const) {
      const { configVersion } = await project(page, KEY);
      await ok(
        page.request.patch(`/api/v1/projects/${KEY}/statuses/${id}`, {
          data: { version: configVersion, name },
          headers: origin(page),
        }),
      );
    }
    await openBoard(page, KEY, '', false);
    sent.length = 0;
    await drag(
      page,
      `${KEY}-3`,
      () => middle(rail),
      async () => {
        await expect(lane).toHaveClass(/wl-lit/);
        await expect(
          lane.getByText('Lands in Released to the depot floor and signed by the lead'),
        ).toBeVisible();
      },
      { release: false },
    );
    const clear = await lane.locator('.lands').evaluate((tag) => {
      const at = tag.getBoundingClientRect();
      const last = [...document.querySelectorAll('app-board-column')].at(-1)!;
      const covered: string[] = [];
      const walk = document.createTreeWalker(last, NodeFilter.SHOW_TEXT);
      for (let each = walk.nextNode(); each; each = walk.nextNode()) {
        const range = document.createRange();
        range.selectNodeContents(each);
        for (const box of range.getClientRects())
          if (
            box.width > 1 &&
            box.height > 1 &&
            box.left < at.right &&
            box.right > at.left &&
            box.top < at.bottom &&
            box.bottom > at.top
          )
            covered.push(each.textContent!.trim());
      }
      return {
        last: last.querySelector('h2 .name')?.textContent?.trim(),
        covered,
        inside: at.left >= 0 && at.right <= innerWidth && at.top >= 0,
        whole: tag.scrollWidth <= tag.clientWidth,
      };
    });
    expect(clear).toEqual({
      last: 'Waiting for the depot to confirm the fix',
      covered: [],
      inside: true,
      whole: true,
    });
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await expect(page.locator('.wl-lifted')).toHaveCount(0);
    expect(sent).toEqual([]);
  } finally {
    await archive(page, KEY);
  }
});

test('copies the line for an assistant and changes nothing, opens the board from the backlog’s folded sprint, moves without motion under reduced motion, and shows one column at a time at 390 px', async ({
  page,
  context,
}) => {
  const KEY = keyFor('G');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await signIn(page, 'anna@example.com', 'Anna K.');
  try {
    await seed(
      page,
      KEY,
      [
        'Sync stalls when the device clock changes',
        'Crew switcher in the header',
        'Dark map style',
      ],
      { sprint: [1, 2] },
    );

    // 1. The backlog folds the running sprint to its header; Open board shows it on the board.
    await page.goto(`/projects/${KEY}/backlog`);
    const sprint = page
      .locator('app-sprint-card')
      .filter({ has: page.getByRole('heading', { name: 'Sprint 1', exact: true }) });
    await expect(sprint.getByText('active', { exact: true })).toBeVisible();
    await expect(sprint.getByRole('link', { name: new RegExp(`^${KEY}-1 `) })).toHaveCount(0);
    const read = boardRead(page, KEY);
    await sprint.getByRole('link', { name: 'Open board' }).click();
    expect((await read).ok()).toBe(true);
    await expect(page).toHaveURL(new RegExp(`/projects/${KEY}/board\\?scope=sprint$`));
    await expect(page.getByRole('heading', { level: 1, name: 'Board' })).toBeVisible();
    await expect.poll(() => keysIn(column(page, 'To do'))).toEqual([`${KEY}-1`, `${KEY}-2`]);

    // 2. Copy line for assistant, last in Move to: the line is on the clipboard, the toast says so, and nothing is written.
    const sent = writes(page);
    await handle(page, `${KEY}-1`).focus();
    await page.keyboard.press('Enter');
    await page
      .getByRole('menu', { name: 'Move to' })
      .getByRole('menuitem', { name: 'Copy line for assistant' })
      .click();
    await expect(
      page
        .getByRole('status')
        .filter({ hasText: `Line for ${KEY}-1 copied. Paste it to your assistant.` }),
    ).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      `Start ${KEY}-1 in wilco: call start_issue with key ${KEY}-1, then work from its brief.`,
    );
    await expect(handle(page, `${KEY}-1`)).toBeFocused();
    expect(sent).toEqual([]);

    // 3. Reduced motion: a keyboard move slides nothing, and a lifted card is not tilted.
    await reduceMotion(page);
    // What began before the switch (the menu's close, the handle's colours) runs on at its old length: let it end first, so the sample below sees only what the move starts.
    await page.evaluate(() =>
      Promise.all(
        document
          .getAnimations()
          .filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity)
          .map((animation) => animation.finished.catch(() => undefined)),
      ),
    );
    let move = moved(page, KEY);
    await page.keyboard.press('Alt+ArrowRight');
    // One sample at once, while a slide would still run (a poll would wait for it to end).
    expect(await moving(page)).toEqual([]);
    expect((await move).ok()).toBe(true);
    await expect(announced(page)).toHaveText(`Moved ${KEY}-1 to Reopened.`);
    expect(await moving(page)).toEqual([]);
    await card(page, `${KEY}-2`).hover();
    const grip = await handle(page, `${KEY}-2`).boundingBox();
    expect(grip).toBeTruthy();
    await page.mouse.move(grip!.x + grip!.width / 2, grip!.y + grip!.height / 2);
    await page.mouse.down();
    await page.mouse.move(grip!.x + grip!.width / 2, grip!.y - 20, { steps: 6 });
    const preview = page.locator('.wl-lifted');
    await expect(preview).toBeVisible();
    // Neither scaled nor tilted under reduced motion.
    expect(['none', 'matrix(1, 0, 0, 1, 0, 0)']).toContain(
      await preview.evaluate((element) => getComputedStyle(element).transform),
    );
    await page.mouse.move(640, 20, { steps: 10 });
    await page.mouse.up();
    await expect(preview).toHaveCount(0);
    await expect(card(page, `${KEY}-2`)).toBeVisible();
    await page.emulateMedia({ reducedMotion: 'no-preference' });

    // 4. At 390 px: no drag, one column at a time with the Column select, Move to as a sheet; the select follows the moved card; nothing scrolls sideways.
    await page.setViewportSize({ width: 390, height: 844 });
    const select = page.getByRole('button', { name: /^Column/ });
    await expect(select).toContainText('To do');
    await expect(page.locator('app-board-column')).toHaveCount(1);
    await expect(card(page, `${KEY}-2`)).toBeVisible();
    await noSidewaysScroll(page);
    await checkAccessibility(page, 'the board at 390 px');
    await select.click();
    await page.getByRole('option', { name: 'Reopened' }).click();
    await expect(select).toContainText('Reopened');
    await expect(card(page, `${KEY}-1`)).toBeVisible();
    await select.click();
    await page.getByRole('option', { name: 'To do' }).click();
    await handle(page, `${KEY}-2`).click();
    const sheet = page.getByRole('dialog', { name: `Move ${KEY}-2 to` });
    await expect(sheet).toBeVisible();
    await noSidewaysScroll(page);
    await checkAccessibility(page, 'the Move to sheet at 390 px');
    await sheet.getByRole('menuitem', { name: 'In progress', exact: true }).click();
    const panel = page.getByRole('dialog', {
      name: new RegExp(`^Move ${KEY}-2 to\\s*In progress$`),
    });
    move = moved(page, KEY);
    await panel.getByRole('button', { name: 'Move', exact: true }).click();
    expect((await move).ok()).toBe(true);
    await expect(select).toContainText('In progress');
    await expect(handle(page, `${KEY}-2`)).toBeFocused();
    await noSidewaysScroll(page);
    // The panel's entry, named from the done statuses.
    await select.click();
    await page.getByRole('option', { name: 'Done and Closed' }).click();
    await expect(page.getByRole('complementary', { name: 'Done issues' })).toBeVisible();
    await noSidewaysScroll(page);
  } finally {
    await archive(page, KEY);
  }
});

test('labels on cards and backlog rows: the chip row, "+N" and its popover by click, a label filtering the board with focus on the card, a press that travels picking the card up, the description, and the rows dropping them at 390 px', async ({
  page,
}) => {
  const KEY = keyFor('L');
  await signIn(page, 'anna@example.com', 'Anna K.');
  try {
    await seed(
      page,
      KEY,
      [
        'Proof of delivery photo is lost when the van drops signal',
        'Nightly sync',
        'Rename the export button',
      ],
      { sprint: [1, 2, 3] },
    );
    const many = [
      'proof of delivery',
      'offline',
      'driver app',
      'regression',
      'customer reported',
      'security review before release',
    ];
    for (const [n, labels] of [
      [1, many],
      [2, ['sync']],
    ] as const) {
      const issue = (await (await ok(page.request.get(`/api/v1/issues/${KEY}-${n}`))).json()) as {
        version: number;
      };
      await ok(
        page.request.patch(`/api/v1/issues/${KEY}-${n}`, {
          data: { version: issue.version, labels },
          headers: origin(page),
        }),
      );
    }
    await openBoard(page, KEY, '?scope=sprint');

    // 1. One line under the title: as many chips as fit, then "+N" counting the rest; no row on a card without labels; the link says every label.
    const chips = card(page, `${KEY}-1`).locator('app-label-chips');
    await expect(chips).toHaveAttribute('aria-hidden', 'true');
    // Read together: a refit once the fonts have loaded can land between two reads.
    const fit = () =>
      chips.evaluate((row) => ({
        shown: row.querySelectorAll(':scope > .label:not([hidden])').length,
        more: row.querySelector(':scope > button.more')?.textContent?.trim(),
      }));
    await expect
      .poll(async () => {
        const { shown, more } = await fit();
        return shown > 0 && more === `+${many.length - shown}`;
      })
      .toBe(true);
    await expect(card(page, `${KEY}-3`).locator('.chips')).toHaveCount(0);
    const title = card(page, `${KEY}-1`).getByRole('link');
    await expect(title).toHaveAccessibleDescription(new RegExp(`Labels: ${many.join(', ')}\\.`));
    const top = await chips.evaluate((row) => {
      const boxes = [...row.children]
        .filter((child) => !(child as HTMLElement).hidden && !child.classList.contains('probe'))
        .map((child) => child.getBoundingClientRect());
      const card = row.closest('app-board-card')!.getBoundingClientRect();
      return {
        lines: new Set(boxes.map((box) => Math.round(box.top))).size,
        inside: boxes.every((box) => box.right <= card.right),
      };
    });
    expect(top).toEqual({ lines: 1, inside: true });
    // Pointer shortcuts: the card keeps its two tab stops.
    await expect(
      card(page, `${KEY}-1`).locator('app-label-chips button[tabindex="0"]'),
    ).toHaveCount(0);

    // 2. "+N" opens every label on a click, never on hover; Escape closes it.
    const more = chips.locator(':scope > button.more');
    await more.hover();
    await expect(page.locator('.wl-label-pop')).toHaveCount(0);
    await more.click();
    const pop = page.locator('.wl-label-pop');
    await expect(pop.getByText(`Labels on ${KEY}-1`)).toBeVisible();
    await expect(pop.locator('app-chip')).toHaveText(many);
    await expect(pop.getByText('Click a label to filter the board.')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(pop).toHaveCount(0);

    // 3. A click on a label filters the board through the URL; the chip wears the ring and focus goes to the card's title.
    let read = boardRead(page, KEY);
    await chips.locator(':scope > button.label').first().click();
    expect((await read).ok()).toBe(true);
    await expect(page).toHaveURL(/label=proof(%20|\+)of(%20|\+)delivery/);
    await expect(
      page.getByRole('main').getByText('Showing issues labelled proof of delivery.'),
    ).toBeVisible();
    await expect(card(page, `${KEY}-2`)).toHaveCount(0);
    await expect(chips.locator(':scope > button.label.on')).toHaveText('proof of delivery');
    await expect(title).toBeFocused();
    await checkAccessibility(page, 'the board filtered by a label');

    // 4. The same chip again takes the filter off.
    read = boardRead(page, KEY);
    await chips.locator(':scope > button.label.on').click();
    expect((await read).ok()).toBe(true);
    await expect(card(page, `${KEY}-2`)).toBeVisible();

    // 5. A press on a chip that travels past the threshold picks the card up, and filters nothing.
    const sent = writes(page);
    const chip = card(page, `${KEY}-2`).locator('app-label-chips button.label').first();
    const box = (await chip.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y - 12, { steps: 4 });
    await expect(page.locator('.wl-lifted')).toBeVisible();
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await expect(page.locator('.wl-lifted')).toHaveCount(0);
    expect(page.url()).not.toContain('label=');
    expect(sent).toEqual([]);

    // 6. The backlog's rows show the labels after the title as words, and drop them at 390 px; the link still says them.
    await ok(
      page.request.post(`/api/v1/projects/${KEY}/order`, {
        data: { keys: [`${KEY}-1`], sprint: null },
        headers: origin(page),
      }),
    );
    await page.goto(`/projects/${KEY}/backlog`);
    const row = page.locator(`app-backlog-list li[data-key="${KEY}-1"]`);
    await expect(row.locator('app-label-chips')).toBeVisible();
    await expect(row.locator('app-label-chips button')).toHaveCount(0);
    await expect(row.getByRole('link')).toHaveAccessibleName(
      new RegExp(`^${KEY}-1 Proof of delivery photo`),
    );
    await expect(row.getByRole('link')).toHaveAccessibleDescription(
      new RegExp(`Labels: ${many.join(', ')}\\.`),
    );
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(row.locator('app-label-chips')).toBeHidden();
    await noSidewaysScroll(page);
  } finally {
    await archive(page, KEY);
  }
});

test('scrolls the strip down and sideways while a card is dragged near its edges, never far from them, stopped by Escape, and drops where the preview showed', async ({
  page,
}) => {
  const KEY = keyFor('W');
  await signIn(page, 'anna@example.com', 'Anna K.');
  await seed(
    page,
    KEY,
    Array.from({ length: 18 }, (_, n) => `Gate scanner reading ${n + 1}`),
  );
  try {
    // Narrow and short: the strip overflows both ways inside a page that does not scroll.
    await page.setViewportSize({ width: 960, height: 640 });
    await openBoard(page, KEY, '?scope=open');
    const strip = page.getByRole('region', { name: 'Board columns' });
    await expect(column(page, 'To do').locator('li[data-key]')).toHaveCount(18);
    const room = await strip.evaluate((element) => ({
      down: element.scrollHeight - element.clientHeight,
      sideways: element.scrollWidth - element.clientWidth,
    }));
    expect(room.down).toBeGreaterThan(200);
    expect(room.sideways).toBeGreaterThan(100);
    const box = (await strip.boundingBox())!;
    const scrolled = () =>
      strip.evaluate((element) => ({ top: element.scrollTop, left: element.scrollLeft }));
    const lift = async (key: string) => {
      const from = (await card(page, key).boundingBox())!;
      const at = { x: from.x + from.width / 2, y: from.y + 40 };
      await page.mouse.move(at.x, at.y);
      await page.mouse.down();
      await page.mouse.move(at.x, at.y - 4, { steps: 2 });
      await page.mouse.move(at.x, at.y - 12, { steps: 3 });
      await expect(page.locator('.wl-lifted')).toBeVisible();
      return at.x;
    };
    let sentBody: Record<string, unknown> | null = null;
    page.on('request', (request) => {
      if (
        request.method() === 'POST' &&
        request.url().endsWith(`/api/v1/projects/${KEY}/board/move`)
      )
        sentBody = request.postDataJSON();
    });

    // Held in the strip's middle: nothing scrolls.
    const x = await lift(`${KEY}-1`);
    await page.mouse.move(x, box.y + box.height / 2, { steps: 10 });
    await page.waitForTimeout(800);
    expect(await scrolled()).toEqual({ top: 0, left: 0 });
    // Near its bottom: the strip scrolls down (the page never does).
    await page.mouse.move(x, box.y + box.height - 10, { steps: 6 });
    await expect.poll(async () => (await scrolled()).top).toBeGreaterThan(100);
    // Back in the middle it stops, and the drop lands where the preview stands.
    await page.mouse.move(x, box.y + box.height / 2, { steps: 6 });
    await page.waitForTimeout(400);
    const still = await scrolled();
    await page.waitForTimeout(400);
    expect(await scrolled()).toEqual(still);
    const shown = await column(page, 'To do')
      .locator('li.wl-preview')
      .evaluate((preview) => {
        const near = (step: 'previousElementSibling' | 'nextElementSibling') => {
          let each = preview[step] as HTMLElement | null;
          while (each && (each.hidden || !each.matches('li[data-key]')))
            each = each[step] as HTMLElement | null;
          return each?.dataset['key'];
        };
        return { above: near('previousElementSibling'), below: near('nextElementSibling') };
      });
    const answer = moved(page, KEY);
    await page.mouse.up();
    expect((await answer).ok()).toBe(true);
    expect(sentBody).toMatchObject(
      shown.above
        ? { key: `${KEY}-1`, after: shown.above }
        : { key: `${KEY}-1`, before: shown.below },
    );
    expect(await page.evaluate(() => window.scrollY)).toBe(0);

    // Near its right edge: the strip scrolls sideways; Escape stops it, flies the card home and writes nothing.
    sentBody = null;
    await strip.evaluate((element) => element.scrollTo(0, 0));
    await lift(`${KEY}-2`);
    await page.mouse.move(box.x + box.width - 10, box.y + box.height / 2, { steps: 15 });
    await expect.poll(async () => (await scrolled()).left).toBeGreaterThan(50);
    await page.keyboard.press('Escape');
    await expect(page.locator('.wl-lifted')).toHaveCount(0);
    const stopped = await scrolled();
    await page.waitForTimeout(500);
    expect(await scrolled()).toEqual(stopped);
    await page.mouse.up();
    expect(sentBody).toBeNull();

    // Held over the sidebar, level with the strip: nothing scrolls, as nothing left of the page's root does (the owner's choice C, 2026-12-24).
    const sidebar = (await page.locator('#wl-sidebar').boundingBox())!;
    expect(sidebar.width).toBeGreaterThan(40);
    await strip.evaluate((element) => element.scrollTo(0, 0));
    await lift(`${KEY}-2`);
    await strip.evaluate((element) => element.scrollTo(80, 0));
    await page.mouse.move(sidebar.x + sidebar.width / 2, box.y + box.height / 2, { steps: 15 });
    const arrived = await scrolled();
    expect(arrived.left).toBeGreaterThan(0);
    await page.waitForTimeout(800);
    expect(await scrolled()).toEqual(arrived);
    await page.keyboard.press('Escape');
    await expect(page.locator('.wl-lifted')).toHaveCount(0);
    await page.mouse.up();
    expect(sentBody).toBeNull();

    // Pushed past the strip's edge, onto the folded Done rail, into the gap before it, the gutter after it or to the window's edge: the strip scrolls on (flow scan 2026-12-18). While it can still move, the rail is part of the push (the owner's choice C, 2026-12-24): it lights nothing, and a card let go on it, as anywhere else past the strip, goes home and nothing is written. The flow scan's overshoot: from the board's start onto the rail's middle, held 0.6 s, let go.
    await page.getByRole('button', { name: 'Fold the Done column' }).click();
    const railButton = page.getByRole('button', { name: 'Show the Done column' });
    await expect(railButton).toBeVisible();
    const end = await strip.evaluate((element) => element.scrollWidth - element.clientWidth);
    expect(end).toBeGreaterThan(600);
    const lanes = (await strip.boundingBox())!;
    const rail = (await railButton.boundingBox())!;
    expect(rail.width).toBeLessThan(80);
    const host = page.locator('app-board-done-rail');
    const y = lanes.y + lanes.height / 2;
    for (const x of [
      rail.x + rail.width / 2,
      (lanes.x + lanes.width + rail.x) / 2,
      rail.x + rail.width + 14,
      page.viewportSize()!.width - 2,
    ]) {
      sentBody = null;
      await strip.evaluate((element) => element.scrollTo(0, 0));
      await lift(`${KEY}-3`);
      await page.mouse.move(x, y, { steps: 15 });
      await page.waitForTimeout(600);
      expect((await scrolled()).left).toBeGreaterThan(50);
      expect((await scrolled()).left).toBeLessThan(end - 1);
      await expect(host).not.toHaveClass(/wl-lit/);
      await page.mouse.up();
      await expect(page.locator('.wl-lifted')).toHaveCount(0);
      await expect(card(page, `${KEY}-3`)).toBeVisible();
      await page.waitForTimeout(300);
      expect(sentBody).toBeNull();
    }

    // Held on the rail, the strip goes on to its end, quiet all the way (every scroll short of the end left the rail unlit); there the rail lights, says "Lands in Done", and a release puts the card in Done.
    await strip.evaluate((element) => {
      element.scrollTo(0, 0);
      const seen: { left: number; lit: boolean }[] = [];
      Object.assign(window, { pushSeen: seen });
      element.addEventListener('scroll', () =>
        seen.push({
          left: element.scrollLeft,
          lit: !!document.querySelector('app-board-done-rail.wl-lit'),
        }),
      );
    });
    await lift(`${KEY}-3`);
    await page.mouse.move(rail.x + rail.width / 2, y, { steps: 15 });
    await expect.poll(async () => (await scrolled()).left).toBeGreaterThanOrEqual(end - 1);
    await expect(host).toHaveClass(/wl-lit/);
    await expect(host.getByText('Lands in Done')).toBeVisible();
    const pushed = await page.evaluate(
      () => (window as unknown as { pushSeen: { left: number; lit: boolean }[] }).pushSeen,
    );
    const short = pushed.filter((each) => each.left < end - 1);
    expect(short.length).toBeGreaterThan(3);
    expect(short.filter((each) => each.lit)).toEqual([]);
    const done = await statusOf(page, KEY, 'Done');
    const landed = moved(page, KEY);
    await page.mouse.up();
    expect((await landed).ok()).toBe(true);
    expect(sentBody).toMatchObject({ key: `${KEY}-3`, toStatusId: done.id });
  } finally {
    await archive(page, KEY);
  }
});

test('blocked cards: the chip and its sentence after a link made through the API, the popover by click and its blocker’s link, the chip gone at once when the blocker is dropped on Done and back after the read Undo or a drag out of Done makes, one chip line with labels behind "+N" or gone, axe and reduced motion with the popover open; at 390 px with touch the popover by tap, nothing scrolling sideways', async ({
  page,
  browser,
}) => {
  const KEY = keyFor('B');
  await page.setViewportSize({ width: 1440, height: 1000 });
  await signIn(page, 'anna@example.com', 'Anna K.');
  const k = (n: number) => `${KEY}-${n}`;
  try {
    await seed(page, KEY, [
      'Keep the active route when the app goes to the background',
      'Driver app drops the route after a phone call',
      'Fuel card report totals are off by one day',
      'Update the depot tablets to the new OS build',
    ]);
    const link = (blocked: number, blocker: number) =>
      ok(
        page.request.post(`/api/v1/issues/${k(blocked)}/links`, {
          data: { as: 'blocked_by', other: k(blocker) },
          headers: origin(page),
        }),
      );
    await link(2, 1);
    await link(3, 1);
    await link(3, 4);
    const three = (await (await ok(page.request.get(`/api/v1/issues/${k(3)}`))).json()) as {
      version: number;
    };
    const labels = ['reports', 'billing', 'driver app'];
    await ok(
      page.request.patch(`/api/v1/issues/${k(3)}`, {
        data: { version: three.version, labels },
        headers: origin(page),
      }),
    );
    await openBoard(page, KEY);
    const chip = (n: number) => card(page, k(n)).locator('app-blocked-chip');
    const pop = page.locator('.wl-blocked-pop');

    // 1. The blocked card shows the chip first on its line, hidden from screen readers and out of the tab order; its link says the blocker. The blocker's own card shows nothing.
    await expect(chip(2)).toHaveText(new RegExp(`^\\s*Blocked by\\s+${k(1)}\\s*$`));
    await expect(chip(2)).toHaveAttribute('aria-hidden', 'true');
    await expect(chip(2).locator('button')).toHaveAttribute('tabindex', '-1');
    await expect(card(page, k(2)).getByRole('link')).toHaveAccessibleDescription(
      new RegExp(
        `Blocked by ${k(1)}, Keep the active route when the app goes to the background, To do\\.`,
      ),
    );
    await expect(chip(1)).toHaveCount(0);

    // 2. Two blockers and three labels: "Blocked by KEY-1 +1" first, then the labels behind "+N" or gone, on one line inside the card; the link says both blockers and every label.
    await expect(chip(3)).toHaveText(new RegExp(`^\\s*Blocked by\\s+${k(1)}\\s+\\+1\\s*$`));
    const line = () =>
      card(page, k(3)).evaluate((item) => {
        const host = item.querySelector('app-board-card')!;
        const boxes = [...host.querySelectorAll('.chips app-chip, .chips button.more')]
          .filter((node) => !node.closest('.probe'))
          .map((node) => node.getBoundingClientRect())
          .filter((box) => box.width > 0);
        const inner =
          host.getBoundingClientRect().right - parseFloat(getComputedStyle(host).paddingRight);
        return {
          lines: new Set(boxes.map((box) => Math.round(box.top))).size,
          inside: boxes.every((box) => box.right <= inner + 0.5),
        };
      });
    await expect.poll(line).toEqual({ lines: 1, inside: true });
    expect(
      await card(page, k(3)).locator('app-label-chips button.label:visible').count(),
    ).toBeLessThan(labels.length);
    await expect(card(page, k(3)).getByRole('link')).toHaveAccessibleDescription(
      new RegExp(
        `Blocked by ${k(1)}, .*, To do; ${k(4)}, Update the depot tablets to the new OS build, To do\\..*Labels: ${labels.join(', ')}\\.`,
      ),
    );

    // 3. A click opens the blockers: the heading, each blocker with its status and assignee, the note; axe passes with it open, and under reduced motion nothing runs; Escape closes it.
    await chip(3).locator('button').click();
    await expect(pop.locator('.head')).toHaveText('Blocked by');
    await expect(pop.locator('a')).toHaveCount(2);
    await expect(pop.locator('a').first()).toContainText(`${k(1)}`);
    await expect(pop.locator('a').first()).toContainText('To do, Unassigned');
    await expect(pop).toContainText('A blocker stops showing here once it is done.');
    await checkAccessibility(page, 'the board with blocked cards and the blockers popover open');
    await page.keyboard.press('Escape');
    await expect(pop).toHaveCount(0);
    await reduceMotion(page);
    await chip(3).locator('button').click();
    await expect(pop).toBeVisible();
    expect(await moving(page)).toEqual([]);
    // A press outside closes it too: on the board's heading, where nothing is a control.
    await page.getByRole('heading', { level: 1 }).click();
    await expect(pop).toHaveCount(0);
    await page.emulateMedia({ reducedMotion: 'no-preference' });

    // 4. A blocker's link opens its issue.
    await chip(2).locator('button').click();
    await pop.locator('a').first().click();
    await expect(page).toHaveURL(new RegExp(`/issues/${k(1)}$`));
    await openBoard(page, KEY);

    // 5. The blocker dropped on Done: its chips go at once, with no new read of the board; KEY-3 still waits on KEY-4, alone now. Every read of the board is held meanwhile (the live read the move's own nudge brings, live updates design, decision 11), so the chips cannot have come from one.
    let letReads: () => void = () => undefined;
    const readsHeld = new Promise<void>((resolve) => (letReads = resolve));
    const boardPath = `/api/v1/projects/${KEY}/board`;
    const holdReads = async (route: Route) => {
      await readsHeld;
      await route.continue();
    };
    await page.route((url) => url.pathname === boardPath, holdReads);
    const move = moved(page, KEY);
    await drag(
      page,
      k(1),
      async () => {
        const target = (await section(page, 'Done').boundingBox())!;
        return { x: target.x + target.width / 2, y: target.y + target.height / 2 };
      },
      () => expect(section(page, 'Done').locator('.wl-preview')).toHaveCount(1),
    );
    expect((await move).ok()).toBe(true);
    await expect(chip(2)).toHaveCount(0);
    await expect(chip(3)).toHaveText(new RegExp(`^\\s*Blocked by\\s+${k(4)}\\s*$`));
    await expect(card(page, k(2)).getByRole('link')).not.toHaveAccessibleDescription(/Blocked by/);
    letReads();
    await page.unroute((url) => url.pathname === boardPath, holdReads);
    // Let the live read land before the Undo, so the read below is the Undo's; it changes nothing.
    await page.waitForTimeout(2500);
    await expect(chip(2)).toHaveCount(0);

    // 6. Undo puts it back out of Done: the board is read, and the chips come back. (Reads are not counted from here: each move's own nudge also reads the board live.)
    const toast = page
      .getByRole('status')
      .filter({ has: page.getByRole('button', { name: 'Dismiss' }) });
    const read = boardRead(page, KEY);
    await toast.getByRole('button', { name: 'Undo' }).click();
    expect((await read).ok()).toBe(true);
    await expect(chip(2)).toHaveText(new RegExp(`^\\s*Blocked by\\s+${k(1)}\\s*$`));
    await expect(chip(3)).toHaveText(new RegExp(`^\\s*Blocked by\\s+${k(1)}\\s+\\+1\\s*$`));

    // 6b. Dropped on Done again, then its done row dragged back to In progress: the board is read once more, and the chips come back.
    const again = moved(page, KEY);
    await drag(
      page,
      k(1),
      async () => {
        const target = (await section(page, 'Done').boundingBox())!;
        return { x: target.x + target.width / 2, y: target.y + target.height / 2 };
      },
      () => expect(section(page, 'Done').locator('.wl-preview')).toHaveCount(1),
    );
    expect((await again).ok()).toBe(true);
    await expect(chip(2)).toHaveCount(0);
    // In progress sits under the open Done column at 1440 (the strip shows two and a half columns): scrolled into the strip's view first, so the drop lands on it and not on the panel.
    await column(page, 'In progress').scrollIntoViewIfNeeded();
    const back = moved(page, KEY);
    const reread = boardRead(page, KEY);
    await drag(
      page,
      k(1),
      async () => {
        const target = (await column(page, 'In progress').boundingBox())!;
        return { x: target.x + target.width / 2, y: target.y + target.height / 2 };
      },
      () => expect(column(page, 'In progress').locator('.wl-preview')).toHaveCount(1),
      { at: 'body' },
    );
    expect((await back).ok()).toBe(true);
    expect((await reread).ok()).toBe(true);
    await expect(chip(2)).toHaveText(new RegExp(`^\\s*Blocked by\\s+${k(1)}\\s*$`));
    await expect(chip(3)).toHaveText(new RegExp(`^\\s*Blocked by\\s+${k(1)}\\s+\\+1\\s*$`));

    // 7. At 390 px with touch: one column, the popover by tap inside the window, nothing scrolling sideways, axe passing with it open.
    const narrow = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    try {
      const phone = await narrow.newPage();
      await signIn(phone, 'anna@example.com', 'Anna K.');
      await openBoard(phone, KEY);
      await expect(phone.getByRole('button', { name: /^Column/ })).toContainText('To do');
      const tapped = card(phone, k(3)).locator('app-blocked-chip button');
      await tapped.tap();
      const sheet = phone.locator('.wl-blocked-pop');
      await expect(sheet.locator('a')).toHaveCount(2);
      const box = (await sheet.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(390);
      await noSidewaysScroll(phone);
      await checkAccessibility(phone, 'the blockers popover at 390 px');
      await sheet.locator('a').nth(1).tap();
      await expect(phone).toHaveURL(new RegExp(`/issues/${k(4)}$`));
    } finally {
      await narrow.close();
    }
  } finally {
    await archive(page, KEY);
  }
});

test('the open Done column: a row’s text starts at its section’s edge, and the column widens by its grip with the mouse and the keys, kept after a reload', async ({
  page,
}) => {
  const KEY = keyFor('W');
  await page.setViewportSize({ width: 1920, height: 1000 });
  await signIn(page, 'anna@example.com', 'Anna K.');
  try {
    await seed(page, KEY, [
      'Driver app keeps the route when the depot Wi-Fi drops',
      'Pallet label prints the bay number in large type',
    ]);
    const todo = await statusOf(page, KEY, 'To do');
    const done = await statusOf(page, KEY, 'Done');
    await ok(
      page.request.post(`/api/v1/projects/${KEY}/board/move`, {
        data: { key: `${KEY}-1`, fromStatusId: todo.id, toStatusId: done.id },
        headers: origin(page),
      }),
    );
    await openBoard(page, KEY, '?scope=open');
    const panel = page.locator('app-board-done-panel');
    // No column kept for Move to: the row's key stands where the section's glyph does (read together, once the column's opening has ended).
    await expect
      .poll(() =>
        panel.evaluate((el, key) => {
          const left = (selector: string) =>
            el.querySelector(selector)!.getBoundingClientRect().left;
          return left(`li[data-key="${key}"] app-issue-key`) - left('h2 app-status-glyph');
        }, `${KEY}-1`),
      )
      .toBe(0);
    await expect(handle(page, `${KEY}-1`)).toBeAttached();

    const grip = page.getByRole('separator', { name: 'Width of the Done column' });
    await expect(grip).toHaveAttribute('aria-valuenow', '320');
    await expect(grip).toHaveAttribute('aria-valuemin', '320');
    await expect(grip).toHaveAttribute('aria-valuemax', '560');
    const width = () => panel.evaluate((el) => el.getBoundingClientRect().width);
    const box = (await grip.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(24);
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 - 100, box.y + box.height / 2, { steps: 6 });
    await page.mouse.up();
    await expect(grip).toHaveAttribute('aria-valuenow', '420');
    expect(await width()).toBe(420);
    await grip.focus();
    await page.keyboard.press('ArrowLeft');
    await expect(grip).toHaveAttribute('aria-valuenow', '436');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect(grip).toHaveAttribute('aria-valuenow', '404');
    expect(await width()).toBe(404);
    await page.reload();
    await expect(panel).toBeVisible();
    await expect(grip).toHaveAttribute('aria-valuenow', '404');
    expect(await width()).toBe(404);
  } finally {
    await archive(page, KEY);
  }
});

test('the strip shows whole lanes: none is cut at its edges at 1280, 1440 and 1920, with the Done column folded and open, nor scrolled to its end, where nothing shows in the gutter and the first lane starts on the header’s line (the owner, 2026-12-20 and 24); fewer lanes than fit fill the strip', async ({
  page,
}) => {
  const KEY = keyFor('C');
  const FEW = keyFor('Y');
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, 'anna@example.com', 'Anna K.');
  try {
    // Six open lanes (the software template's): more than fit beside the Done column at any of these widths.
    await seed(page, KEY, ['Driver app keeps the route when the depot Wi-Fi drops']);
    await openBoard(page, KEY, '?scope=open', false);
    await expect(page.locator('app-board-column')).toHaveCount(6);
    // A scroll bar that takes room is always there, so no lane passes under it. The flows' Chrome hides scroll bars, where `auto` passes every cut below as well: the style itself is read (minors line 350).
    expect(
      await page.locator('.strip').evaluate((strip) => getComputedStyle(strip).overflowY),
    ).toBe('scroll');
    // The lanes a sideways scroll of the strip leaves partly in its box, and on which edge.
    const cut = () =>
      page.locator('.strip').evaluate((strip) => {
        const box = strip.getBoundingClientRect();
        const right = box.left + strip.clientWidth;
        return [...strip.querySelectorAll('app-board-column')].flatMap((lane) => {
          const at = lane.getBoundingClientRect();
          const name = lane.querySelector('h2')?.textContent?.trim();
          if (at.left < right - 0.5 && at.right > right + 0.5) return [`${name} at the right`];
          if (at.right > box.left + 0.5 && at.left < box.left - 0.5) return [`${name} at the left`];
          return [];
        });
      });
    // The left of the first lane in the strip's box, and of the page's title: the header's line.
    const firstInSight = () =>
      page.locator('.strip').evaluate((strip) => {
        const left = strip.getBoundingClientRect().left;
        const lane = [...strip.querySelectorAll('app-board-column')]
          .map((each) => each.getBoundingClientRect())
          .find((at) => at.right > left + 0.5);
        return Math.round(lane!.left);
      });
    const headerLine = async () => Math.round((await page.locator('h1').boundingBox())!.x);
    const rail = page.getByRole('button', { name: 'Show the Done column' });
    const fold = page.getByRole('button', { name: 'Fold the Done column' });
    for (const width of [1280, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      for (const open of [false, true]) {
        if (open && (await rail.isVisible())) await rail.click();
        if (!open && (await fold.isVisible())) await fold.click();
        await expect(page.locator('app-board-done-panel')).toHaveCount(open ? 1 : 0);
        await page.locator('.strip').evaluate((strip) => (strip.scrollLeft = 0));
        await expect
          .poll(cut, { message: `${width}, Done ${open ? 'open' : 'folded'}` })
          .toEqual([]);
        // Scrolled to the end, nothing of the lane before shows in the gutter (the strip starts at the gutter, the owner 2026-12-24): no lane is cut at either edge, and the first one in sight starts on the header's line.
        await page.locator('.strip').evaluate((strip) => (strip.scrollLeft = strip.scrollWidth));
        const said = `${width}, Done ${open ? 'open' : 'folded'}, scrolled to the end`;
        expect(await cut(), said).toEqual([]);
        expect(await firstInSight(), said).toBe(await headerLine());
      }
    }

    // Fewer lanes than the strip holds (the simple template's two) take its whole width: no empty slot after the last, none narrower than --lane-min (review I1).
    await ok(
      page.request.post('/api/v1/projects', {
        data: { key: FEW, name: 'Yard', template: 'simple' },
        headers: origin(page),
      }),
    );
    await ok(
      page.request.post(`/api/v1/projects/${FEW}/issues`, {
        data: { title: 'Gate 3 camera misses plates in the rain' },
        headers: origin(page),
      }),
    );
    await openBoard(page, FEW, '?scope=open', false);
    await expect(page.locator('app-board-column')).toHaveCount(2);
    const room = () =>
      page.locator('.strip').evaluate((strip) => {
        const right = strip.getBoundingClientRect().left + strip.clientWidth;
        const lanes = [...strip.querySelectorAll('app-board-column')].map((lane) =>
          lane.getBoundingClientRect(),
        );
        return {
          after: Math.round(right - lanes.at(-1)!.right),
          narrowest: Math.round(Math.min(...lanes.map((lane) => lane.width))),
        };
      });
    for (const width of [1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      for (const open of [false, true]) {
        if (open && (await rail.isVisible())) await rail.click();
        if (!open && (await fold.isVisible())) await fold.click();
        await expect(page.locator('app-board-done-panel')).toHaveCount(open ? 1 : 0);
        const message = `two lanes at ${width}, Done ${open ? 'open' : 'folded'}`;
        await expect.poll(async () => (await room()).after, { message }).toBeLessThanOrEqual(5);
        expect((await room()).narrowest, message).toBeGreaterThanOrEqual(296);
      }
    }
  } finally {
    await archive(page, KEY);
    await archive(page, FEW);
  }
});

test('a strip of one lane: the lane switcher names the lanes above it at 700 px and at 960 with the sidebar open, before the strip in the focus order; a press brings a lane to the header’s line and marks it, at once under reduced motion; the strip rests on whole lanes; none from two lanes or below 600 (the owner, 2026-12-24)', async ({
  page,
}) => {
  const KEY = keyFor('L');
  await page.setViewportSize({ width: 700, height: 900 });
  await signIn(page, 'anna@example.com', 'Anna K.');
  try {
    await seed(page, KEY, ['Driver app keeps the route when the depot Wi-Fi drops'], {
      sprint: [1],
    });
    await openBoard(page, KEY, '', false);
    const strip = page.getByRole('region', { name: 'Board columns' });
    const lanes = page.getByRole('navigation', { name: 'Lanes' });
    const names = ['To do', 'Reopened', 'In progress', 'Code review', 'Ready for QA', 'In QA'];
    /** The lanes in the strip's box, by name, and the left of the first: one lane shows, on the header's line. */
    const shown = () =>
      strip.evaluate((element) => {
        const box = element.getBoundingClientRect();
        const right = box.left + element.clientWidth;
        const seen = [...element.querySelectorAll('app-board-column')]
          .map((lane) => ({
            at: lane.getBoundingClientRect(),
            name: lane.querySelector('h2 .name')?.textContent?.trim(),
          }))
          .filter(({ at }) => at.right > box.left + 0.5 && at.left < right - 0.5);
        return { names: seen.map(({ name }) => name), left: Math.round(seen[0]?.at.left ?? -1) };
      });
    const line = Math.round((await page.locator('h1').boundingBox())!.x);

    await expect(lanes.getByRole('button')).toHaveText(names);
    await expect(lanes.locator('[aria-current="true"]')).toHaveText('To do');
    expect(await shown()).toEqual({ names: ['To do'], left: line });
    // Before the strip in the focus order: Tab from the last lane's button reaches the strip's first card.
    await lanes.getByRole('button', { name: 'In QA' }).focus();
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => !!document.activeElement?.closest('.strip'))).toBe(true);
    // A press brings its lane to the strip's start, on the header's line, and marks it.
    await lanes.getByRole('button', { name: 'Code review' }).click();
    await expect.poll(shown).toEqual({ names: ['Code review'], left: line });
    await expect(lanes.locator('[aria-current="true"]')).toHaveText('Code review');
    // A scroll left between two lanes comes to rest on a whole one.
    await strip.evaluate((element) => element.scrollBy({ left: -150, behavior: 'instant' }));
    await expect.poll(async () => (await shown()).names.length).toBe(1);
    expect((await shown()).left).toBe(line);
    // Under reduced motion a press brings the lane at once.
    await reduceMotion(page);
    await lanes.getByRole('button', { name: 'To do' }).click();
    expect(await shown()).toEqual({ names: ['To do'], left: line });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await checkAccessibility(page, 'the board at 700 with its lane switcher');

    // Two lanes from 752 (the strip 616 wide), and none below 600, where the Column select picks the column.
    for (const [width, count] of [
      [751, 1],
      [752, 0],
      [599, 0],
      [600, 1],
    ] as const) {
      await page.setViewportSize({ width, height: 900 });
      await expect(lanes, `${width}`).toHaveCount(count);
    }
    // With the sidebar open from 900 the strip holds one lane up to 991.
    for (const [width, count] of [
      [960, 1],
      [991, 1],
      [992, 0],
    ] as const) {
      await page.setViewportSize({ width, height: 900 });
      await expect(page.getByRole('button', { name: 'Fold the sidebar to icons' })).toBeVisible();
      await expect(lanes, `${width}, the sidebar open`).toHaveCount(count);
    }
  } finally {
    await archive(page, KEY);
  }
});

test('the board’s header: the sprint’s name and its working days left are never cut, beside the title or under it, from 600 to 1920 px with the sidebar open and folded; the goal shows whole words or not at all, and shows at 1440 and 1920; the actions centred on the title’s line (the owner, 2026-12-24; minors round 6, fix round)', async ({
  page,
}) => {
  const KEY = keyFor('H');
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, 'anna@example.com', 'Anna K.');
  try {
    await seed(page, KEY, ['Driver app keeps the route when the depot Wi-Fi drops'], {
      sprint: [1],
    });
    await openBoard(page, KEY, '', false);
    /** The sprint's name and days left, each in sight and whole inside its one-line box (beside the title, or on its own line under it), not wrapped out of it; a name over 28 characters takes lines in a box as tall as they are (round 7). */
    const whole = () =>
      page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('app-page-header :is(.sprint, .days)')]
          .filter((part) => part.getBoundingClientRect().width > 0)
          .map((part) => {
            // The words themselves, not only their box.
            const words = document.createRange();
            words.selectNodeContents(part);
            const at = words.getBoundingClientRect();
            const line = part.parentElement!.getBoundingClientRect();
            const inside =
              at.left >= line.left - 0.5 &&
              at.right <= line.right + 0.5 &&
              at.top >= line.top - 0.5 &&
              at.bottom <= line.bottom + 0.5;
            const uncut =
              part.scrollWidth <= part.clientWidth + 1 &&
              getComputedStyle(part).textOverflow !== 'ellipsis';
            // Nor cut by anything around the line: the page header clips too.
            let clipped = false;
            for (let box = part.parentElement; box; box = box.parentElement) {
              const { overflowX, overflowY } = getComputedStyle(box);
              const edge = box.getBoundingClientRect();
              if (
                overflowY !== 'visible' &&
                (at.top < edge.top - 0.5 || at.bottom > edge.bottom + 0.5)
              )
                clipped = true;
              if (
                overflowX !== 'visible' &&
                (at.left < edge.left - 0.5 || at.right > edge.right + 0.5)
              )
                clipped = true;
            }
            return inside && uncut && !clipped
              ? 'whole'
              : `${part.textContent?.trim()} at ${Math.round(at.left)},${Math.round(at.top)}-${Math.round(at.right)} of ${Math.round(line.right)},${Math.round(line.bottom)}`;
          }),
      );
    /** The goal in sight: its width, 0 where it is not shown (wrapped out of its one-line box, or not drawn); a sliver (a letter or a word and an ellipsis) is under 140 px, about 20 characters (review I1, I3). */
    const goal = () =>
      page.evaluate(() =>
        Math.max(
          0,
          ...[...document.querySelectorAll<HTMLElement>('app-page-header .goal')].map((part) => {
            const at = part.getBoundingClientRect();
            const line = part.parentElement!.getBoundingClientRect();
            return at.top < line.bottom ? at.width : 0;
          }),
        ),
      );
    const sweep = async (long: boolean, widths: readonly number[]) => {
      for (const folded of [false, true])
        for (const width of widths) {
          await page.setViewportSize({ width, height: 900 });
          if (width >= 900) {
            const fold = page.getByRole('button', { name: 'Fold the sidebar to icons' });
            const unfold = page.getByRole('button', { name: 'Unfold the sidebar' });
            if (folded && (await fold.isVisible())) await fold.click();
            if (!folded && (await unfold.isVisible())) await unfold.click();
          } else if (folded) continue;
          const at = `${width}, the sidebar ${folded ? 'folded' : 'open'}${long ? ', a long name' : ''}`;
          await expect.poll(() => whole(), { message: at }).toEqual(['whole', 'whole']);
          const shown = await goal();
          expect(shown === 0 || shown >= 140, `${at}: the goal ${Math.round(shown)} px wide`).toBe(
            true,
          );
          if (width >= 1440 && !long) expect(shown, `${at}: the goal`).toBeGreaterThanOrEqual(140);
        }
    };
    await sweep(
      false,
      [600, 640, 700, 751, 800, 899, 900, 960, 991, 1024, 1087, 1088, 1271, 1272, 1280, 1440, 1920],
    );
    // A name over 28 characters, and one of 28 in capitals wider than the name's measure, whole on their lines, with the meter and days left, on both sides of the edges where they go under the title (1016 px of sheet).
    for (const name of [
      'WAREHOUSE MMM WWW HANDOVER W',
      'Morning handover for every depot manager on the WMS',
      // Three lines beside the title, in a box that reaches past the header's line.
      'WAREHOUSE MMM WWW HANDOVER WMS MIGRATION WWW MMM GATEWAY MMW',
    ]) {
      const { sprints } = (await (
        await ok(page.request.get(`/api/v1/projects/${KEY}/sprints`))
      ).json()) as { sprints: { version: number }[] };
      await ok(
        page.request.patch(`/api/v1/projects/${KEY}/sprints/1`, {
          data: { version: sprints[0]!.version, name },
          headers: origin(page),
        }),
      );
      await page.reload();
      await expect(page.locator('app-board-column').first()).toBeVisible();
      await sweep(true, [640, 700, 1087, 1088, 1271, 1272]);
    }
    // The switch and New issue stay centred on the title's line, with the context beside the title (1440) or under it (700).
    for (const width of [1440, 700]) {
      await page.setViewportSize({ width, height: 900 });
      const centre = async (selector: string) => {
        const box = (await page.locator(selector).boundingBox())!;
        return Math.round(box.y + box.height / 2);
      };
      await expect
        .poll(() => centre('app-page-header .actions'), { message: `${width}` })
        .toBe(await centre('h1'));
    }
  } finally {
    await archive(page, KEY);
  }
});
