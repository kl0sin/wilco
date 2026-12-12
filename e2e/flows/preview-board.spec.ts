import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import { moving } from '../motion.js';
import { stampNow } from '../stamp.js';
import { heldAtMost } from '../issues.js';

// Issue preview plan, task 3.3: the board's modal. A plain click on a card opens the issue in a modal over the dimmed board, drawn by the page's own container, its box by the rule against the measured sheet and lane heads; J and K walk the lane, ← → cross the lanes, a change moves the card behind the veil, Escape, the veil, Back and a reload behave, and below 900 px a tap goes to the page. Its own project (a key new on every run), so a run on the same database never meets another's. Invented data only.
const run = stampNow().toString(36).toUpperCase().slice(-6);
const DSP = `PB${run}`;
const TOM = { email: `tom.${run.toLowerCase()}@example.com`, name: `Tom R. ${run}` };
const ANNA = { email: 'anna@example.com', name: 'Anna K.' };
/** Created in this order; the first four wait in To do, the last three are in progress. */
const TITLES = [
  'Retry queue stalls after 200 photos',
  'Keep the map tiles for the whole route',
  'Depot handover checklist on the tablet',
  'Night shift sees yesterday’s pick list',
  'Driver app drops the route after a phone call',
  'Show the depot floor map on the tablet',
  'Signature pad freezes on the older tablets',
] as const;
const keys: string[] = [];

const origin = (page: Page) => ({ origin: new URL(page.url()).origin });

async function signIn(page: Page, who: { email: string; name: string }): Promise<void> {
  await page.goto('/sign-in');
  await page.getByLabel('Email', { exact: true }).fill(who.email);
  await page.getByLabel('Name', { exact: true }).fill(who.name);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
}

/** A person's own page, signed in, at a width; touch at 390. */
async function as(
  browser: Browser,
  who: { email: string; name: string },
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

const card = (page: Page, key: string) => page.locator(`li[data-key="${key}"] a[data-peek]`);
const modal = (page: Page) => page.locator('.wl-issue-modal section.modal');
const modalTitle = (page: Page) => modal(page).locator('h2.title');
const said = (page: Page) =>
  page.evaluate(() => document.getElementById('wl-announcer')?.textContent ?? '');
const peekOf = (page: Page) => new URL(page.url()).searchParams.get('peek');
const focused = (page: Page) =>
  page.evaluate(() => {
    const at = document.activeElement;
    if (!at || at === document.body) return 'body';
    if (at.matches('section.modal')) return 'modal';
    return (at as HTMLElement).dataset['peek'] ?? at.getAttribute('aria-label') ?? at.tagName;
  });
const answered = (page: Page, method: string, path: string) =>
  page.waitForResponse(
    (response) => response.request().method() === method && response.url().includes(path),
  );
/** The lanes as the board draws them: each open lane's name and its cards' keys in order. */
const lanes = (page: Page) =>
  page.locator('app-board-column').evaluateAll((columns) =>
    columns.map((column) => ({
      name: column.querySelector('h2 .name')?.textContent?.trim() ?? '',
      keys: [...column.querySelectorAll<HTMLElement>('li[data-key]')].map(
        (li) => li.dataset['key']!,
      ),
    })),
  );
const laneOf = async (page: Page, key: string) =>
  (await lanes(page)).find((lane) => lane.keys.includes(key))?.name;

async function openBoard(page: Page): Promise<void> {
  await page.goto(`/projects/${DSP}/board?scope=open`);
  await expect(page.getByRole('heading', { level: 1, name: 'Board' })).toBeVisible();
  await expect(card(page, keys[0]!)).toBeVisible();
}

/** Opens the modal on `key` and waits for its issue: by Space on the focused card, so a press made in the modal at once is not the click's double click; `click` for a plain click. */
async function peek(page: Page, key: string, how: 'space' | 'click' = 'space'): Promise<void> {
  if (how === 'click') await card(page, key).click();
  else {
    await card(page, key).focus();
    await page.keyboard.press(' ');
  }
  await expect(page).toHaveURL(new RegExp(`[?&]peek=${key}$`));
  await expect(modalTitle(page)).toHaveText(TITLES[keys.indexOf(key)]!);
  await expect(modal(page).locator('app-details-rail')).toBeVisible();
}

/** The modal's box against the rule (design, "The modal on the board"), from the sheet and the lane heads as measured now. */
const boxAgainstRule = (page: Page) =>
  page.evaluate(() => {
    const box = document.querySelector('.wl-issue-modal')!.getBoundingClientRect();
    const sheet = document.querySelector('main')!.getBoundingClientRect();
    const heads = Math.max(
      ...[...document.querySelectorAll('app-board-column h2.head')].map(
        (head) => head.getBoundingClientRect().bottom,
      ),
    );
    const width = Math.min(1160, sheet.width - 48);
    // 12 under the lane heads while that leaves the box 400 tall; on a shorter window no lower than 30 %.
    const under = Math.max(16, heads + 12);
    const top = Math.round(
      innerHeight - under - 16 >= 400 ? under : Math.max(16, Math.min(under, innerHeight * 0.3)),
    );
    const want = {
      left: Math.round(sheet.left + (sheet.width - width) / 2),
      top,
      width: Math.round(width),
      height: Math.round(innerHeight - top - 16),
    };
    const got = {
      left: Math.round(box.left),
      top: Math.round(box.top),
      width: Math.round(box.width),
      height: Math.round(box.height),
    };
    const rail = document
      .querySelector('.wl-issue-modal app-details-rail')!
      .getBoundingClientRect();
    const title = document.querySelector<HTMLElement>('.wl-issue-modal h2.title')!;
    return {
      off: Math.max(
        ...(Object.keys(want) as (keyof typeof want)[]).map((k) => Math.abs(want[k] - got[k])),
      ),
      columns: rail.left > title.getBoundingClientRect().left + 100 ? 2 : 1,
      wide: got.width >= 960,
      title: getComputedStyle(title).fontSize,
      sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });

test.describe('the board’s modal', () => {
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(180_000);
    const anna = await as(browser, ANNA);
    const tom = await as(browser, TOM);
    const page = anna.page;
    const post = async (path: string, data: object) => {
      const response = await page.request.post(`/api/v1${path}`, { data, headers: origin(page) });
      expect(response.ok(), path).toBe(true);
      return (await response.json()) as { key: string; version: number };
    };
    await post('/projects', {
      key: DSP,
      name: `Dispatch ${run}`,
      template: 'software',
      visibility: 'organisation',
    });
    const project = (await (await page.request.get(`/api/v1/projects/${DSP}`)).json()) as {
      statuses: { id: string; name: string }[];
    };
    const progress = project.statuses.find((status) => status.name === 'In progress')!.id;
    for (const [i, title] of TITLES.entries()) {
      const issue = await post(`/projects/${DSP}/issues`, { title });
      keys.push(issue.key);
      if (i >= 4)
        await post(`/issues/${issue.key}/transition`, {
          toStatusId: progress,
          version: issue.version,
        });
    }
    // The first issue blocks the second: a link followed inside the modal.
    await post(`/issues/${keys[0]}/links`, { as: 'blocks', other: keys[1] });
    const me = (await (await tom.page.request.get('/api/v1/me')).json()) as {
      user: { id: string };
    };
    const member = await page.request.put(`/api/v1/projects/${DSP}/members/${me.user.id}`, {
      data: { role: 'Member' },
      headers: origin(page),
    });
    expect(member.ok()).toBe(true);
    await anna.context.close();
    await tom.context.close();
  });

  for (const colorScheme of ['light', 'dark'] as const)
    test(`a plain click opens the modal, its box the rule at 1440, 1280, 1100 and 1000, ${colorScheme}; Tab stays inside; Escape closes to the card`, async ({
      browser,
    }) => {
      test.setTimeout(120_000);
      const { context, page } = await as(browser, TOM, 1440, { colorScheme });
      const key = keys[0]!;
      for (const width of [1440, 1280, 1100, 1000]) {
        await page.setViewportSize({ width, height: 900 });
        await openBoard(page);
        await peek(page, key, 'click');
        expect(await focused(page), `focus at ${width}`).toBe('modal');
        await expect(page.getByRole('dialog', { name: `Preview of ${key}` })).toBeVisible();
        const measured = await boxAgainstRule(page);
        expect(measured, `the box at ${width}`).toEqual({
          off: 0,
          columns: measured.wide ? 2 : 1,
          wide: width >= 1280,
          title: '44px',
          sideways: 0,
        });
        await modal(page).focus();
        await page.keyboard.press('Escape');
        await expect(page).toHaveURL(new RegExp(`/projects/${DSP}/board\\?scope=open$`));
        await expect(modal(page)).toHaveCount(0);
        expect(await focused(page)).toBe(key);
      }
      // The same rule with the document's scroll bar taking its room.
      await page.setViewportSize({ width: 1440, height: 900 });
      await openBoard(page);
      await page.addStyleTag({ content: 'html { overflow-y: scroll !important; }' });
      await peek(page, key, 'click');
      expect((await boxAgainstRule(page)).off).toBe(0);
      // Tab and Shift+Tab stay inside the modal.
      for (let i = 0; i < 30; i++) await page.keyboard.press('Tab');
      expect(await page.evaluate(() => !!document.activeElement?.closest('.wl-issue-modal'))).toBe(
        true,
      );
      for (let i = 0; i < 5; i++) await page.keyboard.press('Shift+Tab');
      expect(await page.evaluate(() => !!document.activeElement?.closest('.wl-issue-modal'))).toBe(
        true,
      );
      await checkAccessibility(page, `the modal open, ${colorScheme}`);
      // Page Down and Home on the dialog element scroll the modal's body (design, "Keyboard").
      await page.setViewportSize({ width: 1440, height: 600 });
      await modal(page).focus();
      const scrolled = () =>
        modal(page)
          .locator('.modal-body')
          .evaluate((body) => ({
            top: body.scrollTop,
            room: body.scrollHeight - body.clientHeight,
          }));
      await expect.poll(async () => (await scrolled()).room).toBeGreaterThan(0);
      await page.keyboard.press('PageDown');
      await expect.poll(async () => (await scrolled()).top).toBeGreaterThan(0);
      await page.keyboard.press('Home');
      await expect.poll(async () => (await scrolled()).top).toBe(0);
      expect(await focused(page)).toBe('modal');
      await context.close();
    });

  test('J and K walk the lane, → and ← cross the lanes, the edges are said, and the board’s keys stay silent behind it', async ({
    browser,
  }) => {
    const { context, page } = await as(browser, TOM);
    await openBoard(page);
    const drawn = (await lanes(page)).filter((lane) => lane.keys.length);
    const todo = drawn[0]!;
    const next = drawn[1]!;
    await peek(page, todo.keys[0]!);
    await modal(page).focus();
    await page.keyboard.press('k');
    await expect.poll(() => said(page)).toBe(`${todo.keys[0]} is the first card in ${todo.name}.`);
    await page.keyboard.press('j');
    await expect(page).toHaveURL(new RegExp(`peek=${todo.keys[1]}$`));
    await expect(modalTitle(page)).toHaveText(TITLES[keys.indexOf(todo.keys[1]!)]!);
    await expect.poll(() => said(page)).toContain(`Preview of ${todo.keys[1]}, `);
    await page.keyboard.press('ArrowRight');
    await expect(page).toHaveURL(
      new RegExp(`peek=${next.keys[Math.min(1, next.keys.length - 1)]}$`),
    );
    // The walk's sentence comes once the issue is drawn: wait for this one, not the J's for the same card.
    await page.evaluate(() => (document.getElementById('wl-announcer')!.textContent = ''));
    await page.keyboard.press('ArrowLeft');
    await expect(page).toHaveURL(
      new RegExp(`peek=${todo.keys[Math.min(1, todo.keys.length - 1)]}$`),
    );
    await expect
      .poll(() => said(page))
      .toContain(`Preview of ${todo.keys[Math.min(1, todo.keys.length - 1)]}, `);
    await page.keyboard.press('ArrowLeft');
    await expect.poll(() => said(page)).toBe('No lane further left.');
    // ← → in a field move its caret, not the lane.
    await modalTitle(page).click();
    const field = modal(page).getByRole('textbox', { name: 'Title' });
    await expect(field).toBeFocused();
    const before = peekOf(page);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowLeft');
    expect(peekOf(page)).toBe(before);
    await page.keyboard.press('Escape');
    await expect(field).toHaveCount(0);
    // ← → on Activity's filter leave the lane alone.
    const filter = modal(page).getByRole('button', { name: 'Comments', exact: true });
    await filter.focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowLeft');
    expect(peekOf(page)).toBe(before);
    // Mod+K does nothing while the modal is open.
    await modal(page).focus();
    await page.keyboard.press('ControlOrMeta+k');
    await expect(page.getByRole('dialog')).toHaveCount(1);
    await context.close();
  });

  test('Send to moves the card behind the veil, said and not toasted; Closed asks in the inline move panel; E edits in the modal; Escape’s ladder', async ({
    browser,
  }) => {
    test.setTimeout(90_000);
    const { context, page } = await as(browser, TOM);
    const key = keys[2]!;
    await openBoard(page);
    const from = await laneOf(page, key);
    await peek(page, key);
    const sendTo = modal(page).getByRole('button', { name: /^Send to / });
    const to = ((await sendTo.textContent()) ?? '').replace(/^\s*Send to\s*/, '').trim();
    let save = answered(page, 'POST', `/issues/${key}/transition`);
    await sendTo.click();
    expect((await save).ok()).toBe(true);
    await expect.poll(() => said(page)).toBe(`Moved ${key} to ${to}.`);
    await expect(page.getByRole('status').filter({ hasText: key })).toHaveCount(0);
    await expect.poll(() => laneOf(page, key)).toBe(to);
    expect(to).not.toBe(from);

    // A status with resolutions opens the inline move panel under the status row, never the board's own dialog.
    await modal(page).locator('[id$="status-button"]').click();
    await page.getByRole('menuitem', { name: 'Closed' }).click();
    await expect(modal(page).locator('app-move-panel')).toBeVisible();
    await expect(page.locator('.board-move')).toHaveCount(0);
    // Escape's ladder: the panel cancels, then the modal closes.
    await page.keyboard.press('Escape');
    await expect(modal(page).locator('app-move-panel')).toHaveCount(0);
    await expect(modal(page)).toBeVisible();

    // E opens the description editor in the modal; Escape keeps the draft and the modal stays; Escape again closes it.
    await modal(page).focus();
    await page.keyboard.press('e');
    const editor = modal(page).getByRole('textbox', { name: 'Description', exact: true });
    await expect(editor).toBeFocused();
    await page.keyboard.type('Seen at the depot.');
    await page.keyboard.press('Escape');
    await expect(modal(page).getByText('Draft kept')).toBeVisible();
    await expect(modal(page)).toBeVisible();
    // A menu of the rail closes first, then the modal.
    await modal(page)
      .getByRole('button', { name: /^Priority: / })
      .click();
    await expect(page.getByRole('listbox')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('listbox')).toHaveCount(0);
    await expect(modal(page)).toBeVisible();
    await modal(page).focus();
    await page.keyboard.press('Escape');
    await expect(modal(page)).toHaveCount(0);
    await expect.poll(() => focused(page)).toBe(key);
    await context.close();
  });

  test('a followed link pushes a step that Back walks back within the modal; the veil’s click closes, a press that travels does not; a reload reopens', async ({
    browser,
  }) => {
    const { context, page } = await as(browser, TOM);
    await openBoard(page);
    await peek(page, keys[0]!, 'click');
    // A link removed in the modal: its toast stands above the veil, inside the dialog, and its Undo is pressed with the pointer and reached by Tab (review 5).
    const removed = answered(page, 'DELETE', `/issues/${keys[0]}/links/`);
    await modal(page)
      .getByRole('button', { name: `Remove the link to ${keys[1]}` })
      .click();
    expect((await removed).ok()).toBe(true);
    const dialog = page.getByRole('dialog', { name: `Preview of ${keys[0]}` });
    const toast = dialog.getByRole('status').filter({ hasText: `Removed the link to ${keys[1]}.` });
    await expect(toast).toBeVisible();
    const undo = toast.getByRole('button', { name: 'Undo' });
    const hit = await undo.evaluate((button) => {
      const box = button.getBoundingClientRect();
      return (
        document
          .elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
          ?.closest('button') === button
      );
    });
    expect(hit).toBe(true);
    for (let i = 0; i < 80 && !(await undo.evaluate((b) => b === document.activeElement)); i++)
      await page.keyboard.press('Tab');
    await expect(undo).toBeFocused();
    const restored = answered(page, 'POST', `/issues/${keys[0]}/links`);
    await undo.click();
    expect((await restored).ok()).toBe(true);
    await modal(page)
      .getByRole('link', { name: new RegExp(TITLES[1]) })
      .click();
    await expect(page).toHaveURL(new RegExp(`peek=${keys[1]}$`));
    await expect(modalTitle(page)).toHaveText(TITLES[1]);
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`peek=${keys[0]}$`));
    await expect(modalTitle(page)).toHaveText(TITLES[0]);
    await page.goBack();
    await expect(modal(page)).toHaveCount(0);
    await page.goForward();
    await expect(modalTitle(page)).toHaveText(TITLES[0]);

    // The veil: a press that travels does nothing, a click closes.
    const veil = page.locator('.wl-issue-veil');
    const area = (await veil.boundingBox())!;
    await page.mouse.move(area.x + area.width - 12, area.y + 60);
    await page.mouse.down();
    await page.mouse.move(area.x + area.width - 60, area.y + 90, { steps: 6 });
    await page.mouse.up();
    await expect(modal(page)).toBeVisible();
    await page.mouse.click(area.x + area.width - 12, area.y + 60);
    await expect(modal(page)).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`/projects/${DSP}/board\\?scope=open$`));

    // A reload of a ?peek opens the modal again, focus on it.
    await page.goto(`/projects/${DSP}/board?scope=open&peek=${keys[3]}`);
    await expect(modalTitle(page)).toHaveText(TITLES[3]);
    await expect.poll(() => focused(page)).toBe('modal');
    // The board read again under the open modal: the modal keeps its issue. Since live updates the board keeps no visibilitychange read of its own (live updates design, decision 8): a change to another card, whose nudge reads the board, is that read.
    const read = answered(page, 'GET', `/projects/${DSP}/board`);
    const commented = await page.request.post(`/api/v1/issues/${keys[0]}/comments`, {
      data: { body: 'The map tiles load from the depot cache.' },
      headers: origin(page),
    });
    expect(commented.status()).toBe(201);
    expect((await read).ok()).toBe(true);
    await expect(modalTitle(page)).toHaveText(TITLES[3]);
    expect(peekOf(page)).toBe(keys[3]);
    // Open goes to the page, and Back returns to the board without the modal.
    await modal(page)
      .getByRole('button', { name: `Open ${keys[3]}` })
      .click();
    await expect(page).toHaveURL(new RegExp(`/issues/${keys[3]}$`));
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`/projects/${DSP}/board\\?scope=open$`));
    await expect(modal(page)).toHaveCount(0);
    await context.close();
  });

  test('Delete issue… closes the modal, its toast offers Undo, and Undo opens the modal on it again', async ({
    browser,
  }) => {
    const { context, page } = await as(browser, ANNA);
    const key = keys[6]!;
    await openBoard(page);
    await peek(page, key);
    // One "⋯" in a frame (polish 2, point 2): the key line draws none; Delete issue… stands in the head's More for the preview, after the click setting.
    await expect(modal(page).getByRole('button', { name: `More for ${key}` })).toHaveCount(0);
    await modal(page).getByRole('button', { name: 'More for the preview' }).click();
    await page.getByRole('menuitem', { name: 'Delete issue…' }).click();
    const confirm = page.getByRole('dialog', { name: `Delete ${key}?` });
    await confirm.getByRole('button', { name: 'Delete issue' }).click();
    await expect(page).toHaveURL(new RegExp(`/projects/${DSP}/board\\?scope=open$`));
    await expect(page.getByRole('status').filter({ hasText: `${key} deleted.` })).toBeVisible();
    await expect(card(page, key)).toHaveCount(0);
    await expect.poll(() => focused(page)).not.toBe('body');
    const restore = answered(page, 'POST', `/issues/${key}/restore`);
    await page.getByRole('button', { name: 'Undo' }).click();
    expect((await restore).ok()).toBe(true);
    await expect(page).toHaveURL(new RegExp(`peek=${key}$`));
    await expect(modalTitle(page)).toHaveText(TITLES[6]);
    await context.close();
  });

  test('with nothing open the board’s J is Next changed, and no drag starts on the veil', async ({
    browser,
  }) => {
    const anna = await as(browser, ANNA);
    const { context, page } = await as(browser, TOM);
    // A first visit is stamped once the whole board was shown; a change by someone else after it is marked on the next.
    const stamp = answered(page, 'POST', `/projects/${DSP}/board/visit`);
    await openBoard(page);
    await stamp;
    const key = keys[5]!;
    const issue = (await (await anna.page.request.get(`/api/v1/issues/${key}`)).json()) as {
      version: number;
    };
    const change = await anna.page.request.patch(`/api/v1/issues/${key}`, {
      data: { version: issue.version, priority: 'high' },
      headers: origin(anna.page),
    });
    expect(change.ok()).toBe(true);
    await anna.context.close();
    await openBoard(page);
    await card(page, keys[0]!).focus();
    await page.keyboard.press('j');
    await expect.poll(() => focused(page)).toBe(key);
    expect(peekOf(page)).toBeNull();
    await expect(modal(page)).toHaveCount(0);
    // A press on the veil that travels like a drag moves no card.
    const lane = await laneOf(page, keys[0]!);
    await peek(page, keys[0]!);
    const veil = (await page.locator('.wl-issue-veil').boundingBox())!;
    await page.mouse.move(veil.x + veil.width - 12, veil.y + 60);
    await page.mouse.down();
    await page.mouse.move(veil.x + veil.width - 200, veil.y + 300, { steps: 10 });
    await page.mouse.up();
    await expect(page.locator('.dragging, [data-lifted]')).toHaveCount(0);
    expect(await laneOf(page, keys[0]!)).toBe(lane);
    await context.close();
  });

  test('loading: the veil and the box answer at once, the header stands from the card, axe finds nothing', async ({
    browser,
  }) => {
    const { context, page } = await as(browser, TOM);
    const key = keys[1]!;
    await openBoard(page);
    let release = () => undefined as void;
    const held = new Promise<void>((done) => (release = done));
    await page.route(`**/api/v1/issues/${key}`, async (route) => {
      await heldAtMost(held);
      await route.continue();
    });
    await card(page, key).click();
    await expect(modal(page)).toBeVisible();
    await expect(modalTitle(page)).toHaveText(TITLES[1]);
    await checkAccessibility(page, 'the modal loading');
    release();
    await expect(modal(page).locator('app-details-rail')).toBeVisible();
    await context.close();
  });

  test('motion: nothing runs under reduced motion; otherwise the opening and the closing are caught mid-way in opacity or a transform, never a width', async ({
    browser,
  }) => {
    const reduced = await as(browser, TOM, 1440, { reducedMotion: 'reduce' });
    await openBoard(reduced.page);
    await peek(reduced.page, keys[0]!, 'click');
    expect(await moving(reduced.page)).toEqual([]);
    await reduced.page.keyboard.press('j');
    await expect(reduced.page).toHaveURL(new RegExp(`peek=${keys[1]}$`));
    expect(await moving(reduced.page)).toEqual([]);
    await reduced.page.keyboard.press('Escape');
    await expect(modal(reduced.page)).toHaveCount(0);
    expect(await moving(reduced.page)).toEqual([]);
    await reduced.context.close();

    const { context, page } = await as(browser, TOM);
    await openBoard(page);
    await page.evaluate(() => {
      const hold = (event: Event) =>
        (event.target as Element).getAnimations().forEach((animation) => animation.pause());
      document.addEventListener('animationstart', hold, true);
      document.addEventListener('transitionrun', hold, true);
    });
    const still = (share: number) =>
      page.evaluate((at) => {
        const box = document.querySelector<HTMLElement>('.wl-issue-modal section.modal')!;
        const veil = document.querySelector<HTMLElement>('.wl-issue-veil');
        for (const animation of [...box.getAnimations(), ...(veil?.getAnimations() ?? [])]) {
          animation.pause();
          animation.currentTime = Number(animation.effect?.getTiming().duration) * at;
        }
        const style = getComputedStyle(box);
        return {
          opacity: Number(style.opacity),
          transform: style.transform,
          width: Math.round(box.getBoundingClientRect().width),
        };
      }, share);
    // The box's width at rest, by the rule: a motion never changes it.
    let rest = 0;
    const midway = (shot: { opacity: number; transform: string; width: number }) =>
      (shot.opacity < 1 || !['none', 'matrix(1, 0, 0, 1, 0, 0)'].includes(shot.transform)) &&
      shot.width === rest;
    await card(page, keys[0]!).click();
    await expect(modal(page)).toBeAttached();
    rest = await page.evaluate(() =>
      Math.round(
        Math.min(1160, document.querySelector('main')!.getBoundingClientRect().width - 48),
      ),
    );
    for (const share of [0.25, 0.6])
      expect(midway(await still(share)), `opening at ${share}`).toBe(true);
    await page.evaluate(() =>
      document.getAnimations().forEach((animation) => {
        if (animation.effect?.getComputedTiming().iterations !== Infinity) animation.finish();
      }),
    );
    await expect(modalTitle(page)).toBeVisible();
    await modal(page).focus();
    await page.keyboard.press('Escape');
    await expect(page.locator('.wl-issue-modal section.modal.out')).toBeAttached();
    for (const share of [0.25, 0.6])
      expect(midway(await still(share)), `closing at ${share}`).toBe(true);
    await context.close();
  });

  test('at 390 with touch a tap goes to the page, and a pasted peek opens the page with the board under it', async ({
    browser,
  }) => {
    const { context, page } = await as(browser, TOM, 390);
    const key = keys[3]!;
    await page.goto(`/projects/${DSP}/board?scope=open`);
    await expect(card(page, key)).toBeVisible();
    await card(page, key).tap();
    await expect(page).toHaveURL(new RegExp(`/issues/${key}$`));
    await page.goto(`/projects/${DSP}/board?scope=open&peek=${key}`);
    await expect(page).toHaveURL(new RegExp(`/issues/${key}$`));
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`/projects/${DSP}/board\\?scope=open$`));
    await context.close();
  });
});
