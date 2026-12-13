import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import { stampNow } from '../stamp.js';
import { reduceMotion } from '../motion.js';

// Ideas plan task 2.7: the list one can show. The demo seed fills this stack (Dispatch, Depot floor and the Ideas board with the prototype's twenty-one ideas; a second run skips what is there), then, at 1440 and at 390 × 844 with touch, light and dark: Olek B. on the board reads the seeded rows in Horizon groups with Shipped and Not doing closed, IDEA-3's state zone, an idea with no update and one being built with nothing attached, puts an idea in with two sentences and Enter; Ewa N., in the organisation and off the board, reads with no adder; the switcher leaves the board out and the board's backlog lands on the list. Then "from … a week ago" after the flow's own fixture sets a resolved_at back through the owner role (the seed never does), sixty ideas with Later's Show more, and reduced motion. Every assertion on rows waits for the board's answer; "Just put in" waits for the create's. Ideas are found by title through the board's answer, not by key: another flow may have made the board first.
const root = fileURLToPath(new URL('../..', import.meta.url));
const SHIFT = 'Drivers can work a whole shift without signal';
const NO_UPDATE = 'Returns booked by the driver at the door';
const UNATTENDED = 'Driver app speaks Polish and Ukrainian';
const stamp = stampNow().toString(36).toUpperCase().slice(-6);

interface Row {
  key: string;
  title: string;
  owner: { name: string } | null;
  latestUpdate: { health: string; body: string; author: { name: string } } | null;
  delivery: { attached: boolean; done: number; doneWeekAgo: number };
  customValues: Record<string, unknown>;
}
interface Board {
  project: { key: string };
  fields: { id: string; role: string | null; options: { id: string; label: string }[] }[];
  items: Row[];
}

async function signIn(page: Page, email: string, name: string): Promise<void> {
  await page.goto('/sign-in');
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  // The page after it, not any h1: the sign-in page has one of its own.
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
}

const origin = (page: Page) => ({ origin: new URL(page.url()).origin });
async function get<T>(page: Page, path: string): Promise<T> {
  const answer = await page.request.get(`/api/v1${path}`);
  expect(answer.status(), `${path} answered ${answer.status()}`).toBe(200);
  return answer.json() as Promise<T>;
}
async function send<T>(page: Page, method: 'POST' | 'PATCH', path: string, data: object) {
  const answer = await page.request.fetch(`/api/v1${path}`, {
    method,
    data,
    headers: origin(page),
  });
  expect([200, 201], `${method} ${path} answered ${answer.status()}`).toContain(answer.status());
  return answer.json() as Promise<T>;
}

/** The seeded idea of that title (owned as the seed owns it, when two share a title). */
const ideaOf = (board: Board, title: string, owner?: string) =>
  board.items.find(
    (item) => item.title === title && (owner === undefined || item.owner?.name === owner),
  )!;

/** The list, once the board's answer has drawn its rows. */
async function openList(page: Page): Promise<Board> {
  const answer = page.waitForResponse(
    (response) => new URL(response.url()).pathname === '/api/v1/ideas' && response.ok(),
  );
  // The organisation's list under its own key: the seed gives Dispatch its own Ideas, and `/ideas` is then the places (Ideas per project design, "Workspace › Ideas").
  await page.goto('/projects/IDEA/ideas');
  const board = (await (await answer).json()) as Board;
  await expect(page.getByRole('heading', { level: 1, name: 'Ideas' })).toBeVisible();
  await expect(page.locator('app-idea-row').first()).toBeVisible();
  return board;
}

async function noSideScroll(page: Page): Promise<void> {
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);
}

test.describe.configure({ mode: 'serial' });

test.beforeAll(async ({}, testInfo) => {
  testInfo.setTimeout(300_000);
  execFileSync(process.execPath, ['scripts/demo-seed.mjs'], {
    cwd: root,
    env: { ...process.env, WILCO_URL: String(testInfo.project.use.baseURL) },
    stdio: 'pipe',
  });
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
    test(`the seeded list as Olek B. on the board and as Ewa N. off it, ${colorScheme} at ${width}`, async ({
      browser,
    }) => {
      test.setTimeout(120_000);
      const olek = await context(browser, width, colorScheme);
      const page = await olek.newPage();
      try {
        await signIn(page, 'olek@example.com', 'Olek B.');
        const board = await openList(page);

        // The sidebar's All ideas is current; the groups are the Horizon's, Shipped and Not doing last and closed, with no count on any head.
        if (width >= 640)
          await expect(page.getByRole('link', { name: 'All ideas', exact: true })).toHaveAttribute(
            'aria-current',
            'page',
          );
        const heads = page.locator('.gh h2 button');
        await expect(heads).toHaveText([
          'Now',
          'Next',
          'Later',
          'Not placed',
          'Shipped',
          'Not doing',
        ]);
        await expect(page.locator('.gh').filter({ hasText: /\d/ })).toHaveCount(0);
        for (const name of ['Shipped', 'Not doing'])
          await expect(page.getByRole('button', { name, exact: true })).toHaveAttribute(
            'aria-expanded',
            'false',
          );

        // IDEA-3's state zone: On track, Jan S., the sentence, its share.
        const shift = ideaOf(board, SHIFT, 'Jan S.');
        const row = page.locator(`li[data-key="${shift.key}"]`);
        await expect(row.locator('app-health')).toHaveText('On track');
        await expect(row.locator('app-idea-state')).toContainText('Jan S.');
        await expect(row.locator('app-idea-state')).toContainText(
          'Tunnel test passed at the Northgate depot; car parks are next week.',
        );
        await expect(row.locator('app-idea-state')).toContainText(
          shift.delivery.done > 0 ? `${shift.delivery.done}% done` : 'Started',
        );
        await expect(row.locator('app-idea-state')).not.toContainText('a week ago');

        // An idea with no update, and one being built with nothing attached.
        const quiet = page.locator(`li[data-key="${ideaOf(board, NO_UPDATE).key}"]`);
        await expect(quiet.locator('app-health')).toHaveText('No update yet');
        await expect(quiet).toContainText('Raised by Olek B.');
        await expect(page.locator(`li[data-key="${ideaOf(board, UNATTENDED).key}"]`)).toContainText(
          'Nothing attached yet',
        );

        // Each row is one tab stop, and Enter on its title opens the idea; Back finds the row focused.
        const title = row.locator('a.title');
        await title.focus();
        await page.keyboard.press('Enter');
        await expect(page).toHaveURL(new RegExp(`/issues/${shift.key}$`));
        await page.goBack();
        await expect(page.locator(`li[data-key="${shift.key}"] a.title`)).toBeFocused();

        // Two sentences and Enter put an idea in: "Just put in" once the create answered, the row in Not placed.
        const words = `Pallet labels readable at night ${stamp}`;
        const field = page.getByRole('textbox', { name: 'Put in an idea' });
        await field.fill(`${words}. Loaders misread the small print under the yard lights.`);
        await expect(page.locator('app-idea-adder .preview')).toContainText(words);
        const created = page.waitForResponse(
          (response) =>
            response.request().method() === 'POST' &&
            /\/api\/v1\/projects\/[^/]+\/issues$/.test(new URL(response.url()).pathname),
        );
        const reread = page.waitForResponse(
          (response) =>
            new URL(response.url()).pathname === '/api/v1/ideas' &&
            response.request().method() === 'GET',
        );
        await field.press('Enter');
        const added = (await (await created).json()) as { key: string };
        await reread;
        await expect(page.locator('app-idea-adder .just')).toHaveText(
          `Just put in: ${words}, under Not placed.`,
        );
        await expect(field).toBeFocused();
        await expect(field).toHaveValue('');
        await expect(
          page
            .locator('section.group', { has: page.getByRole('heading', { name: 'Not placed' }) })
            .locator(`li[data-key="${added.key}"]`),
        ).toBeVisible();

        await noSideScroll(page);
        await checkAccessibility(page, `the Ideas list at ${width}`);

        // The switcher leaves the board out, and the board's backlog lands on the list.
        if (width >= 640) {
          await page.getByRole('button', { name: 'Choose a project' }).click();
          const options = page.getByRole('dialog', { name: 'Switch project' }).getByRole('option');
          await expect(options.first()).toBeVisible();
          await expect(options.filter({ hasText: 'Ideas' })).toHaveCount(0);
          await page.keyboard.press('Escape');
        }
        await page.goto('/');
        await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
        await expect(page.locator('main').getByText('IDEA', { exact: true })).toHaveCount(0);
        await page.goto(`/projects/${board.project.key}/backlog`);
        await expect(page).toHaveURL(/\/ideas$/);
      } finally {
        await olek.close();
      }

      // Ewa N. reads everything and puts nothing in.
      const ewa = await context(browser, width, colorScheme);
      const reader = await ewa.newPage();
      try {
        await signIn(reader, 'ewa@example.com', 'Ewa N.');
        await openList(reader);
        await expect(
          reader.getByText(
            'You can read everything here; anyone on the board can add you to change it.',
          ),
        ).toBeVisible();
        await expect(reader.getByRole('textbox', { name: 'Put in an idea' })).toHaveCount(0);
        await expect(reader.getByRole('button', { name: /New idea/ })).toHaveCount(0);
        await noSideScroll(reader);
        await checkAccessibility(reader, `the Ideas list for a reader at ${width}`);
      } finally {
        await ewa.close();
      }
    });

/** Sets when the Dispatch issue of that number was resolved, through the owner role: the one thing the API never writes. */
function resolvedAt(number: number, when: string): void {
  execFileSync(
    'docker',
    [
      'compose',
      // The shared db container's project, and the run's own database (scripts/e2e.sh names both: wilco_e2e, or wilco_e2e_<slot> on a second stack).
      '-p',
      'wilco',
      'exec',
      '-T',
      'db',
      'psql',
      '-q',
      '-v',
      'ON_ERROR_STOP=1',
      '-U',
      'wilco_migrator',
      '-d',
      process.env['WILCO_E2E_DB'] ??
        (process.env['WILCO_E2E_SLOT']
          ? `wilco_e2e_${process.env['WILCO_E2E_SLOT']}`
          : 'wilco_e2e'),
      '-c',
      `update issue set resolved_at = ${when} where id = (select i.id from issue i join project p on p.id = i.project_id where p.key = 'DSP' and i.number = ${number})`,
    ],
    { cwd: root, stdio: 'pipe' },
  );
}

test('“from … a week ago” on IDEA-3 once its fixture dates a done issue back, through the owner role', async ({
  browser,
}) => {
  const ctx = await context(browser, 1440, 'light');
  const page = await ctx.newPage();
  let dated: number | undefined;
  try {
    await signIn(page, 'jan@example.com', 'Jan S.');
    // Two issues of the offline epic done now; one of them done eight days ago, through the owner role (the seed never dates back).
    const found = async (text: string) =>
      (
        await get<{ items: { key: string }[] }>(
          page,
          `/projects/DSP/issues?text=${encodeURIComponent(text)}`,
        )
      ).items[0]!;
    const back = await found('Offline queue for proof of delivery');
    const other = await found('Dark map style for night shifts');
    const done = (
      await get<{ statuses: { id: string; name: string }[] }>(page, '/projects/DSP')
    ).statuses.find((status) => status.name === 'Done')!;
    // The list's rows carry no version: each issue's own read does. A second run on the same database finds them done already.
    for (const { key } of [back, other]) {
      const issue = await get<{ version: number; status: { id: string } }>(page, `/issues/${key}`);
      if (issue.status.id !== done.id)
        await send(page, 'POST', `/issues/${key}/transition`, {
          version: issue.version,
          toStatusId: done.id,
        });
    }
    dated = Number(back.key.split('-')[1]);
    resolvedAt(dated, "now() - interval '8 days'");
    const board = await openList(page);
    const shift = ideaOf(board, SHIFT, 'Jan S.');
    expect(shift.delivery.doneWeekAgo).toBeGreaterThan(0);
    expect(shift.delivery.doneWeekAgo).toBeLessThan(shift.delivery.done);
    await expect(page.locator(`li[data-key="${shift.key}"] app-idea-state`)).toContainText(
      `${shift.delivery.done}% done`,
    );
    await expect(page.locator(`li[data-key="${shift.key}"] app-idea-state`)).toContainText(
      `from ${shift.delivery.doneWeekAgo}% a week ago`,
    );
  } finally {
    // Done now again, so a second run on this database (the CI retries a failed flow once) reads the seeded list with no "a week ago".
    if (dated !== undefined) resolvedAt(dated, 'now()');
    await ctx.close();
  }
});

test('sixty ideas: Later shows twelve, then Show more with focus on the first new row; reduced motion runs nothing', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const ctx = await context(browser, 1440, 'light');
  const page = await ctx.newPage();
  try {
    await signIn(page, 'olek@example.com', 'Olek B.');
    const board = await get<Board>(page, '/ideas');
    const horizon = board.fields.find((field) => field.role === 'horizon')!;
    const later = horizon.options.find((option) => option.label === 'Later')!;
    const open = board.items.filter((item) => item.customValues[horizon.id] === later.id).length;
    for (let at = open; at < 40; at += 1) {
      const idea = await send<{ key: string; version: number }>(
        page,
        'POST',
        `/projects/${board.project.key}/issues`,
        { title: `Later idea ${stamp} ${at + 1}`, description: 'One of forty in Later.' },
      );
      await send(page, 'PATCH', `/issues/${idea.key}`, {
        version: idea.version,
        customValues: { [horizon.id]: later.id },
      });
    }
    await reduceMotion(page);
    await openList(page);
    const group = page.locator('section.group', {
      has: page.getByRole('heading', { name: 'Later' }),
    });
    await expect(group.locator('li[data-key]')).toHaveCount(12);
    const more = group.getByRole('button', { name: 'Show more', exact: true });
    await more.click();
    await expect(group.locator('li[data-key]')).toHaveCount(24);
    await expect(group.locator('li[data-key]').nth(12).locator('a.title')).toBeFocused();
    expect(
      await page.evaluate(
        () =>
          document
            .getAnimations()
            .filter(
              (animation) =>
                animation.playState === 'running' &&
                Number(animation.effect?.getComputedTiming().duration ?? 0) > 1,
            ).length,
      ),
    ).toBe(0);
    await noSideScroll(page);
  } finally {
    await ctx.close();
  }
});
