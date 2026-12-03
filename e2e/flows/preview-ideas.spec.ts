import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { expect, test, type Browser, type Page, type Response } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import { moving } from '../motion.js';
import { stampNow } from '../stamp.js';

// Issue preview plan, tasks 4b.1 and 4b.4: the pane on the Ideas list, on the seeded board (the demo seed fills this stack; a second run skips what is there). First the threshold, measured: with the sidebar open and folded, at windows of 1100, 1180, 1240, 1280, 1366 and 1440, the state zone's left edge, the gutter before it and the sheet's right edge give the width the pane takes (its left edge in the middle of the gutter, its right edge the sheet's); from 420 to 760 it fits; the figures are attached to the run and written to its output. Then, at 1440 in both themes, as Jan S. on the board: a click on the idea's title opens the pane over the state zone, under the header and the Showing line with none of their controls under it and nothing above the rows moved, the idea drawn by the page's own container; an update posted in it with the toast and Undo, an epic of the run attached with A and Undo, the owner changed (the row patched at once) and put back; J and K across the titles with the edge said; the row's own keys (↑ ↓, U, Enter) unchanged while it is open; Escape, Back and a reload; the board read again on close; axe. At 1280 (it fits) the page scrolled with the pane following the header, the sidebar folded with the pane open, its edge following the gutter, and a Briefing title going to the idea's page (no room beside Briefing's column at 1280); at 1920 a Briefing title opening the pane over the room beside the column only, the column and the clicked title standing still (polish 2, point 1); at 1000 (it does not fit) a click and a pasted address going to the idea's page; at 390 with touch a tap going there; Ewa N., off the board, reading in the pane with nothing that invites an edit; reduced motion. What the flow changes on the seeded idea it puts back (Undo, the owner), its epics carry the run's mark, and ideas are found by title through the board's answer, so it is safe when retried on the same database.
const root = fileURLToPath(new URL('../..', import.meta.url));
const RUN = stampNow().toString(36);
const JAN = { email: 'jan@example.com', name: 'Jan S.' };
const EWA = { email: 'ewa@example.com', name: 'Ewa N.' };
const SHIFT = 'Drivers can work a whole shift without signal';
const WIDTHS = [1100, 1180, 1240, 1280, 1366, 1440];

interface Row {
  key: string;
  title: string;
  owner: { id: string; name: string } | null;
}
interface Issue {
  id: string;
  key: string;
}
interface Project {
  types: { id: string; level: string }[];
}

const origin = (page: Page) => ({ origin: new URL(page.url()).origin });

async function signIn(page: Page, who: { email: string; name: string }): Promise<void> {
  await page.goto('/sign-in');
  await page.getByLabel('Email', { exact: true }).fill(who.email);
  await page.getByLabel('Name', { exact: true }).fill(who.name);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
}

async function get<T>(page: Page, path: string): Promise<T> {
  const answer = await page.request.get(`/api/v1${path}`);
  expect(answer.status(), `${path} answered ${answer.status()}`).toBe(200);
  return answer.json() as Promise<T>;
}

async function send<T>(page: Page, method: 'post' | 'patch', path: string, data: object) {
  const answer = await page.request[method](`/api/v1${path}`, { data, headers: origin(page) });
  expect(answer.ok(), `${method} ${path} answered ${answer.status()}`).toBe(true);
  return answer.json() as Promise<T>;
}

const answerTo = (page: Page, method: string, path: RegExp): Promise<Response> =>
  page.waitForResponse(
    (response) =>
      response.request().method() === method && path.test(new URL(response.url()).pathname),
  );

const shiftOf = async (page: Page) =>
  (await get<{ items: Row[] }>(page, '/ideas')).items.find((row) => row.title === SHIFT)!;
const pane = (page: Page) => page.getByRole('region', { name: 'Preview of the idea' });
const titleOf = (page: Page, key: string) => page.locator(`li[data-key="${key}"] a.title`);
const peekOf = (page: Page) => new URL(page.url()).searchParams.get('peek');
const said = (page: Page) =>
  page.evaluate(() => document.getElementById('wl-announcer')?.textContent ?? '');

async function as(
  browser: Browser,
  who: { email: string; name: string },
  width: number,
  extra: { colorScheme?: 'light' | 'dark'; reducedMotion?: 'reduce' } = {},
) {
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

/** The organisation's Ideas list, its rows drawn: under its own key, since the demo data gives Dispatch its own Ideas and `/ideas` is then the places (Ideas per project design, "Workspace › Ideas"). */
async function openList(page: Page): Promise<void> {
  await page.goto('/projects/IDEA/ideas');
  await expect(page.locator('app-idea-row').first()).toBeVisible();
}

/** The zone, the gutter and the sheet as drawn now, and the width the pane takes over the zone. */
function measure(page: Page) {
  return page.evaluate(() => {
    const row = document.querySelector<HTMLElement>('app-idea-row:not(.no-state)')!;
    const zone = row.querySelector('app-idea-state')!.getBoundingClientRect();
    // The gutter as drawn: from the idea's column to the zone (the row's column gap).
    const gutter = zone.left - row.querySelector('.idea')!.getBoundingClientRect().right;
    const sheet = document.querySelector('main')!.getBoundingClientRect();
    return {
      sheet: Math.round(sheet.width),
      sheetRight: sheet.right,
      zoneLeft: zone.left,
      zone: Math.round(zone.width),
      gutter,
      edge: zone.left - gutter / 2,
      width: Math.round(sheet.right - (zone.left - gutter / 2)),
    };
  });
}

/** The pane's top against the bottom of the view's header (with its filter bar, Group, Sort and Columns) and its Showing line (or the sheet's or the window's top), the view's controls under it, and where the header and the opener stand. */
const docking = (page: Page, key: string) =>
  page.evaluate((key) => {
    const box = document.querySelector('.wl-issue-preview section.pane')?.getBoundingClientRect();
    // The view's own, never the frame's (whose idea draws the same parts).
    const view = (selector: string) =>
      [...document.querySelectorAll(selector)].filter((each) => !each.closest('[data-key-holder]'));
    const covered = box
      ? view(
          'app-page-header :is(a, button, input, [role="tab"]), app-ideas-showing :is(a, button)',
        ).filter((each) => {
          const at = each.getBoundingClientRect();
          return at.width > 0 && at.right > box.left && at.bottom > box.top;
        }).length
      : 0;
    const under = Math.max(
      0,
      document.querySelector('main')!.getBoundingClientRect().top,
      ...view('app-page-header, app-ideas-showing').map(
        (each) => each.getBoundingClientRect().bottom,
      ),
      // And on the list's card, the first thing under them (not in Briefing, whose list panel is hidden): one line with it (review 5).
      ...view('[data-pane-onto]')
        .filter((each) => !each.closest('[hidden]'))
        .map((each) => each.getBoundingClientRect().top),
    );
    const opener = document.querySelector(
      `[role="tabpanel"]:not([hidden]) a[data-peek="${CSS.escape(key)}"]`,
    );
    return {
      top: box ? Math.round(box.top - under) : null,
      covered,
      header: document.querySelector('app-page-header')!.getBoundingClientRect().top,
      opener: opener?.getBoundingClientRect().top ?? null,
    };
  }, key);

/** A plain click on the idea's title opens the pane over the state zone: its left edge in the middle of the gutter, its right edge the sheet's, under the view's header and Showing line with none of their controls under it, `?peek` in the address, the row the current one and focus on its title; the header and the row stay where they were. */
async function openPane(page: Page, key: string): Promise<void> {
  const m = await measure(page);
  const before = await docking(page, key);
  await titleOf(page, key).click();
  await expect(pane(page)).toBeVisible();
  await expect(pane(page).locator('app-idea-head.shown')).toBeVisible();
  expect(peekOf(page)).toBe(key);
  await expect(titleOf(page, key)).toHaveAttribute('aria-current', 'true');
  await expect(titleOf(page, key)).toBeFocused();
  // Measured once its opening motion (a slide from the right) has ended.
  await pane(page).evaluate((el) => Promise.all(el.getAnimations().map((each) => each.finished)));
  const box = (await pane(page).boundingBox())!;
  expect(Math.abs(box.x - m.edge)).toBeLessThanOrEqual(1);
  expect(Math.abs(box.x + box.width - m.sheetRight)).toBeLessThanOrEqual(1);
  expect(await docking(page, key)).toEqual({ ...before, top: 0, covered: 0 });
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

test('the Ideas threshold: where the pane fits over the state zone, sidebar open and folded', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, JAN);
  const lines: string[] = [];
  for (const sidebar of ['open', 'folded'] as const) {
    if (sidebar === 'folded') {
      await page.getByRole('button', { name: 'Fold the sidebar to icons' }).click();
      await expect(page.getByRole('button', { name: 'Unfold the sidebar' })).toBeVisible();
    }
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/projects/IDEA/ideas');
      await expect(page.locator('app-idea-row:not(.no-state)').first()).toBeVisible();
      const m = await measure(page);
      const fits = m.width >= 420 && m.width <= 760;
      lines.push(
        `sidebar ${sidebar}, window ${width}: sheet ${m.sheet} to x ${Math.round(m.sheetRight)}, zone ${m.zone} from x ${Math.round(m.zoneLeft)}, gutter ${Math.round(m.gutter)}, pane ${m.width} px: ${fits ? 'fits' : 'falls back to the idea page'}`,
      );
    }
  }
  await page.getByRole('button', { name: 'Unfold the sidebar' }).click();
  console.log(lines.join('\n'));
  await info.attach('ideas-threshold.txt', { body: lines.join('\n'), contentType: 'text/plain' });
  expect(lines).toHaveLength(WIDTHS.length * 2);
});

for (const colorScheme of ['light', 'dark'] as const)
  test(`Jan S. works the idea in the pane over the state zone, ${colorScheme} at 1440`, async ({
    browser,
  }) => {
    test.setTimeout(240_000);
    const { context, page } = await as(browser, JAN, 1440, { colorScheme });
    try {
      const shift = await shiftOf(page);
      // The run's own epic in Depot floor, to attach.
      const dpf = await get<Project>(page, '/projects/DPF');
      const epic = await send<Issue>(page, 'post', '/projects/DPF/issues', {
        title: `Pallet labels read at the dock (${RUN} ${colorScheme})`,
        typeId: dpf.types.find((type) => type.level === 'epic')!.id,
      });
      await openList(page);
      await openPane(page, shift.key);
      const frame = pane(page);
      await expect(frame.getByRole('heading', { level: 2, name: SHIFT })).toBeVisible();
      await expect(frame.getByRole('button', { name: 'Open the idea' })).toBeVisible();
      await checkAccessibility(page, `the Ideas pane, ${colorScheme}`);

      // An update posted in the pane, then taken back by the toast's Undo.
      await frame.getByRole('radio', { name: 'At risk' }).click();
      const field = frame.getByRole('textbox', { name: /^What changed, for the update on / });
      await field.fill(`The gate test moves a week (${RUN} ${colorScheme}).`);
      const posted = answerTo(page, 'POST', new RegExp(`/issues/${shift.key}/updates$`));
      await field.press('Enter');
      const update = (await (await posted).json()) as { id: string };
      expect((await posted).status()).toBe(201);
      await expect(frame.locator('app-idea-head .now')).toContainText(`(${RUN} ${colorScheme})`);
      const takenBack = answerTo(page, 'DELETE', new RegExp(`/comments/${update.id}$`));
      await page.getByRole('button', { name: 'Undo', exact: true }).click();
      expect((await takenBack).ok()).toBe(true);

      // The run's epic attached with A, focus in the pane; Undo detaches it.
      await frame.locator('app-idea-head .pitch').click();
      await page.keyboard.press('a');
      const find = frame.getByRole('combobox', { name: 'Find an epic or issue to attach' });
      await expect(find).toBeFocused();
      const searched = answerTo(page, 'GET', /^\/api\/v1\/issues$/);
      await find.fill(epic.key);
      await searched;
      const linked = answerTo(page, 'POST', new RegExp(`/issues/${shift.key}/links$`));
      await find.press('Enter');
      expect((await linked).status()).toBe(201);
      await expect(page.getByText(`${epic.key} now delivers this idea.`)).toBeVisible();
      const detached = answerTo(page, 'DELETE', new RegExp(`/issues/${shift.key}/links/`));
      await page.getByRole('button', { name: 'Undo', exact: true }).click();
      expect((await detached).ok()).toBe(true);

      // The owner changed in Details: the row shows it at once; then put back.
      const owner = async (name: string) => {
        await frame.getByRole('button', { name: /^Assignee: / }).click();
        const saved = answerTo(page, 'PATCH', new RegExp(`/issues/${shift.key}$`));
        await page
          .getByRole('option', { name: new RegExp(`^${name}`) })
          .first()
          .click();
        expect((await saved).ok()).toBe(true);
        await expect(page.locator(`li[data-key="${shift.key}"] .facts .owner`)).toContainText(name);
      };
      await owner('Maja W.');
      await owner(shift.owner?.name ?? 'Unassigned');

      // J and K across the titles as drawn; at the first, said.
      const keys = await page
        .locator('[role="tabpanel"]:not([hidden]) a[data-peek]')
        .evaluateAll((links) => [
          ...new Set(links.map((a) => (a as HTMLElement).dataset['peek'] ?? '')),
        ]);
      const at = keys.indexOf(shift.key);
      await titleOf(page, shift.key).focus();
      await page.keyboard.press('j');
      await expect.poll(() => peekOf(page)).toBe(keys[at + 1]);
      await expect(titleOf(page, keys[at + 1]!)).toBeFocused();
      await page.keyboard.press('k');
      await expect.poll(() => peekOf(page)).toBe(shift.key);
      // The walk has landed (the pane has said which idea it shows) before the next K, as a person hears it first.
      await expect.poll(() => said(page)).toBe(`Preview of ${shift.key}, ${SHIFT}.`);
      if (at === 0) {
        await page.keyboard.press('k');
        await expect.poll(() => said(page)).toBe('That is the first idea here.');
      }

      // The row's own keys while the pane is open: ↓ and ↑ move between titles, the pane stays on its idea.
      await page.keyboard.press('ArrowDown');
      await expect(titleOf(page, keys[at + 1]!)).toBeFocused();
      await page.keyboard.press('ArrowUp');
      await expect(titleOf(page, shift.key)).toBeFocused();
      expect(peekOf(page)).toBe(shift.key);
      // U opens the row's own composer, the pane still open on its idea.
      await page.keyboard.press('u');
      await expect(page.locator(`li[data-key="${shift.key}"] app-update-composer`)).toBeVisible();
      expect(peekOf(page)).toBe(shift.key);
      await page.keyboard.press('Escape');
      await expect(page.locator(`li[data-key="${shift.key}"] app-update-composer`)).toHaveCount(0);
      await expect(page.locator(`li[data-key="${shift.key}"] button.update`)).toBeFocused();

      // Escape on a row's control (Update, where the composer's Cancel left focus) closes the pane, focus kept there; the board is read again.
      const read = answerTo(page, 'GET', /^\/api\/v1\/ideas$/);
      await page.keyboard.press('Escape');
      await expect(frame).toBeHidden();
      expect(peekOf(page)).toBeNull();
      await expect(page.locator(`li[data-key="${shift.key}"] button.update`)).toBeFocused();
      expect((await read).ok()).toBe(true);

      // Back closes it too.
      await openPane(page, shift.key);
      await page.goBack();
      await expect(frame).toBeHidden();
      expect(peekOf(page)).toBeNull();

      // A reload opens it again on the same idea, without its motion, focus on the row's title.
      await openPane(page, shift.key);
      await page.reload();
      await expect(frame.locator('app-idea-head.shown')).toBeVisible();
      expect(peekOf(page)).toBe(shift.key);
      await expect(frame.getByRole('button', { name: 'Open the idea' })).toBeVisible();
      await expect(titleOf(page, shift.key)).toBeFocused();

      // Enter on a title goes to the idea's page, the pane open or not.
      await titleOf(page, shift.key).press('Enter');
      await expect(page).toHaveURL(new RegExp(`/issues/${shift.key}$`));
      await expect(page.getByRole('heading', { level: 1, name: SHIFT })).toBeVisible();
    } finally {
      await context.close();
    }
  });

test('at 1280 the pane fits and follows the sidebar folded; a Briefing title, with no room beside Briefing’s column, goes to the idea’s page', async ({
  browser,
}) => {
  const { context, page } = await as(browser, JAN, 1280, { colorScheme: 'dark' });
  try {
    const shift = await shiftOf(page);
    await openList(page);
    await openPane(page, shift.key);
    // The page scrolled: the pane follows the header and the Showing line up to the sheet's top, under none of their controls.
    await page.mouse.wheel(0, 240);
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0);
    await expect
      .poll(async () => {
        const { top, covered } = await docking(page, shift.key);
        return { top, covered };
      })
      .toEqual({ top: 0, covered: 0 });
    // Folded and unfolded with the page scrolled, the pane stands still frame by frame: with a docked pane open the page does not glide, which would make the gliding page the pane's containing block and carry it off its place.
    const drift = () =>
      page.evaluate(async () => {
        const box = () =>
          document.querySelector('.wl-issue-preview section.pane')!.getBoundingClientRect();
        const rest = box();
        document.querySelector<HTMLElement>('.wl-fold:not([inert])')!.click();
        let most = 0;
        for (const end = performance.now() + 320; performance.now() < end;) {
          await new Promise(requestAnimationFrame);
          const now = box();
          most = Math.max(most, Math.abs(now.top - rest.top), Math.abs(now.bottom - rest.bottom));
        }
        return Math.round(most);
      });
    expect(await drift()).toBe(0);
    await expect(page.getByRole('button', { name: 'Unfold the sidebar' })).toBeVisible();
    expect(await drift()).toBe(0);
    await expect(page.getByRole('button', { name: 'Fold the sidebar to icons' })).toBeVisible();
    await page.evaluate(() => scrollTo(0, 0));
    // The sidebar folded with the pane open (no window resize): its left edge goes on standing in the middle of the gutter.
    await page.getByRole('button', { name: 'Fold the sidebar to icons' }).click();
    await expect(page.getByRole('button', { name: 'Unfold the sidebar' })).toBeVisible();
    await expect
      .poll(async () => {
        const m = await measure(page);
        return Math.abs((await pane(page).boundingBox())!.x - m.edge);
      })
      .toBeLessThanOrEqual(1);
    await page.getByRole('button', { name: 'Unfold the sidebar' }).click();
    await expect(page.getByRole('button', { name: 'Fold the sidebar to icons' })).toBeVisible();
    // Escape closes from the row (focus was on the sidebar's button).
    await titleOf(page, shift.key).focus();
    await page.keyboard.press('Escape');
    await expect(pane(page)).toBeHidden();
    // Briefing (polish 2, point 1): the pane would lie only over the room beside the reading column, which keeps its measure; at 1280 that room is under the pane's least width, so the click goes to the idea's page, as on the list where the pane does not fit.
    await page.getByRole('tab', { name: 'Briefing' }).click();
    const brief = page.locator(`app-briefing a[data-peek="${shift.key}"]`);
    await brief.click();
    await expect(page).toHaveURL(new RegExp(`/issues/${shift.key}$`));
    await expect(page.getByRole('heading', { level: 1, name: SHIFT })).toBeVisible();
  } finally {
    await context.close();
  }
});

test('at 1920 a Briefing title opens the pane over the room beside Briefing’s column: the column keeps its measure and the clicked title holds still', async ({
  browser,
}) => {
  const { context, page } = await as(browser, JAN, 1920, { colorScheme: 'dark' });
  try {
    const shift = await shiftOf(page);
    await openList(page);
    await page.getByRole('tab', { name: 'Briefing' }).click();
    const brief = page.locator(`app-briefing a[data-peek="${shift.key}"]`);
    await expect(brief).toBeVisible();
    const column = page.locator('app-briefing');
    const before = { title: (await brief.boundingBox())!, column: (await column.boundingBox())! };
    await brief.click();
    await expect(pane(page).locator('app-idea-head.shown')).toBeVisible();
    expect(peekOf(page)).toBe(shift.key);
    expect(new URL(page.url()).searchParams.get('tab')).toBe('brief');
    await expect(brief).toHaveAttribute('aria-current', 'true');
    await pane(page).evaluate((el) => Promise.all(el.getAnimations().map((each) => each.finished)));
    // Nothing of Briefing moved or rewrapped: the clicked title and the column stand where they stood.
    const after = { title: (await brief.boundingBox())!, column: (await column.boundingBox())! };
    expect(after).toEqual(before);
    // Under Briefing's header and Showing line, none of their controls under it; its left edge at or past the column's right edge, so no line of Briefing runs under it.
    expect(await docking(page, shift.key)).toMatchObject({ top: 0, covered: 0 });
    const box = (await pane(page).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(after.column.x + after.column.width - 0.5);
    expect(box.width).toBeGreaterThanOrEqual(420);
    await checkAccessibility(page, 'Briefing with the pane, dark at 1920');
  } finally {
    await context.close();
  }
});

test('at 1000 the pane does not fit: a click and a pasted address go to the idea’s page', async ({
  browser,
}) => {
  const { context, page } = await as(browser, JAN, 1000);
  try {
    const shift = await shiftOf(page);
    await openList(page);
    expect((await measure(page)).width).toBeLessThan(420);
    await titleOf(page, shift.key).click();
    await expect(page).toHaveURL(new RegExp(`/issues/${shift.key}$`));
    await expect(page.getByRole('heading', { level: 1, name: SHIFT })).toBeVisible();
    await page.goto(`/ideas?peek=${shift.key}`);
    await expect(page).toHaveURL(new RegExp(`/issues/${shift.key}$`));
    await page.goBack();
    await expect(page).toHaveURL(/\/ideas$/);
    await expect(pane(page)).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test('at 390 with touch a tap on a title goes to the idea’s page', async ({ browser }) => {
  const { context, page } = await as(browser, JAN, 390);
  try {
    const shift = await shiftOf(page);
    await openList(page);
    await titleOf(page, shift.key).tap();
    await expect(page).toHaveURL(new RegExp(`/issues/${shift.key}$`));
    await expect(page.getByRole('heading', { level: 1, name: SHIFT })).toBeVisible();
  } finally {
    await context.close();
  }
});

for (const colorScheme of ['light', 'dark'] as const)
  test(`Ewa N., off the board, reads the idea in the pane with nothing to change, ${colorScheme} at 1440`, async ({
    browser,
  }) => {
    const { context, page } = await as(browser, EWA, 1440, { colorScheme });
    try {
      const shift = await shiftOf(page);
      await openList(page);
      await openPane(page, shift.key);
      const frame = pane(page);
      await expect(frame.locator('app-idea-head .reader')).toHaveText(
        'You can read everything here; anyone on the board can add you to change it.',
      );
      await expect(frame.locator('app-update-composer')).toHaveCount(0);
      await expect(frame.getByRole('button', { name: 'Post an update' })).toHaveCount(0);
      await expect(frame.getByRole('button', { name: 'Attach an epic or issue' })).toHaveCount(0);
      await expect(frame.getByRole('button', { name: /^Assignee: / })).toHaveCount(0);
      await checkAccessibility(page, `the Ideas pane for a reader, ${colorScheme}`);
    } finally {
      await context.close();
    }
  });

test('reduced motion: nothing moves on opening, a walk or closing', async ({ browser }) => {
  const { context, page } = await as(browser, JAN, 1440, { reducedMotion: 'reduce' });
  try {
    const shift = await shiftOf(page);
    await openList(page);
    await openPane(page, shift.key);
    expect(await moving(page)).toEqual([]);
    await page.keyboard.press('j');
    await expect.poll(() => peekOf(page)).not.toBe(shift.key);
    expect(await moving(page)).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(pane(page)).toBeHidden();
    expect(await moving(page)).toEqual([]);
  } finally {
    await context.close();
  }
});
