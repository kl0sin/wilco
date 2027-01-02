import { expect, test, type Browser, type Page } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import { stampNow } from '../stamp.js';

/** The answer to the issue's DELETE: the flows wait for it before reading the page, as a full CI run has taken more than an expect's five seconds to give it. */
const answered = (page: Page, key: string) =>
  page.waitForResponse(
    (response) =>
      response.request().method() === 'DELETE' &&
      new URL(response.url()).pathname === `/api/v1/issues/${key}`,
  );

// Its own project (Dispatch, a key new on every run), archived at the end, as the other flows do. Anna creates it, so she administers it.
const stamp = stampNow().toString(36).toUpperCase().slice(-7);
const DSP = `X${stamp}`;

async function signIn(page: Page): Promise<void> {
  await page.goto('/sign-in');
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  await page.getByLabel('Email', { exact: true }).fill('anna@example.com');
  await page.getByLabel('Name', { exact: true }).fill('Anna K.');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
}

const origin = (page: Page) => ({ origin: new URL(page.url()).origin });
const menu = (page: Page) => page.getByRole('dialog', { name: 'Search or jump to' });
const field = (page: Page) => menu(page).getByRole('combobox');
const selected = (page: Page) => menu(page).locator('[role="option"][aria-selected="true"]');

test('Delete an issue from the command menu: typed only, the confirm with Cancel focused, then the issue list with a toast', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  const created = await page.request.post('/api/v1/projects', {
    data: { key: DSP, name: 'Dispatch', template: 'software', visibility: 'organisation' },
    headers: origin(page),
  });
  expect(created.ok()).toBe(true);
  const issue = await page.request.post(`/api/v1/projects/${DSP}/issues`, {
    data: { title: 'Route screen forgets the route after a phone call' },
    headers: origin(page),
  });
  expect(issue.ok()).toBe(true);
  const key = ((await issue.json()) as { key: string }).key;

  await page.goto(`/issues/${key}`);
  const heading = page.getByRole('heading', {
    level: 1,
    name: 'Route screen forgets the route after a phone call',
  });
  await expect(heading).toBeVisible();
  const openMenu = async () => {
    await page.keyboard.press('ControlOrMeta+k');
    await expect(field(page)).toBeFocused();
  };

  // Never in the empty list: the issue's group offers the others only.
  await openMenu();
  await expect(menu(page).getByRole('option', { name: /Move .* to…/ })).toBeVisible();
  await expect(menu(page).getByRole('option', { name: /Delete/ })).toHaveCount(0);

  // "delete issue ↵" opens the confirm; Cancel has focus, so a second Enter deletes nothing.
  await page.keyboard.type('delete issue');
  await expect(selected(page)).toContainText(`Delete ${key}…`);
  await page.keyboard.press('Enter');
  const confirm = page.getByRole('dialog', { name: `Delete ${key}?` });
  await expect(confirm).toBeVisible();
  await expect(confirm.getByRole('button', { name: 'Cancel' })).toBeFocused();
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await checkAccessibility(page, `the Delete issue confirm in ${scheme}`);
  }
  await page.emulateMedia({ colorScheme: 'light' });
  await page.keyboard.press('Enter');
  await expect(confirm).toHaveCount(0);
  await expect(heading).toBeVisible();
  expect((await page.request.get(`/api/v1/issues/${key}`)).status()).toBe(200);

  // Delete issue: the issue list, the toast, and the issue answers 404.
  await openMenu();
  await page.keyboard.type('delete issue');
  await expect(selected(page)).toContainText(`Delete ${key}…`);
  await page.keyboard.press('Enter');
  await expect(confirm).toBeVisible();
  const deleted = answered(page, key);
  await confirm.getByRole('button', { name: 'Delete issue' }).click();
  expect((await deleted).ok()).toBe(true);
  await expect(page.getByRole('heading', { level: 1, name: 'Issues' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Start with the first issue' })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/projects/${DSP}/issues$`));
  await expect(page.getByRole('status').filter({ hasText: `${key} deleted.` })).toBeVisible();
  await expect(page.getByText('Route screen forgets the route after a phone call')).toHaveCount(0);
  expect((await page.request.get(`/api/v1/issues/${key}`)).status()).toBe(404);

  // The archive names the project's configuration version it was read at.
  const { configVersion } = (await (await page.request.get(`/api/v1/projects/${DSP}`)).json()) as {
    configVersion: number;
  };
  const archived = await page.request.post(`/api/v1/projects/${DSP}/archive`, {
    data: { version: configVersion },
    headers: origin(page),
  });
  expect(archived.ok()).toBe(true);
});

// Deleted issues plan task 3.4: the visible Delete and the delete's Undo, at 1440 and at 390 × 844 with touch, light and dark. Each run makes its own Dispatch (a key new on every run), archived at the end. Anna made it, so she administers it; Piotr reads it as a Member.
const run = stampNow().toString(36);
const ROUTE = 'Route screen forgets the route after a phone call';
const EPIC = 'Driver app works offline in tunnels and car parks';

/** The key line's box and the title's top, where a page draws them. */
const measure = (page: Page) =>
  page.evaluate(() => {
    const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
    const line = box('app-issue-header .keyline');
    return { height: line.height, top: line.top, title: box('app-issue-header h1').top };
  });

async function piotrIn(browser: Browser, width: number, narrow: boolean): Promise<Page> {
  const context = await browser.newContext({
    viewport: { width, height: narrow ? 844 : 900 },
    hasTouch: narrow,
  });
  const page = await context.newPage();
  await page.goto('/sign-in');
  await page.getByLabel('Email', { exact: true }).fill(`piotr.${run}@example.com`);
  await page.getByLabel('Name', { exact: true }).fill(`Piotr ${run}`);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
  return page;
}

for (const width of [1440, 390]) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`Delete from “More for” at ${width} px, ${colorScheme}: the key line unmoved, the confirm, Undo, Undo after leaving, the epic, a Member`, async ({
      browser,
    }) => {
      const narrow = width < 640;
      const context = await browser.newContext({
        viewport: { width, height: narrow ? 844 : 900 },
        hasTouch: narrow,
        colorScheme,
      });
      const page = await context.newPage();
      await signIn(page);
      const key = `Y${run.slice(-5).toUpperCase()}${narrow ? 'N' : 'W'}${colorScheme === 'light' ? 'L' : 'D'}`;
      const post = async (path: string, data: object) => {
        const answer = await page.request.post(`/api/v1${path}`, { data, headers: origin(page) });
        expect(answer.ok(), `${path} answered ${answer.status()}`).toBe(true);
        return (await answer.json()) as Record<string, unknown>;
      };
      await post('/projects', {
        key,
        name: 'Dispatch',
        template: 'software',
        visibility: 'organisation',
      });
      // The empty Issues: "or press C anywhere" only where a key can be pressed; on touch the sentence goes whole, not just its key (flow fix review I2).
      await page.goto(`/projects/${key}/issues`);
      await expect(page.getByRole('heading', { name: 'Start with the first issue' })).toBeVisible();
      const press = page.locator('app-start-ways .or');
      if (narrow) await expect(press).toBeHidden();
      else await expect(press).toHaveText(/^\s*or press\s*C\s*anywhere\s*$/);
      const project = (await (await page.request.get(`/api/v1/projects/${key}`)).json()) as {
        types: { id: string; level: string }[];
      };
      const epicType = project.types.find((type) => type.level === 'epic')?.id;
      const epic = (await post(`/projects/${key}/issues`, { title: EPIC, typeId: epicType }))
        .key as string;
      const route = (await post(`/projects/${key}/issues`, { title: ROUTE })).key as string;
      await post(`/projects/${key}/order`, { keys: [route], parent: epic });
      const piotr = await piotrIn(browser, width, narrow);
      await piotr.emulateMedia({ colorScheme });
      const piotrId = (
        (await (await piotr.request.get('/api/v1/me')).json()) as { user: { id: string } }
      ).user.id;
      const member = await page.request.put(`/api/v1/projects/${key}/members/${piotrId}`, {
        data: { role: 'Member' },
        headers: origin(page),
      });
      expect(member.ok()).toBe(true);

      // The key line: 20 px with and without the "⋯", and at 390 the epic's tag on a line of its own under it (20, and 6 px round it), the title at the same top, for Anna and for Piotr.
      await page.goto(`/issues/${route}`);
      const heading = page.getByRole('heading', { level: 1, name: ROUTE });
      await expect(heading).toBeVisible();
      const more = page.getByRole('button', { name: `More for ${route}` });
      await expect(more).toBeVisible();
      await piotr.goto(`/issues/${route}`);
      await expect(piotr.getByRole('heading', { level: 1, name: ROUTE })).toBeVisible();
      await expect(piotr.getByRole('button', { name: `More for ${route}` })).toHaveCount(0);
      const admin = await measure(page);
      expect(admin.height).toBe(narrow ? 52 : 20);
      expect(await measure(piotr)).toEqual(admin);
      // The "⋯" at the line's end, the help button's 32 px square centred on the key's line; the epic's tag is whole.
      const line = (await page.locator('app-issue-header .keyline').boundingBox())!;
      const button = (await more.boundingBox())!;
      expect([button.width, button.height]).toEqual([32, 32]);
      expect(button.y + button.height / 2).toBeCloseTo(line.y + 10, 0);
      expect(button.x + button.width).toBeLessThanOrEqual(line.x + line.width + 0.5);
      expect(
        await page
          .locator('app-issue-header .keyline .epic app-epic-tag')
          .evaluate((tag) =>
            [tag, ...tag.querySelectorAll('*')].some((each) => each.scrollWidth > each.clientWidth),
          ),
      ).toBe(false);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        ),
      ).toBe(0);

      // By keyboard: the epic's link, Piotr's face (he has the issue open: presence stands between them, and the key line and the title have not moved), then the "⋯"; Enter opens the menu with Delete issue… focused; the confirm with Cancel focused and the new body.
      const faces = page.locator('app-issue-header .keyline app-presence-line button.faces');
      await expect(faces).toBeVisible({ timeout: 15_000 });
      expect(await measure(page)).toEqual(admin);
      await page.locator('app-issue-header .keyline a.epic').focus();
      await page.keyboard.press('Tab');
      await expect(faces).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(more).toBeFocused();
      const ask = async () => {
        await more.focus();
        await page.keyboard.press('Enter');
        await expect(page.getByRole('menuitem', { name: 'Delete issue…' })).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(confirm.getByRole('button', { name: 'Cancel' })).toBeFocused();
      };
      const confirm = page.getByRole('dialog', { name: `Delete ${route}?` });
      await more.focus();
      await page.keyboard.press('Enter');
      await expect(page.getByRole('menuitem', { name: 'Delete issue…' })).toBeFocused();
      await checkAccessibility(page, 'the key line’s menu');
      await page.emulateMedia({ colorScheme });
      await page.keyboard.press('Enter');
      await expect(confirm.getByRole('button', { name: 'Cancel' })).toBeFocused();
      await expect(confirm.locator('p').first()).toHaveText(
        `${route} leaves the issue list, the backlog and the board for everyone. Its history is kept, and an Admin can restore it from Settings, Deleted issues.`,
      );
      await checkAccessibility(page, 'the Delete issue confirm');
      await page.emulateMedia({ colorScheme });
      // Cancel, then Escape: nothing deleted, focus back on the "⋯".
      await page.keyboard.press('Enter');
      await expect(confirm).toHaveCount(0);
      await expect(more).toBeFocused();
      await ask();
      await page.keyboard.press('Escape');
      await expect(confirm).toHaveCount(0);
      await expect(more).toBeFocused();
      expect((await page.request.get(`/api/v1/issues/${route}`)).status()).toBe(200);

      // Delete issue: the issue list with "deleted." and Undo; Undo says "Restoring…" while the restore is held, then lands on the issue with "restored.".
      const toast = page.locator('app-toasts .toast');
      let release = () => undefined as void;
      const hold = async () => {
        const held = new Promise<void>((resolve) => (release = resolve));
        await page.route(`**/api/v1/issues/${route}/restore`, async (request) => {
          await held;
          await request.continue();
        });
      };
      await ask();
      // The server's answer first, then the page: in a full CI run the delete has taken more than the five seconds an expect waits.
      let deleted = answered(page, route);
      await confirm.getByRole('button', { name: 'Delete issue' }).click();
      expect((await deleted).ok()).toBe(true);
      await expect(page.getByRole('heading', { level: 1, name: 'Issues' })).toBeVisible();
      await expect(toast).toContainText(`${route} deleted.`);
      // The list's rows first: drawn after axe began, the epic's row was read mid-fade and failed color-contrast (a run under load, 2026-12-13).
      await expect(page.getByRole('link', { name: EPIC })).toBeVisible();
      await checkAccessibility(page, 'the deleted toast with Undo');
      await page.emulateMedia({ colorScheme });
      await hold();
      await toast.getByRole('button', { name: 'Undo' }).click();
      await expect(toast).toContainText(`Restoring ${route}…`);
      await expect(toast.getByRole('button', { name: 'Undo' })).toHaveCount(0);
      release();
      await expect(heading).toBeVisible();
      await expect(page).toHaveURL(new RegExp(`/issues/${route}$`));
      await expect(
        page.getByRole('status').filter({ hasText: `${route} restored.` }),
      ).toBeVisible();
      await expect(toast.getByRole('button', { name: 'Undo' })).toHaveCount(0);
      await expect(toast.getByRole('link', { name: 'Open' })).toHaveCount(0);
      await page.unroute(`**/api/v1/issues/${route}/restore`);

      // Delete again, Undo, and go to the board while the restore is held: the board stays, "restored." with Open, which opens the issue.
      await ask();
      deleted = answered(page, route);
      await confirm.getByRole('button', { name: 'Delete issue' }).click();
      expect((await deleted).ok()).toBe(true);
      await expect(toast).toContainText(`${route} deleted.`);
      await hold();
      await toast.getByRole('button', { name: 'Undo' }).click();
      await expect(toast).toContainText(`Restoring ${route}…`);
      await page.keyboard.press('ControlOrMeta+k');
      await expect(field(page)).toBeFocused();
      await page.keyboard.type('board');
      await expect(selected(page)).toContainText('Board');
      await page.keyboard.press('Enter');
      await expect(page.getByRole('heading', { level: 1, name: 'Board' })).toBeVisible();
      release();
      await expect(
        page.getByRole('status').filter({ hasText: `${route} restored.` }),
      ).toBeVisible();
      await expect(page).toHaveURL(new RegExp(`/projects/${key}/board$`));
      await toast.getByRole('link', { name: 'Open' }).click();
      await expect(heading).toBeVisible();
      await page.unroute(`**/api/v1/issues/${route}/restore`);

      // The command menu's typed verb runs the same confirm, with the same body.
      await page.keyboard.press('ControlOrMeta+k');
      await expect(field(page)).toBeFocused();
      await page.keyboard.type('delete issue');
      await expect(selected(page)).toContainText(`Delete ${route}…`);
      await page.keyboard.press('Enter');
      await expect(confirm.locator('p').first()).toHaveText(
        `${route} leaves the issue list, the backlog and the board for everyone. Its history is kept, and an Admin can restore it from Settings, Deleted issues.`,
      );
      await page.keyboard.press('Escape');
      await expect(confirm).toHaveCount(0);

      // An epic's confirm says its issues show no epic until it is restored.
      await page.goto(`/issues/${epic}`);
      await page.getByRole('button', { name: `More for ${epic}` }).click();
      await page.getByRole('menuitem', { name: 'Delete issue…' }).click();
      await expect(
        page
          .getByRole('dialog', { name: `Delete ${epic}?` })
          .locator('p')
          .first(),
      ).toHaveText(
        `${epic} leaves the issue list, the backlog and the board for everyone. Its history is kept, and an Admin can restore it from Settings, Deleted issues. Its issues show no epic until it is restored.`,
      );
      await page.keyboard.press('Escape');

      const { configVersion } = (await (
        await page.request.get(`/api/v1/projects/${key}`)
      ).json()) as { configVersion: number };
      await post(`/projects/${key}/archive`, { version: configVersion });
      await piotr.context().close();
      await context.close();
    });
  }
}
