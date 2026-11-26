import { expect, test, type Browser, type Page } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import { moving } from '../motion.js';

// Epics plan task 2.10, delivery 2: the tag everywhere, the Parent row and the Epic filter, at 1440 and at 390 x 844 with touch, light and dark. Its own project (Dispatch, a key new on every run), archived at the end, as the other flows do. Invented data: the prototype's Dispatch epics and people.
const stamp = Date.now().toString(36).toUpperCase().slice(-7);
const DSP = `T${stamp}`;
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
      const page = await context.newPage();
      try {
        await walk(page, viewport.width, viewport.touch);
      } finally {
        await context.close();
      }
    });

async function walk(page: Page, width: number, touch: boolean): Promise<void> {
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
  if (!touch) {
    await card(keys.queue).locator('app-epic-tag').click();
    await expect(page).toHaveURL(new RegExp(`[?&]epic=${keys.driver}(&|$)`));
    await expect(card(keys.map)).toHaveCount(0);
    await expect(page.getByText(/^Showing the issues of/)).toBeVisible();
    await expect(page.getByRole('link', { name: 'Open the epic' })).toHaveAttribute(
      'href',
      `/issues/${keys.driver}`,
    );
    await card(keys.queue).locator('app-epic-tag').click();
    await expect(page).not.toHaveURL(/[?&]epic=/);
    await expect(card(keys.map)).toBeVisible();
  }

  // 2. The Epic filter by keyboard: first on the board, "No epic" and two epics at once; its pill clears it.
  const epicPill = page.getByRole('button', { name: /^Epic/ }).first();
  await epicPill.focus();
  await page.keyboard.press('Enter');
  const menu = page.getByRole('menu');
  await expect(menu).toBeVisible();
  await checkAccessibility(page, `the Epic filter open at ${width}`);
  await page.keyboard.type('No epic');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/[?&]epic=none(&|$)/);
  await expect(card(keys.map)).toBeVisible();
  await expect(card(keys.queue)).toHaveCount(0);
  await expect(page.getByText('Showing issues without an epic.')).toBeVisible();
  await page.goto(`/projects/${DSP}/board?epic=${keys.driver}&epic=${keys.handover}`);
  await expect(card(keys.queue)).toBeVisible();
  await expect(card(keys.shift)).toBeVisible();
  await expect(card(keys.map)).toHaveCount(0);
  await page.getByRole('button', { name: 'Clear the epic filter' }).click();
  await expect(page).not.toHaveURL(/[?&]epic=/);

  // 3. The issue list: the Epic column, and its filter after Label.
  await page.goto(`/projects/${DSP}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Issues' })).toBeVisible();
  const listRow = (key: string) => page.getByRole('link', { name: new RegExp(`^${key} `) });
  await expect(listRow(keys.queue)).toHaveAccessibleDescription(new RegExp(`^Epic: ${DRIVER}\\.`));
  await expect(listRow(keys.queue).locator('app-epic-tag')).toHaveCount(1);
  await page.goto(`/projects/${DSP}?epic=${keys.handover}`);
  await expect(listRow(keys.shift)).toBeVisible();
  await expect(listRow(keys.queue)).toHaveCount(0);
  await noSideScroll(page, width);
  await checkAccessibility(page, `the issue list filtered by an epic at ${width}`);

  // 4. The backlog's One list: an epic's own row leads with its tag, quiet; a row with an epic has the tag in its column.
  await page.goto(`/projects/${DSP}/backlog`);
  await expect(page.getByRole('heading', { level: 1, name: 'Backlog' })).toBeVisible();
  const backlogRow = (key: string) => page.locator(`li[data-key="${key}"]`);
  await expect(backlogRow(keys.billing).locator('app-epic-tag')).toHaveAttribute(
    'data-name',
    'hidden',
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
  // The 49-character name is cut inside the row, which stays as tall as Sprint.
  expect((await row('Parent').boundingBox())?.height).toBe(
    (await row('Sprint').boundingBox())?.height,
  );
  const cut = row('Parent').locator('app-epic-tag .name');
  expect(await cut.evaluate((node) => node.scrollWidth > node.clientWidth)).toBe(true);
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
  await page.goto(`/projects/${DSP}`);
  await page.getByRole('button', { name: /^New issue/ }).click();
  const dialog = page.getByRole('dialog', { name: 'New issue' });
  await dialog.getByRole('textbox', { name: 'Title' }).fill('Retry the queue after a tunnel');
  await dialog.getByRole('button', { name: /^Parent:/ }).click();
  await page.getByRole('option', { name: `${keys.driver}, ${DRIVER}` }).click();
  await dialog.getByRole('button', { name: /^Create issue/ }).click();
  await expect(dialog).toHaveCount(0);
  const made = await page.request.get(
    `/api/v1/projects/${DSP}/issues?epic=${keys.driver}&text=${encodeURIComponent('Retry the queue')}`,
  );
  expect(((await made.json()) as { items: unknown[] }).items).toHaveLength(1);

  // 9. Reduced motion: nothing runs longer than 1 ms on the issue page after a parent change.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`/issues/${keys.map}`);
  if (narrow) await page.getByRole('button', { name: 'Details', exact: true }).click();
  await page.getByRole('button', { name: 'Parent: None' }).click();
  await page.getByRole('option', { name: `${keys.billing}, ${BILLING}` }).click();
  expect(await moving(page)).toEqual([]);

  // 10. A Viewer reads the Parent row as text: the key and the tag, no control.
  await viewerReads(page.context().browser()!, page, keys);

  const { configVersion } = (await (await page.request.get(`/api/v1/projects/${DSP}`)).json()) as {
    configVersion: number;
  };
  await post(page, `/projects/${DSP}/archive`, { version: configVersion });
}

async function viewerReads(browser: Browser, anna: Page, keys: Seeded): Promise<void> {
  const run = Date.now().toString(36);
  const context = await browser.newContext();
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
    const details = tom.getByRole('complementary', { name: 'Details' });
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
