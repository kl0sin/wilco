import { expect, test, type Page } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import { moving, reduceMotion } from '../motion.js';
import { stampNow } from '../stamp.js';

// The flows share one database during a run and nothing deletes a project: the flow makes two projects of its own through the API (Dispatch and Depot floor, keys new on every run), and archives them at the end.
const stamp = stampNow().toString(36).toUpperCase().slice(-7);
const DSP = `D${stamp}`;
/** The board's miss, which the flow then creates as an issue: its own word each run, since the title search reads every project and a retry on the same database would otherwise find the first attempt's issue. */
const MISS = `zzqx${stamp.toLowerCase()}`;
const JAN = `Jan ${stamp}`;
const DPF = `P${stamp}`;

async function signIn(page: Page): Promise<void> {
  await page.goto('/sign-in');
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  await page.getByLabel('Email', { exact: true }).fill('anna@example.com');
  await page.getByLabel('Name', { exact: true }).fill('Anna K.');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
}

const origin = (page: Page) => ({ origin: new URL(page.url()).origin });
const menu = (page: Page) => page.getByRole('dialog', { name: 'Search or jump to' });
const field = (page: Page) => menu(page).getByRole('combobox');
const selected = (page: Page) => menu(page).locator('[role="option"][aria-selected="true"]');

async function openBoard(page: Page, key: string): Promise<void> {
  await page.goto(`/projects/${key}/board`);
  await expect(page.getByRole('heading', { level: 1, name: 'Board' })).toBeVisible();
  // The loading state has the same heading, and the board waits for its For you lines too (a second or more under load): until it is drawn the menu offers none of the board's own rows, and a scan reads the cards fading in.
  await expect(page.getByText('Loading the board…')).toHaveCount(0);
}

test('the command menu: opened by Mod+K, the sidebar field and the narrow button, jumps to pages and projects, New issue from every project page, Escape and focus, at 1440 and 390, in light and dark', async ({
  page,
  browser,
}) => {
  // One long journey with many axe scans and three browser contexts: more than the flows' 60 s default.
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  for (const [key, name] of [
    [DSP, 'Dispatch'],
    [DPF, 'Depot floor'],
  ] as const) {
    const created = await page.request.post('/api/v1/projects', {
      data: { key, name, template: 'software', visibility: 'organisation' },
      headers: origin(page),
    });
    expect(created.ok()).toBe(true);
  }

  // 1. Mod+K opens it from the page, focus in the field; the empty list is the board's, row 1 the page's New issue (its button shown first, so the row is there when the menu opens), its page marked Current.
  await openBoard(page, DSP);
  await expect(
    page.locator('app-page-header').getByRole('button', { name: 'New issue', exact: true }),
  ).toBeVisible();
  await page.keyboard.press('ControlOrMeta+k');
  await expect(menu(page)).toBeVisible();
  await expect(field(page)).toBeFocused();
  await expect(field(page)).toHaveAttribute('placeholder', 'Search Dispatch, or jump anywhere');
  await expect(selected(page)).toContainText('New issue');
  await expect(menu(page).getByRole('option', { name: /^Board/ })).toContainText('Current');
  await checkAccessibility(page, 'the command menu open on the board at 1440');
  // Mod+K again closes it.
  await page.keyboard.press('ControlOrMeta+k');
  await expect(menu(page)).toBeHidden();

  // 2. From the sidebar field: Escape clears the text, then closes, and focus is back on the field.
  const jump = page.locator('aside').getByRole('button', { name: 'Search or jump to' });
  await jump.click();
  await expect(field(page)).toBeFocused();
  await page.keyboard.type('bac');
  await expect(selected(page)).toContainText('Backlog');
  await page.keyboard.press('Escape');
  await expect(field(page)).toHaveValue('');
  await expect(menu(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu(page)).toBeHidden();
  await expect(jump).toBeFocused();

  // 3. "bac ↵" opens the Backlog, and focus is on its heading, as after a sidebar link. Typing waits for the field, as a person sees it before typing: letters typed before it has focus are the page's (C is New issue on the board).
  await jump.click();
  await expect(field(page)).toBeFocused();
  await page.keyboard.type('bac');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(new RegExp(`/projects/${DSP}/backlog$`));
  await expect(page.getByRole('heading', { level: 1, name: 'Backlog' })).toBeFocused();

  // 3b. Releases, as the sidebar shows it (flow fixes 2026-12-18): "releases ↵" opens the project's Releases.
  await jump.click();
  await expect(field(page)).toBeFocused();
  await page.keyboard.type('releases');
  await expect(selected(page)).toContainText('Releases');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(new RegExp(`/projects/${DSP}/releases$`));

  // 4. On the board, the other project's key opens its board: the same view.
  await openBoard(page, DSP);
  await page.keyboard.press('ControlOrMeta+k');
  await expect(field(page)).toBeFocused();
  await page.keyboard.type(DPF.toLowerCase());
  await expect(selected(page)).toContainText('Depot floor');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(new RegExp(`/projects/${DPF}/board$`));
  await expect(page.getByRole('heading', { level: 1, name: 'Board' })).toBeFocused();

  // 5. The theme row switches the theme and closes.
  await page.emulateMedia({ colorScheme: 'light' });
  await page.keyboard.press('ControlOrMeta+k');
  await expect(field(page)).toBeFocused();
  // "dark theme", not "dark": the demo seed (which the Ideas and saved-views flows load on the same stack) has an issue "Dark map style for night shifts" that would rank first.
  await page.keyboard.type('dark theme');
  await expect(selected(page)).toContainText('Switch to the dark theme');
  await page.keyboard.press('Enter');
  await expect(menu(page)).toBeHidden();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.keyboard.press('ControlOrMeta+k');
  await expect(field(page)).toBeFocused();
  await page.keyboard.type('auto theme');
  // A General row is not selected while the title search runs: wait for it.
  await expect(selected(page)).toContainText('Use the Auto theme');
  await page.keyboard.press('Enter');
  await expect(page.locator('html')).not.toHaveAttribute('data-theme', /./);

  // 6. Folded to icons: a close with no opener to go back to puts focus on the folded field.
  await page.getByRole('button', { name: 'Fold the sidebar to icons' }).click();
  // Folded, the field is its icon alone, centred in the nav icons' column; its key cap has faded out with the words.
  const folded = page.locator('aside').getByRole('button', { name: 'Search or jump to' });
  await expect(folded.locator('.wl-end')).toHaveCSS('opacity', '0');
  const navIcon = (await page.locator('aside .wl-nav-link app-icon').first().boundingBox())!;
  const jumpIcon = (await folded.locator('app-icon').boundingBox())!;
  expect(
    Math.abs(jumpIcon.x + jumpIcon.width / 2 - (navIcon.x + navIcon.width / 2)),
  ).toBeLessThanOrEqual(1);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press('ControlOrMeta+k');
  await expect(menu(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu(page)).toBeHidden();
  await expect(
    page.locator('aside').getByRole('button', { name: 'Search or jump to' }),
  ).toBeFocused();
  await page.getByRole('button', { name: 'Unfold the sidebar' }).click();

  // 8. New issue from the menu. On the board, ⌘K ↵ opens the page's own dialog (row 1); its first Enter is the menu's and creates nothing, and a typed title with Enter creates the issue.
  const titles = async (key: string) =>
    (
      (await (await page.request.get(`/api/v1/projects/${key}/issues`)).json()) as {
        items: { title: string }[];
      }
    ).items.map((issue) => issue.title);
  const newIssue = page.getByRole('dialog', { name: 'New issue' });
  const title = newIssue.getByRole('textbox', { name: 'Title' });
  // The title is empty, so an Enter that got through would only say the title is missing: that sentence must not show either.
  const noTitle = newIssue.getByText('Give the issue a title.');
  await openBoard(page, DSP);
  await expect(
    page.locator('app-page-header').getByRole('button', { name: 'New issue', exact: true }),
  ).toBeVisible();
  await page.keyboard.press('ControlOrMeta+k');
  await expect(field(page)).toBeFocused();
  await expect(selected(page)).toContainText('New issue');
  await page.keyboard.press('Enter');
  await expect(title).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(newIssue).toBeVisible();
  await expect(noTitle).toHaveCount(0);
  await checkAccessibility(page, 'the New issue dialog opened from the command menu');
  expect(await titles(DSP)).toEqual([]);
  await page.keyboard.type('Arrival window shows in the wrong time zone');
  const created = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      response.url().endsWith(`/api/v1/projects/${DSP}/issues`),
  );
  await page.keyboard.press('Enter');
  expect((await created).ok()).toBe(true);
  await expect(newIssue).toHaveCount(0);
  expect(await titles(DSP)).toEqual(['Arrival window shows in the wrong time zone']);

  // On Members, ⌘K ↵ is the menu's own New issue: it goes to Issues, which opens the dialog, and there too the menu's Enter creates nothing.
  await page.goto(`/projects/${DSP}/members`);
  await expect(page.getByRole('heading', { level: 1, name: 'Members' })).toBeVisible();
  // The menu's own New issue needs the project list: the switcher names the project once it has answered.
  await expect(page.locator('aside .trigger .name', { hasText: 'Dispatch' })).toBeVisible();
  await page.keyboard.press('ControlOrMeta+k');
  await expect(field(page)).toBeFocused();
  await expect(selected(page)).toContainText('New issue');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(new RegExp(`/projects/${DSP}/issues$`));
  await expect(title).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(newIssue).toBeVisible();
  await expect(noTitle).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(newIssue).toHaveCount(0);
  expect(await titles(DSP)).toEqual(['Arrival window shows in the wrong time zone']);

  // 9. Issues: by key in any project, by title in every project (the current one's first), from Recent, and New issue “…” on a miss.
  const dock = 'Dock doors stay locked after the night shift';
  const made = await page.request.post(`/api/v1/projects/${DPF}/issues`, {
    data: { title: dock },
    headers: origin(page),
  });
  expect(made.ok()).toBe(true);
  // A whole key from another project, typed fast with Enter before any answer, opens it.
  await openBoard(page, DSP);
  await page.keyboard.press('ControlOrMeta+k');
  await expect(field(page)).toBeFocused();
  await page.keyboard.type(`${DPF}-1`.toLowerCase());
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(new RegExp(`/issues/${DPF}-1$`));
  await expect(page.getByRole('heading', { level: 1, name: dock })).toBeVisible();
  // The issue just opened is in Recent.
  await openBoard(page, DSP);
  await page.keyboard.press('ControlOrMeta+k');
  await expect(field(page)).toBeFocused();
  await expect(menu(page).getByRole('group', { name: 'Recent' })).toContainText(`${DPF}-1`);
  // A title word finds the current project's issue, selected, and the other project's issue names its project.
  await page.keyboard.type('arrival');
  await expect(selected(page)).toContainText('Arrival window shows in the wrong time zone');
  await page.keyboard.press('Escape');
  await page.keyboard.type('dock doors');
  await expect(menu(page).getByRole('option', { name: new RegExp(dock) })).toContainText(
    'Depot floor',
  );
  // A missing key says so, with nothing selected, and Enter does nothing.
  await page.keyboard.press('Escape');
  await page.keyboard.type(`${DPF}-99`.toLowerCase());
  const missingKey = menu(page).locator('.message');
  await expect(missingKey.locator('.message-text')).toHaveText(`No ${DPF}-99`);
  await expect(missingKey).toContainText('It does not exist, or you cannot see it.');
  await expect(selected(page)).toHaveCount(0);
  await page.keyboard.press('Enter');
  await expect(menu(page)).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/projects/${DSP}/board$`));
  await checkAccessibility(page, 'the command menu saying a key is missing');
  // A miss on the board: New issue “zzqx…” is selected; Enter opens the dialog with the words as its title, the dialog's first Enter creates nothing, Mod+Enter creates it.
  await page.keyboard.press('Escape');
  await page.keyboard.type(MISS);
  await expect(menu(page).getByText(`Nothing matches “${MISS}”`)).toBeVisible();
  await expect(selected(page)).toContainText(`New issue “${MISS}”`);
  await checkAccessibility(page, 'the command menu with no match');
  await page.keyboard.press('Enter');
  await expect(title).toBeFocused();
  await expect(title).toHaveValue(MISS);
  await page.keyboard.press('Enter');
  await expect(newIssue).toBeVisible();
  expect(await titles(DSP)).not.toContain(MISS);
  const createdZzqx = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      response.url().endsWith(`/api/v1/projects/${DSP}/issues`),
  );
  await page.keyboard.press('ControlOrMeta+Enter');
  expect((await createdZzqx).ok()).toBe(true);
  await expect(newIssue).toHaveCount(0);
  expect(await titles(DSP)).toContain(MISS);
  // From the issue page the miss row is shown but not selected: a typo never leaves the page. Picking it goes through Issues and opens the dialog with the words.
  await page.goto(`/issues/${DSP}-1`);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Arrival window shows in the wrong time zone' }),
  ).toBeVisible();
  await expect(page.locator('aside .trigger .name', { hasText: 'Dispatch' })).toBeVisible();
  await page.keyboard.press('ControlOrMeta+k');
  await expect(field(page)).toBeFocused();
  await page.keyboard.type('zzqy');
  await expect(menu(page).getByRole('option', { name: /New issue “zzqy”/ })).toContainText(
    'Opens Issues in Dispatch',
  );
  await expect(selected(page)).toHaveCount(0);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(new RegExp(`/issues/${DSP}-1$`));
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(new RegExp(`/projects/${DSP}/issues$`));
  await expect(title).toBeFocused();
  await expect(title).toHaveValue('zzqy');
  // The words came from the menu, but they are typed words all the same: Escape asks before they are lost.
  await page.keyboard.press('Escape');
  const discard = page.getByRole('dialog', { name: 'Discard this issue?' });
  await expect(discard).toBeVisible();
  await discard.getByRole('button', { name: 'Discard' }).click();
  await expect(newIssue).toHaveCount(0);
  // While a title search is on its way, the card never gets shorter than it was before the keystroke. “bo” matches no recent, so Board (a page of this project) is row 1 and stays selected when the late row lands.
  const legend = 'Board legend overlaps the lanes';
  const legendMade = await page.request.post(`/api/v1/projects/${DSP}/issues`, {
    data: { title: legend },
    headers: origin(page),
  });
  expect(legendMade.ok()).toBe(true);
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/api/v1/issues?*', async (route) => {
    await gate;
    await route.continue();
  });
  await openBoard(page, DSP);
  await page.keyboard.press('ControlOrMeta+k');
  await expect(field(page)).toBeFocused();
  await page.keyboard.type('b');
  const panel = menu(page).locator('app-command-panel');
  // One letter runs no search, so the list takes the height of the “b” rows at once; it draws in the next frame, so the height is read after it, not from the empty list still on screen.
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
  const before = (await panel.boundingBox())!.height;
  const searching = page.waitForRequest('**/api/v1/issues?*');
  await page.keyboard.type('o');
  await searching;
  expect((await panel.boundingBox())!.height).toBeGreaterThanOrEqual(before);
  await expect(selected(page)).toContainText('Board');
  const held = (await selected(page).textContent()) ?? '';
  release();
  // The late row joins the list; the selection stays where it was (Board, a page of this project). The route goes once the held request has gone through.
  await expect(menu(page).getByRole('option', { name: new RegExp(legend) })).toBeVisible();
  await expect(selected(page)).toHaveText(held);
  await page.unroute('**/api/v1/issues?*');
  // With no row left to show while the search runs, “Searching every project…” sits over the list's kept height: the card does not grow either.
  let releaseMore: () => void = () => undefined;
  const gateMore = new Promise<void>((resolve) => (releaseMore = resolve));
  await page.route('**/api/v1/issues?*', async (route) => {
    await gateMore;
    await route.continue();
  });
  const settled = (await panel.boundingBox())!.height;
  await page.keyboard.type('qx');
  await expect(menu(page).getByText('Searching every project…')).toBeVisible();
  expect((await panel.boundingBox())!.height).toBeCloseTo(settled, 0);
  // The message lies over the list, in the card's one column: the list keeps the card's whole width.
  expect((await menu(page).getByRole('listbox').boundingBox())!.width).toBeCloseTo(
    (await panel.boundingBox())!.width,
    0,
  );
  releaseMore();
  await expect(menu(page).getByText('Nothing matches “boqx”')).toBeVisible();
  await page.unroute('**/api/v1/issues?*');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(menu(page)).toBeHidden();

  // 10. Second steps, with Sign out. A General row is not selected while the title search runs, so the first Enter waits for Sign out to be selected; then the confirm opens with Stay signed in selected, and Enter on it goes back, signed in, on the same page.
  await page.keyboard.press('ControlOrMeta+k');
  await expect(field(page)).toBeFocused();
  await page.keyboard.type('log out');
  await expect(selected(page)).toHaveText(/^\s*Sign out/);
  await page.keyboard.press('Enter');
  const crumbs = menu(page).locator('.crumbs');
  await expect(crumbs).toHaveText('Sign out of wilco?');
  await expect(field(page)).toHaveAttribute('aria-label', 'Sign out of wilco?: Confirm');
  await expect(field(page)).toHaveValue('');
  await expect(selected(page)).toContainText('Stay signed in');
  await expect(
    menu(page).getByText('Unsaved description and comment drafts on this browser are dropped.'),
  ).toBeVisible();
  await expect(menu(page).getByText('Signed in as Anna K.')).toBeVisible();
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await checkAccessibility(page, `the command menu's Sign out confirm in ${scheme}`);
  }
  await page.emulateMedia({ colorScheme: 'light' });
  // Tab goes over Back, the field and Close only (Close is hidden at 1440): from the field it wraps to Back.
  const back = menu(page).getByRole('button', { name: 'Back' });
  await page.keyboard.press('Tab');
  await expect(back).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(field(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(crumbs).toHaveCount(0);
  await expect(field(page)).toHaveValue('log out');
  await expect(menu(page)).toBeVisible();
  // Into the step again and out by Back, then by Escape: each goes back one step, focus in the field.
  await page.keyboard.press('Enter');
  await expect(crumbs).toHaveText('Sign out of wilco?');
  await back.click();
  await expect(crumbs).toHaveCount(0);
  await expect(field(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(crumbs).toHaveText('Sign out of wilco?');
  await page.keyboard.press('Escape');
  await expect(crumbs).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(menu(page)).toBeHidden();
  await expect(page).toHaveURL(new RegExp(`/projects/${DSP}/board$`));
  await expect(
    page.locator('aside').getByRole('button', { name: 'Search or jump to' }),
  ).toBeVisible();

  // 11. The issue page's verbs: Move with its status step and its resolution step, Assign, Add to a sprint. Every “↵ ↵” checks the step the first Enter opened before the second one. The software template allows every move, so nothing is locked here (the unit specs cover locked statuses).
  type Shown = {
    version: number;
    status: { name: string };
    resolution: string | null;
    assignee: { name: string } | null;
    sprint: { name: string } | null;
  };
  const issueNow = async (key: string) =>
    (await (await page.request.get(`/api/v1/issues/${key}`)).json()) as Shown;
  const addIssue = async (words: string) => {
    const made = await page.request.post(`/api/v1/projects/${DSP}/issues`, {
      data: { title: words },
      headers: origin(page),
    });
    expect(made.ok()).toBe(true);
    return ((await made.json()) as { key: string }).key;
  };
  const showIssue = async (key: string, words: string) => {
    await page.goto(`/issues/${key}`);
    await expect(page.getByRole('heading', { level: 1, name: words })).toBeVisible();
  };
  const openMenu = async () => {
    await page.keyboard.press('ControlOrMeta+k');
    await expect(field(page)).toBeFocused();
  };
  const said = page.locator('#wl-announcer');
  // Jan signs in once, so there is somebody else to assign. The name carries the run's stamp and starts with no seeded person's name: the flows share one database, and a flow that picks the seeded "Jan S." from a menu of people would meet this one too.
  const janContext = await browser.newContext();
  const janPage = await janContext.newPage();
  await janPage.goto('/sign-in');
  await janPage.getByLabel('Email', { exact: true }).fill(`jan.${stamp.toLowerCase()}@example.com`);
  await janPage.getByLabel('Name', { exact: true }).fill(JAN);
  await janPage.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(janPage.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
  await janContext.close();

  const route = 'Route sheet prints the stops twice';
  const routeKey = await addIssue(route);
  await showIssue(routeKey, route);
  // ⌘K ↵ opens Move with the forward status selected (from To do the nearest not drawn with the red ring: In progress, not Reopened beside it), and ↵ moves the issue there: the pill and the history show it.
  await openMenu();
  await expect(selected(page)).toContainText(`Move ${routeKey} to`);
  await page.keyboard.press('Enter');
  await expect(crumbs).toHaveText(`Move ${routeKey} to`);
  await expect(field(page)).toHaveAttribute('aria-label', `Move ${routeKey} to: Pick a status`);
  await expect(selected(page)).toContainText('In progress');
  await expect(menu(page).getByText('Now To do')).toBeVisible();
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await checkAccessibility(page, `the command menu's Move step in ${scheme}`);
  }
  await page.emulateMedia({ colorScheme: 'light' });
  await page.keyboard.press('Enter');
  await expect(menu(page)).toBeHidden();
  await expect(said).toHaveText(`Moved ${routeKey} to In progress.`);
  await expect(page.locator('#status-button')).toContainText('In progress');
  await expect(page.locator('ol[aria-label="Activity"]')).toContainText('In progress');
  expect((await issueNow(routeKey)).status.name).toBe('In progress');

  // A status that asks for a resolution: its own step, nothing selected, Enter says so, then the chosen resolution moves it.
  await openMenu();
  await page.keyboard.type('move');
  await expect(selected(page)).toContainText(`Move ${routeKey} to`);
  await page.keyboard.press('Enter');
  await expect(crumbs).toHaveText(`Move ${routeKey} to`);
  await page.keyboard.type('closed');
  await expect(selected(page)).toContainText('Closed');
  await expect(selected(page)).toContainText('Asks for a resolution');
  await page.keyboard.press('Enter');
  await expect(crumbs).toContainText('Closed');
  await expect(field(page)).toHaveAttribute(
    'aria-label',
    `Move ${routeKey} to › Closed: Pick a resolution`,
  );
  await expect(selected(page)).toHaveCount(0);
  // The step says itself first; the sentence for an Enter with nothing selected follows it.
  await expect(said).toContainText(`Move ${routeKey} to › Closed: Pick a resolution.`);
  await page.keyboard.press('Enter');
  await expect(said).toHaveText('Choose a resolution.');
  await expect(menu(page)).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await expect(selected(page)).toContainText("Won't do");
  await page.keyboard.press('Enter');
  await expect(menu(page)).toBeHidden();
  await expect(page.locator('#status-button')).toContainText('Closed');
  // The pill shows the move at once; the sentence is said only once the server has saved it.
  await expect(said).toHaveText(`Moved ${routeKey} to Closed, Won't do.`);
  expect(await issueNow(routeKey)).toMatchObject({
    status: { name: 'Closed' },
    resolution: "Won't do",
  });

  // On a done issue ⌘K ↵ ↵ changes nothing: the Move step opens with nothing selected, and Enter says "Pick a status.".
  const closedVersion = (await issueNow(routeKey)).version;
  await openMenu();
  await expect(selected(page)).toContainText(`Move ${routeKey} to`);
  await page.keyboard.press('Enter');
  await expect(crumbs).toHaveText(`Move ${routeKey} to`);
  await expect(selected(page)).toHaveCount(0);
  await expect(said).toContainText(`Move ${routeKey} to: Pick a status.`);
  await page.keyboard.press('Enter');
  await expect(said).toHaveText('Pick a status.');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(menu(page)).toBeHidden();
  expect((await issueNow(routeKey)).version).toBe(closedVersion);

  // ⌘K ↓ ↵ ↵ assigns you: Assign reached by the arrow keeps you selected.
  await openMenu();
  await page.keyboard.press('ArrowDown');
  await expect(selected(page)).toContainText(`Assign ${routeKey} to`);
  await page.keyboard.press('Enter');
  await expect(crumbs).toHaveText(`Assign ${routeKey} to`);
  await expect(selected(page)).toContainText('Anna K. (you)');
  await page.keyboard.press('Enter');
  await expect(menu(page)).toBeHidden();
  await expect(said).toHaveText(`Assigned ${routeKey} to you.`);
  expect((await issueNow(routeKey)).assignee?.name).toBe('Anna K.');
  // The same keys again change nothing and say no success sentence: you are the assignee, so nothing is selected.
  const assignedVersion = (await issueNow(routeKey)).version;
  await openMenu();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(crumbs).toHaveText(`Assign ${routeKey} to`);
  await expect(selected(page)).toHaveCount(0);
  await expect(said).toContainText(`Assign ${routeKey} to: Find a person.`);
  await page.keyboard.press('Enter');
  await expect(said).toHaveText('Pick a person.');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(menu(page)).toBeHidden();
  expect((await issueNow(routeKey)).version).toBe(assignedVersion);
  // Typing a name assigns someone else.
  await openMenu();
  await page.keyboard.type('assign');
  await expect(selected(page)).toContainText(`Assign ${routeKey} to`);
  await page.keyboard.press('Enter');
  await expect(crumbs).toHaveText(`Assign ${routeKey} to`);
  await page.keyboard.type(JAN.toLowerCase());
  await expect(selected(page)).toContainText(JAN);
  await page.keyboard.press('Enter');
  await expect(menu(page)).toBeHidden();
  await expect(said).toHaveText(`Assigned ${routeKey} to ${JAN}.`);
  expect((await issueNow(routeKey)).assignee?.name).toBe(JAN);

  // Add to a sprint running today (made through the API), and back to the backlog: nothing is preselected in either step.
  const sprintMade = await page.request.post(`/api/v1/projects/${DSP}/sprints`, {
    data: {
      name: 'Route stability',
      startDate: (
        (await (await page.request.get(`/api/v1/projects/${DSP}/sprints`)).json()) as {
          today: string;
        }
      ).today,
    },
    headers: origin(page),
  });
  expect(sprintMade.ok()).toBe(true);
  const handover = 'Depot handover checklist misses the van keys';
  const handoverKey = await addIssue(handover);
  await showIssue(handoverKey, handover);
  await openMenu();
  await page.keyboard.type('sprint');
  await expect(selected(page)).toContainText(`Add ${handoverKey} to a sprint`);
  await page.keyboard.press('Enter');
  await expect(crumbs).toHaveText(`Add ${handoverKey} to a sprint`);
  await expect(selected(page)).toHaveCount(0);
  await expect(menu(page).getByRole('option', { name: /Route stability/ })).toContainText(
    'Route stability · active',
  );
  await page.keyboard.type('route');
  await expect(selected(page)).toContainText('Route stability');
  await page.keyboard.press('Enter');
  await expect(menu(page)).toBeHidden();
  await expect(said).toHaveText(`Added ${handoverKey} to Route stability.`);
  expect((await issueNow(handoverKey)).sprint?.name).toBe('Route stability');
  await openMenu();
  await page.keyboard.type('sprint');
  await expect(selected(page)).toContainText(`Add ${handoverKey} to a sprint`);
  await page.keyboard.press('Enter');
  await expect(crumbs).toHaveText(`Add ${handoverKey} to a sprint`);
  await expect(selected(page)).toHaveCount(0);
  await page.keyboard.press('ArrowDown');
  await expect(selected(page)).toContainText('Backlog');
  await page.keyboard.press('Enter');
  await expect(menu(page)).toBeHidden();
  await expect(said).toHaveText(`Moved ${handoverKey} to the backlog.`);
  expect((await issueNow(handoverKey)).sprint).toBeNull();

  // A typo and ↵ stay on the issue: the miss row would leave the page, so it is not selected. The plan's "x" is a word nothing matches here, since a single letter can be inside another flow's project key in the shared database.
  await openMenu();
  await page.keyboard.type('zzqw');
  await expect(menu(page).getByText('Nothing matches “zzqw”')).toBeVisible();
  await expect(selected(page)).toHaveCount(0);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(new RegExp(`/issues/${handoverKey}$`));
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(menu(page)).toBeHidden();

  // A 409 on a move: the issue changed through the API after the page read it, and the page's conflict banner says so.
  const stale = await issueNow(handoverKey);
  const changed = await page.request.patch(`/api/v1/issues/${handoverKey}`, {
    data: { version: stale.version, title: `${handover} again` },
    headers: origin(page),
  });
  expect(changed.ok()).toBe(true);
  await openMenu();
  await expect(selected(page)).toContainText(`Move ${handoverKey} to`);
  await page.keyboard.press('Enter');
  await expect(crumbs).toHaveText(`Move ${handoverKey} to`);
  await expect(selected(page)).toContainText('In progress');
  await page.keyboard.press('Enter');
  await expect(menu(page)).toBeHidden();
  await expect(
    page.getByText('This issue changed while you were editing. Your change was not saved.'),
  ).toBeVisible();
  expect((await issueNow(handoverKey)).status.name).toBe('To do');

  // 12. The backlog's sprint verbs. Route stability (journey 11) runs, so the pane's button, and the menu's row, say Plan next sprint. The sprint dialog opened from the menu ignores the menu's Enter, and its Plan sprint button plans.
  type Sprints = {
    sprints: { name: string; state: 'active' | 'planned' }[];
    lastEnded: { name: string } | null;
  };
  const sprintsNow = async () =>
    (await (await page.request.get(`/api/v1/projects/${DSP}/sprints`)).json()) as Sprints;
  await page.goto(`/projects/${DSP}/backlog`);
  await expect(page.getByRole('heading', { level: 1, name: 'Backlog' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Plan next sprint' })).toBeVisible();
  await openMenu();
  await page.keyboard.type('plan');
  await expect(selected(page)).toContainText('Plan next sprint');
  await page.keyboard.press('Enter');
  const planDialog = page.getByRole('dialog', { name: 'Plan next sprint' });
  await expect(planDialog.getByRole('textbox', { name: 'Name' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(planDialog).toBeVisible();
  expect((await sprintsNow()).sprints.map((sprint) => sprint.name)).toEqual(['Route stability']);
  await planDialog.getByRole('button', { name: 'Plan sprint' }).click();
  await expect(planDialog).toHaveCount(0);
  const planned = (await sprintsNow()).sprints;
  expect(planned.map((sprint) => sprint.state)).toEqual(['active', 'planned']);
  const nextName = planned[1]!.name;
  await expect(page.getByRole('heading', { level: 3, name: nextName })).toBeVisible();
  // The menu closed without giving focus back, and the page's rule puts it on the sprints' heading when its dialog closes.
  await expect(page.getByRole('heading', { level: 2, name: 'Sprints' })).toBeFocused();

  // End the sprint is found by its words only, and opens a confirm with Keep it running selected: ↵ ↵ keeps it running.
  const endRow = `End Route stability now`;
  await openMenu();
  await page.keyboard.type('end sprint');
  await expect(selected(page)).toContainText(`${endRow}…`);
  await page.keyboard.press('Enter');
  await expect(crumbs).toHaveText('End Route stability now?');
  await expect(field(page)).toHaveAttribute('aria-label', 'End Route stability now?: Confirm');
  await expect(selected(page)).toContainText('Keep it running');
  await expect(
    menu(page).getByText(`Unfinished issues move to ${nextName}, and ${nextName} begins today.`),
  ).toBeVisible();
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await checkAccessibility(page, `the command menu's End the sprint confirm in ${scheme}`);
  }
  await page.emulateMedia({ colorScheme: 'light' });
  await page.keyboard.press('Enter');
  await expect(crumbs).toHaveCount(0);
  await expect(field(page)).toHaveValue('end sprint');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(menu(page)).toBeHidden();
  expect((await sprintsNow()).sprints[0]).toMatchObject({
    name: 'Route stability',
    state: 'active',
  });

  // ↵ ↓ ↵ ends it: the page's sentence, and focus on the sprints' heading.
  await openMenu();
  await page.keyboard.type('end sprint');
  await expect(selected(page)).toContainText(`${endRow}…`);
  await page.keyboard.press('Enter');
  await expect(crumbs).toHaveText('End Route stability now?');
  await page.keyboard.press('ArrowDown');
  await expect(selected(page)).toContainText(endRow);
  await expect(selected(page)).not.toContainText('Keep it running');
  await page.keyboard.press('Enter');
  await expect(menu(page)).toBeHidden();
  await expect(page.getByRole('heading', { level: 2, name: 'Sprints' })).toBeFocused();
  await expect(said).toContainText('Route stability ended on');
  expect(await sprintsNow()).toMatchObject({
    sprints: [{ name: nextName, state: 'active' }],
    lastEnded: { name: 'Route stability' },
  });

  // 7. At 390 × 844 with touch: the narrow button and the field in the slide-over open it, Close shows and closes, and focus goes to the narrow button.
  const narrow = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    storageState: await page.context().storageState(),
  });
  const phone = await narrow.newPage();
  await openBoard(phone, DSP);
  const top = phone.getByRole('button', { name: 'Search or jump to' }).first();
  await top.click();
  await expect(menu(phone)).toBeVisible();
  await expect(field(phone)).toHaveAttribute('placeholder', 'Search or jump to');
  const close = menu(phone).getByRole('button', { name: 'Close' });
  await expect(close).toBeVisible();
  await checkAccessibility(phone, 'the command menu open on the board at 390');
  expect(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await close.click();
  await expect(menu(phone)).toBeHidden();
  await expect(top).toBeFocused();
  // A tap on the veil over the Menu button closes the menu and stops there: its click never reaches the page behind.
  const under = (await phone.getByRole('button', { name: 'Menu' }).boundingBox())!;
  await top.click();
  await expect(menu(phone)).toBeVisible();
  const card = (await menu(phone).locator('app-command-panel').boundingBox())!;
  const tap = { x: under.x + under.width / 2, y: under.y + under.height / 2 };
  expect(tap.y < card.y || tap.y > card.y + card.height).toBe(true);
  await phone.touchscreen.tap(tap.x, tap.y);
  await expect(menu(phone)).toBeHidden();
  await expect(phone.getByRole('button', { name: 'Menu' })).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  await expect(phone).toHaveURL(new RegExp(`/projects/${DSP}/board$`));
  await expect(top).toBeFocused();
  await phone.getByRole('button', { name: 'Menu' }).click();
  await phone.locator('aside').getByRole('button', { name: 'Search or jump to' }).click();
  await expect(menu(phone)).toBeVisible();
  await close.click();
  await expect(menu(phone)).toBeHidden();
  await expect(top).toBeFocused();
  // A typed list at 390: Close stays, nothing scrolls sideways.
  const noSideways = () => phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  await top.click();
  await expect(field(phone)).toBeFocused();
  await phone.keyboard.type('bac');
  await expect(selected(phone)).toContainText('Backlog');
  await expect(close).toBeVisible();
  expect(await noSideways()).toBe(true);
  await checkAccessibility(phone, 'the command menu with a typed list at 390');
  await close.click();
  await expect(menu(phone)).toBeHidden();
  // A step at 390: the Move step of an issue, with Back, the breadcrumb and Close; Tab goes over the field, Close and Back only, and Close by the keyboard closes it without moving anything.
  const arrival = 'Arrival window shows in the wrong time zone';
  const arrivalVersion = (await issueNow(`${DSP}-1`)).version;
  await phone.goto(`/issues/${DSP}-1`);
  await expect(phone.getByRole('heading', { level: 1, name: arrival })).toBeVisible();
  await top.click();
  await expect(field(phone)).toBeFocused();
  await expect(selected(phone)).toContainText(`Move ${DSP}-1 to`);
  await phone.keyboard.press('Enter');
  const phoneCrumbs = menu(phone).locator('.crumbs');
  await expect(phoneCrumbs).toHaveText(`Move ${DSP}-1 to`);
  const phoneBack = menu(phone).getByRole('button', { name: 'Back' });
  await expect(phoneBack).toBeVisible();
  await expect(close).toBeVisible();
  expect(await noSideways()).toBe(true);
  await checkAccessibility(phone, "the command menu's Move step at 390");
  await phone.keyboard.press('Tab');
  await expect(close).toBeFocused();
  await phone.keyboard.press('Tab');
  await expect(phoneBack).toBeFocused();
  await phone.keyboard.press('Tab');
  await expect(field(phone)).toBeFocused();
  await phone.keyboard.press('Shift+Tab');
  await expect(phoneBack).toBeFocused();
  await phone.keyboard.press('Shift+Tab');
  await expect(close).toBeFocused();
  await phone.keyboard.press('Enter');
  await expect(menu(phone)).toBeHidden();
  await expect(top).toBeFocused();
  expect((await issueNow(`${DSP}-1`)).version).toBe(arrivalVersion);
  await narrow.close();

  // 13. The whole journey from the keyboard only, at 1440: no click from here to the end of it. Arrows wrap, Tab never changes the results, a key typed fast opens its issue, Tab reaches Back in a step (Close is hidden with a fine pointer), Enter on Back goes back one step, and Escape closes with focus back where it was.
  await page.emulateMedia({ colorScheme: 'light' });
  await openBoard(page, DSP);
  // The page's New issue and the project list arrive after the heading; their rows join the empty list, so the menu opens once both are there.
  await expect(
    page.locator('app-page-header').getByRole('button', { name: 'New issue', exact: true }),
  ).toBeVisible();
  await expect(page.locator('aside .trigger .name', { hasText: 'Dispatch' })).toBeVisible();
  await openMenu();
  const options = menu(page).getByRole('option');
  await expect(selected(page)).toContainText('New issue');
  await expect(options.first()).toHaveAttribute('aria-selected', 'true');
  const rows = await options.count();
  await page.keyboard.press('ArrowUp');
  await expect(options.last()).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('ArrowDown');
  await expect(options.first()).toHaveAttribute('aria-selected', 'true');
  // At the root Tab has nowhere else to go: the field keeps focus and the list stays as it was.
  await page.keyboard.press('Tab');
  await expect(field(page)).toBeFocused();
  await expect(options).toHaveCount(rows);
  await expect(options.first()).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.type(`${DSP}-1`.toLowerCase());
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(new RegExp(`/issues/${DSP}-1$`));
  const arrivalHeading = page.getByRole('heading', { level: 1, name: arrival });
  await expect(arrivalHeading).toBeFocused();
  await openMenu();
  await expect(selected(page)).toContainText(`Move ${DSP}-1 to`);
  await page.keyboard.press('Enter');
  await expect(crumbs).toHaveText(`Move ${DSP}-1 to`);
  await page.keyboard.press('Tab');
  await expect(back).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(crumbs).toHaveCount(0);
  await expect(field(page)).toBeFocused();
  await expect(selected(page)).toContainText(`Move ${DSP}-1 to`);
  await page.keyboard.press('Escape');
  await expect(menu(page)).toBeHidden();
  await expect(arrivalHeading).toBeFocused();
  expect((await issueNow(`${DSP}-1`)).version).toBe(arrivalVersion);

  // 14. At 390 × 500, the viewport an on-screen keyboard leaves: the list's cap follows it, so Close and some veil under the card stay in sight, empty and with a typed list. The menu reads the viewport when it opens, so the size is set first.
  const short = await browser.newContext({
    viewport: { width: 390, height: 500 },
    hasTouch: true,
    storageState: await page.context().storageState(),
  });
  const small = await short.newPage();
  await openBoard(small, DSP);
  const smallTop = small.getByRole('button', { name: 'Search or jump to' }).first();
  await smallTop.click();
  await expect(field(small)).toBeFocused();
  const drawn = () =>
    small.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
    );
  const inSight = async () => {
    // The card drops in shifted up and scaled down: measure it once its own motion has ended.
    await menu(small)
      .locator('app-command-panel')
      .evaluate((panel) =>
        Promise.all(
          panel
            .getAnimations({ subtree: true })
            .map((each) => each.finished.catch(() => undefined)),
        ),
      );
    await drawn();
    const box = (await menu(small).locator('app-command-panel').boundingBox())!;
    const shut = (await menu(small).getByRole('button', { name: 'Close' }).boundingBox())!;
    expect(shut.y).toBeGreaterThanOrEqual(0);
    expect(shut.y + shut.height).toBeLessThanOrEqual(500);
    // The menu keeps 120 px of veil under the card; a few px of rounding are allowed.
    expect(box.y + box.height).toBeLessThanOrEqual(500 - 100);
    expect(await small.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  };
  await inSight();
  await small.keyboard.type('b');
  await expect(selected(small)).toBeVisible();
  await inSight();
  await short.close();

  // 15. Reduced motion: the card does not drop in, the highlight jumps and a step does not slide. The panel's, the view's and the highlight's transition durations are checked, which do not depend on when they are read; `moving` adds a sample taken right after a key, with no poll in between.
  const slow = () =>
    menu(page)
      .locator('app-command-panel')
      .evaluate((panel) =>
        [panel, ...panel.querySelectorAll('.view, .highlight')].flatMap((each) =>
          getComputedStyle(each)
            .transitionDuration.split(',')
            .map((one) => parseFloat(one) * (one.trim().endsWith('ms') ? 1 : 1000))
            .filter((ms) => ms > 0.011),
        ),
      );
  await reduceMotion(page);
  await page.goto(`/issues/${DSP}-1`);
  await expect(arrivalHeading).toBeVisible();
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity)
        .map((animation) => animation.finished.catch(() => undefined)),
    ),
  );
  await page.keyboard.press('ControlOrMeta+k');
  await expect(menu(page)).toBeVisible();
  expect(await moving(page)).toEqual([]);
  await expect(field(page)).toBeFocused();
  expect(await slow()).toEqual([]);
  await page.keyboard.press('ArrowDown');
  expect(await moving(page)).toEqual([]);
  await expect(selected(page)).toContainText(`Assign ${DSP}-1 to`);
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  expect(await moving(page)).toEqual([]);
  await expect(crumbs).toHaveText(`Move ${DSP}-1 to`);
  expect(await slow()).toEqual([]);
  await page.keyboard.press('Escape');
  expect(await moving(page)).toEqual([]);
  await expect(crumbs).toHaveCount(0);
  expect(await slow()).toEqual([]);
  await page.keyboard.press('Escape');
  expect(await moving(page)).toEqual([]);
  await expect(menu(page)).toBeHidden();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  expect((await issueNow(`${DSP}-1`)).version).toBe(arrivalVersion);

  // Typed only: a settings section of the current project, and Issues assigned to…, a step that reads the project's people and opens the issue list with that one assignee filter.
  await openBoard(page, DSP);
  await page.keyboard.press('ControlOrMeta+k');
  await expect(field(page)).toBeFocused();
  await page.keyboard.type('workflow');
  await expect(selected(page)).toContainText('Workflow');
  await expect(selected(page)).toContainText('in Settings');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(new RegExp(`/projects/${DSP}/settings/workflow$`));
  await page.keyboard.press('ControlOrMeta+k');
  await expect(field(page)).toBeFocused();
  await page.keyboard.type('assigned');
  await expect(selected(page)).toContainText('Issues assigned to');
  await page.keyboard.press('Enter');
  await expect(crumbs).toHaveText('Issues assigned to');
  await expect(selected(page)).toContainText('Anna K. (you)');
  await checkAccessibility(page, "the command menu's Issues assigned to step");
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(new RegExp(`/projects/${DSP}/issues\\?assignee=me$`));
  await expect(menu(page)).toBeHidden();

  // Typed only: "Use wilco from the terminal" opens Connect with the wilco CLI chosen (no tile was ever picked in this browser), its steps' heading focused (so the app's arrival focus on the h1 does not scroll back up) and its first step in view, at 390 too, where the tiles stand above them, and on a short phone, where the steps are taller than the screen and their heading must clear the sticky top line.
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
    [390, 667],
  ] as const) {
    await page.setViewportSize({ width, height });
    await openBoard(page, DSP);
    await page.keyboard.press('ControlOrMeta+k');
    await expect(field(page)).toBeFocused();
    await page.keyboard.type('terminal');
    await expect(selected(page)).toContainText('Use wilco from the terminal');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/connect$/);
    await expect(page.getByRole('radio', { name: /^wilco CLI/ })).toBeChecked();
    const steps = page.locator('app-connect-steps');
    const heading = steps.getByRole('heading', { level: 2, name: 'Use wilco from the terminal' });
    await expect(heading).toBeFocused();
    await expect(heading).toBeInViewport();
    await expect(steps.getByText('Install the wilco command')).toBeInViewport();
    const topLine = await page.locator('.top-line').boundingBox();
    expect((await heading.boundingBox())!.y).toBeGreaterThanOrEqual(topLine?.height ?? 0);
  }
  await page.setViewportSize({ width: 1440, height: 900 });

  // Tidy up: archive both projects, so they leave the project list's active rows.
  for (const key of [DSP, DPF]) {
    const project = (await (await page.request.get(`/api/v1/projects/${key}`)).json()) as {
      configVersion: number;
    };
    const archived = await page.request.post(`/api/v1/projects/${key}/archive`, {
      data: { version: project.configVersion },
      headers: origin(page),
    });
    expect(archived.ok()).toBe(true);
  }
});
