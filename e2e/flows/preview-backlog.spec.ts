import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import { moving } from '../motion.js';
import { stampNow } from '../stamp.js';
import { heldAtMost } from '../issues.js';

// Issue preview plan, task 4a.3: the pane on the backlog. A plain click on a row (the backlog grouped by epic, One list, a sprint's) opens the docked pane over the sprints, J and K walk the list the issue is in across its epic groups, and any pick-up (a row's real drag, a fast drop, an epic group's head, Alt+Arrow) closes the pane at once, the drop keeping its toast and Undo; Escape and Back close it; below 900 px a tap goes to the page. Its own project (keys new on every run), so a run on the same database never meets another's. Invented data only.
const run = stampNow().toString(36).toUpperCase().slice(-6);
const DSP = `PB${run}`;
const ANNA = { email: 'anna@example.com', name: 'Anna K.' };
const DRIVER = `Driver app works offline in tunnels and car parks, run ${run}`;
const HANDOVER = `Depot handover on the tablet, run ${run}`;
const k: Record<string, string> = {};

const origin = (page: Page) => ({ origin: new URL(page.url()).origin });

async function signIn(page: Page, who: { email: string; name: string }): Promise<void> {
  await page.goto('/sign-in');
  await page.getByLabel('Email', { exact: true }).fill(who.email);
  await page.getByLabel('Name', { exact: true }).fill(who.name);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
}

/** Anna K.'s own page, signed in, at a width; touch at 390. */
async function as(
  browser: Browser,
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
  await signIn(page, ANNA);
  return { context, page };
}

const row = (page: Page, key: string) => page.locator(`a[data-peek="${key}"]`);
const pane = (page: Page) => page.getByRole('region', { name: /^Preview of / });
const paneTitle = (page: Page) => pane(page).locator('h2.title');
const said = (page: Page) =>
  page.evaluate(() => document.getElementById('wl-announcer')?.textContent ?? '');
const peekOf = (page: Page) => new URL(page.url()).searchParams.get('peek');
const toast = (page: Page) => page.getByRole('status').filter({ hasText: /^Moved / });
const moved = (page: Page, what: 'order' | 'undo') =>
  page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      response.url().endsWith(`/api/v1/projects/${DSP}/${what}`),
  );

/** The backlog in a view (the switch beside New issue), its first row drawn. */
async function openBacklog(page: Page, view: 'Grouped by epic' | 'One list'): Promise<void> {
  await page.goto(`/projects/${DSP}/backlog`);
  await expect(page.getByRole('heading', { level: 1, name: 'Backlog' })).toBeVisible();
  const toggle = page.getByRole('group', { name: 'Backlog view' }).getByRole('button', {
    name: view,
  });
  if ((await toggle.getAttribute('aria-pressed')) !== 'true') await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  // The view's own lists drawn (a switch reads them again), so a row focused next is not replaced under the key.
  if (view === 'One list') await expect(page.locator('app-backlog-group')).toHaveCount(0);
  else await expect(page.locator('app-backlog-group').first()).toBeVisible();
  await expect(row(page, k['n1']!)).toBeVisible();
}

/** Opens the pane on `key` by Space on its row (so a press made at once is not a double click) and waits for its issue. */
async function peek(page: Page, key: string): Promise<void> {
  await row(page, key).focus();
  await page.keyboard.press(' ');
  await expect(page).toHaveURL(new RegExp(`[?&]peek=${key}$`));
  await expect(pane(page).locator('app-details-rail')).toBeVisible();
}

/** The pane's box against the sheet (`main`), and the backlog pane's width under it. */
const docking = (page: Page) =>
  page.evaluate(() => {
    const box = document.querySelector('.wl-issue-preview section')!.getBoundingClientRect();
    const sheet = document.querySelector('main')!.getBoundingClientRect();
    const sprints = document
      .querySelector('section[aria-labelledby="wl-sprints-pane"]')!
      .getBoundingClientRect();
    return {
      width: Math.round(box.width),
      right: Math.round(sheet.right - box.right),
      // Under the view's header, its filter line and its Showing line, none of whose controls it covers.
      top: Math.round(
        box.top -
          Math.max(
            0,
            sheet.top,
            ...[...document.querySelectorAll('app-page-header, app-backlog-filters')]
              .filter((each) => !each.closest('[data-key-holder]'))
              .map((each) => each.getBoundingClientRect().bottom),
          ),
      ),
      covered: [
        ...document.querySelectorAll(
          'app-page-header :is(a, button, input), app-page-header ~ :is(.summary, app-backlog-filters) :is(a, button)',
        ),
      ].filter((each) => {
        // The view's own, never the frame's (whose issue draws the same parts).
        if (each.closest('[data-key-holder]')) return false;
        const at = each.getBoundingClientRect();
        return at.width > 0 && at.right > box.left && at.bottom > box.top;
      }).length,
      bottom: Math.round(Math.min(innerHeight, sheet.bottom) - box.bottom),
      overSprints: box.left < sprints.right && box.right > sprints.left,
      sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });
const backlogWidth = (page: Page) =>
  page.evaluate(() =>
    Math.round(
      document.querySelector('section[aria-labelledby="wl-backlog-pane"]')!.getBoundingClientRect()
        .width,
    ),
  );
/** Finite animations still running in the pane (its opening, the body's fade-in), the logo's endless beacon left out. */
const paneSettling = (page: Page) =>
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
  );
/** The pane is out of sight (closed, or closing). */
const paneGone = (page: Page) =>
  page.evaluate(() => {
    const section = document.querySelector('.wl-issue-preview section');
    return !section || section.classList.contains('out');
  });

test.describe('the pane on the backlog', () => {
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(180_000);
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
    await create('driver', DRIVER, epicType);
    await create('handover', HANDOVER, epicType);
    await create('a1', 'Offline queue for proof-of-delivery photos');
    await create('a2', 'Keep the map tiles for the whole route');
    await create('b1', 'Show who handed over on the stop');
    await create('n1', 'Night shift sees yesterday’s pick list');
    await create('n2', 'Screen reader skips the stop count');
    await create('n3', 'Nightly sync log is too noisy');
    await create('s1', 'Retry queue stalls after 200 photos');
    await create('s2', 'Driver app drops the route after a phone call');
    await post(`/projects/${DSP}/order`, { keys: [k['a1'], k['a2']], parent: k['driver'] });
    await post(`/projects/${DSP}/order`, { keys: [k['b1']], parent: k['handover'] });
    // A sprint a week ahead: planned, so its rows show in the backlog's sprint pane.
    const { today } = (await (
      await page.request.get(`/api/v1/projects/${DSP}/sprints`)
    ).json()) as { today: string };
    const ahead = new Date(`${today}T00:00:00Z`);
    ahead.setUTCDate(ahead.getUTCDate() + 7);
    await post(`/projects/${DSP}/sprints`, { startDate: ahead.toISOString().slice(0, 10) });
    await post(`/projects/${DSP}/order`, { keys: [k['s1'], k['s2']], sprint: 1 });
    await context.close();
  });

  test('a click on a row opens the pane over the sprints; J and K walk the list across its epic groups and say its edges; a sprint’s row opens it too', async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const { context, page } = await as(browser);
    await openBacklog(page, 'Grouped by epic');
    const wide = await backlogWidth(page);
    await row(page, k['a1']!).click();
    await expect(page).toHaveURL(new RegExp(`[?&]peek=${k['a1']}$`));
    await expect(paneTitle(page)).toHaveText('Offline queue for proof-of-delivery photos');
    await expect(row(page, k['a1']!)).toHaveAttribute('aria-current', 'true');
    await expect(row(page, k['a1']!)).toBeFocused();
    await expect
      .poll(() => docking(page))
      .toEqual({
        width: 420,
        right: 0,
        top: 0,
        covered: 0,
        bottom: 0,
        overSprints: true,
        sideways: 0,
      });
    expect(await backlogWidth(page)).toBe(wide);
    // J walks the rows as drawn across the groups: the driver app's two, then the handover's one.
    await page.keyboard.press('j');
    await expect(page).toHaveURL(new RegExp(`peek=${k['a2']}$`));
    await expect(row(page, k['a2']!)).toBeFocused();
    await page.keyboard.press('j');
    await expect(page).toHaveURL(new RegExp(`peek=${k['b1']}$`));
    await page.keyboard.press('k');
    await expect(page).toHaveURL(new RegExp(`peek=${k['a2']}$`));
    // A size picked in the pane (flow fixes 2026-12-18): focus on the pane, and J walks on at once.
    await expect(pane(page).locator('app-details-rail')).toBeVisible();
    await pane(page)
      .getByRole('complementary', { name: 'Details' })
      .getByRole('button', { name: /^Size: / })
      .click();
    const sized = page.waitForResponse(
      (response) =>
        response.request().method() === 'PATCH' && response.url().includes(`/issues/${k['a2']}`),
    );
    await page.getByRole('option', { name: /^Small$/ }).click();
    expect((await sized).ok()).toBe(true);
    await expect(pane(page)).toBeFocused();
    await page.keyboard.press('j');
    await expect(page).toHaveURL(new RegExp(`peek=${k['b1']}$`));
    await page.keyboard.press('k');
    await expect(page).toHaveURL(new RegExp(`peek=${k['a2']}$`));
    // The backlog's last row says its edge.
    const order = await page
      .locator('section[aria-labelledby="wl-backlog-pane"] a[data-peek]')
      .evaluateAll((links) => links.map((link) => (link as HTMLElement).dataset['peek']!));
    const last = order.at(-1)!;
    await row(page, last).click();
    await expect(page).toHaveURL(new RegExp(`peek=${last}$`));
    // The walk's own sentence is said once the issue is drawn; the edge's after it.
    await expect.poll(() => said(page)).toMatch(new RegExp(`^Preview of ${last}, `));
    await page.keyboard.press('j');
    await expect.poll(() => said(page)).toBe(`${last} is the last issue in the backlog.`);
    // Escape on the row closes it, focus staying there.
    await page.keyboard.press('Escape');
    await expect(page).toHaveURL(new RegExp(`/projects/${DSP}/backlog$`));
    await expect(row(page, last)).toBeFocused();
    // A sprint's row (under the pane while it is open) opens it too, and its list is the sprint's.
    await row(page, k['s1']!).click();
    await expect(page).toHaveURL(new RegExp(`peek=${k['s1']}$`));
    await expect(paneTitle(page)).toHaveText('Retry queue stalls after 200 photos');
    await expect.poll(() => said(page)).toMatch(new RegExp(`^Preview of ${k['s1']}, `));
    await page.keyboard.press('k');
    await expect.poll(() => said(page)).toBe(`${k['s1']} is the first issue in Sprint 1.`);
    await page.keyboard.press('Escape');
    await expect(page).toHaveURL(new RegExp(`/projects/${DSP}/backlog$`));
    await expect(row(page, k['s1']!)).toBeFocused();
    // One list opens it the same way; Back closes it.
    await openBacklog(page, 'One list');
    await row(page, k['n2']!).click();
    await expect(page).toHaveURL(new RegExp(`peek=${k['n2']}$`));
    await expect(paneTitle(page)).toHaveText('Screen reader skips the stop count');
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`/projects/${DSP}/backlog$`));
    await expect.poll(() => paneGone(page)).toBe(true);
    await context.close();
  });

  test('a real drag from a row closes the pane at once and drops into Sprint 1 with its toast and Undo; a fast drop keeps its toast too', async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const { context, page } = await as(browser);
    await openBacklog(page, 'One list');
    const drag = async (key: string, fast: boolean) => {
      const from = (await page.locator(`li[data-key="${key}"]`).boundingBox())!;
      const target = (await page.locator(`li[data-key="${k['s2']}"]`).boundingBox())!;
      const x = from.x + from.width / 2;
      const y = from.y + from.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x, y + 8, { steps: 2 });
      if (!fast) {
        // The pane is gone at the drag's first moved frame, and its step leaves the address.
        await expect(page.locator('li.wl-ghost')).toHaveCount(1);
        expect(await paneGone(page)).toBe(true);
        await expect.poll(() => peekOf(page)).toBeNull();
      }
      const answer = moved(page, 'order');
      await page.mouse.move(target.x + 80, target.y + target.height - 4, {
        steps: fast ? 2 : 20,
      });
      await page.mouse.up();
      expect((await answer).ok()).toBe(true);
    };

    await peek(page, k['n1']!);
    await drag(k['n1']!, false);
    await expect(toast(page)).toContainText(new RegExp(`^Moved ${k['n1']} to Sprint 1`));
    await expect(page.locator('app-sprint-card li[data-key="' + k['n1'] + '"]')).toBeVisible();
    const undone = moved(page, 'undo');
    await page.getByRole('button', { name: 'Undo' }).click();
    expect((await undone).ok()).toBe(true);
    await expect(
      page.locator('section[aria-labelledby="wl-backlog-pane"] li[data-key="' + k['n1'] + '"]'),
    ).toBeVisible();

    // A fast drop, released at once after the pick-up: the close's navigation never takes its toast.
    await peek(page, k['n3']!);
    await drag(k['n3']!, true);
    await expect(toast(page)).toContainText(new RegExp(`^Moved ${k['n3']} to Sprint 1`));
    await expect(page.getByRole('button', { name: 'Undo' })).toBeVisible();
    expect(peekOf(page)).toBeNull();
    const back = moved(page, 'undo');
    await page.getByRole('button', { name: 'Undo' }).click();
    expect((await back).ok()).toBe(true);
    await context.close();
  });

  test('an epic group’s head picked up, and Alt+Arrow on a row, close the pane first', async ({
    browser,
  }) => {
    const { context, page } = await as(browser);
    await openBacklog(page, 'Grouped by epic');
    await peek(page, k['a1']!);
    const grip = (await page
      .locator('app-backlog-group')
      .filter({ has: page.getByRole('button', { name: new RegExp(`^${HANDOVER}`) }) })
      .locator('button.fold')
      .boundingBox())!;
    await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
    await page.mouse.down();
    await page.mouse.move(grip.x + 30, grip.y + 30, { steps: 6 });
    await expect(page.locator('.wl-epic-ghost')).toHaveCount(1);
    expect(await paneGone(page)).toBe(true);
    await expect.poll(() => peekOf(page)).toBeNull();
    // Escape puts the group back and moves nothing.
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await expect(page.locator('.wl-epic-ghost')).toHaveCount(0);

    await openBacklog(page, 'One list');
    await peek(page, k['n2']!);
    await row(page, k['n2']!).focus();
    const answer = moved(page, 'order');
    await page.keyboard.press('Alt+ArrowUp');
    expect((await answer).ok()).toBe(true);
    expect(peekOf(page)).toBeNull();
    await expect(row(page, k['n2']!)).toBeFocused();
    // Put back where it was.
    const back = moved(page, 'order');
    await page.keyboard.press('Alt+ArrowDown');
    expect((await back).ok()).toBe(true);
    await context.close();
  });

  for (const width of [1440, 1000] as const)
    for (const colorScheme of ['light', 'dark'] as const)
      test(`the pane at ${width}, ${colorScheme}: docked over the sprints, axe open and loading`, async ({
        browser,
      }) => {
        const { context, page } = await as(browser, width, { colorScheme });
        await openBacklog(page, 'Grouped by epic');
        let release = () => undefined as void;
        const held = new Promise<void>((done) => (release = done));
        await page.route(`**/api/v1/issues/${k['b1']}`, async (route) => {
          await heldAtMost(held);
          await route.continue();
        });
        await row(page, k['b1']!).click();
        await expect(pane(page)).toBeVisible();
        await checkAccessibility(page, `the backlog's pane loading at ${width}, ${colorScheme}`);
        release();
        await expect(pane(page).locator('app-details-rail')).toBeVisible();
        await expect
          .poll(() => docking(page))
          .toEqual({
            width: 420,
            right: 0,
            top: 0,
            covered: 0,
            bottom: 0,
            overSprints: true,
            sideways: 0,
          });
        await expect.poll(() => paneSettling(page)).toBe(0);
        await checkAccessibility(page, `the backlog's pane open at ${width}, ${colorScheme}`);
        await context.close();
      });

  test('reduced motion: nothing moves on opening, a walk or closing', async ({ browser }) => {
    const { context, page } = await as(browser, 1440, { reducedMotion: 'reduce' });
    await openBacklog(page, 'One list');
    await row(page, k['n1']!).click();
    await expect(paneTitle(page)).toBeVisible();
    expect(await moving(page)).toEqual([]);
    await page.keyboard.press('j');
    await expect(page).toHaveURL(new RegExp(`peek=${k['n2']}$`));
    expect(await moving(page)).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(page).toHaveURL(new RegExp(`/projects/${DSP}/backlog$`));
    expect(await moving(page)).toEqual([]);
    await context.close();
  });

  test('at 390 with touch a tap on a row goes to the issue’s page', async ({ browser }) => {
    const { context, page } = await as(browser, 390);
    await page.goto(`/projects/${DSP}/backlog`);
    await expect(row(page, k['n1']!)).toBeVisible();
    await row(page, k['n1']!).tap();
    await expect(page).toHaveURL(new RegExp(`/issues/${k['n1']}$`));
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Night shift sees yesterday’s pick list',
    );
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    ).toBe(0);
    await context.close();
  });
});
