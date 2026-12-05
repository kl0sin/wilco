import { expect, test, type Browser, type Page } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import { moving } from '../motion.js';
import { stampNow } from '../stamp.js';

// Epics plan task 4.4, delivery 4: the epic's own page (the share, "Issues in this epic" by sprint, Show what is done, the adder creating and adding with Undo), the Colour row for an Admin and as text for a Member, the new colour on the board's tags after a reload, and a standard issue's page that never loads the epic section's chunk. At 1440 and at 390 x 844 with touch, light and dark. Its own project (Dispatch, a key new on every run), archived at the end, as the other flows do. Invented data: the prototype's Dispatch epic and people.
let DSP = '';
const DRIVER = 'Driver app works offline in tunnels and car parks';
/** The section's marker (scripts/initial-bundle.mjs): it is in the epic section's chunk and nowhere else. */
const EPIC_MARKER = 'wl-epic-section';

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

async function noSideScroll(page: Page, width: number): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    width,
  );
}

interface Seeded {
  driver: string;
  /** In Sprint 1, in the epic. */
  queue: string;
  /** In the backlog, in the epic. */
  banner: string;
  /** Done, in the epic. */
  tiles: string;
  /** In the backlog, no epic: the adder brings it in. */
  stale: string;
}

/** Dispatch (private) with the epic, a running sprint holding one of its issues, one in the backlog, one done, and a standard issue in no epic. */
async function seed(page: Page): Promise<Seeded> {
  await post(page, '/projects', {
    key: DSP,
    name: 'Dispatch',
    template: 'software',
    // Private, so a project role decides what Tom may do.
    visibility: 'private',
  });
  const project = (await (await page.request.get(`/api/v1/projects/${DSP}`)).json()) as {
    types: { id: string; level: string }[];
    statuses: { id: string; name: string }[];
  };
  const epicType = project.types.find((type) => type.level === 'epic')?.id;
  const create = async (title: string, extra: object = {}) =>
    (await post(page, `/projects/${DSP}/issues`, { title, ...extra })).key as string;
  const driver = await create(DRIVER, { typeId: epicType });
  const driverId = (
    (await (await page.request.get(`/api/v1/issues/${driver}`)).json()) as { id: string }
  ).id;
  const queue = await create('Offline queue for proof of delivery', { parentId: driverId });
  const banner = await create('Offline banner covers the Next stop button', {
    parentId: driverId,
  });
  const tiles = await create('Cache the route map tiles on the phone', { parentId: driverId });
  const stale = await create('Route cache keeps stale stops after a reroute');
  // The software template allows any move; Done asks for no resolution.
  const done = project.statuses.find((status) => status.name === 'Done')?.id;
  const { version } = (await (await page.request.get(`/api/v1/issues/${tiles}`)).json()) as {
    version: number;
  };
  await post(page, `/issues/${tiles}/transition`, { version, toStatusId: done });
  const { today } = (await (await page.request.get(`/api/v1/projects/${DSP}/sprints`)).json()) as {
    today: string;
  };
  await post(page, `/projects/${DSP}/sprints`, {
    startDate: today,
    weeks: 2,
    goal: 'Drivers keep working without a signal',
  });
  await post(page, `/projects/${DSP}/order`, { keys: [queue], sprint: 1 });
  return { driver, queue, banner, tiles, stale };
}

/** The bodies of every script the page loads from now on, to look for the section's marker in them. */
function scripts(page: Page): () => Promise<string[]> {
  const bodies: Promise<string>[] = [];
  page.on('response', (response) => {
    if (response.request().resourceType() === 'script')
      bodies.push(response.text().catch(() => ''));
  });
  return () => Promise.all(bodies);
}

for (const viewport of [
  { width: 1440, height: 900, touch: false },
  { width: 390, height: 844, touch: true },
] as const)
  for (const colorScheme of ['light', 'dark'] as const)
    test(`the epic's page, its Colour row and the lazy section, ${colorScheme} at ${viewport.width}`, async ({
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
  DSP = `E${stampNow().toString(36).toUpperCase().slice(-7)}`;
  await signIn(page);
  const keys = await seed(page);
  const narrow = width < 640;

  // 1. A standard issue's page loads no chunk holding the epic section; the epic's page does (so the check is not empty).
  const standardScripts = scripts(page);
  await page.goto(`/issues/${keys.stale}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Route cache keeps stale stops after a reroute',
  );
  await expect(page.locator('app-activity-section')).toBeVisible();
  await expect(page.locator('app-epic-section')).toHaveCount(0);
  expect((await standardScripts()).some((body) => body.includes(EPIC_MARKER))).toBe(false);
  // A new context: the scripts cached by the first page are not loaded again.
  const fresh = await page
    .context()
    .browser()!
    .newContext({
      viewport: page.viewportSize()!,
      hasTouch: touch,
      storageState: await page.context().storageState(),
    });
  try {
    const epicPage = await fresh.newPage();
    const epicScripts = scripts(epicPage);
    await epicPage.goto(`/issues/${keys.driver}`);
    await expect(
      epicPage.getByRole('heading', { level: 2, name: 'Issues in this epic' }),
    ).toBeVisible();
    expect((await epicScripts()).some((body) => body.includes(EPIC_MARKER))).toBe(true);
  } finally {
    await fresh.close();
  }

  // 2. The epic's page: the share after the status, the parts in order, the sprint's section then the backlog's, the done one behind its fold.
  await page.goto(`/issues/${keys.driver}`);
  const section = page.getByRole('group', { name: 'Issues in this epic' });
  await expect(section).not.toHaveAttribute('aria-busy', 'true');
  await expect(page.getByRole('img', { name: '33% done, 0% in progress' })).toBeVisible();
  await expect(page.locator('app-issue-header')).toContainText('33% done');
  expect(
    await page
      .locator('.body > *')
      .evaluateAll((parts) =>
        parts.map((part) => part.tagName.toLowerCase()).filter((tag) => tag.startsWith('app-')),
      ),
  ).toEqual([
    'app-description-card',
    'app-epic-section',
    'app-links-section',
    'app-activity-section',
  ]);
  const heads = await section.locator('h3').allInnerTexts();
  expect(heads).toHaveLength(2);
  expect(heads[0]).toMatch(/^Sprint 1.*, running$/);
  expect(heads[1]).toBe('Backlog, not planned yet');
  const list = (head: string) => section.getByRole('list', { name: head });
  await expect(list(heads[0]!).getByText(keys.queue)).toBeVisible();
  await expect(list('Backlog, not planned yet').getByText(keys.banner)).toBeVisible();
  // No tag in the rows, no count anywhere, no cap sentence.
  await expect(section.locator('app-epic-tag')).toHaveCount(0);
  await expect(section.getByText(/Showing the first 500/)).toHaveCount(0);
  await expect(section.getByText(keys.tiles)).toHaveCount(0);
  const fold = section.getByRole('button', { name: 'Show what is done' });
  await expect(fold).toHaveAttribute('aria-expanded', 'false');
  await fold.click();
  await expect(fold).toHaveAttribute('aria-expanded', 'true');
  await expect(section.getByText(keys.tiles)).toBeVisible();
  await noSideScroll(page, width);
  await checkAccessibility(page, `the epic's page at ${width}`);

  // 3. The adder by keyboard: a new title and Enter creates in the epic, with no Undo; a found issue chosen and Enter adds it, with Undo.
  const field = section.getByRole('combobox', {
    name: 'Add an issue: a new title, or find one by key or words',
  });
  await field.focus();
  await page.keyboard.type('Retry photos on a weak signal');
  await page.keyboard.press('Enter');
  const toast = page.getByRole('status');
  await expect(toast.filter({ hasText: /created in this epic\./ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Undo' })).toHaveCount(0);
  await expect(field).toBeFocused();
  await expect(field).toHaveValue('');
  await expect(section.getByText('Retry photos on a weak signal')).toBeVisible();
  await expect(page.getByRole('img', { name: /^25% done/ })).toBeVisible();
  await page.keyboard.type('stale stops');
  const found = section.getByRole('option').filter({ hasText: keys.stale });
  await expect(found).toBeVisible();
  await expect(found).toHaveAttribute('aria-selected', 'false');
  await checkAccessibility(page, `the adder's options at ${width}`);
  await page.keyboard.press('ArrowDown');
  await expect(found).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Enter');
  await expect(toast.filter({ hasText: `${keys.stale} is now in this epic.` })).toBeVisible();
  await expect(list('Backlog, not planned yet').getByText(keys.stale)).toBeVisible();
  // The add leaves focus in the field and the field in sight, at 390 with touch too.
  await expect(field).toBeFocused();
  await expect(field).toBeInViewport();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(toast.filter({ hasText: `${keys.stale} has no epic now.` })).toBeVisible();
  await expect(section.getByText(keys.stale)).toHaveCount(0);
  const after = (await (await page.request.get(`/api/v1/issues/${keys.stale}`)).json()) as {
    parent: unknown;
  };
  expect(after.parent).toBeNull();

  // 4. The Colour row for an Admin, by keyboard: a Details row as tall as Sprint; the colour shows at once and is saved.
  if (narrow) await page.getByRole('button', { name: 'Details', exact: true }).click();
  const details = page.getByRole('complementary', { name: 'Details' });
  const row = (term: string) =>
    details.locator('dl > div').filter({ has: page.locator(`dt:text-is("${term}")`) });
  await expect(row('Parent')).toHaveCount(0);
  await expect(row('Colour')).toBeVisible();
  // An epic with no size has no Size row; Sprint stays.
  await expect(row('Size')).toHaveCount(0);
  const height = (await row('Colour').boundingBox())?.height;
  expect(height).toBe(narrow ? 36 : 28);
  expect(height).toBe((await row('Sprint').boundingBox())?.height);
  const { epicColor: before } = (await (
    await page.request.get(`/api/v1/issues/${keys.driver}`)
  ).json()) as { epicColor: string };
  const next = before === 'moss' ? 'Indigo' : 'Moss';
  const trigger = details.getByRole('button', { name: /^Colour: / });
  // The row in the middle of the window, as a person scrolls to it: focus alone leaves it at the window's foot, where the scroll it takes is whatever the header above happens to measure, and at 390 that can park the key line's "More" half under the top bar, which axe then reads as a target the bar's buttons cover.
  await trigger.evaluate((element) => element.scrollIntoView({ block: 'center' }));
  await trigger.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('listbox')).toBeVisible();
  // The five, each named by its colour (the glyph on its tint is hidden from screen readers).
  await expect(page.getByRole('option')).toHaveCount(5);
  for (const name of ['Indigo', 'Violet', 'Plum', 'Olive', 'Moss'])
    await expect(page.getByRole('option', { name, exact: true })).toHaveCount(1);
  await checkAccessibility(page, `the Colour menu open at ${width}`);
  // The chosen colour is the active option: Home goes to Indigo, End to Moss.
  await page.keyboard.press(next === 'Indigo' ? 'Home' : 'End');
  await page.keyboard.press('Enter');
  const picked = details.getByRole('button', { name: `Colour: ${next}` });
  await expect(picked).toBeFocused();
  await expect
    .poll(
      async () =>
        (
          (await (await page.request.get(`/api/v1/issues/${keys.driver}`)).json()) as {
            epicColor: string;
          }
        ).epicColor,
    )
    .toBe(next.toLowerCase());
  await expect(page.getByText(new RegExp(`changed the colour from \\w+ to ${next}`))).toBeVisible();

  // 5. "Colour…" from the command menu: the four others, the same save.
  await page.keyboard.press('ControlOrMeta+k');
  await expect(page.getByRole('combobox', { name: /Search/ })).toBeFocused();
  await page.keyboard.type('Colour');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Plum');
  await page.keyboard.press('Enter');
  await expect(details.getByRole('button', { name: 'Colour: Plum' })).toBeVisible();
  // The history's sentence comes with the server's answer: the board below reads the saved colour.
  await expect(page.getByText(new RegExp(`changed the colour from ${next} to Plum`))).toBeVisible();

  // 6. The new colour on the board's tags after a reload.
  await page.goto(`/projects/${DSP}/board`);
  await expect(page.locator(`li[data-key="${keys.queue}"] app-epic-tag`)).toHaveAttribute(
    'data-color',
    'plum',
  );

  // 7. Reduced motion: nothing runs longer than 1 ms on the epic's page after a colour change.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`/issues/${keys.driver}`);
  await expect(section).not.toHaveAttribute('aria-busy', 'true');
  if (narrow) await page.getByRole('button', { name: 'Details', exact: true }).click();
  await details.getByRole('button', { name: 'Colour: Plum' }).click();
  await page.getByRole('option', { name: 'Olive' }).click();
  await expect(details.getByRole('button', { name: 'Colour: Olive' })).toBeVisible();
  // Saved before the Member reads it.
  await expect(page.getByText('changed the colour from Plum to Olive')).toBeVisible();
  expect(await moving(page)).toEqual([]);
  await page.emulateMedia({ reducedMotion: 'no-preference' });

  // 8. A Member reads the colour as text, and has no Colour… in the command menu.
  await memberReads(page.context().browser()!, page, keys, width, touch);

  const { configVersion } = (await (await page.request.get(`/api/v1/projects/${DSP}`)).json()) as {
    configVersion: number;
  };
  await post(page, `/projects/${DSP}/archive`, { version: configVersion });
}

async function memberReads(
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
      data: { role: 'Member' },
      headers: origin(anna),
    });
    expect(set.ok()).toBe(true);
    await tom.goto(`/issues/${keys.driver}`);
    // A Member may work in the project: the adder is there.
    await expect(
      tom.getByRole('combobox', { name: 'Add an issue: a new title, or find one by key or words' }),
    ).toBeVisible();
    if (width < 640) await tom.getByRole('button', { name: 'Details', exact: true }).click();
    const details = tom.getByRole('complementary', { name: 'Details' });
    const row = (term: string) =>
      details.locator('dl > div').filter({ has: tom.locator(`dt:text-is("${term}")`) });
    await expect(row('Colour')).toBeVisible();
    await expect(row('Colour')).toContainText('Olive');
    const height = (await row('Colour').boundingBox())?.height;
    expect(height).toBe(width < 640 ? 36 : 28);
    expect(height).toBe((await row('Sprint').boundingBox())?.height);
    await expect(tom.getByRole('button', { name: /^Colour/ })).toHaveCount(0);
    await tom.keyboard.press('ControlOrMeta+k');
    await expect(tom.getByRole('combobox', { name: /Search/ })).toBeFocused();
    // The menu has drawn this issue's verbs (a Member may move it) before Colour… is looked for.
    await expect(tom.getByText(`Move ${keys.driver} to…`)).toBeVisible();
    await tom.keyboard.type('Colour');
    await expect(tom.getByText('Colour…')).toHaveCount(0);
    await tom.keyboard.press('Escape');
    await noSideScroll(tom, width);
    await checkAccessibility(tom, "a Member's epic page");
  } finally {
    await context.close();
  }
}
