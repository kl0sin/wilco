import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import { moving } from '../motion.js';

// Issue preview plan, task 2a.6: the pane on the issue list. A plain click previews, the issue is drawn and edited by the page's own parts, J and K walk, the address carries ?peek, Back and a reload behave, and below 900 px a tap goes to the page. Its own projects (Dispatch and a private Depot floor, keys new on every run), so a run on the same database never meets another's. Invented data only.
const run = Date.now().toString(36).toUpperCase().slice(-6);
const DSP = `PV${run}`;
const DPF = `PF${run}`;
const PIOTR = { email: `piotr.${run.toLowerCase()}@example.com`, name: `Piotr ${run}` };
const ANNA = { email: 'anna@example.com', name: 'Anna K.' };
/** Created oldest first; the list shows the newest change first. */
const TITLES = [
  'Night shift sees yesterday’s pick list',
  'Depot handover checklist on the tablet',
  'Show the depot floor map on the tablet',
  'Keep the map tiles for the whole route',
  'Retry queue stalls after 200 photos',
  'Driver app drops the route after a phone call',
] as const;
const EPIC = 'Driver app works offline in tunnels and car parks';
const keys: Record<string, string> = {};
let epicKey = '';
let hiddenKey = '';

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

const row = (page: Page, key: string) => page.locator(`a[data-peek="${key}"]`);
const pane = (page: Page) => page.getByRole('region', { name: /^Preview of / });
const paneTitle = (page: Page) => pane(page).locator('h2.title');
const said = (page: Page) =>
  page.evaluate(() => document.getElementById('wl-announcer')?.textContent ?? '');
const peekOf = (page: Page) => new URL(page.url()).searchParams.get('peek');
const focused = (page: Page) =>
  page.evaluate(() => {
    const at = document.activeElement;
    return !at || at === document.body
      ? 'body'
      : ((at as HTMLElement).dataset['peek'] ?? at.getAttribute('aria-label') ?? at.tagName);
  });
const answered = (page: Page, method: string, path: string) =>
  page.waitForResponse(
    (response) => response.request().method() === method && response.url().includes(path),
  );

async function openList(page: Page): Promise<void> {
  await page.goto(`/projects/${DSP}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Issues' })).toBeVisible();
  await expect(row(page, keys[TITLES[0]]!)).toBeVisible();
}

/** Opens the pane on `key` and waits for its issue: by Space on the focused row, so a press made in the pane at once is not the click's double click (which goes to the page within 500 ms, design "What each gesture does"); `click` for a plain click. */
async function peek(
  page: Page,
  key: string,
  title: string,
  how: 'space' | 'click' = 'space',
): Promise<void> {
  if (how === 'click') await row(page, key).click();
  else {
    await row(page, key).focus();
    await page.keyboard.press(' ');
  }
  await expect(page).toHaveURL(new RegExp(`[?&]peek=${key}$`));
  await expect(paneTitle(page)).toHaveText(title);
}

/** The pane's box against the sheet's (`main`): flush with its right edge, its top or the window's, its bottom or the window's. */
const docking = (page: Page) =>
  page.evaluate(() => {
    const box = document.querySelector('.wl-issue-preview section')!.getBoundingClientRect();
    const sheet = document.querySelector('main')!.getBoundingClientRect();
    const card = document.querySelector('app-issue-list .wl-card')!.getBoundingClientRect();
    return {
      width: Math.round(box.width),
      right: Math.round(sheet.right - box.right),
      top: Math.round(box.top - Math.max(0, sheet.top)),
      bottom: Math.round(Math.min(innerHeight, sheet.bottom) - box.bottom),
      cardEnd: Math.round(box.left - card.right),
      sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });

test.describe('the pane on the issue list', () => {
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(180_000);
    const anna = await as(browser, ANNA);
    const piotr = await as(browser, PIOTR);
    const page = anna.page;
    const post = async (path: string, data: object) => {
      const response = await page.request.post(`/api/v1${path}`, { data, headers: origin(page) });
      expect(response.ok(), path).toBe(true);
      return (await response.json()) as { key: string; id: string };
    };
    await post('/projects', {
      key: DSP,
      name: `Dispatch ${run}`,
      template: 'software',
      visibility: 'organisation',
    });
    await post('/projects', {
      key: DPF,
      name: `Depot floor ${run}`,
      template: 'simple',
      visibility: 'private',
    });
    hiddenKey = (
      await post(`/projects/${DPF}/issues`, { title: 'Dock door scanner drops the route id' })
    ).key;
    const project = (await (await page.request.get(`/api/v1/projects/${DSP}`)).json()) as {
      types: { id: string; level: string }[];
    };
    epicKey = (
      await post(`/projects/${DSP}/issues`, {
        title: EPIC,
        typeId: project.types.find((type) => type.level === 'epic')!.id,
      })
    ).key;
    for (const title of TITLES)
      keys[title] = (await post(`/projects/${DSP}/issues`, { title })).key;
    const { today } = (await (
      await page.request.get(`/api/v1/projects/${DSP}/sprints`)
    ).json()) as {
      today: string;
    };
    await post(`/projects/${DSP}/sprints`, { startDate: today });
    const me = (await (await piotr.page.request.get('/api/v1/me')).json()) as {
      user: { id: string };
    };
    const member = await page.request.put(`/api/v1/projects/${DSP}/members/${me.user.id}`, {
      data: { role: 'Member' },
      headers: origin(page),
    });
    expect(member.ok()).toBe(true);
    await anna.context.close();
    await piotr.context.close();
  });

  test('a plain click opens the pane docked into the sheet, and every edit in it is answered as the page answers it, its row patched', async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const { context, page } = await as(browser, PIOTR);
    const key = keys[TITLES[4]]!;
    await openList(page);
    await peek(page, key, TITLES[4]);
    expect(await focused(page)).toBe(key);
    await expect(row(page, key)).toHaveAttribute('aria-current', 'true');
    await expect
      .poll(() => docking(page))
      .toEqual({
        width: 420,
        right: 0,
        top: 0,
        bottom: 0,
        cardEnd: 0,
        sideways: 0,
      });
    await expect
      .poll(() => said(page))
      .toBe(`Preview of ${key}, ${TITLES[4]}. Tab moves into it, Escape closes it.`);

    // The title: a click opens its field, Enter saves; the row says the new title.
    const renamed = 'Retry queue stalls after 300 photos';
    await paneTitle(page).click();
    const title = pane(page).getByRole('textbox', { name: 'Title' });
    await expect(title).toBeFocused();
    await title.fill(renamed);
    let save = answered(page, 'PATCH', `/issues/${key}`);
    await page.keyboard.press('Enter');
    expect((await save).ok()).toBe(true);
    await expect(row(page, key)).toContainText(renamed);

    // Send to, then Closed through the move panel with a resolution.
    const sendTo = pane(page).getByRole('button', { name: /^Send to / });
    save = answered(page, 'POST', `/issues/${key}/transition`);
    await sendTo.click();
    expect((await save).ok()).toBe(true);
    await expect.poll(() => said(page)).toMatch(new RegExp(`^Moved ${key} to `));
    // Details: the priority, the assignee, the size, the sprint and the labels, each once.
    const details = pane(page).getByRole('complementary', { name: 'Details' });
    const pick = async (button: RegExp, option: string | RegExp, write: [string, string]) => {
      await details.getByRole('button', { name: button }).click();
      const done = answered(page, ...write);
      await page.getByRole('option', { name: option }).first().click();
      expect((await done).ok(), String(option)).toBe(true);
    };
    await pick(/^Priority: /, /^High$/, ['PATCH', `/issues/${key}`]);
    await pick(/^Assignee: /, new RegExp(`^${PIOTR.name}`), ['PATCH', `/issues/${key}`]);
    await pick(/^Size: /, /^Medium$/, ['PATCH', `/issues/${key}`]);
    await pick(/^Sprint: /, /^Sprint 1 · active$/, ['POST', `/projects/${DSP}/order`]);
    await details.getByRole('button', { name: 'Edit labels' }).click();
    await expect(details.getByRole('textbox', { name: 'Labels' })).toBeFocused();
    await page.keyboard.type('offline');
    save = answered(page, 'PATCH', `/issues/${key}`);
    await page.keyboard.press('Enter');
    expect((await save).ok()).toBe(true);
    await expect(details.getByText('offline', { exact: true })).toBeVisible();
    // The row says what the pane saved: the assignee and the size.
    await expect(row(page, key).locator('xpath=ancestor::li[1]')).toContainText(
      `Assigned to ${PIOTR.name}`,
    );

    // The parent, with its toast and Undo.
    await details.getByRole('button', { name: 'Parent: None' }).click();
    await expect(page.getByRole('listbox')).toBeVisible();
    await page.keyboard.type('tunnels');
    await expect(page.getByRole('option', { name: new RegExp(EPIC) })).toBeVisible();
    save = answered(page, 'POST', `/projects/${DSP}/order`);
    await page.keyboard.press('Enter');
    expect((await save).ok()).toBe(true);
    await expect(
      page.getByRole('status').filter({ hasText: `${key} is now in ${EPIC}.` }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(details.getByRole('button', { name: 'Parent: None' })).toBeVisible();

    // The description by E: the editor with its toolbar, Ctrl/⌘+Enter saves.
    await pane(page).focus();
    await page.keyboard.press('e');
    const editor = pane(page).getByRole('textbox', { name: 'Description', exact: true });
    await expect(editor).toBeFocused();
    await expect(pane(page).getByRole('toolbar')).toBeVisible();
    await page.keyboard.type('Stops at 203 queued photos on the depot tablet.');
    save = answered(page, 'PATCH', `/issues/${key}`);
    await page.keyboard.press('ControlOrMeta+Enter');
    expect((await save).ok()).toBe(true);
    await expect(pane(page).locator('app-description-card')).toContainText(
      'Stops at 203 queued photos',
    );

    // A link by L, its Remove with Undo.
    const other = keys[TITLES[3]]!;
    await pane(page).focus();
    await page.keyboard.press('l');
    const find = pane(page).getByRole('combobox', { name: 'Find an issue to link' });
    await expect(find).toBeFocused();
    await find.fill(other);
    await expect(page.getByRole('option').first()).toContainText(other);
    save = answered(page, 'POST', `/issues/${key}/links`);
    await page.keyboard.press('Enter');
    expect((await save).ok()).toBe(true);
    const remove = pane(page).getByRole('button', { name: `Remove the link to ${other}` });
    await expect(remove).toBeVisible();
    await page.keyboard.press('Escape');
    save = answered(page, 'DELETE', `/issues/${key}/links/`);
    await remove.click();
    expect((await save).ok()).toBe(true);
    await expect(remove).toHaveCount(0);
    save = answered(page, 'POST', `/issues/${key}/links`);
    await page.getByRole('button', { name: 'Undo' }).click();
    expect((await save).ok()).toBe(true);
    await expect(remove).toBeVisible();

    // A comment.
    await pane(page).getByRole('button', { name: 'Write a comment' }).click();
    await page.keyboard.type('Checked on the night shift tablet too.');
    save = answered(page, 'POST', `/issues/${key}/comments`);
    await page.keyboard.press('ControlOrMeta+Enter');
    expect((await save).status()).toBeLessThan(300);
    await expect(pane(page).getByRole('list', { name: 'Activity' })).toContainText(
      'Checked on the night shift tablet too.',
    );
    // Last, Closed through the move panel with a resolution (a done issue is planned no more).
    await pane(page).locator('[id$="status-button"]').click();
    await page.getByRole('menuitem', { name: 'Closed' }).click();
    const panel = pane(page).getByRole('region', { name: /^Move/ });
    await expect(panel).toBeVisible();
    await panel.getByRole('radio', { name: 'No repro' }).check();
    save = answered(page, 'POST', `/issues/${key}/transition`);
    await panel.getByRole('button', { name: 'Move', exact: true }).click();
    expect((await save).ok()).toBe(true);
    await expect(pane(page).locator('[id$="status-button"]')).toContainText('Closed');

    await expect(pane(page)).not.toContainText(/\b\d+ of \d+\b/);
    await context.close();
  });

  test('a title left by a click on the next row is saved and drawn into its row, and the next issue is shown', async ({
    browser,
  }) => {
    const { context, page } = await as(browser, PIOTR);
    const [first, next] = [keys[TITLES[2]]!, keys[TITLES[1]]!];
    await openList(page);
    await peek(page, first, TITLES[2]);
    await paneTitle(page).click();
    await pane(page)
      .getByRole('textbox', { name: 'Title' })
      .fill('Show the depot floor map on every tablet');
    const save = answered(page, 'PATCH', `/issues/${first}`);
    await row(page, next).click();
    expect((await save).ok()).toBe(true);
    await expect(page).toHaveURL(new RegExp(`peek=${next}$`));
    await expect(paneTitle(page)).toHaveText(TITLES[1]);
    await expect(row(page, first)).toContainText('Show the depot floor map on every tablet');
    await context.close();
  });

  test('J and K walk the rows as drawn and say the edges; Escape closes a field first, then the pane; Back, a filter and a reload keep the address honest', async ({
    browser,
  }) => {
    const { context, page } = await as(browser, PIOTR);
    await openList(page);
    const order = await page
      .locator('a[data-peek]')
      .evaluateAll((links) => links.map((link) => (link as HTMLElement).dataset['peek']!));
    const first = order[0]!;
    await row(page, first).click();
    await expect(page).toHaveURL(new RegExp(`peek=${first}$`));
    await expect.poll(() => said(page)).toMatch(new RegExp(`^Preview of ${first}, `));
    await page.keyboard.press('k');
    await expect.poll(() => said(page)).toBe(`${first} is the first issue here.`);
    await page.keyboard.press('j');
    await expect(page).toHaveURL(new RegExp(`peek=${order[1]}$`));
    expect(await focused(page)).toBe(order[1]);
    for (const key of order.slice(2)) {
      await page.keyboard.press('j');
      await expect(page).toHaveURL(new RegExp(`peek=${key}$`));
    }
    await expect.poll(() => said(page)).toMatch(new RegExp(`^Preview of ${order.at(-1)}, `));
    await page.keyboard.press('j');
    await expect.poll(() => said(page)).toBe(`${order.at(-1)} is the last issue here.`);

    // Escape: an open field closes and the pane stays; again, the pane closes and focus is on the row.
    await paneTitle(page).click();
    await expect(pane(page).getByRole('textbox', { name: 'Title' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(pane(page).getByRole('textbox', { name: 'Title' })).toHaveCount(0);
    expect(peekOf(page)).toBe(order.at(-1));
    await page.keyboard.press('Escape');
    await expect(page).toHaveURL(new RegExp(`/projects/${DSP}$`));
    await expect.poll(() => focused(page)).toBe(order.at(-1));

    // Back closes; Forward opens it again.
    await row(page, first).click();
    await expect(page).toHaveURL(new RegExp(`peek=${first}$`));
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`/projects/${DSP}$`));
    await expect(pane(page)).toBeHidden();

    // A filter changed while open, then Escape: the filter stays, peek goes.
    await row(page, first).click();
    await page.getByRole('searchbox', { name: 'Filter by title or key' }).fill('tablet');
    await expect(page).toHaveURL(/text=tablet/);
    expect(peekOf(page)).toBe(first);
    await pane(page).focus();
    await page.keyboard.press('Escape');
    await expect(page).toHaveURL(new RegExp(`/projects/${DSP}\\?text=tablet$`));

    // A reload reopens the pane on its issue, focus on its row.
    await page.goto(`/projects/${DSP}?peek=${first}`);
    await expect(paneTitle(page)).toBeVisible();
    await page.reload();
    await expect(paneTitle(page)).toBeVisible();
    await expect.poll(() => focused(page)).toBe(first);

    // Tab from the row goes into the pane, to its first control; Shift+Tab from there back to the row.
    await page.keyboard.press('Tab');
    await expect(pane(page).getByRole('button', { name: `Open ${first}` })).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect.poll(() => focused(page)).toBe(first);
    await context.close();
  });

  test('Enter, a double click and Cmd/Ctrl-click go to the page', async ({ browser }) => {
    const { context, page } = await as(browser, PIOTR);
    const key = keys[TITLES[0]]!;
    await openList(page);
    await row(page, key).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 1, name: TITLES[0] })).toBeVisible();
    await page.goBack();
    await expect(row(page, key)).toBeVisible();
    await row(page, key).dblclick();
    await expect(page).toHaveURL(new RegExp(`/issues/${key}$`));
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`/projects/${DSP}$`));
    const opened = context.waitForEvent('page');
    await row(page, key).click({ modifiers: ['ControlOrMeta'] });
    const tab = await opened;
    await expect(tab).toHaveURL(new RegExp(`/issues/${key}$`));
    expect(peekOf(page)).toBeNull();
    // "Open" in the pane's head goes to the page too, its step replaced.
    await peek(page, key, TITLES[0]);
    await pane(page)
      .getByRole('button', { name: `Open ${key}` })
      .click();
    await expect(page.getByRole('heading', { level: 1, name: TITLES[0] })).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`/projects/${DSP}$`));
    await context.close();
  });

  test('a linked issue clicked in the pane is followed in it, one more step: Back returns to the first, Escape to the list', async ({
    browser,
  }) => {
    const { context, page } = await as(browser, PIOTR);
    const [from, to] = [keys[TITLES[1]]!, keys[TITLES[5]]!];
    const linked = await page.request.post(`/api/v1/issues/${from}/links`, {
      data: { as: 'relates', other: to },
      headers: origin(page),
    });
    expect(linked.ok()).toBe(true);
    await openList(page);
    await peek(page, from, TITLES[1]);
    await pane(page)
      .locator('app-links-section')
      .getByRole('link', { name: new RegExp(`^${to} `) })
      .click();
    await expect(page).toHaveURL(new RegExp(`peek=${to}$`));
    await expect(paneTitle(page)).not.toHaveText(TITLES[1]);
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`peek=${from}$`));
    await expect(paneTitle(page)).toHaveText(TITLES[1]);
    await pane(page).focus();
    await page.keyboard.press('Escape');
    await expect(page).toHaveURL(new RegExp(`/projects/${DSP}$`));
    await expect.poll(() => focused(page)).toBe(from);
    await context.close();
  });

  test('on a sheet under 700 px the pane is 400 and lies over the rows; narrowing under 900 closes it, focus on the row', async ({
    browser,
  }) => {
    const { context, page } = await as(browser, PIOTR, 920);
    const key = keys[TITLES[1]]!;
    await openList(page);
    await peek(page, key, TITLES[1]);
    await expect
      .poll(() =>
        page.evaluate(() => ({
          width: Math.round(
            document.querySelector('.wl-issue-preview > section')!.getBoundingClientRect().width,
          ),
          sheet: Math.round(document.querySelector('main')!.getBoundingClientRect().width),
          reserve: document.querySelector('app-issue-list')!.classList.contains('reserve'),
        })),
      )
      .toMatchObject({ width: 400, reserve: false });
    await page.setViewportSize({ width: 880, height: 900 });
    await expect(page).toHaveURL(new RegExp(`/projects/${DSP}$`));
    await expect.poll(() => focused(page)).toBe(key);
    await context.close();
  });

  test('a pasted peek of an issue the person cannot see opens the missing state, with Close and no Open', async ({
    browser,
  }) => {
    const { context, page } = await as(browser, PIOTR);
    await page.goto(`/projects/${DSP}?peek=${hiddenKey}`);
    await expect(
      pane(page).getByRole('heading', { level: 2, name: 'Issue not found' }),
    ).toBeVisible();
    await expect(pane(page)).toContainText(
      'There is no issue with this key, or you cannot see it.',
    );
    await expect(pane(page).getByRole('button', { name: /^Open / })).toHaveCount(0);
    await pane(page).getByRole('button', { name: 'Close the preview' }).click();
    await expect(page).toHaveURL(new RegExp(`/projects/${DSP}$`));
    await context.close();
  });

  test('a save meeting someone else’s change shows the banner, keeps the draft, and Save saves over it', async ({
    browser,
  }) => {
    const { context, page } = await as(browser, PIOTR);
    const key = keys[TITLES[5]]!;
    await openList(page);
    await peek(page, key, TITLES[5]);
    await pane(page).focus();
    await page.keyboard.press('e');
    await expect(
      pane(page).getByRole('textbox', { name: 'Description', exact: true }),
    ).toBeFocused();
    await page.keyboard.type('Mine: after a call the route is gone.');
    const second = await context.newPage();
    await second.goto(`/issues/${key}`);
    await second.getByRole('heading', { level: 1, name: TITLES[5] }).click();
    await second
      .getByRole('textbox', { name: 'Title' })
      .fill('Driver app drops the route after any call');
    const theirs = answered(second, 'PATCH', `/issues/${key}`);
    await second.keyboard.press('Enter');
    expect((await theirs).ok()).toBe(true);
    await second.close();
    let save = answered(page, 'PATCH', `/issues/${key}`);
    await page.keyboard.press('ControlOrMeta+Enter');
    expect((await save).status()).toBe(409);
    await expect(
      pane(page).getByText('This issue changed while you were editing. Your change was not saved.'),
    ).toBeVisible();
    await expect(
      pane(page).getByRole('textbox', { name: 'Description', exact: true }),
    ).toContainText('Mine: after a call the route is gone.');
    save = answered(page, 'PATCH', `/issues/${key}`);
    await pane(page).getByRole('button', { name: 'Save', exact: true }).click();
    expect((await save).ok()).toBe(true);
    await expect(pane(page).locator('app-description-card')).toContainText('Mine: after a call');
    await context.close();
  });

  test('Delete issue… in the pane closes it, the toast offers Undo, and Undo opens the pane on it again', async ({
    browser,
  }) => {
    const { context, page } = await as(browser, ANNA);
    const key = keys[TITLES[0]]!;
    await openList(page);
    await peek(page, key, TITLES[0]);
    await pane(page)
      .getByRole('button', { name: `More for ${key}` })
      .click();
    await page.getByRole('menuitem', { name: 'Delete issue…' }).click();
    const confirm = page.getByRole('dialog', { name: `Delete ${key}?` });
    await confirm.getByRole('button', { name: 'Delete issue' }).click();
    await expect(page).toHaveURL(new RegExp(`/projects/${DSP}$`));
    await expect(page.getByRole('status').filter({ hasText: `${key} deleted.` })).toBeVisible();
    await expect(row(page, key)).toHaveCount(0);
    await expect.poll(() => focused(page)).not.toBe('body');
    const restore = answered(page, 'POST', `/issues/${key}/restore`);
    await page.getByRole('button', { name: 'Undo' }).click();
    expect((await restore).ok()).toBe(true);
    await expect(page).toHaveURL(new RegExp(`peek=${key}$`));
    await expect(paneTitle(page)).toHaveText(TITLES[0]);
    await expect(page.getByRole('status').filter({ hasText: `${key} restored.` })).toBeVisible();
    await context.close();
  });

  test('at 390 with touch a tap goes to the page, and a pasted peek opens the page with the list under it', async ({
    browser,
  }) => {
    const { context, page } = await as(browser, PIOTR, 390);
    const key = keys[TITLES[2]]!;
    await openList(page);
    await row(page, key).tap();
    await expect(page).toHaveURL(new RegExp(`/issues/${key}$`));
    await page.goto(`/projects/${DSP}?peek=${key}`);
    await expect(page).toHaveURL(new RegExp(`/issues/${key}$`));
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`/projects/${DSP}$`));
    await expect(page.getByRole('heading', { level: 1, name: 'Issues' })).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    ).toBe(0);
    await context.close();
  });

  for (const colorScheme of ['light', 'dark'] as const)
    for (const width of [1440, 1000])
      test(`the pane at ${width}, ${colorScheme}: docked, the card clear of it, axe open and loading`, async ({
        browser,
      }) => {
        const { context, page } = await as(browser, PIOTR, width, { colorScheme });
        const key = keys[TITLES[3]]!;
        await openList(page);
        // The loading state: the issue's answer held until axe has read it.
        let release = () => undefined as void;
        const held = new Promise<void>((done) => (release = done));
        await page.route(`**/api/v1/issues/${key}`, async (route) => {
          await held;
          await route.continue();
        });
        await row(page, key).click();
        await expect(pane(page)).toBeVisible();
        await checkAccessibility(page, `the pane loading at ${width}, ${colorScheme}`);
        release();
        await expect(paneTitle(page)).toHaveText(TITLES[3]);
        // At 1000 with the sidebar the sheet is 744, over the 700 the reserve needs; the pane is 420.
        await expect
          .poll(() => docking(page))
          .toEqual({ width: 420, right: 0, top: 0, bottom: 0, cardEnd: 0, sideways: 0 });
        await checkAccessibility(page, `the pane open at ${width}, ${colorScheme}`);
        await context.close();
      });

  test('motion: nothing runs under reduced motion; otherwise the opening and the closing are caught mid-way in opacity or a transform, never a width', async ({
    browser,
  }) => {
    const reduced = await as(browser, PIOTR, 1440, { reducedMotion: 'reduce' });
    const key = keys[TITLES[3]]!;
    await openList(reduced.page);
    const order = await reduced.page
      .locator('a[data-peek]')
      .evaluateAll((links) => links.map((link) => (link as HTMLElement).dataset['peek']!));
    const next = order[order.indexOf(key) + 1] ?? order[order.indexOf(key) - 1]!;
    await row(reduced.page, key).click();
    await expect(paneTitle(reduced.page)).toBeVisible();
    expect(await moving(reduced.page)).toEqual([]);
    await reduced.page.keyboard.press('j');
    await expect(reduced.page).toHaveURL(new RegExp(`peek=${next}$`));
    expect(await moving(reduced.page)).toEqual([]);
    await reduced.page.keyboard.press('Escape');
    await expect(reduced.page).toHaveURL(new RegExp(`/projects/${DSP}$`));
    expect(await moving(reduced.page)).toEqual([]);
    await reduced.context.close();

    const { context, page } = await as(browser, PIOTR);
    await openList(page);
    // Every motion paused where it starts, so its stills are read at a set share of its time.
    await page.evaluate(() => {
      const hold = (event: Event) =>
        (event.target as Element).getAnimations().forEach((animation) => animation.pause());
      document.addEventListener('animationstart', hold, true);
      document.addEventListener('transitionrun', hold, true);
    });
    const still = async (share: number) =>
      page.evaluate((at) => {
        const box = document.querySelector<HTMLElement>('.wl-issue-preview section')!;
        for (const animation of box.getAnimations()) {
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
    const midway = (shot: { opacity: number; transform: string; width: number }) =>
      (shot.opacity < 1 || !['none', 'matrix(1, 0, 0, 1, 0, 0)'].includes(shot.transform)) &&
      shot.width === 420;
    await row(page, key).click();
    await expect(pane(page)).toBeAttached();
    for (const share of [0.25, 0.6])
      expect(midway(await still(share)), `opening at ${share}`).toBe(true);
    await page.evaluate(() =>
      document
        .querySelector('.wl-issue-preview > section')!
        .getAnimations()
        .forEach((animation) => animation.finish()),
    );
    await expect(paneTitle(page)).toBeVisible();
    await pane(page).focus();
    await page.keyboard.press('Escape');
    await expect(page).toHaveURL(new RegExp(`/projects/${DSP}$`));
    await expect(page.locator('.wl-issue-preview > section.out')).toBeAttached();
    for (const share of [0.25, 0.6])
      expect(midway(await still(share)), `closing at ${share}`).toBe(true);
    await context.close();
  });
});
