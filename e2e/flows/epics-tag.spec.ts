import { expect, test, type Browser, type Page } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import { oneList } from '../backlog-view.js';
import { moving, reduceMotion } from '../motion.js';
import { stampNow } from '../stamp.js';

// Epics plan task 2.10, delivery 2: the tag everywhere, the Parent row and the Epic filter, at 1440 and at 390 x 844 with touch, light and dark. Its own project (Dispatch, a key new on every run), archived at the end, as the other flows do. Invented data: the prototype's Dispatch epics and people.
// A new key for each walk: the four walks share a worker, and a key once made is taken.
let DSP = '';
const DRIVER = 'Driver app works offline in tunnels and car parks';
const HANDOVER = 'Depot handover';
const BILLING = 'Billing export';

async function signIn(page: Page, email = 'anna@example.com', name = 'Anna K.'): Promise<void> {
  await page.goto('/sign-in');
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
}

const origin = (page: Page) => ({ origin: new URL(page.url()).origin });

async function post(page: Page, path: string, data: object): Promise<Record<string, unknown>> {
  const answer = await page.request.post(`/api/v1${path}`, { data, headers: origin(page) });
  expect(answer.ok(), `${path} answered ${answer.status()}`).toBe(true);
  return answer.json() as Promise<Record<string, unknown>>;
}

/** Nothing scrolls sideways. */
async function noSideScroll(page: Page, width: number): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    width,
  );
}

interface Seeded {
  driver: string;
  handover: string;
  billing: string;
  /** In Sprint 1 and in the driver app epic. */
  queue: string;
  /** In Sprint 1, in Depot handover. */
  shift: string;
  /** In Sprint 1, no epic. */
  map: string;
  /** In the backlog, no epic: the Parent row's issue. */
  sheet: string;
}

/** Dispatch (private) with three epics (one with a 49-character name), a running sprint with cards in two epics and one with none, and a backlog issue with no epic. */
async function seed(page: Page): Promise<Seeded> {
  await post(page, '/projects', {
    key: DSP,
    name: 'Dispatch',
    template: 'software',
    // Private, so a project role decides what Tom may do (an organisation Member is a Member of every organisation project).
    visibility: 'private',
  });
  const project = (await (await page.request.get(`/api/v1/projects/${DSP}`)).json()) as {
    types: { id: string; level: string }[];
  };
  const epicType = project.types.find((type) => type.level === 'epic')?.id;
  const create = async (title: string, typeId?: string) =>
    (await post(page, `/projects/${DSP}/issues`, { title, ...(typeId ? { typeId } : {}) }))
      .key as string;
  const driver = await create(DRIVER, epicType);
  const handover = await create(HANDOVER, epicType);
  const billing = await create(BILLING, epicType);
  const queue = await create('Offline queue for proof of delivery');
  const shift = await create('Show each driver’s shift window on the timeline');
  const map = await create('Filter the map by vehicle type');
  const sheet = await create('Signature photo uploads fail on slow connections');
  await post(page, `/projects/${DSP}/order`, { keys: [queue], parent: driver });
  await post(page, `/projects/${DSP}/order`, { keys: [shift], parent: handover });
  // Sprint 1 runs from today, as the demo seed starts one.
  const { today } = (await (await page.request.get(`/api/v1/projects/${DSP}/sprints`)).json()) as {
    today: string;
  };
  await post(page, `/projects/${DSP}/sprints`, {
    startDate: today,
    weeks: 2,
    goal: 'Drivers keep working without a signal',
  });
  await post(page, `/projects/${DSP}/order`, { keys: [queue, shift, map], sprint: 1 });
  return { driver, handover, billing, queue, shift, map, sheet };
}

for (const viewport of [
  { width: 1440, height: 900, touch: false },
  { width: 390, height: 844, touch: true },
] as const)
  for (const colorScheme of ['light', 'dark'] as const)
    test(`the epic's tag, the Epic filter and the Parent row, ${colorScheme} at ${viewport.width}`, async ({
      browser,
    }) => {
      const context = await browser.newContext({
        viewport: { width: viewport.width, height: viewport.height },
        hasTouch: viewport.touch,
        colorScheme,
      });
      // Its backlog part is One list's (epics plan Task 3.5).
      await oneList(context);
      const page = await context.newPage();
      try {
        await walk(page, viewport.width, viewport.touch);
      } finally {
        await context.close();
      }
    });

async function walk(page: Page, width: number, touch: boolean): Promise<void> {
  DSP = `T${stampNow().toString(36).toUpperCase().slice(-7)}`;
  await signIn(page);
  const keys = await seed(page);
  const narrow = width < 640;

  // 1. The board: the tag after the key on a card, in the card's words once; a click on it filters by that epic, a second clears it.
  await page.goto(`/projects/${DSP}/board`);
  await expect(page.getByRole('heading', { level: 1, name: 'Board' })).toBeVisible();
  const card = (key: string) => page.locator(`li[data-key="${key}"]`);
  await expect(card(keys.queue).locator('app-epic-tag')).toHaveAttribute('title', DRIVER);
  await expect(card(keys.map).locator('app-epic-tag')).toHaveCount(0);
  await expect(card(keys.queue).getByRole('link')).toHaveAccessibleDescription(
    new RegExp(`^Epic: ${DRIVER}\\.`),
  );
  await noSideScroll(page, width);
  await checkAccessibility(page, `the board with tags at ${width}`);
  // A finger taps the tag as a mouse clicks it.
  const press = (key: string) => {
    const tag = card(key).locator('app-epic-tag');
    return touch ? tag.tap() : tag.click();
  };
  await press(keys.queue);
  await expect(page).toHaveURL(new RegExp(`[?&]epic=${keys.driver}(&|$)`));
  await expect(card(keys.map)).toHaveCount(0);
  await expect(page.getByRole('main').getByText(/^Showing the issues of/)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open the epic' })).toHaveAttribute(
    'href',
    `/issues/${keys.driver}`,
  );
  await press(keys.queue);
  await expect(page).not.toHaveURL(/[?&]epic=/);
  await expect(card(keys.map)).toBeVisible();

  // 2. The Epic filter by keyboard: first on the board, "No epic", then two epics at once; its pill clears it. The menu's search takes the words, Arrow Down goes into the items, Enter toggles one, Escape closes the menu onto its pill.
  const epicPill = page.getByRole('button', { name: /^Epic/ }).first();
  const menu = page.getByRole('menu', { name: 'Epic' });
  // The search field takes focus a frame after the menu shows: typed sooner, the words would reach the items (a space toggles one).
  const search = page.getByRole('searchbox', { name: 'Find an epic' });
  const toggle = async (words: string) => {
    await page.keyboard.press('Enter');
    await expect(search).toBeFocused();
    await page.keyboard.type(words);
    // As a person waits for the list to narrow: Arrow Down goes to the first item drawn.
    await expect(menu.getByRole('menuitemcheckbox').first()).toContainText(words);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
  };
  await epicPill.focus();
  await page.keyboard.press('Enter');
  await expect(menu).toBeVisible();
  await checkAccessibility(page, `the Epic filter open at ${width}`);
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await toggle('No epic');
  await expect(page).toHaveURL(/[?&]epic=none(&|$)/);
  await expect(card(keys.map)).toBeVisible();
  await expect(card(keys.queue)).toHaveCount(0);
  await expect(page.getByRole('main').getByText('Showing issues without an epic.')).toBeVisible();
  await expect(epicPill).toBeFocused();
  await toggle('No epic');
  await expect(page).not.toHaveURL(/[?&]epic=/);
  await toggle('tunnels');
  await toggle(HANDOVER);
  await expect(page).toHaveURL(new RegExp(`[?&]epic=${keys.driver}&epic=${keys.handover}(&|$)`));
  await expect(card(keys.queue)).toBeVisible();
  await expect(card(keys.shift)).toBeVisible();
  await expect(card(keys.map)).toHaveCount(0);
  await expect(
    page.getByRole('main').getByText(`Showing the issues of ${DRIVER}, ${HANDOVER}.`),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Clear the epic filter' }).click();
  await expect(page).not.toHaveURL(/[?&]epic=/);

  // 3. The issue list: the Epic column, and its filter after Label.
  await page.goto(`/projects/${DSP}/issues`);
  await expect(page.getByRole('heading', { level: 1, name: 'Issues' })).toBeVisible();
  const listRow = (key: string) => page.getByRole('link', { name: new RegExp(`^${key} `) });
  await expect(listRow(keys.queue)).toHaveAccessibleDescription(new RegExp(`^Epic: ${DRIVER}\\.`));
  await expect(listRow(keys.queue).locator('app-epic-tag')).toHaveCount(1);
  await page.goto(`/projects/${DSP}/issues?epic=${keys.handover}`);
  await expect(listRow(keys.shift)).toBeVisible();
  await expect(listRow(keys.queue)).toHaveCount(0);
  // The Showing line in the summary's type, as on the board.
  const type = (selector: string) =>
    page.locator(selector).evaluate((node) => {
      const style = getComputedStyle(node);
      return [style.fontSize, style.lineHeight, style.color];
    });
  expect(await type('.summary app-epic-shown')).toEqual(await type('.summary app-result-summary'));
  await noSideScroll(page, width);
  await checkAccessibility(page, `the issue list filtered by an epic at ${width}`);

  // 4. The backlog's One list: an epic's own row leads with its type glyph in its own colour, no tile, quiet; a row with an epic has the tag in its column.
  await page.goto(`/projects/${DSP}/backlog`);
  await expect(page.getByRole('heading', { level: 1, name: 'Backlog' })).toBeVisible();
  const backlogRow = (key: string) => page.locator(`li[data-key="${key}"]`);
  await expect(backlogRow(keys.billing).locator('app-epic-tag')).toHaveCount(0);
  await expect(backlogRow(keys.billing).locator('.type svg[data-icon="epic"]')).toHaveAttribute(
    'style',
    /--type-icon-tone: var\(--epic-[a-z]+-ink\)/,
  );
  await expect(backlogRow(keys.sheet).locator('app-epic-tag')).toHaveCount(0);
  await noSideScroll(page, width);
  await checkAccessibility(page, `the backlog's One list at ${width}`);

  // 5. A child's page: "· in" and the tag as a link on the key line; the epic's crumb before the key.
  await page.goto(`/issues/${keys.queue}`);
  await expect(page.getByRole('link', { name: `Epic: ${DRIVER}` })).toHaveAttribute(
    'href',
    `/issues/${keys.driver}`,
  );
  await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toContainText(DRIVER);
  // "More" keeps its 32 px square, clear of the tag that may stand on the line under it.
  const keyline = page.locator('app-issue-header .keyline');
  const more = (await keyline.locator('.more').boundingBox())!;
  const tag = (await keyline.locator('.epic').boundingBox())!;
  expect([more.width, more.height]).toEqual([32, 32]);
  expect(tag.x + tag.width <= more.x || tag.y >= more.y + more.height).toBe(true);
  await noSideScroll(page, width);
  await checkAccessibility(page, `a child's page at ${width}`);

  // 6. The Parent row by keyboard on an issue with no epic: one line, as tall as Sprint; open, search, pick, the toast, Undo.
  await page.goto(`/issues/${keys.sheet}`);
  if (narrow) await page.getByRole('button', { name: 'Details', exact: true }).click();
  const details = page.getByRole('complementary', { name: 'Details' });
  const row = (term: string) =>
    details.locator('dl > div').filter({ has: page.locator(`dt:text-is("${term}")`) });
  const parent = page.getByRole('button', { name: 'Parent: None' });
  await expect(parent).toBeVisible();
  expect((await row('Parent').boundingBox())?.height).toBe(
    (await row('Sprint').boundingBox())?.height,
  );
  await parent.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('listbox')).toBeVisible();
  await expect(page.getByText('Only epics of Dispatch can be parents.')).toBeVisible();
  await checkAccessibility(page, `the Parent menu open at ${width}`);
  await page.keyboard.type('tunnels');
  await page.keyboard.press('Enter');
  const named = page.getByRole('button', { name: `Parent: ${keys.driver}, ${DRIVER}` });
  await expect(named).toBeFocused();
  await expect(
    page.getByRole('status').filter({ hasText: `${keys.sheet} is now in ${DRIVER}.` }),
  ).toBeVisible();
  // The 49-character name is whole words inside the row, which grows by its lines (round 7).
  expect((await row('Parent').boundingBox())!.height).toBeGreaterThan(
    (await row('Sprint').boundingBox())!.height,
  );
  const whole = row('Parent').locator('app-epic-tag .name');
  expect(await whole.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('button', { name: 'Parent: None' })).toBeVisible();
  await expect(page.getByText(`${keys.sheet} has no epic now.`)).toBeVisible();
  const after = (await (await page.request.get(`/api/v1/issues/${keys.sheet}`)).json()) as {
    parent: unknown;
  };
  expect(after.parent).toBeNull();
  await noSideScroll(page, width);

  // 7. "Parent…" from the command menu: the same choices, the same write and toast.
  await page.keyboard.press('ControlOrMeta+k');
  await expect(page.getByRole('combobox')).toBeFocused();
  await page.keyboard.type('Parent');
  await page.keyboard.press('Enter');
  await page.keyboard.type(HANDOVER);
  await page.keyboard.press('Enter');
  await expect(
    page.getByRole('button', { name: `Parent: ${keys.handover}, ${HANDOVER}` }),
  ).toBeVisible();
  await expect(page.getByText(`${keys.sheet} is now in ${HANDOVER}.`)).toBeVisible();

  // 8. New issue with a parent; Parent goes away when the type is Epic.
  await page.goto(`/projects/${DSP}/issues`);
  await page.getByRole('button', { name: /^New issue/ }).click();
  const dialog = page.getByRole('dialog', { name: 'New issue' });
  await dialog.getByRole('textbox', { name: 'Title' }).fill('Retry the queue after a tunnel');
  const parentPill = dialog.getByRole('button', { name: /^Parent:/ });
  const typePill = dialog.getByRole('button', { name: /^Type:/ });
  await expect(parentPill).toBeVisible();
  await typePill.click();
  await page.getByRole('option', { name: 'Epic', exact: true }).click();
  await expect(parentPill).toHaveCount(0);
  await typePill.click();
  await page.getByRole('option', { name: 'Task', exact: true }).click();
  await expect(parentPill).toBeVisible();
  await parentPill.click();
  await page.getByRole('option', { name: `${keys.driver}, ${DRIVER}` }).click();
  // The chosen epic's name is whole in the pill, inside the pill and the dialog.
  await expect(parentPill.locator('.epic-name')).toHaveText(DRIVER);
  expect(
    await parentPill.evaluate((pill) => {
      const name = pill.querySelector('.epic-name')!;
      const [inner, outer, around] = [name, pill, pill.closest('.pills')!].map((each) =>
        each.getBoundingClientRect(),
      );
      return (
        name.scrollWidth <= name.clientWidth &&
        getComputedStyle(name).textOverflow !== 'ellipsis' &&
        inner!.right <= outer!.right &&
        inner!.bottom <= outer!.bottom &&
        outer!.right <= around!.right
      );
    }),
  ).toBe(true);
  await dialog.getByRole('button', { name: /^Create issue/ }).click();
  await expect(dialog).toHaveCount(0);
  const made = await page.request.get(
    `/api/v1/projects/${DSP}/issues?epic=${keys.driver}&text=${encodeURIComponent('Retry the queue')}`,
  );
  expect(((await made.json()) as { items: unknown[] }).items).toHaveLength(1);

  // 9. Reduced motion: nothing runs longer than 1 ms on the issue page after a parent change.
  await reduceMotion(page);
  await page.goto(`/issues/${keys.map}`);
  if (narrow) await page.getByRole('button', { name: 'Details', exact: true }).click();
  await page.getByRole('button', { name: 'Parent: None' }).click();
  await page.getByRole('option', { name: `${keys.billing}, ${BILLING}` }).click();
  expect(await moving(page)).toEqual([]);

  // 10. A Viewer reads the Parent row as text: the key and the tag, no control.
  await viewerReads(page.context().browser()!, page, keys, width, touch);

  const { configVersion } = (await (await page.request.get(`/api/v1/projects/${DSP}`)).json()) as {
    configVersion: number;
  };
  await post(page, `/projects/${DSP}/archive`, { version: configVersion });
}

async function viewerReads(
  browser: Browser,
  anna: Page,
  keys: Seeded,
  width: number,
  touch: boolean,
): Promise<void> {
  const run = stampNow().toString(36);
  const context = await browser.newContext({
    viewport: { width, height: touch ? 844 : 900 },
    hasTouch: touch,
  });
  try {
    const tom = await context.newPage();
    await signIn(tom, `tom.r.${run}@example.com`, `Tom R. ${run}`);
    const tomId = ((await (await tom.request.get('/api/v1/me')).json()) as { user: { id: string } })
      .user.id;
    const set = await anna.request.put(`/api/v1/projects/${DSP}/members/${tomId}`, {
      data: { role: 'Viewer' },
      headers: origin(anna),
    });
    expect(set.ok()).toBe(true);
    await tom.goto(`/issues/${keys.queue}`);
    if (width < 640) await tom.getByRole('button', { name: 'Details', exact: true }).click();
    const details = tom.getByRole('complementary', { name: 'Details' });
    const row = (term: string) =>
      details.locator('dl > div').filter({ has: tom.locator(`dt:text-is("${term}")`) });
    // As tall as Sprint and the further lines of the epic's name, text only. Measured once the Details sheet (at 390) has drawn it: a box read as the sheet opens is none.
    await expect(row('Parent')).toBeVisible();
    const sprint = (await row('Sprint').boundingBox())!.height;
    expect(sprint).toBe(width < 640 ? 36 : 28);
    const tag = (await row('Parent').locator('app-epic-tag').boundingBox())!.height;
    expect((await row('Parent').boundingBox())!.height).toBe(sprint + tag - 20);
    await expect(tom.getByRole('button', { name: /^Parent:/ })).toHaveCount(0);
    await expect(details.locator('app-parent-property app-epic-tag')).toHaveAttribute(
      'title',
      DRIVER,
    );
    await checkAccessibility(tom, "a Viewer's Parent row");
  } finally {
    await context.close();
  }
}
