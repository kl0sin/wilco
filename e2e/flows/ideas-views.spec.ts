import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { expect, test, type Browser, type Page, type Response } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import { moving, reduceMotion } from '../motion.js';
import { gotoAnswered } from '../navigate.js';
import { stampNow } from '../stamp.js';

// Ideas plan task 5.5: views and fields, on the seeded board (the demo seed fills this stack; a second run skips what is there). At 1440 and at 390 × 844 with touch, light and dark: as Anna K., grouped by Area, sorted by Effort lowest first, Impact hidden and Owner moved first in Columns, kept after a reload with "Your view."; made the board's default; as Piotr, the list opens on it, then his own change and Reset bring the default back. Once, at 1440: Piotr adds the field Region (one of a list), sets it on the first row from the menu that opens there and filters by it from More; Anna adds "Urgent" to Horizon in Options and moves it first, and with an idea placed in it Urgent leads the list's groups and Briefing; Anna, an organisation Owner, retires Region while Piotr's page is open, and Piotr's next change is saved (200) with his view falling back. Ewa N., off the board, keeps a view of her own with no Make default, no Add a field and no Options. Every reload waits for the PUT that holds the change, matched by its body (the view is sent once changes rest, so only the last PUT holds them all). Fields and options are never deleted, only retired, so the board is put back by retiring: before and after the run (also when an earlier run stopped half way) any active Region is cleared from its ideas and retired, any active Urgent is taken off its ideas, retired and moved last in Horizon, the three people's own views are reset and the board's default is the template's again, built by field role. Each run leaves one retired Region field and one retired Urgent option behind; Horizon holds at most 50 options, retired ones included, so about 45 runs fit one database. Ideas are found through the board's answer, never by key.
const root = fileURLToPath(new URL('../..', import.meta.url));
// The run's stamp on what it makes; putting back finds any run's by the word before it.
const stamp = stampNow().toString(36).toUpperCase().slice(-6);
const REGION = `Region ${stamp}`;
const REGIONS = ['North', 'South', 'East'];
const URGENT = `Urgent ${stamp}`;
const anyRegion = (name: string) => name.startsWith('Region ');
const anyUrgent = (label: string) => label.startsWith('Urgent ');

interface Option {
  id: string;
  label: string;
  color: string;
  retired: boolean;
}
interface Field {
  id: string;
  name: string;
  type: string;
  role: string | null;
  version: number;
  options: Option[];
}
interface Status {
  id: string;
  category: 'todo' | 'in_progress' | 'done';
}
interface Row {
  key: string;
  title: string;
  version: number;
  status: Status;
  customValues: Record<string, unknown>;
}
interface View {
  columns: string[];
  group: string;
  sort: string;
}
interface Board {
  project: { key: string };
  you: { onBoard: boolean };
  fields: Field[];
  view: View & { mine: boolean };
  boardView: View;
  items: Row[];
}

const PEOPLE = {
  anna: ['anna@example.com', 'Anna K.'],
  piotr: ['piotr@example.com', 'Piotr'],
  ewa: ['ewa@example.com', 'Ewa N.'],
} as const;
type Who = keyof typeof PEOPLE;

async function signIn(page: Page, who: Who): Promise<void> {
  const [email, name] = PEOPLE[who];
  await page.goto('/sign-in');
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  // The landing page's heading: the sign-in page's own h1 would let the next step race the session.
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
}

async function call<T>(page: Page, method: string, path: string, data?: unknown): Promise<T> {
  const answer = await page.request.fetch(`/api/v1${path}`, {
    method,
    data,
    headers: { origin: new URL(page.url()).origin },
  });
  expect(answer.ok(), `${method} ${path} answered ${answer.status()}`).toBe(true);
  return answer.json() as Promise<T>;
}

/** The answer to the next request of that method whose path matches and, when given, whose body passes `body`. */
const answerTo = (
  page: Page,
  method: string,
  path: RegExp,
  body?: (sent: View) => boolean,
): Promise<Response> =>
  page.waitForResponse(
    (response) =>
      response.request().method() === method &&
      path.test(new URL(response.url()).pathname) &&
      (body === undefined || body(response.request().postDataJSON() as View)),
  );
const VIEW = /^\/api\/v1\/ideas\/view$/;

/** The list, once the board's answer has drawn it. */
async function openList(page: Page, query = ''): Promise<Board> {
  // The organisation's list under its own key: the seed gives Dispatch its own Ideas, and `/ideas` is then the places (Ideas per project design, "Workspace › Ideas").
  const answer = await gotoAnswered(
    page,
    `/projects/IDEA/ideas${query}`,
    'GET',
    /^\/api\/v1\/ideas$/,
  );
  const board = (await answer.json()) as Board;
  await expect(page.getByRole('heading', { level: 1, name: 'Ideas' })).toBeVisible();
  await expect(
    page.locator(query.includes('tab=brief') ? 'app-briefing' : 'app-idea-row').first(),
  ).toBeVisible();
  return board;
}

const byRole = (board: Board, role: string) => board.fields.find((field) => field.role === role)!;
const column = (field: Field) => `field:${field.id}`;

async function noSideScroll(page: Page): Promise<void> {
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);
}

/** From 640 px Group, Sort and Columns are always drawn with their values (on the filter bar's line, or on their own line under the pills when filters crowd it); below 640 px the one View menu holds all three. Whichever is drawn is used. */
async function menuOf(page: Page, name: 'Group' | 'Sort'): Promise<void> {
  const own = page.getByRole('button', { name: new RegExp(`^${name}:`) });
  if (await own.isVisible()) await own.click();
  else await page.getByRole('button', { name: 'View', exact: true }).click();
}
async function pick(page: Page, menu: 'Group' | 'Sort', choice: string): Promise<void> {
  await menuOf(page, menu);
  await page
    .locator(`[aria-label="${menu === 'Group' ? 'Group by' : 'Sort'}"]`)
    .getByRole('menuitemradio', { name: choice, exact: true })
    .click();
}
async function openColumns(page: Page) {
  const own = page.getByRole('button', { name: 'Columns', exact: true });
  if (await own.isVisible()) await own.click();
  else {
    await page.getByRole('button', { name: 'View', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Columns…' }).click();
  }
  const panel = page.getByRole('dialog', { name: 'Columns' });
  await expect(panel.locator('app-columns-panel')).toBeVisible();
  return panel;
}
/** The shown columns in the panel's order. */
const shownInPanel = (page: Page) =>
  page
    .getByRole('dialog', { name: 'Columns' })
    .locator('app-reorder-list [data-col]')
    .evaluateAll((items) => items.map((item) => item.getAttribute('data-col')));

const groupKeys = (page: Page, within: string) =>
  page
    .locator(`${within}[data-group]`)
    .evaluateAll((items) => items.map((item) => item.getAttribute('data-group')));

/** Puts the board back as the seed left it, whatever an earlier run left: Region cleared and retired, Urgent taken off its ideas, retired and moved last, the three people's own views reset, the board's default the template's (by field role). */
async function putBack(browser: Browser, baseURL: string): Promise<void> {
  const ctx = await browser.newContext({ baseURL });
  try {
    const page = await ctx.newPage();
    for (const who of ['piotr', 'ewa', 'anna'] as const) {
      // A signed-in session is sent away from /sign-in, so each person starts from none.
      await ctx.clearCookies();
      await signIn(page, who);
      await call(page, 'DELETE', '/ideas/view');
    }
    const board = await call<Board>(page, 'GET', '/ideas');
    const horizon = byRole(board, 'horizon');
    const urgent = horizon.options.filter((option) => anyUrgent(option.label));
    const regions = board.fields.filter((field) => anyRegion(field.name));
    const held = (row: Row) =>
      regions.some((field) => row.customValues[field.id] != null) ||
      urgent.some((option) => row.customValues[horizon.id] === option.id);
    for (const row of board.items.filter(held))
      await call(page, 'PATCH', `/issues/${row.key}`, {
        version: row.version,
        customValues: Object.fromEntries([
          ...regions.map((field) => [field.id, null]),
          ...(urgent.some((option) => row.customValues[horizon.id] === option.id)
            ? [[horizon.id, null]]
            : []),
        ]),
      });
    if (urgent.some((option) => !option.retired)) {
      const others = horizon.options.filter((option) => !anyUrgent(option.label));
      await call(page, 'PATCH', `/ideas/fields/${horizon.id}`, {
        version: horizon.version,
        options: [...others, ...urgent.map((option) => ({ ...option, retired: true }))],
      });
    }
    const fields = await call<(Field & { retiredAt: string | null })[]>(page, 'GET', '/fields');
    for (const field of fields.filter((each) => anyRegion(each.name) && each.retiredAt === null))
      await call(page, 'POST', `/fields/${field.id}/retire`, { version: field.version });
    const role = (name: string) => column(byRole(board, name));
    await call(page, 'PUT', '/ideas/view/default', {
      columns: [
        'health',
        'update',
        'delivery',
        role('impact'),
        role('effort'),
        role('horizon'),
        'owner',
      ],
      group: role('horizon'),
      sort: 'rank',
    });
  } finally {
    await ctx.close();
  }
}

test.describe.configure({ mode: 'serial' });

test.beforeAll(async ({ browser }, testInfo) => {
  testInfo.setTimeout(300_000);
  const baseURL = String(testInfo.project.use.baseURL);
  execFileSync(process.execPath, ['scripts/demo-seed.mjs'], {
    cwd: root,
    env: { ...process.env, WILCO_URL: baseURL },
    stdio: 'pipe',
  });
  await putBack(browser, baseURL);
});

test.afterAll(async ({ browser }, testInfo) => {
  await putBack(browser, String(testInfo.project.use.baseURL));
});

async function context(browser: Browser, width: number, colorScheme: 'light' | 'dark') {
  return browser.newContext({
    viewport: { width, height: width < 640 ? 844 : 1000 },
    hasTouch: width < 640,
    colorScheme,
  });
}

for (const width of [1440, 390] as const)
  for (const colorScheme of ['light', 'dark'] as const)
    test(`Anna's view, kept, made the board's default, opened and reset by Piotr, ${colorScheme} at ${width}`, async ({
      browser,
    }) => {
      test.setTimeout(180_000);
      const anna = await context(browser, width, colorScheme);
      const piotr = await context(browser, width, colorScheme);
      const page = await anna.newPage();
      try {
        await signIn(page, 'anna');
        const board = await openList(page);
        const area = byRole(board, 'area');
        const effort = byRole(board, 'effort');
        const impact = byRole(board, 'impact');
        const group = column(area);
        const sort = `${column(effort)}:reverse`;
        const wanted = (view: View) =>
          view.group === group &&
          view.sort === sort &&
          !view.columns.includes(column(impact)) &&
          view.columns[0] === 'owner';

        // Group by Area and sort by Effort, lowest first, from the menus (axe on each, open).
        await menuOf(page, 'Group');
        await checkAccessibility(page, `the Ideas Group menu at ${width}`);
        await page.keyboard.press('Escape');
        const saved = answerTo(page, 'PUT', VIEW, wanted);
        await pick(page, 'Group', 'Area');
        await menuOf(page, 'Sort');
        await checkAccessibility(page, `the Ideas Sort menu at ${width}`);
        await page
          .locator('[aria-label="Sort"]')
          .getByRole('menuitemradio', { name: 'Effort, lowest first', exact: true })
          .click();
        // Under 640 the one View menu holds Group and Sort, taller than the window: it opens on the chosen sort, in view and focused (minors round 3, R2-2 note).
        if (width === 390) {
          await menuOf(page, 'Sort');
          const chosen = page
            .locator('[aria-label="Sort"]')
            .getByRole('menuitemradio', { name: 'Effort, lowest first', exact: true });
          await expect(chosen).toHaveAttribute('aria-checked', 'true');
          await expect(chosen).toBeFocused();
          const inView = await chosen.evaluate((item) => {
            const panel = item.closest('.wl-menu-panel')!.getBoundingClientRect();
            const box = item.getBoundingClientRect();
            return box.top >= panel.top && box.bottom <= panel.bottom;
          });
          expect(inView).toBe(true);
          await page.keyboard.press('Escape');
        }

        // Columns: Impact hidden, Owner moved first by Alt+↑, one press at a time, focus kept on its box.
        const panel = await openColumns(page);
        await checkAccessibility(page, `the Ideas Columns panel at ${width}`);
        await panel.getByRole('checkbox', { name: impact.name, exact: true }).uncheck();
        await expect.poll(() => shownInPanel(page)).not.toContain(column(impact));
        // Unticked, it waits in the hidden list with the focus kept on its box, past the shown row's fade.
        await expect
          .poll(() =>
            page.evaluate(
              () =>
                document.activeElement
                  ?.closest('app-columns-panel ul.list li[data-col]')
                  ?.getAttribute('data-col') ?? null,
            ),
          )
          .toBe(column(impact));
        const owner = panel.getByRole('checkbox', { name: 'Owner', exact: true });
        await owner.focus();
        for (let at = (await shownInPanel(page)).indexOf('owner'); at > 0; at -= 1) {
          await page.keyboard.press('Alt+ArrowUp');
          await expect.poll(async () => (await shownInPanel(page)).indexOf('owner')).toBe(at - 1);
          await expect(owner).toBeFocused();
        }
        expect((await saved).status()).toBe(200);
        await page.keyboard.press('Escape');
        await expect(panel).toHaveCount(0);
        await noSideScroll(page);

        // Kept after a reload: the server's view is hers, the rows are in Area's groups, the line says so.
        const kept = await openList(page);
        expect(kept.view.mine).toBe(true);
        expect(wanted(kept.view)).toBe(true);
        expect(await groupKeys(page, 'section.group')).toContain(
          area.options.find((option) => !option.retired)!.id,
        );
        await expect(page.locator(`[data-slot="${impact.id}"]`)).toHaveCount(0);
        await expect(page.getByText('Your view.', { exact: true })).toBeVisible();
        await noSideScroll(page);

        // Made the board's default: the toast, no count anywhere in it.
        const made = answerTo(page, 'PUT', /^\/api\/v1\/ideas\/view\/default$/);
        await page.getByRole('button', { name: 'Make this the board’s default' }).click();
        expect((await made).status()).toBe(200);
        await expect(
          page.getByText('Everyone who has not changed their own view now opens on this one.'),
        ).toBeVisible();
        // Her view is the board's now: the line leaves, with Reset and Make default.
        await expect(page.getByText('Your view.', { exact: true })).toHaveCount(0);
        await expect(page.getByRole('button', { name: 'Reset to the board’s' })).toHaveCount(0);
        await expect(
          page.getByRole('button', { name: 'Make this the board’s default' }),
        ).toHaveCount(0);
        expect(await page.evaluate(() => document.activeElement === document.body)).toBe(false);

        // Piotr has no view of his own: his list opens on Anna's, with no "Your view." line.
        const his = await piotr.newPage();
        await reduceMotion(his);
        await signIn(his, 'piotr');
        const theirs = await openList(his);
        expect(theirs.view.mine).toBe(false);
        expect(wanted(theirs.view)).toBe(true);
        await expect(his.getByText('Your view.', { exact: true })).toHaveCount(0);
        await expect(
          his.getByRole('button', { name: 'Make this the board’s default' }),
        ).toHaveCount(0);

        // His own change is his view; Reset brings the board's back, focus on the controls, never the body.
        const changed = answerTo(his, 'PUT', VIEW, (view) => view.sort === 'title');
        await pick(his, 'Sort', 'Title');
        expect((await changed).status()).toBe(200);
        await expect(his.getByText('Your view.', { exact: true })).toBeVisible();
        const reset = answerTo(his, 'DELETE', VIEW);
        const reread = answerTo(his, 'GET', /^\/api\/v1\/ideas$/);
        await his.getByRole('button', { name: 'Reset to the board’s' }).click();
        expect((await reset).status()).toBe(200);
        const after = (await (await reread).json()) as Board;
        expect(after.view.mine).toBe(false);
        expect(wanted(after.view)).toBe(true);
        await expect(his.getByText('Your view.', { exact: true })).toHaveCount(0);
        expect(await his.evaluate(() => document.activeElement === document.body)).toBe(false);
        await noSideScroll(his);

        // Reduced motion: the Columns panel opens with nothing running (asked for from his first page, so no row's hover fade started before it runs on).
        await openColumns(his);
        expect(await moving(his)).toEqual([]);
        await his.keyboard.press('Escape');
      } finally {
        await anna.close();
        await piotr.close();
        await putBack(browser, String(test.info().project.use.baseURL));
      }
    });

test('a field added from the board, set and filtered; Urgent leading Horizon; Region retired under an open page', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const piotr = await context(browser, 1440, 'light');
  const anna = await context(browser, 1440, 'light');
  try {
    // Piotr adds Region from Columns: one of a list, three options.
    const page = await piotr.newPage();
    await signIn(page, 'piotr');
    await openList(page);
    let panel = await openColumns(page);
    await panel.getByRole('button', { name: 'Add a field' }).click();
    await panel.getByLabel('Name', { exact: true }).fill(REGION);
    await panel.getByRole('button', { name: /^Kind/ }).click();
    await page.getByRole('option', { name: 'One of a list', exact: true }).click();
    await panel.getByLabel('Options', { exact: true }).fill(REGIONS.join('\n'));
    const created = answerTo(page, 'POST', /^\/api\/v1\/ideas\/fields$/);
    await panel.getByRole('button', { name: 'Create', exact: true }).click();
    const createdAnswer = await created;
    expect(createdAnswer.status()).toBe(201);
    const region = (await createdAnswer.json()) as Field;
    expect(region.options.map((option) => option.label)).toEqual(REGIONS);

    // The panel closes and Region's menu opens on the first row: North, saved on that idea.
    await expect(panel).toHaveCount(0);
    const key = await page.locator('app-idea-groups li[data-key]').first().getAttribute('data-key');
    const set = answerTo(page, 'PATCH', /^\/api\/v1\/issues\/[^/]+$/);
    await page.getByRole('option', { name: 'North', exact: true }).click();
    const setAnswer = await set;
    expect(setAnswer.status()).toBe(200);
    const holder = new URL(setAnswer.url()).pathname.split('/').at(-1)!;
    expect(holder).toBe(key);
    await expect(page.locator(`li[data-key="${holder}"] [data-slot="${region.id}"]`)).toContainText(
      'North',
    );

    const hers = await anna.newPage();
    await signIn(hers, 'anna');
    const board = await openList(hers);
    // Filtered by Region from More on Anna's list (Region is not one of her columns, so it is not a pill of her bar): the one idea that holds North.
    await hers.locator('app-filter-pill.more button').first().click();
    await hers.getByRole('menuitemradio', { name: REGION, exact: true }).click();
    await hers.getByRole('menuitemcheckbox', { name: 'North', exact: true }).click();
    await hers.keyboard.press('Escape');
    await expect(hers).toHaveURL(new RegExp(`[?&]f-${region.id}=${region.options[0]!.id}`));
    await expect
      .poll(() =>
        hers
          .locator('app-idea-groups li[data-key]')
          .evaluateAll((items) => items.map((item) => item.getAttribute('data-key'))),
      )
      .toEqual([holder]);
    await hers.getByRole('button', { name: 'Clear filters' }).first().click();
    await expect(hers.locator('.summary app-result-summary')).toHaveText('Showing all ideas.');

    // Anna adds Urgent to Horizon in Options and moves it first.
    const horizon = byRole(board, 'horizon');
    panel = await openColumns(hers);
    await panel.getByRole('button', { name: `Options of ${horizon.name}` }).click();
    const form = panel.locator('app-field-form');
    await expect(form).toBeVisible();
    const labels = form.locator('li.option:not(.retired) input[name="option"]');
    const options = await labels.count();
    await form.getByRole('button', { name: 'Add option' }).click();
    await expect(labels).toHaveCount(options + 1);
    await expect(labels.last()).toBeFocused();
    await labels.last().fill(URGENT);
    const at = () =>
      labels.evaluateAll(
        (inputs, label) => inputs.findIndex((input) => (input as HTMLInputElement).value === label),
        URGENT,
      );
    for (let index = await at(); index > 0; index -= 1) {
      await form.locator('li.option:not(.retired)').nth(index).locator('[data-move="up"]').click();
      await expect.poll(at).toBe(index - 1);
    }
    const saved = answerTo(hers, 'PATCH', new RegExp(`/ideas/fields/${horizon.id}$`));
    await form.getByRole('button', { name: 'Save', exact: true }).click();
    const savedAnswer = await saved;
    expect(savedAnswer.status()).toBe(200);
    const urgent = ((await savedAnswer.json()) as Field).options[0]!;
    expect(urgent.label).toBe(URGENT);

    // An open idea with no horizon is placed in Urgent: Urgent leads the list's groups and Briefing.
    const placed = board.items.find(
      (row) =>
        row.status.category !== 'done' &&
        row.customValues[horizon.id] == null &&
        row.key !== holder,
    )!;
    await call(hers, 'PATCH', `/issues/${placed.key}`, {
      version: placed.version,
      customValues: { [horizon.id]: urgent.id },
    });
    await openList(hers);
    expect((await groupKeys(hers, 'section.group'))[0]).toBe(urgent.id);
    await expect(hers.locator('section.group').first().getByRole('heading')).toHaveText(URGENT);
    await openList(hers, '?tab=brief');
    expect((await groupKeys(hers, 'app-briefing section'))[0]).toBe(urgent.id);

    // Anna, an organisation Owner, retires Region while Piotr's page is open; his next change is saved and his view falls back.
    const rows = await call<Board>(hers, 'GET', '/ideas');
    const row = rows.items.find((each) => each.key === holder)!;
    await call(hers, 'PATCH', `/issues/${holder}`, {
      version: row.version,
      customValues: { [region.id]: null },
    });
    const fields = await call<(Field & { retiredAt: string | null })[]>(hers, 'GET', '/fields');
    await call(hers, 'POST', `/fields/${region.id}/retire`, {
      version: fields.find((field) => field.id === region.id)!.version,
    });
    const next = answerTo(page, 'PUT', VIEW, (view) => view.sort === 'title');
    await pick(page, 'Sort', 'Title');
    const nextAnswer = await next;
    expect(nextAnswer.status()).toBe(200);
    expect(((await nextAnswer.json()) as View).columns).not.toContain(column(region));
    await expect(page.locator(`[data-slot="${region.id}"]`)).toHaveCount(0);
    await expect(page.locator('app-idea-row').first()).toBeVisible();
  } finally {
    await piotr.close();
    await anna.close();
    await putBack(browser, String(test.info().project.use.baseURL));
  }
});

for (const width of [1440, 390] as const)
  for (const colorScheme of ['light', 'dark'] as const)
    test(`Ewa N., off the board, keeps her own view and cannot make the default or add a field, ${colorScheme} at ${width}`, async ({
      browser,
    }) => {
      const ctx = await context(browser, width, colorScheme);
      const page = await ctx.newPage();
      try {
        await signIn(page, 'ewa');
        const board = await openList(page);
        expect(board.you.onBoard).toBe(false);
        const saved = answerTo(page, 'PUT', VIEW, (view) => view.group === 'stage');
        await pick(page, 'Group', 'Stage');
        expect((await saved).status()).toBe(200);
        const kept = await openList(page);
        expect(kept.view).toMatchObject({ mine: true, group: 'stage' });
        await expect(page.getByText('Your view.', { exact: true })).toBeVisible();
        await expect(page.getByRole('button', { name: 'Reset to the board’s' })).toBeVisible();
        await expect(
          page.getByRole('button', { name: 'Make this the board’s default' }),
        ).toHaveCount(0);
        const panel = await openColumns(page);
        await expect(panel.getByRole('button', { name: 'Add a field' })).toHaveCount(0);
        await expect(panel.getByRole('button', { name: /^Options/ })).toHaveCount(0);
        await checkAccessibility(page, `the Ideas Columns panel for a reader at ${width}`);
        await page.keyboard.press('Escape');
        await noSideScroll(page);
        const reset = answerTo(page, 'DELETE', VIEW);
        await page.getByRole('button', { name: 'Reset to the board’s' }).click();
        expect((await reset).status()).toBe(200);
      } finally {
        await ctx.close();
      }
    });
