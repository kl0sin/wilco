import { expect, test, type Page } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import {
  DISPATCH_WEB,
  postWebhook,
  pullRequestEvent,
  pushEvent,
  seedConnection,
  sha,
} from '../github.js';
import { stampNow } from '../stamp.js';

// The epic's branch (design 2026-12-18-wilco-epic-branch; plan, Task 7), against the real API: an epic whose branch names its key, its children merged into it, one on its way, one straight into main and one with no code; the epic's Code card's row opens the page /issues/:key/branch, its crumbs and Needs action, a child opens, Back twice is the epic again with focus on the row; a branch set by hand from the Code card's ⋯; axe light and dark, nothing sideways at 390. Each test makes its own project (a key new on every run, its branches and pull request numbers stamped too) and archives it at the end. Invented data: Dispatch's GitHub organisation dispatch-team, Anna K.

async function signIn(page: Page): Promise<void> {
  await page.goto('/sign-in');
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  await page.getByLabel('Email', { exact: true }).fill('anna@example.com');
  await page.getByLabel('Name', { exact: true }).fill('Anna K.');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
}

const origin = (page: Page) => ({ origin: new URL(page.url()).origin });

async function api(page: Page, method: 'get' | 'post' | 'put', path: string, data?: object) {
  const answer = await page.request[method](`/api/v1${path}`, { data, headers: origin(page) });
  expect(answer.ok(), `${method} ${path} answered ${answer.status()}`).toBe(true);
  return (await answer.json()) as Record<string, unknown>;
}

async function archive(page: Page, key: string): Promise<void> {
  const answer = await page.request.get(`/api/v1/projects/${key}`);
  if (!answer.ok()) return;
  const { configVersion } = (await answer.json()) as { configVersion: number };
  await page.request.post(`/api/v1/projects/${key}/archive`, {
    data: { version: configVersion },
    headers: origin(page),
  });
}

async function noSideScroll(page: Page, width: number): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    width,
  );
}

/** With WILCO_E2E_SHOTS set to a folder, a picture of the page there for the delivery's review; nothing otherwise. */
async function shot(page: Page, name: string, colorScheme: 'light' | 'dark'): Promise<void> {
  const folder = process.env['WILCO_E2E_SHOTS'];
  if (!folder) return;
  await page.emulateMedia({ colorScheme });
  await page.evaluate(() => document.fonts.ready);
  const { width } = page.viewportSize() ?? { width: 0 };
  await page.screenshot({ path: `${folder}/${name}-${width}-${colorScheme}.png`, fullPage: true });
}

/** Opens the epic with its code held from the first paint, then let go: the Code card comes with its row in the same frame (the epic's code carries it, review I3), the epic page asks for nothing else, and nothing moves after the card has come. Answers how far the card's arrival moved Activity from the room the page held while the code was read. */
async function openSteady(page: Page, epic: string): Promise<number> {
  const branchReads: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/epic-branch')) branchReads.push(request.url());
  });
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  await page.route(`**/api/v1/issues/${epic}/code`, async (route) => {
    await held;
    await route.continue();
  });
  await page.goto(`/issues/${epic}`);
  await expect(page.locator('.code-room')).toBeVisible();
  const activity = page.locator('app-activity-section');
  const waiting = (await activity.boundingBox())!.y;
  release();
  await page.waitForSelector('app-code-section .head');
  // The row is in the card's first frame.
  expect(await page.locator('app-code-section a.branch-row').count()).toBe(1);
  const arrived = (await activity.boundingBox())!.y;
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(500);
  expect((await activity.boundingBox())!.y).toBe(arrived);
  expect(branchReads).toEqual([]);
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  return arrived - waiting;
}

const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();

interface Seeded {
  key: string;
  epic: string;
  /** Merged into the epic's branch. */
  stops: string;
  /** On its way: waits for Tom R.'s review. */
  bar: string;
  /** Nothing names it. */
  retry: string;
  /** Merged straight into main. */
  banner: string;
  branch: string;
}

/** Dispatch using dispatch-web, an epic and its four children, Anna assigned to the one nothing names; `named` false keeps the epic's key out of every branch, so its branch must be set by hand. */
async function seed(page: Page, named = true): Promise<Seeded> {
  const stamp = stampNow();
  const key = `E${stamp.toString(36).toUpperCase().slice(-7)}`;
  await api(page, 'post', '/projects', { key, name: 'Dispatch', template: 'software' });
  const ids = await seedConnection(page.request, new URL(page.url()).origin);
  const code = (await api(page, 'get', `/projects/${key}/code`)) as { version: number };
  await api(page, 'put', `/projects/${key}/code/repositories`, {
    version: code.version,
    repositoryIds: [ids.get(DISPATCH_WEB.id)],
  });
  const project = (await api(page, 'get', `/projects/${key}`)) as {
    types: { id: string; level: string }[];
  };
  const me = (await api(page, 'get', '/me')) as { user: { id: string } };
  const create = async (title: string, extra: object = {}) =>
    (await api(page, 'post', `/projects/${key}/issues`, { title, ...extra })).key as string;
  const epic = await create('Driver app works offline in tunnels and car parks', {
    typeId: project.types.find((type) => type.level === 'epic')!.id,
  });
  const parentId = ((await api(page, 'get', `/issues/${epic}`)) as { id: string }).id;
  const stops = await create('Keep the day’s stop list on the phone', { parentId });
  const bar = await create('Show “Offline” in the app’s top bar', { parentId });
  const retry = await create('Retry rules for uploads that fail', {
    parentId,
    assigneeId: me.user.id,
  });
  const banner = await create('Offline banner unreadable in dark mode', { parentId });
  const tail = stamp.toString(36);
  const branch = named
    ? `feature/${epic.toLowerCase()}-driver-app-offline`
    : `release/${tail}/offline-sync`;
  // Pull request numbers of this run only: every run shares dispatch-web.
  const n = 100_000 + (stamp % 800_000) * 8;
  const hook = (event: string, payload: object) => postWebhook(page.request, event, payload);
  await hook(
    'push',
    pushEvent(
      DISPATCH_WEB,
      branch,
      [{ message: 'Start the offline work', at: ago(30) }],
      undefined,
      {
        created: true,
      },
    ),
  );
  await hook(
    'pull_request',
    pullRequestEvent(
      DISPATCH_WEB,
      {
        number: n + 1,
        title: `${stops} Keep the day’s stop list on the phone`,
        head: `feature/${stops.toLowerCase()}-stop-list`,
        base: branch,
        author: 'maja-w',
        openedAt: ago(26),
        merged: { at: ago(25), by: 'maja-w', sha: sha(`merge:${key}:1`) },
      },
      undefined,
      'closed',
    ),
  );
  await hook(
    'pull_request',
    pullRequestEvent(DISPATCH_WEB, {
      number: n + 2,
      title: `${bar} Show Offline in the top bar`,
      head: `feature/${bar.toLowerCase()}-offline-top-bar`,
      base: branch,
      reviewers: ['tom-r'],
      openedAt: ago(2),
    }),
  );
  await hook(
    'pull_request',
    pullRequestEvent(
      DISPATCH_WEB,
      {
        number: n + 3,
        title: `${banner} Banner readable in dark mode`,
        head: `fix/${banner.toLowerCase()}-banner-dark`,
        base: 'main',
        author: 'olek-b',
        openedAt: ago(30),
        merged: { at: ago(28), by: 'olek-b', sha: sha(`merge:${key}:3`) },
      },
      undefined,
      'closed',
    ),
  );
  return { key, epic, stops, bar, retry, banner, branch };
}

test('the epic leads to its branch and back', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  let key = '';
  try {
    await signIn(page);
    const s = await seed(page);
    key = s.key;
    await page.goto(`/issues/${s.epic}`);
    const row = page.getByRole('link', { name: /^The epic’s branch/ });
    await expect(row).toHaveText(
      new RegExp(`The epic’s branch\\s*${s.branch}\\s*Not into main yet`),
    );
    await expect(row).toHaveAttribute('href', `/issues/${s.epic}/branch`);
    // "Issues in this epic" stays a list of progress: no branch words in it.
    await expect(page.getByRole('heading', { name: 'Issues in this epic' })).toBeVisible();
    await row.click();
    await expect(page).toHaveURL(new RegExp(`/issues/${s.epic}/branch$`));
    await expect(page).toHaveTitle(`${s.epic} · The epic’s branch – wilco`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('The epic’s branch');
    // The app's move to another page: focus on its heading.
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
    await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toHaveText(
      new RegExp(`Dispatch\\s*Issues\\s*${s.epic}\\s*The epic’s branch`),
    );
    const needs = page.locator('section[aria-labelledby="eb-needs"] .row');
    await expect(needs.first()).toContainText(s.bar);
    await expect(needs.first()).toContainText(/Waits for (tom-r|Tom R\.)’s review/);
    await expect(needs.nth(1)).toContainText(`${s.retry}`);
    await expect(needs.nth(1)).toContainText('No code yet: nothing names it · Anna K.');
    const history = page.locator('section[aria-labelledby="eb-history"]');
    await expect(history.getByRole('heading', { level: 3 })).toHaveText([
      'In the branch, not in main yet',
      /^Straight into main with #\d+$/,
      'Branch started from main',
    ]);
    await expect(history.locator('.srow[data-kind="skip"]')).toContainText(
      'Skipped the epic’s branch',
    );
    await expect(history.locator('.srow[data-kind="in"]')).toContainText(s.stops);
    // A child opens its issue; Back twice is the epic again, its row focused.
    await page.getByRole('link', { name: 'Show “Offline” in the app’s top bar' }).click();
    await expect(page).toHaveURL(new RegExp(`/issues/${s.bar}$`));
    await page.goBack();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('The epic’s branch');
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`/issues/${s.epic}$`));
    await expect(page.getByRole('link', { name: /^The epic’s branch/ })).toBeFocused();
  } finally {
    if (key) await archive(page, key);
    await context.close();
  }
});

for (const [width, height] of [
  [1440, 900],
  [390, 844],
] as const)
  test(`a branch set by hand at ${width}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width, height } });
    const page = await context.newPage();
    let key = '';
    try {
      await signIn(page);
      const s = await seed(page, false);
      key = s.key;
      await page.goto(`/issues/${s.epic}`);
      const card = page.locator('app-code-section');
      await expect(card.getByText('No code yet.')).toBeVisible();
      await expect(page.getByRole('link', { name: /^The epic’s branch/ })).toHaveCount(0);
      const more = card.getByRole('button', { name: 'More for Code' });
      await more.click();
      await page.getByRole('menuitem', { name: 'Set the epic’s branch…' }).click();
      await expect(
        card.getByText('The branch your team merges this epic’s issues into.'),
      ).toBeVisible();
      // Cancel puts focus back on ⋯.
      await card.getByRole('button', { name: 'Cancel' }).click();
      await expect(more).toBeFocused();
      await more.click();
      await page.getByRole('menuitem', { name: 'Set the epic’s branch…' }).click();
      await expect(card.getByRole('button', { name: /^Branch/ })).toBeVisible();
      for (const scheme of ['light', 'dark'] as const) await shot(page, 'eb-form', scheme);
      await checkAccessibility(page, `Set the epic’s branch at ${width}`);
      if (width < 640) await noSideScroll(page, width);
      await card.getByRole('button', { name: /^Branch/ }).click();
      await page.getByRole('option', { name: s.branch, exact: true }).click();
      await card.getByRole('button', { name: 'Set the branch' }).click();
      await expect(
        page.getByRole('status').filter({
          hasText: `The epic’s branch is ${s.branch} in dispatch-web`,
        }),
      ).toBeVisible();
      const row = page.getByRole('link', { name: /^The epic’s branch/ });
      await expect(row).toBeFocused();
      await row.click();
      const history = page.locator('section[aria-labelledby="eb-history"]');
      await expect(history.locator('.srow[data-kind="in"]')).toContainText(s.stops);
      await expect(page.locator('.sum li').first()).toContainText(s.branch);
    } finally {
      if (key) await archive(page, key);
      await context.close();
    }
  });

for (const [width, height] of [
  [1440, 900],
  [1920, 1080],
  [390, 844],
] as const)
  test(`reads well everywhere at ${width}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width, height } });
    const page = await context.newPage();
    let key = '';
    try {
      await signIn(page);
      const s = await seed(page);
      key = s.key;
      // The issue read says the epic has a branch, so its room holds the row from the first paint (minors round 2): nothing moves when the card comes.
      const moved = await openSteady(page, s.epic);
      test.info().annotations.push({ type: 'card arrival', description: `${moved}px at ${width}` });
      console.log(`[shift] epic branch ${width}: Activity ${moved}px`);
      expect.soft(moved, `Activity moved when the Code card came at ${width}`).toBe(0);
      const row = page.getByRole('link', { name: /^The epic’s branch/ });
      await expect(row).toBeVisible();
      await row.scrollIntoViewIfNeeded();
      for (const scheme of ['light', 'dark'] as const) await shot(page, 'eb-epic', scheme);
      if (width < 640) await noSideScroll(page, width);
      await page.goto(`/issues/${s.epic}/branch`);
      await expect(
        page.locator('section[aria-labelledby="eb-history"] .srow').first(),
      ).toBeVisible();
      await page.getByRole('button', { name: 'Commits that name no issue' }).click();
      for (const scheme of ['light', 'dark'] as const) await shot(page, 'eb-page', scheme);
      await checkAccessibility(page, `The epic’s branch at ${width}`);
      if (width < 640) await noSideScroll(page, width);
      // No counts that grow with data: only shares.
      expect(await page.locator('main').innerText()).not.toMatch(
        /\b\d+ (issues?|commits?|pull requests?)\b/,
      );
    } finally {
      if (key) await archive(page, key);
      await context.close();
    }
  });
