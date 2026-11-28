import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  expect,
  test,
  type Browser,
  type Locator,
  type Page,
  type Response,
} from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import { moving } from '../motion.js';

// Ideas plan task 3.6: the row at work, the filters and Briefing, on the seeded board (the demo seed fills this stack; a second run skips what is there). At 1440 and at 390 × 844 with touch, light and dark, as Jan S. on the board: a status update on IDEA-3 by pointer (a tap at 390), At risk and a sentence, Enter, the row from the answer, the toast and Undo, the deleted update confirmed by GET /issues/:key/updates; by keyboard (the title, → to Update, U), a health alone and its Undo; Esc giving focus back to Update; nothing above the composer moving; the filters by keyboard and in the address; Briefing's Now equal to the list's Now under the same filter. Then, once, at 1440: the owner and Impact changed in place and kept after a reload, a 409 from a second page, Alt+↓ kept after a reload; Ewa N. off the board with nothing to change. Every assertion on what an act changed waits for the server's answer first. Each act is taken back (Undo, the value before, the move back), so the board ends as the seed left it apart from the deleted updates' lines, which history keeps, and the flow is safe to run twice. Ideas are found by title through the board's answer, never by key.
const root = fileURLToPath(new URL('../..', import.meta.url));
const SHIFT = 'Drivers can work a whole shift without signal';
const SAID = 'Car park test slipped a week: the depot gate needs a new reader.';

interface Row {
  key: string;
  title: string;
  version: number;
  owner: { id: string; name: string } | null;
  latestUpdate: { health: string } | null;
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
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}

async function get<T>(page: Page, path: string): Promise<T> {
  const answer = await page.request.get(`/api/v1${path}`);
  expect(answer.status(), `${path} answered ${answer.status()}`).toBe(200);
  return answer.json() as Promise<T>;
}

const ideaOf = (board: Board, title: string, owner?: string) =>
  board.items.find(
    (item) => item.title === title && (owner === undefined || item.owner?.name === owner),
  )!;

/** The answer to the next request of that method whose path matches. */
const answerTo = (page: Page, method: string, path: RegExp): Promise<Response> =>
  page.waitForResponse(
    (response) =>
      response.request().method() === method && path.test(new URL(response.url()).pathname),
  );

/** The list (or Briefing, by `query`), once the board's answer has drawn it. */
async function openList(page: Page, query = ''): Promise<Board> {
  const answer = answerTo(page, 'GET', /^\/api\/v1\/ideas$/);
  await page.goto(`/ideas${query}`);
  const board = (await (await answer).json()) as Board;
  await expect(page.getByRole('heading', { level: 1, name: 'Ideas' })).toBeVisible();
  await expect(
    page.locator(query.includes('tab=brief') ? 'app-briefing' : 'app-idea-row').first(),
  ).toBeVisible();
  return board;
}

async function noSideScroll(page: Page): Promise<void> {
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);
}

/** The boxes in the window of what stands above an opened composer: the row or group head just above the row, the row itself, its title, its health and Update. Read in the window, not from the row, so a row that moved whole, or one above it, is seen. */
const boxes = (row: Locator) =>
  row.evaluate((li) => {
    const before = [
      ...document.querySelectorAll('app-idea-groups li[data-key], app-idea-groups .gh'),
    ].filter((each) => each.compareDocumentPosition(li) & Node.DOCUMENT_POSITION_FOLLOWING);
    const above = before.filter((each) => !each.contains(li)).at(-1);
    return [
      above,
      li,
      ...['a.title', 'app-idea-state app-health', 'button.update'].map((part) =>
        li.querySelector(part),
      ),
    ].map((each) => {
      const box = each!.getBoundingClientRect();
      // The row grows under its state zone as the composer opens: its height alone may change.
      return each === li ? [box.x, box.y, box.width] : [box.x, box.y, box.width, box.height];
    });
  });

/** The keys of a list group or Briefing section of that name, in order. */
const listKeys = (page: Page, name: string) =>
  page
    .locator('section.group', { has: page.getByRole('heading', { name, exact: true }) })
    .locator('li[data-key]')
    .evaluateAll((items) => items.map((item) => item.getAttribute('data-key')));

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
    test(`a status update from the row, the filters and Briefing as Jan S., ${colorScheme} at ${width}`, async ({
      browser,
    }) => {
      test.setTimeout(180_000);
      const ctx = await context(browser, width, colorScheme);
      const page = await ctx.newPage();
      try {
        await signIn(page, 'jan@example.com', 'Jan S.');
        const board = await openList(page);
        const shift = ideaOf(board, SHIFT, 'Jan S.');
        const before = shift.latestUpdate?.health === 'at_risk' ? 'At risk' : 'On track';
        const row = page.locator(`li[data-key="${shift.key}"]`);
        const update = row.locator('button.update');

        // By pointer (a tap on a touch screen): the composer opens in the state zone, focus in its field, nothing above it moving.
        const resting = await boxes(row);
        // What the opening animates, recorded as it starts: the slide is short, so it is caught at its start, not looked for afterwards.
        await page.evaluate((key) => {
          const seen: string[] = [];
          const above: string[] = [];
          Object.assign(window, { slid: seen, slidAbove: above });
          const animate = Element.prototype.animate;
          Element.prototype.animate = function (frames, options) {
            const row = document.querySelector(`li[data-key="${key}"]`);
            if (
              row &&
              (this === row ||
                (!this.contains(row) &&
                  this.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING))
            )
              above.push(this.outerHTML.slice(0, 80));
            for (const frame of (Array.isArray(frames) ? frames : [frames]) as Keyframe[])
              seen.push(
                ...Object.keys(frame).filter(
                  (name) => !['offset', 'easing', 'composite'].includes(name),
                ),
              );
            return animate.call(this, frames, options);
          };
        }, shift.key);
        if (width < 640) await update.tap();
        else await update.click();
        const composer = row.locator('app-update-composer');
        await expect(composer).toBeVisible();
        await expect(composer.locator('textarea')).toBeFocused();
        expect(await boxes(row)).toEqual(resting);
        // The rows under it slide to their new place by transform alone; nothing below jumps.
        const slid = await page.evaluate(() => (window as unknown as { slid: string[] }).slid);
        expect(slid.length).toBeGreaterThan(0);
        expect(new Set(slid)).toEqual(new Set(['transform']));
        expect(
          await page.evaluate(() => (window as unknown as { slidAbove: string[] }).slidAbove),
        ).toEqual([]);
        await checkAccessibility(page, `the Ideas list with the composer open at ${width}`);

        // At risk and a sentence, Enter: the row shows the answer, focus goes back to Update, the toast offers Undo.
        await composer.getByRole('radio', { name: 'At risk' }).check();
        await composer.locator('textarea').fill(SAID);
        const posted = answerTo(page, 'POST', new RegExp(`/issues/${shift.key}/updates$`));
        await composer.locator('textarea').press('Enter');
        expect((await posted).status()).toBe(201);
        await expect(row.locator('app-idea-state app-health')).toHaveText('At risk');
        await expect(row.locator('app-idea-state .say')).toHaveText(SAID);
        await expect(update).toBeFocused();
        const toast = page.getByText(`Posted on “${SHIFT}”`);
        await expect(toast).toBeVisible();

        // Undo deletes it: the state before comes back, and the stream keeps the deleted line.
        const deleted = answerTo(page, 'DELETE', /\/comments\/[^/]+$/);
        await page.getByRole('button', { name: 'Undo', exact: true }).click();
        expect((await deleted).ok()).toBe(true);
        await expect(row.locator('app-idea-state app-health')).toHaveText(before);
        const stream = await get<{ items: { body: string; deleted: object | null }[] }>(
          page,
          `/issues/${shift.key}/updates`,
        );
        expect(stream.items[0]?.deleted).not.toBeNull();

        // By keyboard: the title, → to Update, U; a health alone; then Undo.
        await row.locator('a.title').focus();
        for (let step = 0; step < 8; step += 1) {
          if (await update.evaluate((el) => el === document.activeElement)) break;
          await page.keyboard.press('ArrowRight');
        }
        await expect(update).toBeFocused();
        await page.keyboard.press('u');
        await expect(composer).toBeVisible();
        const off = composer.getByRole('radio', { name: 'Off track' });
        await off.check();
        const alone = answerTo(page, 'POST', new RegExp(`/issues/${shift.key}/updates$`));
        await off.press('Enter');
        expect((await alone).status()).toBe(201);
        await expect(row.locator('app-idea-state .say')).toHaveText('Set to Off track');
        await expect(page.getByText(`Set to Off track on “${SHIFT}”`)).toBeVisible();
        const undone = answerTo(page, 'DELETE', /\/comments\/[^/]+$/);
        await page.getByRole('button', { name: 'Undo', exact: true }).click();
        expect((await undone).ok()).toBe(true);
        await expect(row.locator('app-idea-state app-health')).toHaveText(before);

        // Esc closes the composer and gives focus back to Update; under reduced motion it opens with nothing running.
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await row.locator('a.title').focus();
        await page.keyboard.press('u');
        await expect(composer).toBeVisible();
        expect(await moving(page)).toEqual([]);
        await page.keyboard.press('Escape');
        await expect(composer).toHaveCount(0);
        await expect(update).toBeFocused();
        await page.emulateMedia({ reducedMotion: 'no-preference' });

        // Filters: Health At risk by keyboard, in the address and the Showing line; Area from the bar; Stage from More; Clear filters; no match.
        const health = page.locator('app-filter-pill[data-filter="health"] button').first();
        await health.focus();
        await page.keyboard.press('Enter');
        await expect(page.getByRole('menuitemcheckbox', { name: 'On track' })).toBeFocused();
        await checkAccessibility(page, `the Ideas health filter at ${width}`);
        await page.keyboard.press('ArrowDown');
        await page.keyboard.press(' ');
        await page.keyboard.press('Escape');
        await expect(page).toHaveURL(/[?&]health=at_risk/);
        await expect(page.locator('.summary app-result-summary')).toHaveText(
          'Showing ideas that are at risk.',
        );
        const area = page.locator('app-filter-pill', { hasText: 'Area' }).locator('button').first();
        await area.click();
        await page.getByRole('menuitemcheckbox', { name: 'Driver app' }).click();
        await page.keyboard.press('Escape');
        await expect(page).toHaveURL(/[?&]f-[0-9a-f-]+=/);
        await expect(page.locator('.summary app-result-summary')).toHaveText(
          'Showing ideas by your filters.',
        );
        await page.locator('app-filter-pill.more button').first().click();
        await page.getByRole('menuitemradio', { name: 'Stage' }).click();
        await expect(page.getByRole('menuitemcheckbox').first()).toBeVisible();
        await checkAccessibility(page, `the Ideas stage filter from More at ${width}`);
        await page.keyboard.press('Escape');
        await page.getByRole('button', { name: 'Clear filters' }).first().click();
        await expect(page.locator('.summary app-result-summary')).toHaveText('Showing all ideas.');
        await page.goto('/ideas?health=off_track&owner=none');
        await expect(page.getByText('No idea matches these filters.')).toBeVisible();

        // Briefing reads the same filter and the same read: its Now holds exactly the list's Now; nothing is sent on switching; a title opens the idea.
        await openList(page, '?health=on_track');
        const now = (await listKeys(page, 'Now')).sort();
        let reads = 0;
        page.on('request', (request) => {
          if (new URL(request.url()).pathname === '/api/v1/ideas') reads += 1;
        });
        await page.getByRole('tab', { name: 'Briefing' }).click();
        await expect(page).toHaveURL(/[?&]tab=brief/);
        const horizon = board.fields.find((field) => field.role === 'horizon')!;
        const nowId = horizon.options.find((option) => option.label === 'Now')!.id;
        const section = page.locator(`app-briefing section[data-group="${nowId}"]`);
        await expect(section).toBeVisible();
        expect(
          (
            await section
              .locator('[data-key]')
              .evaluateAll((items) => items.map((item) => item.getAttribute('data-key')))
          ).sort(),
        ).toEqual(now);
        expect(reads).toBe(0);
        await expect(page.locator('app-briefing')).not.toContainText(/\b\d+ ideas?\b/);
        await noSideScroll(page);
        await checkAccessibility(page, `Briefing at ${width}`);
        await section.getByRole('link', { name: SHIFT }).click();
        await expect(page).toHaveURL(new RegExp(`/issues/${shift.key}$`));
      } finally {
        await ctx.close();
      }
    });

test('the owner and Impact in place, a 409 from a second page, our order by Alt+↓, all kept after a reload and put back', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const ctx = await context(browser, 1440, 'light');
  const page = await ctx.newPage();
  try {
    await signIn(page, 'jan@example.com', 'Jan S.');
    const board = await openList(page);
    const shift = ideaOf(board, SHIFT, 'Jan S.');
    const impact = board.fields.find((field) => field.role === 'impact')!;
    const level = (row: Row) =>
      impact.options.find((option) => option.id === row.customValues[impact.id])?.label;
    const was = level(shift)!;
    const row = page.locator(`li[data-key="${shift.key}"]`);
    const patched = () => answerTo(page, 'PATCH', new RegExp(`/issues/${shift.key}$`));

    // The owner: Piotr, saved with the row's version, kept after a reload, then Jan S. again.
    await row.locator('[data-slot="owner"] button').first().click();
    let saved = patched();
    await page.getByRole('option', { name: 'Piotr' }).click();
    expect((await saved).request().postDataJSON()).toMatchObject({ version: shift.version });
    expect((await saved).ok()).toBe(true);
    await expect(row.locator('[data-slot="owner"]')).toContainText('Piotr');
    await openList(page);
    await expect(row.locator('[data-slot="owner"]')).toContainText('Piotr');
    await row.locator('[data-slot="owner"] button').first().click();
    saved = patched();
    await page.getByRole('option', { name: 'Jan S.' }).click();
    expect((await saved).ok()).toBe(true);
    await expect(row.locator('[data-slot="owner"]')).toContainText('Jan S.');

    // Impact: medium, kept after a reload; the toast's Undo puts it back.
    const impactSlot = row.locator(`[data-slot="${impact.id}"]`);
    await impactSlot.locator('button').first().click();
    saved = patched();
    await page.getByRole('option', { name: 'medium', exact: true }).click();
    expect((await saved).ok()).toBe(true);
    await expect(impactSlot).toContainText('medium');
    await openList(page);
    await expect(impactSlot).toContainText('medium');
    await impactSlot.locator('button').first().click();
    saved = patched();
    await page.getByRole('option', { name: 'low', exact: true }).click();
    expect((await saved).ok()).toBe(true);
    saved = patched();
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    expect((await saved).ok()).toBe(true);
    await expect(impactSlot).toContainText('medium');

    // A 409: a second page changes Impact first; this page's save is refused, says so, and draws their change.
    const other = await ctx.newPage();
    await openList(other);
    const otherSlot = other.locator(`li[data-key="${shift.key}"] [data-slot="${impact.id}"]`);
    await otherSlot.locator('button').first().click();
    const theirs = answerTo(other, 'PATCH', new RegExp(`/issues/${shift.key}$`));
    await other.getByRole('option', { name: 'high', exact: true }).click();
    expect((await theirs).ok()).toBe(true);
    await other.close();
    await impactSlot.locator('button').first().click();
    saved = patched();
    await page.getByRole('option', { name: 'low', exact: true }).click();
    expect((await saved).status()).toBe(409);
    await expect(
      page.getByText('Someone changed this idea meanwhile; it shows their change now.'),
    ).toBeVisible();
    await expect(impactSlot).toContainText('high');
    await impactSlot.locator('button').first().click();
    saved = patched();
    await page.getByRole('option', { name: was, exact: true }).click();
    expect((await saved).ok()).toBe(true);

    // Alt+↓ moves the idea after its neighbour in Now; kept after a reload; Alt+↑ puts it back.
    const order = await listKeys(page, 'Now');
    const at = order.indexOf(shift.key);
    const neighbour = order[at + 1]!;
    await row.locator('a.title').focus();
    const moved = answerTo(page, 'POST', /\/projects\/[^/]+\/order$/);
    await page.keyboard.press('Alt+ArrowDown');
    expect((await moved).request().postDataJSON()).toEqual({ keys: [shift.key], after: neighbour });
    await expect(row.locator('a.title')).toBeFocused();
    await openList(page);
    expect((await listKeys(page, 'Now')).indexOf(shift.key)).toBe(at + 1);
    await row.locator('a.title').focus();
    const back = answerTo(page, 'POST', /\/projects\/[^/]+\/order$/);
    await page.keyboard.press('Alt+ArrowUp');
    expect((await back).ok()).toBe(true);
    await openList(page);
    expect(await listKeys(page, 'Now')).toEqual(order);
  } finally {
    await ctx.close();
  }
});

for (const colorScheme of ['light', 'dark'] as const)
  test(`Ewa N., off the board, reads the row, the filters and Briefing with nothing to change, ${colorScheme}`, async ({
    browser,
  }) => {
    const ctx = await context(browser, 1440, colorScheme);
    const page = await ctx.newPage();
    try {
      await signIn(page, 'ewa@example.com', 'Ewa N.');
      const board = await openList(page);
      const row = page.locator(`li[data-key="${ideaOf(board, SHIFT, 'Jan S.').key}"]`);
      await expect(row.locator('button.update')).toHaveCount(0);
      await expect(row.locator('button, select, input, textarea')).toHaveCount(0);
      await row.locator('a.title').focus();
      await page.keyboard.press('u');
      await expect(page.locator('app-update-composer')).toHaveCount(0);
      await page.getByRole('tab', { name: 'Briefing' }).click();
      await expect(page.locator('app-briefing section').first()).toBeVisible();
      await expect(page.locator('app-briefing app-idea-adder')).toHaveCount(0);
      await checkAccessibility(page, `Briefing for a reader, ${colorScheme}`);
    } finally {
      await ctx.close();
    }
  });
