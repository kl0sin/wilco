import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import { moving } from '../motion.js';
import { stampNow } from '../stamp.js';
import { heldAtMost } from '../issues.js';

// Issue preview plan, task 4a.3: the reading places. On an issue's page a plain click on Linked issues, an epic's issues or a key in Activity goes to that issue's page as before; Space and Alt-click open the docked pane over the page. E acts in the holder that has focus; a link removed in the pane shows on the page under it after its quiet read; a link to the page's own issue followed in the pane goes to the page. On an idea's page (the demo seed's, as Jan S.) Space on a Delivered by row opens the pane and A in it opens nothing on the page under it. Its own project for the issues (keys new on every run), so a run on the same database never meets another's; what it changes on the seeded idea it changes nothing of. Invented data only.
const root = fileURLToPath(new URL('../..', import.meta.url));
const run = stampNow().toString(36).toUpperCase().slice(-6);
const DSP = `PR${run}`;
const ANNA = { email: 'anna@example.com', name: 'Anna K.' };
const JAN = { email: 'jan@example.com', name: 'Jan S.' };
const SHIFT = 'Drivers can work a whole shift without signal';
const MAIN = 'Retry queue stalls after 200 photos';
const EPIC = `Driver app works offline in tunnels and car parks, run ${run}`;
const k: Record<string, string> = {};

const origin = (page: Page) => ({ origin: new URL(page.url()).origin });

async function signIn(page: Page, who: { email: string; name: string }): Promise<void> {
  await page.goto('/sign-in');
  await page.getByLabel('Email', { exact: true }).fill(who.email);
  await page.getByLabel('Name', { exact: true }).fill(who.name);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
}

async function as(
  browser: Browser,
  who = ANNA,
  width = 1440,
  extra: { reducedMotion?: 'reduce'; colorScheme?: 'light' | 'dark' } = {},
): Promise<{ context: BrowserContext; page: Page }> {
  const touch = width < 640;
  const context = await browser.newContext({
    viewport: { width, height: touch ? 844 : 900 },
    ...(touch ? { hasTouch: true, isMobile: true } : {}),
    ...extra,
  });
  const page = await context.newPage();
  await signIn(page, who);
  return { context, page };
}

const pane = (page: Page) => page.getByRole('region', { name: /^Preview of / });
const paneTitle = (page: Page) => pane(page).locator('h2.title');
/** A marked link on the page itself, outside the pane. */
const onPage = (page: Page, key: string, within = 'app-links-section') =>
  page.locator(`app-issue-work:not([data-key-holder]) ${within} a[data-peek="${key}"]`).first();
const said = (page: Page) =>
  page.evaluate(() => document.getElementById('wl-announcer')?.textContent ?? '');
const peekOf = (page: Page) => new URL(page.url()).searchParams.get('peek');
const answered = (page: Page, method: string, path: string) =>
  page.waitForResponse(
    (response) => response.request().method() === method && response.url().includes(path),
  );
/** The page's linked issues, once the section has drawn them (it reads them after the issue, later on a busy machine). Every issue opened here has two. */
async function pageLinks(page: Page): Promise<string[]> {
  const links = page.locator(
    'app-issue-work:not([data-key-holder]) app-links-section a[data-peek]',
  );
  await expect(links).toHaveCount(2);
  return links.evaluateAll((each) => each.map((link) => (link as HTMLElement).dataset['peek']!));
}

async function openIssue(page: Page, key: string, title: string): Promise<void> {
  await page.goto(`/issues/${key}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
}

/** The pane's box against the sheet and the page's Details under it. */
const docking = (page: Page) =>
  page.evaluate(() => {
    const box = document.querySelector('.wl-issue-preview section')!.getBoundingClientRect();
    const sheet = document.querySelector('main')!.getBoundingClientRect();
    const details = document
      .querySelector('app-issue-work:not([data-key-holder]) app-details-rail')!
      .getBoundingClientRect();
    return {
      width: Math.round(box.width),
      right: Math.round(sheet.right - box.right),
      top: Math.round(box.top - Math.max(0, sheet.top)),
      bottom: Math.round(Math.min(innerHeight, sheet.bottom) - box.bottom),
      overDetails: box.left < details.right && box.right > details.left,
      sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });

test.describe('the pane over an issue page, from its reading places', () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeAll(async ({ browser }, testInfo) => {
    testInfo.setTimeout(300_000);
    // The seeded Ideas board, for IDEA-3's Delivered by (a second run skips what is there).
    execFileSync(process.execPath, ['scripts/demo-seed.mjs'], {
      cwd: root,
      env: { ...process.env, WILCO_URL: String(testInfo.project.use.baseURL) },
      stdio: 'pipe',
    });
    const { context, page } = await as(browser);
    const post = async (path: string, data: object) => {
      const response = await page.request.post(`/api/v1${path}`, { data, headers: origin(page) });
      expect(response.ok(), path).toBe(true);
      return (await response.json()) as { key: string };
    };
    await post('/projects', {
      key: DSP,
      name: `Dispatch ${run}`,
      template: 'software',
      visibility: 'organisation',
    });
    const project = (await (await page.request.get(`/api/v1/projects/${DSP}`)).json()) as {
      types: { id: string; level: string }[];
    };
    const epicType = project.types.find((type) => type.level === 'epic')!.id;
    const create = async (name: string, title: string, typeId?: string) =>
      (k[name] = (
        await post(`/projects/${DSP}/issues`, { title, ...(typeId ? { typeId } : {}) })
      ).key);
    await create('epic', EPIC, epicType);
    await create('main', MAIN);
    await create('l1', 'Keep the map tiles for the whole route');
    await create('l2', 'Night shift sees yesterday’s pick list');
    await create('c1', 'Offline queue for proof-of-delivery photos');
    await create('c2', 'Show who handed over on the stop');
    await post(`/projects/${DSP}/order`, { keys: [k['c1'], k['c2']], parent: k['epic'] });
    await post(`/issues/${k['main']}/links`, { as: 'blocks', other: k['l1'] });
    await post(`/issues/${k['main']}/links`, { as: 'relates', other: k['l2'] });
    await context.close();
  });

  test('a plain click stays a link; Alt-click and Space open the pane over Details; J and K walk Linked issues; E answers in the holder with focus', async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const { context, page } = await as(browser);
    await openIssue(page, k['main']!, MAIN);
    const drawn = await pageLinks(page);
    expect(drawn.sort()).toEqual([k['l1'], k['l2']].sort());
    const [first, second] = await pageLinks(page);

    // A plain click goes to the page, as today; Back returns.
    await onPage(page, first!).click();
    await expect(page).toHaveURL(new RegExp(`/issues/${first}$`));
    await page.goBack();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(MAIN);

    // Alt-click opens the pane over the page's right side, Details under it.
    await onPage(page, first!).click({ modifiers: ['Alt'] });
    await expect(page).toHaveURL(new RegExp(`/issues/${k['main']}\\?peek=${first}$`));
    await expect(pane(page).locator('app-details-rail')).toBeVisible();
    await expect
      .poll(() => docking(page))
      .toEqual({ width: 420, right: 0, top: 0, bottom: 0, overDetails: true, sideways: 0 });
    await expect(pane(page).locator('app-preview-head .walk')).toBeVisible();

    // J walks to the next row of Linked issues, and the last says its edge.
    await onPage(page, first!).focus();
    await page.keyboard.press('j');
    await expect(page).toHaveURL(new RegExp(`peek=${second}$`));
    // The walk's own sentence is said once the issue is drawn; the edge's after it.
    await expect.poll(() => said(page)).toMatch(new RegExp(`^Preview of ${second}, `));
    await page.keyboard.press('j');
    await expect.poll(() => said(page)).toBe(`${second} is the last issue here.`);
    // Space on the open row closes the pane; Space again opens it.
    await onPage(page, second!).focus();
    await page.keyboard.press(' ');
    await expect.poll(() => peekOf(page)).toBeNull();
    // The page has taken the close in too (the pane out of sight) before Space opens it again.
    await expect(page.locator('.wl-issue-preview section.pane')).toHaveClass(/\bout\b/);
    await page.keyboard.press(' ');
    await expect(page).toHaveURL(new RegExp(`peek=${second}$`));
    await expect(pane(page).locator('app-details-rail')).toBeVisible();

    // E with focus on the page opens the page's description, never the pane's.
    await onPage(page, second!).focus();
    await page.keyboard.press('e');
    const pageEditor = page
      .locator('app-issue-work:not([data-key-holder])')
      .getByRole('textbox', { name: 'Description', exact: true });
    await expect(pageEditor).toBeFocused();
    await expect(pane(page).getByRole('textbox', { name: 'Description', exact: true })).toHaveCount(
      0,
    );
    await page.getByRole('button', { name: 'Cancel', exact: true }).first().click();
    await expect(pageEditor).toHaveCount(0);
    // With focus in the pane, the pane's.
    await pane(page).focus();
    await page.keyboard.press('e');
    await expect(
      pane(page).getByRole('textbox', { name: 'Description', exact: true }),
    ).toBeFocused();
    await expect(pageEditor).toHaveCount(0);
    await pane(page).getByRole('button', { name: 'Cancel', exact: true }).click();
    await page.keyboard.press('Escape');
    await expect.poll(() => peekOf(page)).toBeNull();
    await context.close();
  });

  test('a link removed in the pane leaves the page under it after its quiet read; Undo puts it back; a link to the page’s own issue goes to the page', async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const { context, page } = await as(browser);
    await openIssue(page, k['main']!, MAIN);
    await onPage(page, k['l1']!).focus();
    await page.keyboard.press(' ');
    await expect(paneTitle(page)).toHaveText('Keep the map tiles for the whole route');
    const remove = pane(page).getByRole('button', { name: `Remove the link to ${k['main']}` });
    await expect(remove).toBeVisible();
    const reread = answered(page, 'GET', `/issues/${k['main']}/links`);
    const gone = answered(page, 'DELETE', `/issues/${k['l1']}/links/`);
    await remove.click();
    expect((await gone).ok()).toBe(true);
    expect((await reread).ok()).toBe(true);
    await expect(onPage(page, k['l1']!)).toHaveCount(0);
    // The page shows nothing loading meanwhile: its h1 stood throughout.
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(MAIN);
    const back = answered(page, 'POST', `/issues/${k['l1']}/links`);
    const again = answered(page, 'GET', `/issues/${k['main']}/links`);
    await page.getByRole('button', { name: 'Undo' }).click();
    expect((await back).ok()).toBe(true);
    expect((await again).ok()).toBe(true);
    await expect(onPage(page, k['l1']!)).toBeVisible();

    // Escape on a link inside the pane closes it once: exactly peek leaves the address, the page stays.
    await pane(page).locator(`app-links-section a[href="/issues/${k['main']}"]`).focus();
    await page.keyboard.press('Escape');
    await expect(page.locator('.wl-issue-preview section.pane')).toHaveClass(/\bout\b/);
    await expect(page).toHaveURL(new RegExp(`/issues/${k['main']}$`));
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(MAIN);
    await onPage(page, k['l1']!).focus();
    await page.keyboard.press(' ');
    await expect(paneTitle(page)).toHaveText('Keep the map tiles for the whole route');

    // The pane's own row to the page's issue: a plain click goes to that page, the pane gone.
    await pane(page).locator(`app-links-section a[href="/issues/${k['main']}"]`).click();
    await expect(page).toHaveURL(new RegExp(`/issues/${k['main']}$`));
    await expect
      .poll(() =>
        page.evaluate(() => {
          const section = document.querySelector('.wl-issue-preview section');
          return !section || section.classList.contains('out');
        }),
      )
      .toBe(true);
    await context.close();
  });

  test('an epic’s issues and a key in Activity open the pane on Space and Alt-click; a key in Activity does not walk', async ({
    browser,
  }) => {
    const { context, page } = await as(browser);
    await openIssue(page, k['epic']!, EPIC);
    const child = onPage(page, k['c1']!, 'app-epic-section');
    await expect(child).toBeVisible();
    await child.focus();
    await page.keyboard.press(' ');
    await expect(paneTitle(page)).toHaveText('Offline queue for proof-of-delivery photos');
    await page.keyboard.press('j');
    await expect(page).toHaveURL(new RegExp(`peek=${k['c2']}$`));
    await page.keyboard.press('Escape');
    await expect.poll(() => peekOf(page)).toBeNull();

    await openIssue(page, k['main']!, MAIN);
    const key = onPage(page, k['l1']!, 'app-activity-section');
    await expect(key).toBeVisible();
    await key.click({ modifiers: ['Alt'] });
    await expect(paneTitle(page)).toHaveText('Keep the map tiles for the whole route');
    await expect(pane(page).locator('app-preview-head .walk')).toHaveCount(0);
    await context.close();
  });

  test('on IDEA-3’s page Space on a Delivered by row opens the pane, and A in it opens nothing on the page under it', async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const { context, page } = await as(browser, JAN);
    const board = (await (await page.request.get('/api/v1/ideas')).json()) as {
      items: { key: string; title: string }[];
    };
    const idea = board.items.find((item) => item.title === SHIFT)!;
    await openIssue(page, idea.key, SHIFT);
    const row = page
      .locator('app-issue-work:not([data-key-holder]) app-delivered-by a[data-peek]')
      .first();
    await expect(row).toBeVisible();
    const rowKey = (await row.getAttribute('data-peek'))!;
    await row.focus();
    await page.keyboard.press(' ');
    await expect(page).toHaveURL(new RegExp(`peek=${rowKey}$`));
    await expect(pane(page).locator('app-details-rail')).toBeVisible();
    const attach = page.getByRole('combobox', { name: 'Find an epic or issue to attach' });
    await pane(page).focus();
    await page.keyboard.press('a');
    await expect(attach).toHaveCount(0);
    // With focus back on the page, A opens the page's own Attach.
    await row.focus();
    await page.keyboard.press('a');
    await expect(attach).toBeFocused();
    await page.keyboard.press('Escape');
    await checkAccessibility(page, 'the pane over an idea’s page');
    await context.close();
  });

  for (const width of [1440, 1000] as const)
    for (const colorScheme of ['light', 'dark'] as const)
      test(`the pane over the page at ${width}, ${colorScheme}: docked, axe open and loading`, async ({
        browser,
      }) => {
        const { context, page } = await as(browser, ANNA, width, { colorScheme });
        await openIssue(page, k['main']!, MAIN);
        let release = () => undefined as void;
        const held = new Promise<void>((done) => (release = done));
        await page.route(`**/api/v1/issues/${k['l2']}`, async (route) => {
          await heldAtMost(held);
          await route.continue();
        });
        await onPage(page, k['l2']!).click({ modifiers: ['Alt'] });
        await expect(pane(page)).toBeVisible();
        await checkAccessibility(
          page,
          `the pane over the page loading at ${width}, ${colorScheme}`,
        );
        release();
        await expect(pane(page).locator('app-details-rail')).toBeVisible();
        await expect
          .poll(() => docking(page))
          .toMatchObject({ width: 420, right: 0, top: 0, bottom: 0, sideways: 0 });
        await expect
          .poll(() =>
            page.evaluate(
              () =>
                document
                  .querySelector('.wl-issue-preview')!
                  .getAnimations({ subtree: true })
                  .filter(
                    (animation) =>
                      animation.playState === 'running' &&
                      animation.effect?.getComputedTiming().iterations !== Infinity,
                  ).length,
            ),
          )
          .toBe(0);
        await checkAccessibility(page, `the pane over the page open at ${width}, ${colorScheme}`);
        await context.close();
      });

  test('reduced motion: nothing moves on opening, a walk or closing', async ({ browser }) => {
    const { context, page } = await as(browser, ANNA, 1440, { reducedMotion: 'reduce' });
    await openIssue(page, k['main']!, MAIN);
    const [first, second] = await pageLinks(page);
    await onPage(page, first!).click({ modifiers: ['Alt'] });
    await expect(paneTitle(page)).toBeVisible();
    expect(await moving(page)).toEqual([]);
    await onPage(page, first!).focus();
    await page.keyboard.press('j');
    await expect(page).toHaveURL(new RegExp(`peek=${second}$`));
    expect(await moving(page)).toEqual([]);
    await page.keyboard.press('Escape');
    await expect.poll(() => peekOf(page)).toBeNull();
    expect(await moving(page)).toEqual([]);
    await context.close();
  });

  test('at 390 with touch a tap on a Linked issues row goes to its page', async ({ browser }) => {
    const { context, page } = await as(browser, ANNA, 390);
    await openIssue(page, k['main']!, MAIN);
    await onPage(page, k['l1']!).tap();
    await expect(page).toHaveURL(new RegExp(`/issues/${k['l1']}$`));
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Keep the map tiles for the whole route',
    );
    await context.close();
  });
});
