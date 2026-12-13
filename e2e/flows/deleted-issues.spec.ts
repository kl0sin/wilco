import { expect, test, type Browser, type Page, type BrowserContext } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import { moving } from '../motion.js';
import { stampNow } from '../stamp.js';

// Deleted issues plan task 2.8: Settings, Deleted issues and a deleted issue's page, on the real stack. Its own projects (Dispatch and Depot floor, keys new on every run), archived at the end, as the other flows do: the setup deletes its own issues through the API, so nothing depends on the demo seed's time. Anna made the projects, so she administers them; Piotr reads Dispatch as a Member.
const run = stampNow().toString(36);
const STAMP = run.slice(-5).toUpperCase();
const PIOTR = `Piotr ${run}`;
const ROUTE = 'Route screen forgets the route after a phone call';
const OFFLINE = 'Driver app works offline in tunnels and car parks';
const SCANNER = 'Depot floor scanner times out';

async function signIn(page: Page, email: string, name: string): Promise<void> {
  await page.goto('/sign-in');
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
}

const origin = (page: Page) => ({ origin: new URL(page.url()).origin });

/** Calls the API as the person signed in on `page`. */
function api(page: Page) {
  const send = async (method: 'post' | 'put' | 'delete', path: string, data?: object) => {
    const answer = await page.request[method](`/api/v1${path}`, {
      ...(data ? { data } : {}),
      headers: origin(page),
    });
    expect(answer.ok(), `${method} ${path} answered ${answer.status()}`).toBe(true);
    return answer.status() === 204 ? {} : ((await answer.json()) as Record<string, unknown>);
  };
  return {
    post: (path: string, data: object = {}) => send('post', path, data),
    put: (path: string, data: object) => send('put', path, data),
    delete: (path: string) => send('delete', path),
    get: async (path: string) =>
      (await page.request.get(`/api/v1${path}`)).json() as Promise<Record<string, unknown>>,
  };
}

/** The contexts this file's tests open, closed after each test: a worker's browser would otherwise carry and trace them through a night run (issue-delete hang, 2026-12-13). */
const opened: BrowserContext[] = [];
test.afterEach(async () => {
  for (const context of opened.splice(0)) await context.close();
});

async function piotrIn(browser: Browser): Promise<{ page: Page; id: string }> {
  const context = await browser.newContext();
  opened.push(context);
  const page = await context.newPage();
  await signIn(page, `piotr.${run}@example.com`, PIOTR);
  const me = (await (await page.request.get('/api/v1/me')).json()) as { user: { id: string } };
  return { page, id: me.user.id };
}

for (const width of [1440, 390]) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`Deleted issues at ${width} px, ${colorScheme}: the section, restore and Undo, Show more, the deleted page, a Member, archived`, async ({
      page,
      browser,
    }) => {
      const narrow = width < 640;
      await page.setViewportSize({ width, height: narrow ? 844 : 900 });
      await page.emulateMedia({ colorScheme });
      await signIn(page, 'anna@example.com', 'Anna K.');
      const anna = api(page);
      const tag = `${STAMP}${narrow ? 'N' : 'W'}${colorScheme === 'light' ? 'L' : 'D'}`;
      const key = `E${tag}`;
      const depot = `F${tag}`;
      await anna.post('/projects', {
        key,
        name: 'Dispatch',
        template: 'software',
        visibility: 'organisation',
      });
      await anna.post('/projects', {
        key: depot,
        name: 'Depot floor',
        template: 'software',
        visibility: 'organisation',
      });
      const piotr = await piotrIn(browser);
      await anna.put(`/projects/${key}/members/${piotr.id}`, { role: 'Member' });
      const create = async (title: string, typeId?: string) =>
        (await anna.post(`/projects/${key}/issues`, { title, ...(typeId ? { typeId } : {}) }))
          .key as string;
      const project = (await anna.get(`/projects/${key}`)) as {
        types: { id: string; name: string }[];
        configVersion: number;
      };
      const bug = project.types.find((type) => type.name === 'Bug')?.id;
      // Deleted oldest first, so the list shows them newest first: DSP's scanner (a Bug, retired below), the epic, the route.
      const scanner = await create(SCANNER, bug);
      const offline = await create(OFFLINE);
      const route = await create(ROUTE);
      for (const each of [scanner, offline, route]) await anna.delete(`/issues/${each}`);

      // The nav's "Deleted issues", last, by keyboard; the rows newest first with names and times.
      await page.goto(`/projects/${key}/settings/changes`);
      const nav = page.getByRole('navigation', { name: 'Project settings' });
      await expect(nav.getByRole('link').last()).toHaveText('Deleted issues');
      await nav.getByRole('link', { name: 'Deleted issues' }).focus();
      await page.keyboard.press('Enter');
      await expect(page.getByRole('heading', { level: 2, name: 'Deleted issues' })).toBeVisible();
      const rows = page.locator('app-deleted-section li.wl-row');
      await expect(rows.locator('a.wl-row-link')).toHaveText([
        new RegExp(`${route}`),
        new RegExp(`${offline}`),
        new RegExp(`${scanner}`),
      ]);
      await expect(rows.first()).toContainText('Anna K.');
      await expect(rows.first().locator('time')).toHaveText(/just now|minute/i);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        ),
      ).toBe(0);
      await checkAccessibility(page, 'Settings, Deleted issues');

      // Restore from a row by keyboard: the row leaves, the rows under it slide (transform only), focus on the next Restore, the toast with Undo.
      const restoreRoute = page.getByRole('button', { name: `Restore ${route}` });
      await restoreRoute.focus();
      // Every frame until the slide ends, in the page: each running animation of a live element, with the properties it changes. Four are no row and may turn, scale or fade in place, so only their transform and opacity are left out: the busy Restore's beacon and its spinner (wl-spin, once a slow answer makes the wait last), the toast entering in app-toasts, and the waves of the sidebar's Connect button (wl-send), which loop until the person connects an assistant. Any other property of theirs still counts.
      await page.evaluate(() => {
        const seen = new Set<string>();
        Object.assign(window, { seen, recording: true });
        const tick = () => {
          for (const animation of document.getAnimations()) {
            const effect = animation.effect as KeyframeEffect | null;
            if (effect?.pseudoElement?.startsWith('::view-transition')) continue;
            const target = effect?.target;
            const inPlace =
              target?.classList.contains('wl-beacon') ||
              ['wl-spin', 'wl-send'].includes((animation as CSSAnimation).animationName) ||
              !!target?.closest('app-toasts');
            const props = (effect?.getKeyframes() ?? []).flatMap((frame) =>
              Object.keys(frame).filter(
                (key) =>
                  !['offset', 'easing', 'composite', 'computedOffset'].includes(key) &&
                  !(inPlace && ['transform', 'opacity', 'rotate', 'scale'].includes(key)),
              ),
            );
            seen.add([...new Set(props)].join(','));
          }
          if ((window as unknown as { recording: boolean }).recording) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
      await page.keyboard.press('Enter');
      await expect(
        page.getByRole('status').filter({ hasText: `${route} restored.` }),
      ).toBeVisible();
      await expect(rows).toHaveCount(2);
      await expect(page.getByRole('button', { name: `Restore ${offline}` })).toBeFocused();
      // The slide over, no live element moved: only the transition's pictures slide and fade.
      await page.waitForFunction(
        () =>
          !document
            .getAnimations()
            .some((a) =>
              (a.effect as KeyframeEffect | null)?.pseudoElement?.startsWith('::view-transition'),
            ),
      );
      const seen = await page.evaluate(() => {
        Object.assign(window, { recording: false });
        return [...(window as unknown as { seen: Set<string> }).seen];
      });
      expect(seen.filter((props) => /transform|height|width|top|margin|inset/.test(props))).toEqual(
        [],
      );
      await checkAccessibility(page, 'the restore toast');
      // Undo: the row back at the top, then deleted by Anna just now.
      await page.getByRole('button', { name: 'Undo' }).click();
      await expect(page.getByRole('status').filter({ hasText: `${route} deleted.` })).toBeVisible();
      await expect(rows).toHaveCount(3);
      await expect(rows.first()).toContainText(route);
      await expect(rows.first()).not.toHaveAttribute('inert', '');
      // Restore again: it stays restored, its page opens live.
      await page.getByRole('button', { name: `Restore ${route}` }).click();
      await expect(
        page.getByRole('status').filter({ hasText: `${route} restored.` }),
      ).toBeVisible();
      await expect(rows).toHaveCount(2);

      // A row's link opens the deleted page: the banner, Restore, read-only; Restore lands on the live page with the h1 focused; Undo shows the deleted page again.
      await rows.filter({ hasText: offline }).locator('a.wl-row-link').click();
      const banner = page.locator('app-banner.deleted');
      await expect(banner).toContainText(`${offline} was deleted by Anna K.`);
      await expect(banner).toContainText('Only Admins see this page.');
      await expect(page.locator('app-links-section')).toHaveCount(0);
      await expect(page.locator('app-activity-section')).toHaveCount(0);
      await checkAccessibility(page, 'the deleted issue’s page');
      await banner.getByRole('button', { name: 'Restore' }).click();
      await expect(
        page.getByRole('status').filter({ hasText: `${offline} restored.` }),
      ).toBeVisible();
      await expect(page.getByRole('heading', { level: 1, name: OFFLINE })).toBeFocused();
      await expect(page.locator('app-links-section')).toHaveCount(1);
      await page.getByRole('button', { name: 'Undo' }).click();
      await expect(
        page.getByRole('status').filter({ hasText: `${offline} deleted.` }),
      ).toBeVisible();
      await expect(banner).toBeVisible();

      // "Cannot be restored": the scanner's type retired after its delete.
      const fresh = (await anna.get(`/projects/${key}`)) as {
        configVersion: number;
        types: { id: string; name: string }[];
      };
      const task = fresh.types.find((type) => type.name === 'Task')?.id;
      await anna.post(`/projects/${key}/types/${bug}/retire`, {
        version: fresh.configVersion,
        moveTo: task,
      });
      await page.goto(`/projects/${key}/settings/deleted`);
      await expect(rows.filter({ hasText: scanner })).toContainText('Cannot be restored');
      await page.goto(`/issues/${scanner}`);
      await expect(banner).toContainText(
        'It cannot be restored: its status or type was retired after it was deleted.',
      );
      await expect(banner.getByRole('button')).toHaveCount(0);

      // Show more over 55 deleted issues; a later page that fails is a toast, Show more kept; a retry loads.
      for (let i = 0; i < 52; i++)
        await anna.delete(`/issues/${await create(`Stop list keeps a cancelled stop ${i + 1}`)}`);
      await page.goto(`/projects/${key}/settings/deleted`);
      await expect(rows).toHaveCount(50);
      let failOnce = true;
      await page.route(`**/api/v1/projects/${key}/deleted-issues?cursor=*`, async (request) => {
        if (!failOnce) return request.continue();
        failOnce = false;
        return request.fulfill({
          status: 500,
          json: { statusCode: 500, code: 'internal', message: 'boom' },
        });
      });
      const more = page.getByRole('button', { name: 'Show more' });
      await more.click();
      await expect(
        page
          .getByRole('alert')
          .filter({ hasText: 'More deleted issues could not be loaded. Try again.' }),
      ).toBeVisible();
      await expect(more).toBeVisible();
      await more.focus();
      await page.keyboard.press('Enter');
      await expect(rows).toHaveCount(54);
      await expect(more).toHaveCount(0);
      await expect(rows.nth(50).locator('a.wl-row-link')).toBeFocused();

      // An Admin who stops being one while the section is open, then Restore: the one line, no nav entry, focus on the heading. Anna owns the organisation and stays an Admin of every project, so Piotr, made an Admin and then a Member again, is the one.
      await anna.put(`/projects/${key}/members/${piotr.id}`, { role: 'Admin' });
      await piotr.page.goto(`/projects/${key}/settings/deleted`);
      await expect(piotr.page.locator('app-deleted-section li.wl-row').first()).toBeVisible();
      await anna.put(`/projects/${key}/members/${piotr.id}`, { role: 'Member' });
      await piotr.page.locator('app-deleted-section li.wl-row button').first().click();
      await expect(
        piotr.page.getByText('Deleted issues are shown to the project’s Admins.'),
      ).toBeVisible();
      await expect(
        piotr.page
          .getByRole('navigation', { name: 'Project settings' })
          .getByRole('link', { name: 'Deleted issues' }),
      ).toHaveCount(0);
      await expect(
        piotr.page.getByRole('heading', { level: 2, name: 'Deleted issues' }),
      ).toBeFocused();

      // As Piotr (Member): no entry, no request for the list; a deleted key's page is a never-used key's.
      const asked: string[] = [];
      piotr.page.on('request', (request) => asked.push(new URL(request.url()).pathname));
      await piotr.page.goto(`/projects/${key}/settings/deleted`);
      await expect(
        piotr.page.getByText('Deleted issues are shown to the project’s Admins.'),
      ).toBeVisible();
      expect(asked.filter((path) => path.includes('deleted-issues'))).toEqual([]);
      const pageOf = async (issue: string) => {
        // The page before may still be reading (the sidebar's deferred reads of the project): let it finish, so only this page's reads are counted.
        await piotr.page.waitForLoadState('networkidle');
        asked.length = 0;
        await piotr.page.goto(`/issues/${issue}`);
        await expect(
          piotr.page.getByRole('heading', { level: 1, name: 'Issue not found' }),
        ).toBeVisible();
        // Every read the page makes, the sidebar's deferred reads of the project included, has landed: the two pages are compared whole, not by when their reads happened to land.
        await piotr.page.waitForLoadState('networkidle');
        return {
          text: await piotr.page.locator('app-issue-page').innerText(),
          // Compared as a set: the reads are not one chain (`/projects/KEY/views` is sent by the sidebar's deferred project nav once its chunk has loaded), and under load `/projects/KEY` and `/projects/KEY/views` were seen starting in either order (both 1440 tests of one run with seven browsers at once, 2026-12-02).
          requests: asked
            .filter((path) => path.startsWith('/api/v1/'))
            .map((path) => path.replace(issue, 'KEY'))
            .sort(),
        };
      };
      expect(await pageOf(offline)).toEqual(await pageOf(`${key}-9999`));

      // The empty state on Depot floor: nothing deleted there.
      await page.goto(`/projects/${depot}/settings/deleted`);
      await expect(page.locator('app-empty-state')).toContainText(
        'Nothing has been deleted in Depot floor.',
      );
      await checkAccessibility(page, 'the empty state');

      // An archived project: the section and the deleted page with no Restore.
      const last = (await anna.get(`/projects/${key}`)) as { configVersion: number };
      await anna.post(`/projects/${key}/archive`, { version: last.configVersion });
      await page.goto(`/projects/${key}/settings/deleted`);
      await expect(rows.first()).toBeVisible();
      await expect(page.locator('app-deleted-section li.wl-row button')).toHaveCount(0);
      await page.goto(`/issues/${offline}`);
      await expect(page.locator('app-banner.archived')).toBeVisible();
      await expect(banner.getByRole('button')).toHaveCount(0);
      const depotNow = (await anna.get(`/projects/${depot}`)) as { configVersion: number };
      await anna.post(`/projects/${depot}/archive`, { version: depotNow.configVersion });
      await piotr.page.context().close();
    });
  }
}

test('Deleted issues under reduced motion: a restore and its Undo run no animation longer than 1 ms', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, 'anna@example.com', 'Anna K.');
  const anna = api(page);
  const key = `E${STAMP}R`;
  await anna.post('/projects', {
    key,
    name: 'Dispatch',
    template: 'software',
    visibility: 'organisation',
  });
  const issue = (await anna.post(`/projects/${key}/issues`, { title: ROUTE })).key as string;
  await anna.delete(`/issues/${issue}`);
  await page.goto(`/projects/${key}/settings/deleted`);
  await page.getByRole('button', { name: `Restore ${issue}` }).click();
  expect(await moving(page)).toEqual([]);
  await expect(page.locator('app-empty-state')).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  expect(await moving(page)).toEqual([]);
  await expect(page.locator('app-deleted-section li.wl-row')).toHaveCount(1);
  const last = (await anna.get(`/projects/${key}`)) as { configVersion: number };
  await anna.post(`/projects/${key}/archive`, { version: last.configVersion });
});
