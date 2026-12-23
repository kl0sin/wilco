import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { expect, test, type Browser, type Page, type Response } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import { moving, reduceMotion } from '../motion.js';
import { stampNow } from '../stamp.js';

// Ideas plan task 4.6: the idea's page and the way back, on the seeded board (the demo seed fills this stack; a second run skips what is there). At 1440 and at 390 × 844 with touch, light and dark, as Jan S. on IDEA-3: the header (stage, kicker, title, pitch, share, the latest update with "Post an update"), an update posted from the page, edited in place, deleted (the stream's line), a post taken back by the toast's Undo, and the list's row showing the header's health after Back. Then at 1440 and 390 with touch, light and dark: an epic of Depot floor (the flow's own, made each pass with one child) attached by search and Enter with the share moving, Undo, attached again, detached with Undo, its child moved to done through the API and the share moving on reload, then detached; delivers_another on an epic already attached; DSP-180's page with its "Delivers the idea" line and back, a child of it with no line. Once, at 1440 dark: an idea of this run moved to Being worked out and then to Not doing through the move panel with the note required, its reason on the list's row; the seeded Shipped and declined ideas' pages. At both widths and in both themes: Ewa N. off the board with nothing to post or attach and no menu on the updates or the comments; a reader without Dispatch (the flow attaches a Dispatch task of its own, makes Dispatch private, then puts both back) seeing a hidden epic's title alone and "and other work you cannot open". Once: Olek B. adding Ewa N. as a Member from the Members page (taken off again). Every assertion on what an act changed waits for the server's answer first. What the flow changes on seeded ideas it takes back (Undo, a delete, a detach, the visibility and the binding put back), its own ideas and epics carry the run's mark, and nothing asserts what an earlier run left, so it is safe when retried on the same database. Ideas are found by title through the board's answer, never by key.
const root = fileURLToPath(new URL('../..', import.meta.url));
const RUN = stampNow().toString(36);
const SHIFT = 'Drivers can work a whole shift without signal';
const SHIPPED = 'Routes come in from the planner without a spreadsheet';
const DECLINED = 'Delivery notes printed at the depot';
const OFFLINE_EPIC = 'Driver app works offline in tunnels and car parks';
const SAID = `Car park two has no signal at all; the gate test moves a week (${RUN}).`;
const EDITED = `Car park two has no signal; the gate test moves to Monday (${RUN}).`;

interface Status {
  id: string;
  name: string;
  category: 'todo' | 'in_progress' | 'done';
  resolutions?: string[];
}
interface Row {
  key: string;
  title: string;
  status: Status;
  latestUpdate: { health: string } | null;
}
interface Board {
  project: { key: string };
  statuses: Status[];
  items: Row[];
}
interface Issue {
  id: string;
  key: string;
  version: number;
  status: Status;
  transitions: { toStatusId: string }[];
  type: { id: string; level: string };
  parentId: string | null;
}
interface Project {
  key: string;
  statuses: Status[];
  types: { id: string; name: string; level: string }[];
}

const HEALTH: Record<string, string> = {
  on_track: 'On track',
  at_risk: 'At risk',
  off_track: 'Off track',
};

const origin = (page: Page) => ({ origin: new URL(page.url()).origin });

async function signIn(page: Page, email: string, name: string): Promise<void> {
  await page.goto('/sign-in');
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  // The landing page's heading: the sign-in page's own h1 would let the next step race the session.
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
}

async function get<T>(page: Page, path: string): Promise<T> {
  const answer = await page.request.get(`/api/v1${path}`);
  expect(answer.status(), `${path} answered ${answer.status()}`).toBe(200);
  return answer.json() as Promise<T>;
}

async function send<T>(
  page: Page,
  method: 'post' | 'patch' | 'put' | 'delete',
  path: string,
  data?: object,
): Promise<T> {
  const answer = await page.request[method](`/api/v1${path}`, { data, headers: origin(page) });
  expect(answer.ok(), `${method} ${path} answered ${answer.status()}`).toBe(true);
  return (answer.status() === 204 ? null : await answer.json()) as T;
}

/** Deletes the updates a pass posted on a seeded idea that may still stand: a pass cut short (a refused edit on a busy machine, 2026-12-04) would leave its health the idea's latest for the retry and the flows after it on the same database. A deleted update answers 204 again, so each is tried until one answers so, a few times, as a stalled server may refuse the first. */
async function takeBack(page: Page, ids: readonly string[]): Promise<void> {
  for (const id of ids)
    for (let tries = 0; tries < 5; tries += 1) {
      const answer = await page.request
        .delete(`/api/v1/comments/${id}`, { headers: { origin: new URL(page.url()).origin } })
        .catch(() => null);
      if (answer?.ok()) break;
      await page.waitForTimeout(2_000);
    }
}

/** The answer to the next request of that method whose path matches. */
const answerTo = (page: Page, method: string, path: RegExp): Promise<Response> =>
  page.waitForResponse(
    (response) =>
      response.request().method() === method && path.test(new URL(response.url()).pathname),
  );

const ideaOf = (board: Board, title: string) => board.items.find((item) => item.title === title)!;

async function board(page: Page): Promise<Board> {
  return get<Board>(page, '/ideas');
}

/** An idea's page, once its state (`GET /ideas/:key`) has drawn the header. */
async function openIdea(page: Page, key: string): Promise<void> {
  const state = answerTo(page, 'GET', new RegExp(`^/api/v1/ideas/${key}$`));
  await page.goto(`/issues/${key}`);
  expect((await state).ok()).toBe(true);
  await expect(page.locator('app-idea-head.shown')).toBeVisible();
}

/** The page's y (from the document's top) of the idea page's four section headings: Status updates, Delivered by, Linked issues, Comments. */
const headingsY = (page: Page) =>
  page.evaluate(() => {
    const h2s = [...document.querySelectorAll('h2')];
    return ['Status updates', 'Delivered by', 'Linked issues', 'Comments'].map(
      (name) =>
        h2s.find((h2) => h2.textContent?.trim() === name)!.getBoundingClientRect().top + scrollY,
    );
  });

/** From the top of the Status updates card to the top of its first row: nothing stands between them. */
const bandOf = (page: Page) =>
  page
    .locator('app-idea-body .card:has(app-update-stream)')
    .evaluate(
      (card) =>
        card.querySelector('app-update-stream li')!.getBoundingClientRect().top -
        card.getBoundingClientRect().top,
    );

async function noSideScroll(page: Page): Promise<void> {
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);
}

async function context(browser: Browser, width: number, colorScheme: 'light' | 'dark') {
  return browser.newContext({
    viewport: { width, height: width < 640 ? 844 : 1000 },
    hasTouch: width < 640,
    colorScheme,
  });
}

/** Presses or taps, as the context's pointer does. */
async function press(page: Page, locator: ReturnType<Page['locator']>, touch: boolean) {
  if (touch) await locator.tap();
  else await locator.click();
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

for (const width of [1440, 390] as const)
  for (const colorScheme of ['light', 'dark'] as const)
    test(`Status updates on the idea's page as Jan S., ${colorScheme} at ${width}`, async ({
      browser,
    }) => {
      test.setTimeout(180_000);
      const touch = width < 640;
      const ctx = await context(browser, width, colorScheme);
      const page = await ctx.newPage();
      // The updates this pass posts on the seeded idea, taken back in its finally if the pass is cut short (ideas-row reads the idea On track).
      const posts: string[] = [];
      try {
        await signIn(page, 'jan@example.com', 'Jan S.');
        const shift = ideaOf(await board(page), SHIFT);
        await openIdea(page, shift.key);

        // The header: the stage and the Area, the display title, the pitch, the share, the latest update with "Post an update".
        const head = page.locator('app-idea-head');
        await expect(page.locator('app-issue-header .keyline')).toContainText('Being built');
        await expect(page.locator('app-issue-header .keyline')).toContainText('Driver app');
        await expect(page.getByRole('heading', { level: 1 })).toHaveText(SHIFT);
        await expect(head.locator('.pitch')).toContainText('The driver app keeps');
        await expect(head.locator('.share-block .percent')).toHaveText(
          /% done|Started|Not started/,
        );
        const post = head.locator('.now button.post');
        await expect(post).toHaveText('Post an update');
        await noSideScroll(page);

        // Details (folded at 390, opened for this and folded again): Health's value, a button for a person on the board, starts on the values' line, its glyph where Stage's is.
        const details = page.getByRole('button', { name: 'Details', exact: true });
        if (touch) await press(page, details, touch);
        const healthGlyph = page.locator('app-idea-health button app-health');
        const stageGlyph = page.locator('app-details-rail dd app-status-label');
        await expect(healthGlyph).toBeVisible();
        await expect
          .poll(
            async () => (await healthGlyph.boundingBox())!.x - (await stageGlyph.boundingBox())!.x,
          )
          .toBeCloseTo(0, 0);
        // Its word whole, as Stage's is ("On track", never "On tr…").
        expect(
          await healthGlyph
            .locator('span')
            .last()
            .evaluate((word) => word.scrollWidth - word.clientWidth),
        ).toBeLessThanOrEqual(0);
        if (touch) await press(page, details, touch);

        // "Post an update" puts the caret in the composer at the head of Status updates.
        const field = page.locator('app-update-stream app-update-composer textarea');
        await expect(field).not.toBeFocused();
        // "Post an update" scrolls smoothly to the composer: the next tap would cut that scroll short wherever it is (at 390 once at scrollY 44, where the Ideas crumb peeks 2 px from under the sticky top bar), so the flow waits for its end, as a person's next tap does.
        await page.evaluate(() => {
          (window as unknown as { scrolled: Promise<void> }).scrolled = new Promise((done) =>
            addEventListener('scrollend', () => done(), { once: true }),
          );
        });
        await press(page, post, touch);
        await expect(field).toBeFocused();
        await page.evaluate(() => (window as unknown as { scrolled: Promise<void> }).scrolled);
        const settled = (await field.boundingBox())!.y;

        // At risk and a sentence, Enter: the update leads the stream, the header says it, the toast offers Undo.
        await press(page, page.getByRole('radio', { name: 'At risk' }), touch);
        await field.fill(SAID);
        let posted = answerTo(page, 'POST', new RegExp(`/issues/${shift.key}/updates$`));
        await field.press('Enter');
        const update = (await (await posted).json()) as { id: string };
        posts.push(update.id);
        expect((await posted).status()).toBe(201);
        const lead = page.locator('app-update-stream ol.ups > li').first();
        await expect(lead.locator('.say')).toHaveText(SAID);
        await expect(lead.locator('.health')).toContainText('At risk');
        await expect(head.locator('.now')).toContainText(SAID);
        await expect(head.locator('.now app-health')).toContainText('At risk');
        await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeVisible();
        await expect(field).toBeFocused();
        await expect(field).toHaveValue('');
        // The post moves nothing: the composer stays where "Post an update" brought it.
        expect((await field.boundingBox())!.y).toBe(settled);
        await checkAccessibility(page, `the idea's page with an update posted, ${width}`);

        // Edited in place, in the plain field: Enter saves, the row says "edited".
        const row = page.locator(`[id="update-${update.id}"]`);
        await row.hover();
        await press(page, row.locator('button.more'), touch);
        await page.getByRole('menuitem', { name: 'Edit', exact: true }).click();
        const edit = row.locator('textarea.edit');
        await expect(edit).toBeFocused();
        await expect(page.locator('app-update-stream app-comment-form')).toHaveCount(0);
        await edit.fill(EDITED);
        const patched = answerTo(page, 'PATCH', new RegExp(`/comments/${update.id}$`));
        await edit.press('Enter');
        expect((await patched).ok()).toBe(true);
        await expect(row.locator('.say')).toHaveText(EDITED);
        await expect(row.locator('.head')).toContainText('edited');
        await expect(row.locator('button.more')).toBeFocused();

        // Deleted after the app's question: the stream keeps the line, the header falls back.
        await press(page, row.locator('button.more'), touch);
        await page.getByRole('menuitem', { name: 'Delete…', exact: true }).click();
        const deleted = answerTo(page, 'DELETE', new RegExp(`/comments/${update.id}$`));
        await page.getByRole('dialog').getByRole('button', { name: 'Delete update' }).click();
        expect((await deleted).ok()).toBe(true);
        await expect(row).toHaveClass(/gone/);
        await expect(row).toContainText('Jan S. deleted an update');
        await expect(head.locator('.now')).not.toContainText(EDITED);

        // A health alone, taken back by the toast's Undo: the line stays, focus back in the composer.
        await press(page, page.getByRole('radio', { name: 'Off track' }), touch);
        posted = answerTo(page, 'POST', new RegExp(`/issues/${shift.key}/updates$`));
        await field.press('Enter');
        const alone = (await (await posted).json()) as { id: string };
        posts.push(alone.id);
        await expect(head.locator('.now')).toContainText('Set to Off track');
        const undone = answerTo(page, 'DELETE', new RegExp(`/comments/${alone.id}$`));
        await page.getByRole('button', { name: 'Undo', exact: true }).click();
        expect((await undone).ok()).toBe(true);
        await expect(page.locator(`[id="update-${alone.id}"]`)).toHaveClass(/gone/);
        await expect(field).toBeFocused();
        const updates = await get<{ items: { id: string; deleted: unknown }[] }>(
          page,
          `/issues/${shift.key}/updates?limit=5`,
        );
        expect(updates.items.find((item) => item.id === alone.id)?.deleted).not.toBeNull();

        // Back to the list: the row's health is the header's.
        const health = (await head.locator('.now app-health').innerText()).trim();
        const listed = answerTo(page, 'GET', /^\/api\/v1\/ideas$/);
        await page
          .getByRole('navigation', { name: 'Breadcrumb' })
          .getByRole('link', { name: 'Ideas' })
          .click();
        await listed.catch(() => undefined);
        const listRow = page.locator(`li[data-key="${shift.key}"]`);
        await expect(listRow.locator('app-idea-state app-health').first()).toHaveText(health);
        const now = ideaOf(await board(page), SHIFT);
        expect(HEALTH[now.latestUpdate?.health ?? ''] ?? 'No update yet').toBe(health);
        await noSideScroll(page);
      } finally {
        await takeBack(page, posts);
        await ctx.close();
      }
    });

for (const width of [1440, 390] as const)
  for (const colorScheme of ['light', 'dark'] as const)
    test(`Delivered by: an epic of Depot floor attached, detached and counted, the refusal, and the way back, ${colorScheme} at ${width}`, async ({
      browser,
    }) => {
      test.setTimeout(240_000);
      const touch = width < 640;
      // Each pass makes its own epic: the run's mark and the pass.
      const mark = `${RUN} ${width} ${colorScheme}`;
      const ctx = await context(browser, width, colorScheme);
      const page = await ctx.newPage();
      try {
        await signIn(page, 'jan@example.com', 'Jan S.');
        const ideas = await board(page);
        const shift = ideaOf(ideas, SHIFT);
        // This run's own epic in Depot floor, with one child to do.
        const dpf = await get<Project>(page, '/projects/DPF');
        const epicType = dpf.types.find((type) => type.level === 'epic')!;
        const standard = dpf.types.find((type) => type.level === 'standard')!;
        const epicTitle = `Pallet labels read at the dock (${mark})`;
        const epic = await send<Issue>(page, 'post', '/projects/DPF/issues', {
          title: epicTitle,
          typeId: epicType.id,
        });
        const child = await send<Issue>(page, 'post', '/projects/DPF/issues', {
          title: `Dock scanner reads the new pallet label (${mark})`,
          typeId: standard.id,
          parentId: epic.id,
        });

        await openIdea(page, shift.key);
        const delivered = page.locator('app-delivered-by');
        // The share as a screen reader hears it: done and in progress, both of which an attach can move ("Started" stays while nothing is done).
        const share = page.locator('app-idea-head .share-block .share');
        const before = (await share.getAttribute('aria-label'))!;

        // Attached by search and Enter: the row, the share moving (one more issue to do), the toast's Undo.
        const attach = async () => {
          // A on a keyboard; a tap on "Attach an epic or issue" on a touch screen.
          if (touch) await delivered.getByRole('button', { name: 'Attach an epic or issue' }).tap();
          else {
            await page.locator('body').click({ position: { x: 4, y: 4 } });
            await page.keyboard.press('a');
          }
          const find = delivered.getByRole('combobox', { name: 'Find an epic or issue to attach' });
          await expect(find).toBeFocused();
          const searched = answerTo(page, 'GET', /^\/api\/v1\/issues$/);
          // By its key: the run's mark would find its child too, and Enter takes the first option.
          await find.fill(epic.key);
          await searched;
          await expect(
            delivered.getByRole('option', { name: new RegExp(epicTitle.replace(/[()]/g, '\\$&')) }),
          ).toBeVisible();
          await checkAccessibility(page, 'the attach picker open');
          const linked = answerTo(page, 'POST', new RegExp(`/issues/${shift.key}/links$`));
          await find.press('Enter');
          expect((await linked).status()).toBe(201);
          await expect(page.getByText(`${epic.key} now delivers this idea.`)).toBeVisible();
          await expect(delivered.locator('li', { hasText: epicTitle })).toBeVisible();
        };
        await attach();
        await expect(share).not.toHaveAttribute('aria-label', before);
        let removed = answerTo(page, 'DELETE', new RegExp(`/issues/${shift.key}/links/`));
        await page.getByRole('button', { name: 'Undo', exact: true }).click();
        expect((await removed).ok()).toBe(true);
        await expect(delivered.locator('li', { hasText: epicTitle })).toHaveCount(0);
        await expect(share).toHaveAttribute('aria-label', before);

        // Attached again, then detached from its row's menu; Undo attaches it again.
        await attach();
        await press(page, delivered.getByRole('button', { name: `More for ${epic.key}` }), touch);
        removed = answerTo(page, 'DELETE', new RegExp(`/issues/${shift.key}/links/`));
        await page.getByRole('menuitem', { name: 'Detach' }).click();
        expect((await removed).ok()).toBe(true);
        await expect(page.getByText(`${epic.key} no longer delivers this idea.`)).toBeVisible();
        const relinked = answerTo(page, 'POST', new RegExp(`/issues/${shift.key}/links$`));
        await page.getByRole('button', { name: 'Undo', exact: true }).click();
        expect((await relinked).status()).toBe(201);
        await expect(delivered.locator('li', { hasText: epicTitle })).toBeVisible();
        const attachedShare = (await share.getAttribute('aria-label'))!;

        // Its child moved to done through the API: the share moves on reload.
        let issue = await get<Issue>(page, `/issues/${child.key}`);
        for (let step = 0; step < 4 && issue.status.category !== 'done'; step++) {
          const next =
            dpf.statuses.find(
              (status) =>
                status.category === 'done' &&
                issue.transitions.some((each) => each.toStatusId === status.id),
            ) ??
            dpf.statuses.find(
              (status) =>
                status.category === 'in_progress' &&
                status.id !== issue.status.id &&
                issue.transitions.some((each) => each.toStatusId === status.id),
            )!;
          issue = await send<Issue>(page, 'post', `/issues/${child.key}/transition`, {
            version: issue.version,
            toStatusId: next.id,
            // Depot floor's done statuses ask for a resolution.
            ...(next.resolutions?.length ? { resolution: next.resolutions[0] } : {}),
          });
        }
        expect(issue.status.category).toBe('done');
        await openIdea(page, shift.key);
        await expect(share).not.toHaveAttribute('aria-label', attachedShare);
        await expect(
          page.locator('app-delivered-by li', { hasText: epicTitle }).locator('.percent'),
        ).toHaveText('100% done');

        // This run's epic leaves the idea again.
        const links = await get<{ items: { id: string; as: string; issue: { key: string } }[] }>(
          page,
          `/issues/${shift.key}/links`,
        );
        const link = links.items.find((item) => item.issue.key === epic.key);
        if (link) await send(page, 'delete', `/issues/${shift.key}/links/${link.id}`);

        // An epic that already delivers an idea is refused in the design's words.
        const other = ideas.items.find(
          (item) => item.status.category !== 'done' && item.title !== SHIFT,
        )!;
        await openIdea(page, other.key);
        if (touch)
          await page
            .locator('app-delivered-by')
            .getByRole('button', { name: 'Attach an epic or issue' })
            .tap();
        else {
          await page.locator('body').click({ position: { x: 4, y: 4 } });
          await page.keyboard.press('a');
        }
        const find = page.getByRole('combobox', { name: 'Find an epic or issue to attach' });
        const searched = answerTo(page, 'GET', /^\/api\/v1\/issues$/);
        await find.fill('works offline in tunnels');
        // The seeded epic by its key: other flows make epics of this title in projects of their own (backlog-filters, preview-list, epics-*, issue-delete), which the search lists too while they are not archived (a run of theirs that failed before its archive leaves one). The arrows bring the seeded one under Enter.
        const found = (await (await searched).json()) as {
          items: { key: string; title: string; project: { key: string } }[];
        };
        const seeded = found.items.find(
          (item) => item.project.key === 'DSP' && item.title === OFFLINE_EPIC,
        )!;
        const option = page.getByRole('option', { name: new RegExp(`^${seeded.key} `) });
        await expect(option).toContainText(OFFLINE_EPIC);
        const place = Number(await option.getAttribute('data-option'));
        for (let step = 0; step < place; step++) await find.press('ArrowDown');
        await expect(option).toHaveAttribute('aria-selected', 'true');
        const refused = answerTo(page, 'POST', new RegExp(`/issues/${other.key}/links$`));
        await find.press('Enter');
        expect((await refused).status()).toBe(409);
        await expect(page.locator('app-delivered-by')).toContainText(
          `already delivers “${SHIFT}”. Detach it there first.`,
        );
        await expect(find).toHaveValue('works offline in tunnels');

        // DSP-180's page names its idea under the title, and leads back; a child of it has none.
        await openIdea(page, shift.key);
        const offline = page.locator('app-delivered-by li', { hasText: OFFLINE_EPIC });
        const epicPage = answerTo(page, 'GET', /^\/api\/v1\/issues\/DSP-\d+$/);
        await press(page, offline.getByRole('link').first(), touch);
        const dsp = (await (await epicPage).json()) as Issue & { key: string };
        await expect(page.getByRole('heading', { level: 1 })).toHaveText(OFFLINE_EPIC);
        const line = page.locator('app-issue-header .delivers');
        await expect(line).toContainText('Delivers the idea');
        await expect(line.getByRole('link', { name: SHIFT })).toBeVisible();
        await checkAccessibility(page, `${dsp.key} with its line back`);
        const childLink = page.locator('app-epic-section a[href^="/issues/"]').first();
        await expect(childLink).toBeVisible();
        const kid = (await childLink.getAttribute('href'))!.slice('/issues/'.length);
        const back = answerTo(page, 'GET', new RegExp(`^/api/v1/ideas/${shift.key}$`));
        await press(page, line.getByRole('link', { name: SHIFT }), touch);
        expect((await back).ok()).toBe(true);
        await expect(page.getByRole('heading', { level: 1 })).toHaveText(SHIFT);
        const kidPage = answerTo(page, 'GET', new RegExp(`^/api/v1/issues/${kid}$`));
        await page.goto(`/issues/${kid}`);
        expect((await kidPage).ok()).toBe(true);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await expect(page.locator('app-issue-header .delivers')).toHaveCount(0);
      } finally {
        await ctx.close();
      }
    });

test('Not doing through the move panel with the note required, its reason on the list; the done forms', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const ctx = await context(browser, 1440, 'dark');
  const page = await ctx.newPage();
  try {
    await signIn(page, 'jan@example.com', 'Jan S.');
    const ideas = await board(page);
    const worked = ideas.statuses.find((status) => status.name === 'Being worked out')!;
    const notDoing = ideas.statuses.find((status) => status.name === 'Not doing')!;
    // This run's own idea, moved to Being worked out through the API.
    const made = await send<Issue>(page, 'post', `/projects/${ideas.project.key}/issues`, {
      title: `Night lights at the depot on a timer (${RUN})`,
      description: 'The yard lights follow the shift plan instead of a switch in the office.',
    });
    await send(page, 'post', `/issues/${made.key}/transition`, {
      version: made.version,
      toStatusId: worked.id,
    });
    await openIdea(page, made.key);
    await expect(page.locator('app-update-stream li.none')).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Comments' })).toBeVisible();
    await page.locator('#status-button').click();
    await page.getByRole('menuitem', { name: 'Not doing' }).click();
    const note = page.getByLabel('Why not? Everyone on the board reads this.');
    await expect(note).toBeFocused();
    await checkAccessibility(page, 'the move panel for Not doing');
    let moved = false;
    page.on('request', (request) => {
      if (request.method() === 'POST' && request.url().endsWith(`/issues/${made.key}/transition`))
        moved = true;
    });
    // Move is unavailable (aria-disabled, never disabled) while the note is blank, and a press on it says why: a real click, past Playwright's wait for an enabled control.
    await page.getByRole('button', { name: 'Move', exact: true }).click({ force: true });
    await expect(page.getByText('Write why first')).toBeVisible();
    await expect(note).toBeFocused();
    expect(moved).toBe(false);
    const reason = `The yard has daylight sensors already (${RUN}).`;
    await note.fill(reason);
    // One change, at the answer: the move's answer held, every frame's headings read from the press until 300 ms of frames after the answer.
    let release!: () => void;
    const held = new Promise<void>((done) => (release = done));
    await page.route(`**/api/v1/issues/${made.key}/transition`, async (route) => {
      await held;
      await route.continue();
    });
    let reread!: () => void;
    const reading = new Promise<void>((done) => (reread = done));
    await page.route(`**/api/v1/ideas/${made.key}`, async (route) => {
      await reading;
      await route.continue();
    });
    await page.evaluate(() => {
      const w = window as unknown as { frames: { answered: boolean; ys: number[] }[] };
      w.frames = [];
      const names = ['Status updates', 'Delivered by', 'Linked issues', 'Comments'];
      const read = () => {
        const h2s = [...document.querySelectorAll('h2')];
        w.frames.push({
          answered: !!document.querySelector('app-idea-head .reason'),
          ys: names.map(
            (name) =>
              h2s.find((h2) => h2.textContent?.trim() === name)!.getBoundingClientRect().top +
              scrollY,
          ),
        });
        if (w.frames.length < 2000) requestAnimationFrame(read);
      };
      requestAnimationFrame(read);
    });
    // The headings as the press finds them (the move panel open, its note written).
    const before = await headingsY(page);
    const transitioned = answerTo(page, 'POST', new RegExp(`/issues/${made.key}/transition$`));
    await page.getByRole('button', { name: 'Move', exact: true }).click();
    // On its way: the pill says Not doing, the header and every heading as they were.
    await expect(page.locator('app-issue-header .keyline')).toContainText('Not doing');
    await expect(page.locator('app-update-composer')).toBeVisible();
    await expect(page.locator('app-idea-head .not-yet')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Attach an epic or issue' })).toBeVisible();
    expect(await headingsY(page)).toEqual(before);
    // The move answered, the idea's state read again and held: the panel stays open and nothing moves until that read is in.
    const rereading = page.waitForRequest(
      (request) =>
        request.method() === 'GET' && request.url().endsWith(`/api/v1/ideas/${made.key}`),
    );
    release();
    expect((await transitioned).ok()).toBe(true);
    await rereading;
    await expect(page.locator('app-move-panel')).toBeVisible();
    await expect(page.locator('app-update-composer')).toBeVisible();
    expect(await headingsY(page)).toEqual(before);
    reread();
    await expect(page.locator('app-idea-head .reason')).toContainText(reason);
    await expect(page.locator('app-move-panel')).toHaveCount(0);
    // At the answer: the done form whole, no composer, no Attach on Not doing, the section's heading kept.
    const answered = await headingsY(page);
    await expect(page.locator('#idea-updates-heading')).toHaveText('Status updates');
    await expect(page.locator('app-update-composer')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Attach an epic or issue' })).toHaveCount(0);
    await page.evaluate(
      () =>
        new Promise<void>((done) => {
          const start = performance.now();
          const tick = () =>
            performance.now() - start >= 300 ? done() : requestAnimationFrame(tick);
          requestAnimationFrame(tick);
        }),
    );
    expect(await headingsY(page)).toEqual(answered);
    const frames = await page.evaluate(() => {
      const w = window as unknown as { frames: { answered: boolean; ys: number[] }[] };
      const taken = w.frames;
      w.frames = [];
      return taken;
    });
    // Before the answer no heading moved at all; from the press on each moved at most once.
    expect(frames.at(-1)?.answered).toBe(true);
    for (const frame of frames.filter((each) => !each.answered)) expect(frame.ys).toEqual(before);
    for (let at = 0; at < before.length; at++) {
      const seen = [before[at], ...frames.map((frame) => frame.ys[at]!)];
      expect(seen.filter((y, i) => i > 0 && y !== seen[i - 1]).length).toBeLessThanOrEqual(1);
    }
    await page.unroute(`**/api/v1/issues/${made.key}/transition`);
    await page.unroute(`**/api/v1/ideas/${made.key}`);
    // No blank band in the card: the stream is its first child and its first row sits at the card's top, as the first row of the same card does on a done idea opened fresh (the seeded Shipped one, below).
    expect(
      await page.locator('app-update-stream').evaluate((el) => el.firstElementChild?.tagName),
    ).toBe('OL');
    const band = await bandOf(page);
    expect((await get<Issue>(page, `/issues/${made.key}`)).status.id).toBe(notDoing.id);

    // Its reason on the list's row, in the Not doing group.
    const listed = answerTo(page, 'GET', /^\/api\/v1\/ideas$/);
    // The organisation's list under its own key: the seed gives Dispatch its own Ideas, and `/ideas` is then the places (Ideas per project design, "Workspace › Ideas").
    await page.goto('/projects/IDEA/ideas');
    await listed;
    const group = page.locator('section.group', {
      has: page.getByRole('heading', { name: 'Not doing', exact: true }),
    });
    const head = group.locator('.gh button').first();
    if ((await head.getAttribute('aria-expanded')) === 'false') await head.click();
    await expect(group.locator(`li[data-key="${made.key}"]`)).toContainText(reason);

    // The seeded Shipped idea: its share, the shipping note, Attach, no composer.
    const shipped = ideaOf(ideas, SHIPPED);
    await openIdea(page, shipped.key);
    await expect(page.locator('app-idea-head .share-block')).toBeVisible();
    await expect(page.locator('app-idea-head .now')).toContainText('Live at every depot');
    await expect(page.getByRole('button', { name: 'Attach an epic or issue' })).toBeVisible();
    await expect(page.locator('app-update-composer')).toHaveCount(0);
    await expect(page.locator('app-idea-head button.post')).toHaveCount(0);
    expect(await bandOf(page)).toBe(band);

    // The seeded declined idea: its reason, no Attach.
    const declined = ideaOf(ideas, DECLINED);
    await openIdea(page, declined.key);
    await expect(page.locator('app-idea-head .reason')).toContainText('Every customer we asked');
    await expect(page.getByRole('button', { name: 'Attach an epic or issue' })).toHaveCount(0);
    await expect(page.locator('app-update-composer')).toHaveCount(0);
    await checkAccessibility(page, 'a declined idea');
  } finally {
    await ctx.close();
  }
});

for (const width of [1440, 390] as const)
  for (const colorScheme of ['light', 'dark'] as const)
    test(`Ewa N., off the board, reads the idea with nothing to post or attach, and no menus, ${colorScheme} at ${width}`, async ({
      browser,
    }) => {
      const ctx = await context(browser, width, colorScheme);
      const page = await ctx.newPage();
      // Jan S. in a context of his own: a context is one session.
      const janCtx = await context(browser, 1440, 'light');
      const jan = await janCtx.newPage();
      let comment: { id: string } | null = null;
      try {
        // A comment of this pass for Ewa to read, signed by Jan S.
        await signIn(jan, 'jan@example.com', 'Jan S.');
        const shift = ideaOf(await board(jan), SHIFT);
        comment = await send<{ id: string }>(jan, 'post', `/issues/${shift.key}/comments`, {
          body: `The gate test is booked for Monday (${RUN} ${width} ${colorScheme}).`,
        });
        await signIn(page, 'ewa@example.com', 'Ewa N.');
        await openIdea(page, shift.key);
        await expect(page.locator('app-idea-head .reader')).toHaveText(
          'You can read everything here; anyone on the board can add you to change it.',
        );
        await expect(page.locator('app-update-stream ol.ups > li').first()).toBeVisible();
        await expect(page.locator('app-update-composer')).toHaveCount(0);
        await expect(page.locator('app-idea-head button.post')).toHaveCount(0);
        await expect(page.locator('app-idea-health button')).toHaveCount(0);
        await expect(page.locator('app-update-stream button.more')).toHaveCount(0);
        // No menus on the idea's page for a person off the board (ideas design, "Not on the board"): not on the updates, not on the comments.
        const said = page.locator('app-activity-section li', {
          hasText: `(${RUN} ${width} ${colorScheme})`,
        });
        await expect(said).toBeVisible();
        await expect(page.locator('app-activity-section button.more')).toHaveCount(0);
        // The Comments row says the board's words, as the list's reader line does.
        await expect(page.locator('app-comment-composer .read-only')).toHaveText(
          /You can read .+\. Anyone on the board can add you to comment\./,
        );
        await expect(page.getByRole('button', { name: 'Attach an epic or issue' })).toHaveCount(0);
        await page.keyboard.press('a');
        await expect(
          page.getByRole('combobox', { name: 'Find an epic or issue to attach' }),
        ).toHaveCount(0);
        await noSideScroll(page);
        await checkAccessibility(page, `the idea's page for a reader, ${width}`);
      } finally {
        if (comment) await send(jan, 'delete', `/comments/${comment.id}`);
        await janCtx.close();
        await ctx.close();
      }
    });

for (const width of [1440, 390] as const)
  for (const colorScheme of ['light', 'dark'] as const)
    test(`a reader without Dispatch sees a hidden epic’s title alone and that other work exists, ${colorScheme} at ${width}`, async ({
      browser,
    }) => {
      test.setTimeout(120_000);
      const ctx = await context(browser, 1440, 'light');
      const anna = await ctx.newPage();
      const reader = await (await context(browser, width, colorScheme)).newPage();
      await signIn(anna, 'anna@example.com', 'Anna K.');
      // The settings answer the project with its configuration version, which a change names.
      const settings = await get<{ project: { configVersion: number; visibility: string } }>(
        anna,
        '/projects/DSP/settings',
      );
      const was = settings.project.visibility;
      const shift = ideaOf(await board(anna), SHIFT);
      const taskTitle = `Signature pad keeps its strokes offline (${RUN} ${width} ${colorScheme})`;
      let task: Issue | null = null;
      try {
        // A Dispatch task of this pass attached to the idea on its own, so hidden work other than an epic exists.
        task = await send<Issue>(anna, 'post', '/projects/DSP/issues', { title: taskTitle });
        await send(anna, 'post', `/issues/${shift.key}/links`, {
          as: 'delivered_by',
          other: task.key,
        });
        await send(anna, 'patch', '/projects/DSP', {
          version: settings.project.configVersion,
          visibility: 'private',
        });
        await signIn(reader, 'ewa@example.com', 'Ewa N.');
        await openIdea(reader, shift.key);
        const delivered = reader.locator('app-delivered-by');
        const hidden = delivered.locator('li.hidden', { hasText: OFFLINE_EPIC });
        await expect(hidden).toBeVisible();
        await expect(hidden.locator('a')).toHaveCount(0);
        await expect(hidden).not.toContainText('DSP-');
        await expect(hidden).not.toContainText('Dispatch');
        await expect(hidden).not.toContainText('%');
        await expect(delivered).not.toContainText('DSP-');
        // The hidden task is the last row's words alone: no key, no title.
        await expect(delivered.locator('li.other')).toHaveText('and other work you cannot open');
        await expect(delivered).not.toContainText(taskTitle);
        await expect(reader.locator('app-idea-head .share-block')).toBeVisible();
        await noSideScroll(reader);
        await checkAccessibility(reader, `Delivered by for a reader without Dispatch, ${width}`);
      } finally {
        const now = await get<{ project: { configVersion: number } }>(
          anna,
          '/projects/DSP/settings',
        );
        await send(anna, 'patch', '/projects/DSP', {
          version: now.project.configVersion,
          visibility: was,
        });
        // The pass's task, if it was made, leaves the idea and Dispatch again.
        if (task) {
          const made = task;
          const links = await get<{ items: { id: string; issue: { key: string } }[] }>(
            anna,
            `/issues/${shift.key}/links`,
          );
          const link = links.items.find((item) => item.issue.key === made.key);
          if (link) await send(anna, 'delete', `/issues/${shift.key}/links/${link.id}`);
          await send(anna, 'delete', `/issues/${made.key}`);
        }
        await reader.context().close();
        await ctx.close();
      }
    });

test('Olek B., on the board, adds Ewa N. as a Member from the Members page', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const ctx = await context(browser, 1440, 'light');
  const anna = await ctx.newPage();
  const olek = await (await context(browser, 1440, 'light')).newPage();
  await signIn(anna, 'anna@example.com', 'Anna K.');
  const ideas = await board(anna);
  const key = ideas.project.key;
  const users = await get<
    { id: string; name: string }[] | { items: { id: string; name: string }[] }
  >(anna, '/users');
  const ewa = (Array.isArray(users) ? users : users.items).find((user) => user.name === 'Ewa N.')!;
  const takeOff = async () => {
    const answer = await anna.request.delete(`/api/v1/projects/${key}/members/${ewa.id}`, {
      headers: origin(anna),
    });
    expect([204, 404]).toContain(answer.status());
  };
  // An earlier run that stopped half way may have left her on.
  await takeOff();
  try {
    await signIn(olek, 'olek@example.com', 'Olek B.');
    const listed = answerTo(olek, 'GET', /^\/api\/v1\/ideas$/);
    await olek.goto('/projects/IDEA/ideas');
    await listed;
    await olek.getByRole('link', { name: 'Members', exact: true }).click();
    await expect(olek).toHaveURL(new RegExp(`/projects/${key}/members$`));
    await expect(olek.getByText('Add people', { exact: true })).toBeVisible();
    await expect(olek.getByLabel('Role to give')).toHaveCount(0);
    await olek.getByLabel('Person to add').click();
    // By her whole name: flows beside this one sign in people of their own, stamped, and one named "Ewa N. <stamp>" was offered too.
    await olek.getByRole('option', { name: 'Ewa N.', exact: true }).click();
    const put = answerTo(olek, 'PUT', new RegExp(`/projects/${key}/members/${ewa.id}$`));
    await olek.getByRole('button', { name: 'Add', exact: true }).click();
    expect((await put).ok()).toBe(true);
    expect((await put).request().postDataJSON()).toEqual({ role: 'Member' });
    await expect(olek.getByRole('list', { name: 'Members' })).toContainText('Ewa N.');
    await checkAccessibility(olek, 'the Members page of Ideas for a board Member');
  } finally {
    await takeOff();
    await olek.context().close();
    await ctx.close();
  }
});

test('reduced motion: the idea’s page runs nothing that moves', async ({ browser }) => {
  const ctx = await context(browser, 1440, 'light');
  const page = await ctx.newPage();
  try {
    await reduceMotion(page);
    await signIn(page, 'jan@example.com', 'Jan S.');
    const shift = ideaOf(await board(page), SHIFT);
    await openIdea(page, shift.key);
    expect(await moving(page)).toEqual([]);
    await page.locator('app-idea-head .now button.post').click();
    await expect(page.locator('app-update-stream app-update-composer textarea')).toBeFocused();
    expect(await moving(page)).toEqual([]);
  } finally {
    await ctx.close();
  }
});

// A project's own idea's crumbs at 390 (minors round 3; review-skeletons minor 14): "Dispatch › Ideas" each whole, never drawn over each other ("Dispatchldeas"), the title alone cut with an ellipsis on the first line; a project's name longer than the line wraps inside its crumb, and nothing goes sideways.
test('a project’s own idea’s crumbs keep each word whole at 390 and 640, and the title room to be read at 1440', async ({
  browser,
}) => {
  const ctx = await context(browser, 390, 'light');
  const page = await ctx.newPage();
  await signIn(page, 'anna@example.com', 'Anna K.');
  const keys: string[] = [];
  try {
    for (const name of [
      'Dispatch',
      'Dispatch north yard crews',
      'Dispatch north yard night crews',
      'Dispatch central operations planning for the northern depots and the night shift yard crews',
    ]) {
      const key = `CR${RUN.slice(-5).toUpperCase()}${keys.length}`;
      keys.push(key);
      await send(page, 'post', '/projects', { key, name, template: 'software' });
      const own = await send<{ key: string }>(page, 'post', `/projects/${key}/ideas`, {});
      const idea = await send<{ key: string }>(page, 'post', `/projects/${own.key}/issues`, {
        title: 'Drivers see the whole day’s route on the tablet before they leave the depot',
      });
      await page.goto(`/issues/${idea.key}`);
      const nav = page.locator('main nav.idea-crumbs');
      await expect(nav.getByRole('link', { name: 'Ideas', exact: true })).toBeVisible();
      const laidOut = () =>
        nav.evaluate((node) => {
          const strip = node.getBoundingClientRect();
          const crumbs = [...node.children].map((child) => {
            const box = child.getBoundingClientRect();
            return {
              left: Math.round(box.left),
              right: Math.round(box.right),
              top: Math.round(box.top),
              bottom: Math.round(box.bottom),
              width: box.width,
              whole: (child as HTMLElement).scrollWidth <= Math.ceil(box.width),
            };
          });
          const title = crumbs.at(-1)!;
          const ideas = crumbs.at(-3)!;
          const em = parseFloat(getComputedStyle(node.lastElementChild!).fontSize);
          return {
            // Every crumb but the title shows its words whole, and none starts inside the one before it on its line.
            whole: crumbs.slice(0, -1).every((crumb) => crumb.whole),
            apart: crumbs.every(
              (crumb, at) =>
                at === 0 ||
                crumb.top >= crumbs[at - 1]!.bottom ||
                crumb.left >= crumbs[at - 1]!.right,
            ),
            // The title keeps to one line, cut where it ends, never narrower than about six letters' room (6em): beside "Ideas ›" where that fits, else at the start of a line of its own.
            oneLine: title.bottom - title.top <= 24,
            readable: title.width >= Math.min(6 * em, strip.width) - 0.5,
            placed: title.top < ideas.bottom || title.left === Math.round(strip.left),
            sideways: document.documentElement.scrollWidth - innerWidth > 0,
          };
        });
      const phone = page.viewportSize()!;
      for (const width of [390, 640]) {
        await page.setViewportSize({ width, height: phone.height });
        await expect.poll(laidOut, { message: `${name} at ${width}` }).toEqual({
          whole: true,
          apart: true,
          oneLine: true,
          readable: true,
          placed: true,
          sideways: false,
        });
      }
      // At 1440 beside a long name the title keeps 160 px at least, on a line of its own if need be.
      await page.setViewportSize({ width: 1440, height: 900 });
      await expect
        .poll(() =>
          nav.evaluate((node) => Math.round(node.lastElementChild!.getBoundingClientRect().width)),
        )
        .toBeGreaterThanOrEqual(160);
      await page.setViewportSize(phone);
    }
  } finally {
    for (const key of keys) {
      const project = await page.request.get(`/api/v1/projects/${key}`);
      if (project.ok())
        await page.request.post(`/api/v1/projects/${key}/archive`, {
          data: { version: ((await project.json()) as { configVersion: number }).configVersion },
          headers: origin(page),
        });
    }
    await ctx.close();
  }
});
