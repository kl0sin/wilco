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
import { moving, reduceMotion } from '../motion.js';
import { gotoAnswered } from '../navigate.js';

// Ideas plan task 3.6: the row at work, the filters and Briefing, on the seeded board (the demo seed fills this stack; a second run skips what is there). At 1440 and at 390 × 844 with touch, light and dark, as Jan S. on the board: a status update on IDEA-3 by pointer (a tap at 390), At risk and a sentence, Enter, the row from the answer (marked on its way, so it cannot be the typed words), the toast and Undo, the deleted update confirmed by GET /issues/:key/updates; the roving keyboard (one tab stop per row, ↓ and ↑), by keyboard (the title, → to Update, U), a health alone and its Undo; Esc giving focus back to Update; nothing above the composer moving; the filters by keyboard and in the address; Briefing's Now equal to the list's Now under the same filter. Then, once, at 1440: the owner and Impact changed in place with nothing said, kept after a reload, a 409 from a second page, Alt+↓ kept after a reload; Ewa N. off the board with nothing to change. Every assertion on what an act changed waits for the server's answer first. Each act is taken back (Undo, the value before, the move back), so the board ends as the seed left it apart from the deleted updates' lines, which history keeps, and the flow is safe to run twice. Ideas are found by title through the board's answer, never by key.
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
  // The landing page's heading: the sign-in page's own h1 would let the next step race the session.
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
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

/** The list (or Briefing, by `query`), once the board's answer has drawn it. */
async function openList(page: Page, query = ''): Promise<Board> {
  // The organisation's list under its own key: the seed gives Dispatch its own Ideas, and `/ideas` is then the places (Ideas per project design, "Workspace › Ideas").
  const answer = await gotoAnswered(
    page,
    `/projects/IDEA/ideas${query}`,
    'GET',
    /^\/api\/v1\/ideas$/,
  );
  const board = (await answer.json()) as Board;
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
      ...['a.title', 'app-idea-state .cell app-health', 'button.update'].map((part) =>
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

/** Holds every motion that starts in the list from now on at its own start, so a check can step them on one clock: the slides by `Element.animate` paused as they are made, the CSS fades by a sheet that pauses every animation in the list (constructed, so it is CSSOM, not an inline style); what ran before (a fade that ended and holds its last frame) is left alone. `window.held()` lists them; `window.release()` lets them all end, which runs the product's end handlers. */
const holdMotion = (page: Page) =>
  page.evaluate(() => {
    const earlier = new Set(document.getAnimations());
    const slides: Animation[] = [];
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (...args: Parameters<typeof animate>) {
      const motion = animate.apply(this, args);
      motion.pause();
      slides.push(motion);
      return motion;
    };
    const paused = new CSSStyleSheet();
    paused.replaceSync(
      'app-idea-groups, app-idea-groups * { animation-play-state: paused !important; }',
    );
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, paused];
    const held = () => [
      ...slides,
      ...document
        .getAnimations()
        .filter(
          (motion) =>
            motion instanceof CSSAnimation &&
            !earlier.has(motion) &&
            Number.isFinite(motion.effect!.getComputedTiming().endTime) &&
            (motion.effect as KeyframeEffect).target?.closest('app-idea-groups'),
        ),
    ];
    Object.assign(window, {
      held,
      release: () => {
        Element.prototype.animate = animate;
        const all = held();
        document.adoptedStyleSheets = document.adoptedStyleSheets.filter(
          (sheet) => sheet !== paused,
        );
        for (const motion of all) motion.finish();
        slides.length = 0;
      },
    });
  });

/** Sets every held motion's clock to `share` of the time until the last of them ends (one clock: a fade that waits for another starts late on it) and reads the row's moment: the next row's (or group head's) top in the window and whether it is drawn on the card, the composer's opacity and place in the flow, how far below the row's bottom edge any of it is drawn (its box less what clips it), what is drawn at the centre of Post, and the sentence's opacity. */
const momentAt = (row: Locator, share: number) =>
  row.evaluate((li, share) => {
    const held = (window as unknown as { held?: () => Animation[] }).held?.() ?? [];
    const end = Math.max(
      0,
      ...held.map((motion) => Number(motion.effect!.getComputedTiming().endTime)),
    );
    for (const motion of held) motion.currentTime = share * end;
    const after = [
      ...document.querySelectorAll<HTMLElement>(
        'app-idea-groups li[data-key], app-idea-groups .gh',
      ),
    ].find(
      (each) =>
        !li.contains(each) && li.compareDocumentPosition(each) & Node.DOCUMENT_POSITION_FOLLOWING,
    )!;
    const composer = li.querySelector('app-update-composer');
    const post = composer?.querySelector('button.post')?.getBoundingClientRect();
    const hit =
      post && document.elementFromPoint(post.x + post.width / 2, post.y + post.height / 2);
    const say = li.querySelector('.say');
    // The composer's lowest drawn pixel: its own bottom, or the bottom of the nearest box up to the row that clips it.
    let drawnBottom = composer ? composer.getBoundingClientRect().bottom : -Infinity;
    for (let box = composer?.parentElement; box && li.contains(box); box = box.parentElement)
      if (getComputedStyle(box).overflowY !== 'visible')
        drawnBottom = Math.min(drawnBottom, box.getBoundingClientRect().bottom);
    const rowBottom = li.querySelector('app-idea-row')!.getBoundingClientRect().bottom;
    return {
      nextTop: after.getBoundingClientRect().top,
      nextOnCard: getComputedStyle(after).backgroundColor !== 'rgba(0, 0, 0, 0)',
      composer: composer && {
        opacity: Number(getComputedStyle(composer).opacity),
        position: getComputedStyle(composer).position,
      },
      post: post && {
        middle: post.y + post.height / 2,
        drawn:
          hit && after.contains(hit)
            ? 'next'
            : hit && composer!.contains(hit)
              ? 'composer'
              : 'other',
      },
      say: say && Number(getComputedStyle(say).opacity),
      below: Math.max(0, drawnBottom - rowBottom),
    };
  }, share);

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
      // The updates this pass posts on the seeded idea, taken back in its finally if the pass is cut short.
      const posts: string[] = [];
      try {
        await signIn(page, 'jan@example.com', 'Jan S.');
        const board = await openList(page);
        const shift = ideaOf(board, SHIFT, 'Jan S.');
        // The health it starts from, whatever a stopped run left (a retry runs on the same database).
        const before = {
          on_track: 'On track',
          at_risk: 'At risk',
          off_track: 'Off track',
          none: 'No update yet',
        }[shift.latestUpdate?.health ?? 'none']!;
        const row = page.locator(`li[data-key="${shift.key}"]`);
        const update = row.locator('button.update');

        // By pointer (a tap on a touch screen): the composer opens in the state zone, focus in its field, nothing above it moving. The row stands mid-window first, so the opened composer fits and focusing its field has no cause to scroll the window (at 390 the filter bar's View line puts the row low enough for that).
        await row.evaluate((li) => li.scrollIntoView({ block: 'center', behavior: 'instant' }));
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

        // At risk and a sentence, Enter: the row shows the answer, focus goes back to Update, the toast offers Undo. The answer is passed on with its sentence marked, so the row is seen to draw the server's answer, not what was typed.
        await composer.getByRole('radio', { name: 'At risk' }).check();
        await composer.locator('textarea').fill(SAID);
        const updates = new RegExp(`/api/v1/issues/${shift.key}/updates$`);
        await page.route(updates, async (route) => {
          const answered = await route.fetch();
          const json = (await answered.json()) as { body: string };
          await route.fulfill({
            response: answered,
            json: { ...json, body: `${json.body} (as kept)` },
          });
        });
        const posted = answerTo(page, 'POST', new RegExp(`/issues/${shift.key}/updates$`));
        await composer.locator('textarea').press('Enter');
        expect((await posted).status()).toBe(201);
        posts.push(((await (await posted).json()) as { id: string }).id);
        await page.unroute(updates);
        await expect(row.locator('app-idea-state .cell app-health')).toHaveText('At risk');
        await expect(row.locator('app-idea-state .say')).toHaveText(`${SAID} (as kept)`);
        await expect(update).toBeFocused();
        const toast = page.getByText(`Posted on “${SHIFT}”`);
        await expect(toast).toBeVisible();

        // Undo deletes it: the state before comes back, and the stream keeps the deleted line.
        const deleted = answerTo(page, 'DELETE', /\/comments\/[^/]+$/);
        await page.getByRole('button', { name: 'Undo', exact: true }).click();
        expect((await deleted).ok()).toBe(true);
        await expect(row.locator('app-idea-state .cell app-health')).toHaveText(before);
        const stream = await get<{ items: { body: string; deleted: object | null }[] }>(
          page,
          `/issues/${shift.key}/updates`,
        );
        expect(stream.items[0]?.deleted).not.toBeNull();

        // The roving keyboard: one tab stop per row, its title; ↓ and ↑ go to the title of the row (or head) below and back; Tab leaves the row.
        const titles = page.locator('app-idea-groups li[data-key] a.title');
        const at = await titles.evaluateAll(
          (links, key) =>
            links.findIndex((link) => link.closest('li')?.getAttribute('data-key') === key),
          shift.key,
        );
        await row.locator('a.title').focus();
        await page.keyboard.press('ArrowDown');
        await expect(titles.nth(at + 1)).toBeFocused();
        await page.keyboard.press('ArrowUp');
        await expect(row.locator('a.title')).toBeFocused();
        expect(
          await row.evaluate((li) =>
            [...li.querySelectorAll<HTMLElement>('a, button, input, textarea, [tabindex]')]
              .filter((each) => each.tabIndex >= 0)
              .map((each) => each.className),
          ),
        ).toEqual(['title']);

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
        posts.push(((await (await alone).json()) as { id: string }).id);
        await expect(row.locator('app-idea-state .say')).toHaveText('Set to Off track');
        await expect(page.getByText(`Set to Off track on “${SHIFT}”`)).toBeVisible();
        const undone = answerTo(page, 'DELETE', /\/comments\/[^/]+$/);
        await page.getByRole('button', { name: 'Undo', exact: true }).click();
        expect((await undone).ok()).toBe(true);
        await expect(row.locator('app-idea-state .cell app-health')).toHaveText(before);

        // Esc closes the composer and gives focus back to Update; under reduced motion it opens with nothing running.
        await reduceMotion(page);
        // What began before the switch (the toast's leave, the colours under the pointer) runs on at its old length: let it end first, so the sample below sees only what the opening starts.
        await page.evaluate(() =>
          Promise.all(
            document
              .getAnimations()
              .filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity)
              .map((animation) => animation.finished.catch(() => undefined)),
          ),
        );
        await row.locator('a.title').focus();
        await page.keyboard.press('u');
        await expect(composer).toBeVisible();
        expect(await moving(page)).toEqual([]);
        await page.keyboard.press('Escape');
        await expect(composer).toHaveCount(0);
        await expect(update).toBeFocused();
        await page.emulateMedia({ reducedMotion: 'no-preference' });

        // Opening and closing read as one movement, the clocks of the slides and the fades stepped together: opening, the rows under it start where they stood and uncover the composer, so a line of it is either uncovered or under the next row drawn on the card, never crossed in sight; closing, the composer leaves the flow at once and fades where it stood, clipped at its row's bottom edge, while the rows slide up over it from where they stood, and the sentence fades in once the composer has gone: never two layers of words, never a pixel of the composer under the row.
        await page.mouse.move(0, 0);
        const shares = [0, 0.25, 0.5, 0.75];
        const nextTop = async () => (await momentAt(row, 0)).nextTop;
        // The row near the top of the window, so neither the press nor the caret in the field scrolls the page between two readings.
        await row.evaluate((li) => window.scrollBy(0, li.getBoundingClientRect().top - 80));
        const standing = await nextTop();
        await holdMotion(page);
        await update.click();
        await expect(composer).toBeVisible();
        await page.waitForFunction(() => {
          const held = (window as unknown as { held: () => Animation[] }).held();
          const on = (selector: string) =>
            held.some((motion) => (motion.effect as KeyframeEffect).target?.matches(selector));
          return on('app-update-composer') && on('li[data-key]');
        });
        const opening = [];
        for (const share of shares) opening.push(await momentAt(row, share));
        await page.evaluate(() => (window as unknown as { release: () => void }).release());
        expect(opening[0]!.nextTop).toBeCloseTo(standing, 0);
        for (const moment of opening) {
          expect(moment.nextOnCard).toBe(true);
          expect(moment.post!.drawn).toBe(
            moment.post!.middle >= moment.nextTop ? 'next' : 'composer',
          );
        }
        expect(opening.map((moment) => moment.nextTop)).toEqual(
          [...opening.map((moment) => moment.nextTop)].sort((a, b) => a - b),
        );
        const open = await nextTop();
        await holdMotion(page);
        await composer.getByRole('button', { name: /^Cancel/ }).click();
        await page.waitForFunction(() => {
          const held = (window as unknown as { held: () => Animation[] }).held();
          const on = (selector: string) =>
            held.some((motion) => (motion.effect as KeyframeEffect).target?.matches(selector));
          return on('app-update-composer') && on('.say') && on('li[data-key]');
        });
        const closing = [];
        for (const share of shares) closing.push(await momentAt(row, share));
        await page.evaluate(() => (window as unknown as { release: () => void }).release());
        expect(closing[0]!.nextTop).toBeCloseTo(open, 0);
        expect(closing[0]!.say).toBeLessThan(0.05);
        // A quarter in, the composer still fades where it stood, out of the flow; three quarters in, the sentence is coming back.
        expect([closing[0]!.composer?.position, closing[1]!.composer?.position]).toEqual([
          'absolute',
          'absolute',
        ]);
        expect(closing[1]!.composer!.opacity).toBeGreaterThan(0);
        expect(closing[3]!.say).toBeGreaterThan(0);
        for (const [at, moment] of closing.entries()) {
          expect(moment.nextOnCard).toBe(true);
          expect(Math.min(moment.composer?.opacity ?? 0, moment.say!)).toBe(0);
          expect(moment.below).toBe(0);
          if (at > 0) {
            expect(moment.composer?.opacity ?? 0).toBeLessThanOrEqual(
              closing[at - 1]!.composer?.opacity ?? 0,
            );
            expect(moment.say!).toBeGreaterThanOrEqual(closing[at - 1]!.say!);
          }
        }
        await expect(composer).toHaveCount(0);
        expect(await nextTop()).toBeCloseTo(standing, 0);
        await expect(update).toBeFocused();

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
        // No match: a health and an owner that no idea on the board has together, read from the board's answer. The owner is one of the seed's people other than Anna: the flows running beside this one put ideas of their own on this board, unowned, Anna's or their own people's, and post updates on them, so a pair with nobody, Anna or one of theirs may be taken while this test reads it.
        const healths = ['on_track', 'at_risk', 'off_track', 'none'];
        const seeded = new Set(['Piotr', 'Jan S.', 'Tom R.', 'Maja W.', 'Olek B.', 'Ewa N.']);
        const owners = [
          ...new Set(
            board.items.flatMap((item) =>
              item.owner && seeded.has(item.owner.name) ? [item.owner.id] : [],
            ),
          ),
        ];
        const lonely = healths
          .flatMap((h) => owners.map((o) => [h, o] as const))
          .find(
            ([h, o]) =>
              !board.items.some(
                (item) =>
                  (item.latestUpdate?.health ?? 'none') === h && (item.owner?.id ?? 'none') === o,
              ),
          );
        expect(lonely, 'the board has a health and an owner no idea has together').toBeDefined();
        await page.goto(`/ideas?health=${lonely![0]}&owner=${lonely![1]}`);
        // The card's line, not the announcer's copy of it (which may say it too, and makes two matches).
        await expect(
          page.locator('p.none').getByText('No idea matches these filters.'),
        ).toBeVisible();

        // Briefing reads the same filter and the same read: its Now holds exactly the list's Now; nothing is sent on switching; a title opens the idea.
        // The live stream is kept out of this page, so every read counted is the page's own: the Ideas page watches from the start, so a stream that answers after it (a busy machine) owes it a catch-up read, and the flows beside this one post ideas on this board. Without EventSource the page opens no stream; a route on /live would turn on interception for every request, and under load the board's answer then lost its body.
        await page.addInitScript(() => {
          delete (window as { EventSource?: unknown }).EventSource;
        });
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
        // No count anywhere: in Briefing's own words (its heads, leads and meta lines; not people's sentences or the ideas' titles), once the days and the shares are taken out, no digit is left.
        const briefed = (
          await page.locator('app-briefing').evaluate((node) => {
            const own = node.cloneNode(true) as HTMLElement;
            own.querySelectorAll('.say, a[href^="/issues/"]').forEach((words) => words.remove());
            return own.textContent ?? '';
          })
        )
          .replace(/\d+%/g, '')
          .replace(
            /\b\d{1,2} (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*( \d{4})?/g,
            '',
          );
        expect(briefed).not.toMatch(/\d/);
        await noSideScroll(page);
        await checkAccessibility(page, `Briefing at ${width}`);
        // A plain click previews the idea beside Briefing from 900 px (issue preview plan 4b.2); Enter on the title goes to its page, as a tap does at 390.
        if (width < 900) await section.getByRole('link', { name: SHIFT }).click();
        else {
          await section.getByRole('link', { name: SHIFT }).focus();
          await page.keyboard.press('Enter');
        }
        await expect(page).toHaveURL(new RegExp(`/issues/${shift.key}$`));
      } finally {
        await takeBack(page, posts);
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
    // Levels picked from what the board says now, each unlike the ones before it (no label inside another, as "High" in "Very high", whatever the case), so a run stopped half-way leaves the next one a pick that sends a PATCH. The row draws a level's word in lower case (the board's options are written "Very high").
    const labels = impact.options.map((option) => option.label);
    const drawn = (label: string) => label.toLocaleLowerCase();
    const unlike = (...taken: string[]) =>
      labels.find(
        (label) =>
          !taken.some(
            (each) => drawn(each).includes(drawn(label)) || drawn(label).includes(drawn(each)),
          ),
      )!;
    const mine = unlike(was);
    const second = unlike(was, mine);
    const refused = unlike(mine, second);
    const row = page.locator(`li[data-key="${shift.key}"]`);
    const patched = () => answerTo(page, 'PATCH', new RegExp(`/issues/${shift.key}$`));

    // The owner: Piotr, saved with the row's version, kept after a reload, then Jan S. again.
    await row.locator('[data-slot="owner"] button').first().click();
    let saved = patched();
    await page.getByRole('option', { name: 'Piotr', exact: true }).click();
    expect((await saved).request().postDataJSON()).toMatchObject({ version: shift.version });
    expect((await saved).ok()).toBe(true);
    await expect(row.locator('[data-slot="owner"]')).toContainText('Piotr');
    await expect(page.locator('app-toasts .toast')).toHaveCount(0);
    await openList(page);
    await expect(row.locator('[data-slot="owner"]')).toContainText('Piotr');
    await row.locator('[data-slot="owner"] button').first().click();
    saved = patched();
    await page.getByRole('option', { name: 'Jan S. (you)', exact: true }).click();
    expect((await saved).ok()).toBe(true);
    await expect(row.locator('[data-slot="owner"]')).toContainText('Jan S.');

    // Impact: another level, saved with nothing said (no toast, as the rail saves a property), kept after a reload.
    const impactSlot = row.locator(`[data-slot="${impact.id}"]`);
    await impactSlot.locator('button').first().click();
    saved = patched();
    await page.getByRole('option', { name: mine, exact: true }).click();
    expect((await saved).ok()).toBe(true);
    await expect(impactSlot).toContainText(drawn(mine));
    await expect(page.locator('app-toasts .toast')).toHaveCount(0);
    await openList(page);
    await expect(impactSlot).toContainText(drawn(mine));

    // A 409: a second page changes Impact first; this page's save is refused, says so, and draws their change.
    const other = await ctx.newPage();
    await openList(other);
    const otherSlot = other.locator(`li[data-key="${shift.key}"] [data-slot="${impact.id}"]`);
    await otherSlot.locator('button').first().click();
    const theirs = answerTo(other, 'PATCH', new RegExp(`/issues/${shift.key}$`));
    await other.getByRole('option', { name: second, exact: true }).click();
    expect((await theirs).ok()).toBe(true);
    await other.close();
    await impactSlot.locator('button').first().click();
    saved = patched();
    await page.getByRole('option', { name: refused, exact: true }).click();
    expect((await saved).status()).toBe(409);
    await expect(
      page.getByText('Someone changed this idea meanwhile; it shows their change now.'),
    ).toBeVisible();
    await expect(impactSlot).toContainText(drawn(second));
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
