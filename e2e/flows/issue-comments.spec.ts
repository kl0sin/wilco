import { expect, test, type APIResponse, type Browser, type Page } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import { createIssue, expectIssueList } from '../issues.js';
import { moving, reduceMotion } from '../motion.js';
import { stampNow } from '../stamp.js';

// Comments on an issue (comments plan Tasks 2.9 and 3.10): comments arrive through the API and MCP, and the issue's Activity shows them among the changes, newest first, with the filter, the deleted line, the link to one comment and Copy link; then people write, edit and delete them on the page. The flows share one database during a run: the projects and the people are new on every run.
const run = stampNow().toString(36);
const KEY = `C${run.slice(-6).toUpperCase()}`;
const ISSUE = `${KEY}-1`;
const PIOTR = `Piotr ${run}`;
const JAN = `Jan S. ${run}`;

test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

async function signIn(page: Page, email: string, name: string): Promise<void> {
  await page.goto('/sign-in');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
}

async function addMember(page: Page, name: string, role: 'Member' | 'Viewer'): Promise<void> {
  await page.getByRole('button', { name: /^Person to add/ }).click();
  await page.getByRole('searchbox', { name: 'Find a person' }).fill(name);
  await page.getByRole('option', { name, exact: true }).click();
  await page.getByRole('button', { name: /^Role to give/ }).click();
  await page.getByRole('option', { name: role, exact: true }).click();
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(
    page.getByRole('list', { name: 'Members' }).getByText(name, { exact: true }),
  ).toBeVisible();
}

/** Posts a comment as the page's person and answers its id. */
async function comment(page: Page, body: string): Promise<{ id: string; version: number }> {
  const response = await page.request.post(`/api/v1/issues/${ISSUE}/comments`, {
    data: { body },
    headers: origin(page),
  });
  expect(response.status()).toBe(201);
  return (await response.json()) as { id: string; version: number };
}

/** The JSON-RPC answer of a /mcp POST, whether the server sent it as JSON or as one server-sent event. */
async function rpc(response: APIResponse): Promise<{ result?: { isError?: boolean } }> {
  const text = await response.text();
  if (!(response.headers()['content-type'] ?? '').includes('text/event-stream'))
    return JSON.parse(text) as { result?: { isError?: boolean } };
  const event = text.split('\n').find((line) => line.startsWith('data: '));
  return JSON.parse(event?.slice('data: '.length) ?? '{}') as { result?: { isError?: boolean } };
}

/** Session writes through `page.request` carry the page's origin, as the API's origin check asks (board.spec.ts). */
const origin = (page: Page) => ({ origin: new URL(page.url()).origin });
const rows = (page: Page) => page.locator('ol.wl-entries > li');
const row = (page: Page, id: string) => page.locator(`ol.wl-entries > li[id="comment-${id}"]`);
const filter = (page: Page, name: string) =>
  page.getByRole('group', { name: 'Show' }).getByRole('button', { name, exact: true });
const open = async (page: Page, hash = '') => {
  await page.goto(`/issues/${ISSUE}${hash}`);
  await expect(page.getByRole('list', { name: 'Activity' })).toBeVisible();
};

test('comments from the API and MCP read in the issue’s one stream, with the filter, links to one comment and Copy link', async ({
  page,
  browser,
  request,
}) => {
  test.setTimeout(240_000);
  await signIn(page, 'anna@example.com', 'Anna K.');
  const others: Awaited<ReturnType<Browser['newContext']>>[] = [];
  let token: string | null = null;
  try {
    const piotrContext = await browser.newContext();
    const janContext = await browser.newContext();
    others.push(piotrContext, janContext);
    const piotr = await piotrContext.newPage();
    const jan = await janContext.newPage();
    await signIn(piotr, `piotr.${run}@example.com`, PIOTR);
    await signIn(jan, `jan.${run}@example.com`, JAN);

    // Anna makes Dispatch, private, with one issue; Piotr may comment, Jan reads.
    await page.locator('app-page-header').getByRole('link', { name: 'New project' }).click();
    // Key first, as in private-project.spec.ts: the name then suggests none (minors line 255).
    await page.getByLabel('Key', { exact: true }).fill(KEY);
    await page.getByLabel('Name', { exact: true }).fill('Dispatch');
    await page.getByRole('radio', { name: 'Private' }).check();
    await page.getByRole('button', { name: 'Create project' }).click();
    await expectIssueList(page, 'Dispatch');
    await createIssue(page, 'Arrival window shows in the wrong time zone');
    await page.getByRole('link', { name: 'Members' }).click();
    await addMember(page, PIOTR, 'Member');
    await addMember(page, JAN, 'Viewer');

    // 55 older comments, so Comments has a second page; then the ones the stream is read for.
    const older: string[] = [];
    for (let n = 1; n <= 55; n++) older.push((await comment(page, `Depot floor check ${n}.`)).id);
    const edited = await comment(page, 'The arrival window is **two hours** off in Lisbon.');
    const patched = await page.request.patch(`/api/v1/comments/${edited.id}`, {
      data: { body: 'The arrival window is **one hour** off in Lisbon.', version: edited.version },
      headers: origin(page),
    });
    expect(patched.status()).toBe(200);
    const gone = await comment(piotr, 'Wrong issue, sorry.');
    expect(
      (
        await page.request.delete(`/api/v1/comments/${gone.id}`, { headers: origin(page) })
      ).status(),
    ).toBe(204);
    const created = await page.request.post('/api/v1/tokens', {
      data: { name: `Shift helper ${run}`, scope: 'issues:write', expiresInDays: 1 },
      headers: origin(page),
    });
    expect(created.status()).toBe(201);
    const made = (await created.json()) as { token: { id: string }; secret: string };
    token = made.token.id;
    // Over MCP as an assistant would call it: the bare request context, no session; the client is named by its User-Agent.
    const added = await request.post('/mcp', {
      headers: {
        Authorization: `Bearer ${made.secret}`,
        Accept: 'application/json, text/event-stream',
        'MCP-Protocol-Version': '2025-11-25',
        'User-Agent': 'Shift helper',
      },
      data: {
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: {
          name: 'add_comment',
          arguments: { key: ISSUE, body: 'Checked on the night shift: the window is right.' },
        },
      },
    });
    expect(added.status()).toBe(200);
    expect((await rpc(added)).result?.isError ?? false).toBe(false);

    // The stream, at 1440: newest first, comments and changes in one list.
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page);
    await expect(filter(page, 'Everything')).toHaveAttribute('aria-pressed', 'true');
    await expect(rows(page).first()).toContainText('Anna K. commented over MCP · Shift helper');
    const editedRow = row(page, edited.id);
    await expect(editedRow).toContainText('one hour');
    await expect(editedRow.locator('.edited')).toHaveText(/edited/);
    await expect(row(page, gone.id)).toContainText(`Anna K. deleted ${PIOTR}'s comment`);
    await expect(row(page, gone.id).locator('app-markdown')).toHaveCount(0);
    await expect(page.getByText('Wrong issue, sorry.')).toHaveCount(0);
    await checkAccessibility(page, 'the mixed stream, light');
    await page.emulateMedia({ colorScheme: 'dark' });
    await checkAccessibility(page, 'the mixed stream, dark');
    await page.emulateMedia({ colorScheme: 'light' });

    // "⋯" opens from the keyboard with Copy link in it, and Escape gives focus back.
    const more = editedRow.getByRole('button', { name: /^Actions for Anna K\.'s comment, / });
    await more.focus();
    await page.keyboard.press('Enter');
    // Anna wrote it: Edit comes first, as the design orders the menu, then Copy link.
    await expect(page.getByRole('menuitem', { name: 'Edit' })).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('menuitem', { name: 'Copy link' })).toBeFocused();
    await checkAccessibility(page, 'the stream with a comment’s menu open');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('status').filter({ hasText: 'Link copied.' })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(
      new RegExp(`/issues/${ISSUE}#comment-${edited.id}$`),
    );
    await expect(more).toBeFocused();

    // Comments: no change rows and no deleted line; two pages; not carried over a reload, which opens on Everything (the owner, 2026-12-04).
    await filter(page, 'Comments').click();
    await expect(filter(page, 'Comments')).toHaveAttribute('aria-pressed', 'true');
    await expect(filter(page, 'Comments')).toBeFocused();
    await expect(rows(page)).toHaveCount(50);
    await expect(row(page, gone.id)).toHaveCount(0);
    await page.getByRole('button', { name: 'Show earlier comments' }).click();
    await expect(rows(page)).toHaveCount(57);
    // The last page takes the foot away: focus goes to the first row that arrived.
    await expect(rows(page).nth(50)).toBeFocused();
    await page.reload();
    await expect(filter(page, 'Everything')).toHaveAttribute('aria-pressed', 'true');
    await filter(page, 'Comments').click();
    await expect(filter(page, 'Comments')).toHaveAttribute('aria-pressed', 'true');
    await expect(rows(page)).toHaveCount(50);
    // A failed page is worded by the filter, and the foot stays to press again.
    await page.route(
      (url) => url.pathname.endsWith('/activity') && url.searchParams.has('cursor'),
      (route) => route.fulfill({ status: 500, body: '' }),
    );
    await page.getByRole('button', { name: 'Show earlier comments' }).click();
    await expect(page.getByText('Earlier comments could not be loaded. Try again.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Show earlier comments' })).toBeVisible();
    await page.unrouteAll();
    // Changes: the deleted line and the change rows, no comment.
    await filter(page, 'Changes').click();
    await expect(row(page, gone.id)).toBeVisible();
    await expect(row(page, edited.id)).toHaveCount(0);
    await expect(rows(page).last()).toContainText('created this issue');

    // A link to a comment on the first page, under Everything.
    await open(page, `#comment-${edited.id}`);
    await expect(editedRow).toBeFocused();
    await expect(filter(page, 'Everything')).toHaveAttribute('aria-pressed', 'true');
    // A link to one on a later page.
    await open(page, `#comment-${older[0]}`);
    await expect(row(page, older[0]!)).toBeFocused();
    // The time link lands on its own click, and again on a second one.
    const time = editedRow.locator('a.when');
    await time.click();
    await expect(editedRow).toBeFocused();
    await expect(editedRow).toHaveClass(/wl-landed/);
    await expect(page).toHaveURL(new RegExp(`#comment-${edited.id}$`));
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await time.click();
    await expect(editedRow).toBeFocused();
    await expect(editedRow).toHaveClass(/wl-landed/);
    // A link to the deleted line under Comments.
    await filter(page, 'Comments').click();
    await expect(filter(page, 'Comments')).toHaveAttribute('aria-pressed', 'true');
    await open(page, `#comment-${gone.id}`);
    await expect(row(page, gone.id)).toBeFocused();
    await expect(filter(page, 'Everything')).toHaveAttribute('aria-pressed', 'true');
    // An unknown comment.
    await open(page, '#comment-019aa0c0-0000-7000-8000-000000000999');
    await expect(page.getByText('There is no such comment on this issue.')).toBeVisible();

    // Reduced motion: a link lands with focus and nothing moves. What the toast above started finishes first: a transition begun before the switch keeps its old duration.
    await reduceMotion(page);
    await expect.poll(() => moving(page)).toEqual([]);
    await open(page, `#comment-${edited.id}`);
    await expect(editedRow).toBeFocused();
    expect(await moving(page)).toEqual([]);
    await page.emulateMedia({ reducedMotion: 'no-preference' });

    // Jan, a Viewer, reads the same stream; "⋯" holds Copy link only.
    await open(jan);
    await expect(row(jan, edited.id)).toBeVisible();
    await row(jan, edited.id)
      .getByRole('button', { name: /^Actions for / })
      .click();
    await expect(jan.getByRole('menuitem')).toHaveText(['Copy link']);
    await jan.keyboard.press('Escape');

    // 390 × 844 with touch: no sideways scroll, "⋯" shown, axe in both themes.
    const narrowContext = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
      storageState: await page.context().storageState(),
    });
    others.push(narrowContext);
    const narrow = await narrowContext.newPage();
    await open(narrow);
    // The remembered filter came with the storage: show everything, so the change rows and the deleted line are measured too.
    await filter(narrow, 'Everything').click();
    await expect(filter(narrow, 'Everything')).toHaveAttribute('aria-pressed', 'true');
    await expect(row(narrow, gone.id)).toBeVisible();
    // The 58 comments fill the first page: the change rows are on the next.
    await narrow.getByRole('button', { name: 'Show earlier comments and changes' }).click();
    await expect(rows(narrow).and(narrow.locator(':not([id])')).first()).toBeVisible();
    expect(await narrow.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      390,
    );
    const narrowMore = row(narrow, edited.id).getByRole('button', { name: /^Actions for / });
    expect(await narrowMore.evaluate((node) => getComputedStyle(node).opacity)).toBe('1');
    // Focus moving up stops below the sticky top line, not under it (WCAG 2.4.11): "⋯" half above the window's top (one wholly out of sight the browser centres), Shift+Tab from the control after it brings it back clear of the line.
    const readFrom = await narrow.evaluate(() => window.scrollY);
    await narrowMore.focus();
    await narrow.keyboard.press('Tab');
    await narrowMore.evaluate((node) =>
      window.scrollBy({
        top: node.getBoundingClientRect().top + node.getBoundingClientRect().height / 2,
        behavior: 'instant',
      }),
    );
    await narrow.keyboard.press('Shift+Tab');
    await expect(narrowMore).toBeFocused();
    const topLine = await narrow.locator('.top-line').boundingBox();
    if (!topLine) throw new Error('the top line has no box at 390 px');
    expect(Math.round((await narrowMore.boundingBox())?.y ?? Number.NaN)).toBeGreaterThanOrEqual(
      Math.round(topLine.y + topLine.height),
    );
    // axe reads the stream where it was before: a control left half under the top line counts as a target too small.
    await narrow.evaluate((top) => window.scrollTo({ top, behavior: 'instant' }), readFrom);
    await checkAccessibility(narrow, 'the stream at 390 px, light');
    await narrow.emulateMedia({ colorScheme: 'dark' });
    await checkAccessibility(narrow, 'the stream at 390 px, dark');
  } finally {
    if (token)
      await page.request.post(`/api/v1/tokens/${token}/revoke`, {
        data: {},
        headers: origin(page),
      });
    for (const context of others) await context.close();
  }
});

// Writing on the page (comments plan Task 3.10): its own project, so the reading flow above is untouched.
const WRITE_KEY = `W${run.slice(-6).toUpperCase()}`;
const WRITE_ISSUE = `${WRITE_KEY}-1`;
/** Piotr of this test: his own name, since the reading test above already signs in a Piotr of this run. */
const WRITER = `Piotr W. ${run}`;
const openWriting = async (page: Page) => {
  await page.goto(`/issues/${WRITE_ISSUE}`);
  await expect(page.getByRole('list', { name: 'Activity' })).toBeVisible();
};
const composer = (page: Page) => page.locator('app-comment-composer');
const editorOf = (scope: ReturnType<Page['locator']>) => scope.locator('.ProseMirror');
const writeButton = (page: Page) =>
  composer(page).getByRole('button', { name: /^Write (a|the first) comment/ });
const say = (page: Page) =>
  page.evaluate(() => document.getElementById('wl-announcer')?.textContent ?? '');
const keptDrafts = (page: Page) =>
  page.evaluate(() =>
    Object.fromEntries(
      Object.entries(sessionStorage)
        .filter(([key]) => key.includes('#comment'))
        .map(([key, value]) => [key.slice(key.lastIndexOf('#')), JSON.parse(value) as unknown]),
    ),
  );
async function sendFromComposer(page: Page, words: string): Promise<void> {
  await writeButton(page).click();
  await expect(editorOf(composer(page))).toBeFocused();
  await page.keyboard.type(words);
  await page.keyboard.press('ControlOrMeta+Enter');
}

test('people write, edit and delete comments on the page, and nothing typed is lost', async ({
  page,
  browser,
}) => {
  test.setTimeout(300_000);
  await signIn(page, 'anna@example.com', 'Anna K.');
  const others: Awaited<ReturnType<Browser['newContext']>>[] = [];
  try {
    const piotrContext = await browser.newContext();
    others.push(piotrContext);
    const piotr = await piotrContext.newPage();
    await signIn(piotr, `piotr.w.${run}@example.com`, WRITER);
    const piotrId = (
      (await (await piotr.request.get('/api/v1/me')).json()) as { user: { id: string } }
    ).user.id;

    await page.locator('app-page-header').getByRole('link', { name: 'New project' }).click();
    // Key first, as in private-project.spec.ts: the name then suggests none (minors line 255).
    await page.getByLabel('Key', { exact: true }).fill(WRITE_KEY);
    await page.getByLabel('Name', { exact: true }).fill('Depot floor');
    await page.getByRole('radio', { name: 'Private' }).check();
    await page.getByRole('button', { name: 'Create project' }).click();
    await expectIssueList(page, 'Depot floor');
    await createIssue(page, 'Arrival window shows in the wrong time zone');
    await page.getByRole('link', { name: 'Members' }).click();
    await addMember(page, WRITER, 'Member');

    // Reading the issue loads no editor; pointing at "Write a comment" starts it.
    const editorRequests: string[] = [];
    page.on('request', (request) => {
      if (/editor\.css|description-editor/.test(request.url())) editorRequests.push(request.url());
    });
    await page.setViewportSize({ width: 1440, height: 900 });
    await openWriting(page);
    expect(editorRequests).toEqual([]);

    // Keyboard only: Tab to "Write a comment", Enter, a link, a list and code, Ctrl/⌘+Enter.
    for (let tab = 0; tab < 80; tab++) {
      if (await writeButton(page).evaluate((node) => node === document.activeElement)) break;
      await page.keyboard.press('Tab');
    }
    await expect(writeButton(page)).toBeFocused();
    expect(editorRequests.length).toBeGreaterThan(0);
    await page.keyboard.press('Enter');
    await expect(editorOf(composer(page))).toBeFocused();
    await page.keyboard.type('See https://example.com/zones ');
    await page.keyboard.press('Enter');
    await page.keyboard.type('- night shift');
    await page.keyboard.press('Enter');
    await page.keyboard.type('depot floor');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await page.keyboard.type('`formatInZone` is the fix.');
    await page.keyboard.press('Alt+F10');
    await expect(composer(page).getByRole('button', { name: 'Bold' })).toBeFocused();
    await editorOf(composer(page)).focus();
    await checkAccessibility(page, 'the opened composer');
    await page.keyboard.press('ControlOrMeta+Enter');
    await expect(rows(page).first()).toContainText('formatInZone is the fix.');
    await expect(rows(page).first().locator('a[href="https://example.com/zones"]')).toBeVisible();
    await expect(rows(page).first().locator('li')).toHaveCount(2);
    await expect(writeButton(page)).toBeFocused();
    await expect.poll(() => say(page)).toBe('Comment added.');

    // With the pointer.
    await sendFromComposer(page, 'Sent with the pointer.');
    await expect(rows(page).first()).toContainText('Sent with the pointer.');

    // Enter, then typing with no pause: every key lands in the composer, and an e is never the page's E (the description stays closed).
    await expect(writeButton(page)).toBeFocused();
    await page.keyboard.press('Enter');
    await page.keyboard.type('every key here');
    await page.keyboard.press('ControlOrMeta+Enter');
    await expect(rows(page).first()).toContainText('every key here');
    await expect(page.getByRole('button', { name: 'Save', exact: true })).toHaveCount(0);

    // A printed key on the closed field (composer variant A) opens it and is typed there: never the page's E or C.
    await expect(writeButton(page)).toBeFocused();
    await page.keyboard.type('each key typed on the field, even e and c');
    await expect(editorOf(composer(page))).toContainText(
      'each key typed on the field, even e and c',
    );
    await page.keyboard.press('ControlOrMeta+Enter');
    await expect(rows(page).first()).toContainText('each key typed on the field, even e and c');
    await expect(page.getByRole('button', { name: 'Save', exact: true })).toHaveCount(0);
    await expect(page.getByRole('dialog')).toHaveCount(0);

    // A double click on the closed field opens it once; its second click, landing on the toolbar that opened under it, turns no tool on.
    await writeButton(page).dblclick();
    await expect(editorOf(composer(page))).toBeFocused();
    await expect(
      composer(page).locator('app-description-toolbar [aria-pressed="true"]'),
    ).toHaveCount(0);
    await composer(page).getByRole('button', { name: 'Cancel' }).click();
    await expect(writeButton(page)).toBeFocused();

    // From the command menu: Comment on the issue opens the composer with the caret in it, and the keys typed next land there.
    await page.keyboard.press('ControlOrMeta+k');
    const menu = page.getByRole('dialog', { name: 'Search or jump to' });
    await expect(menu.getByRole('combobox')).toBeFocused();
    await page.keyboard.type('comment on');
    await expect(menu.locator('[role="option"][aria-selected="true"]')).toContainText(
      `Comment on ${WRITE_ISSUE}`,
    );
    await page.keyboard.press('Enter');
    await expect(menu).toHaveCount(0);
    await expect(editorOf(composer(page))).toBeFocused();
    await page.keyboard.type('Sent from the command menu.');
    await page.keyboard.press('ControlOrMeta+Enter');
    await expect(rows(page).first()).toContainText('Sent from the command menu.');
    await expect(writeButton(page)).toBeFocused();

    // Edit it in place, with the edited mark.
    const mine = rows(page).first();
    await mine.getByRole('button', { name: /^Actions for Anna K\.'s comment/ }).click();
    await page.getByRole('menuitem', { name: 'Edit' }).click();
    await expect(editorOf(mine)).toBeFocused();
    await page.keyboard.type(' Also on the day shift.');
    await page.keyboard.press('ControlOrMeta+Enter');
    await expect(mine).toContainText('Also on the day shift.');
    await expect(mine.locator('.edited')).toBeVisible();
    await expect(mine.getByRole('button', { name: /^Actions for / })).toBeFocused();

    // A version conflict: the comment changed through the API meanwhile; the text stays, with the banner and the foot's line.
    const mineId = (await mine.getAttribute('id'))!.replace('comment-', '');
    await mine.getByRole('button', { name: /^Actions for / }).click();
    await page.getByRole('menuitem', { name: 'Edit' }).click();
    await expect(editorOf(mine)).toBeFocused();
    await page.keyboard.type(' Marker of mine.');
    const current = (await (await page.request.get(`/api/v1/comments/${mineId}`)).json()) as {
      version: number;
    };
    expect(
      (
        await page.request.patch(`/api/v1/comments/${mineId}`, {
          data: { body: 'Changed in another tab.', version: current.version },
          headers: origin(page),
        })
      ).status(),
    ).toBe(200);
    await page.keyboard.press('ControlOrMeta+Enter');
    await expect(page.locator('app-conflict-banner [role="alert"]')).toHaveText(
      'This comment changed while you were editing. Your change was not saved.',
    );
    await expect(mine.locator('app-editor-foot')).toContainText(
      'Not saved: this comment changed meanwhile.',
    );
    await expect(editorOf(mine)).toContainText('Marker of mine.');
    await checkAccessibility(page, 'an edit with its conflict');
    await page.getByRole('button', { name: 'Dismiss' }).click();
    await expect(editorOf(mine)).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(mine).toContainText('Changed in another tab.');

    // Delete one's own through the dialog.
    await mine.getByRole('button', { name: /^Actions for / }).click();
    await page.getByRole('menuitem', { name: 'Delete…' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText(
      'Its text is removed for everyone and cannot be brought back.',
    );
    await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
    await checkAccessibility(page, 'the delete dialog');
    // The server's answer first, then the row: in a full CI run the delete has taken 5.1 s, past the five seconds an expect waits.
    const removed = page.waitForResponse(
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname === `/api/v1/comments/${mineId}`,
    );
    await dialog.getByRole('button', { name: 'Delete comment' }).click();
    expect((await removed).ok()).toBe(true);
    await expect(row(page, mineId)).toContainText('Anna K. deleted a comment');
    await expect(row(page, mineId)).toBeFocused();
    await expect(page.getByText('Changed in another tab.')).toHaveCount(0);

    // An Admin (Anna) deleting Piotr's, with the Admin's wording.
    const piotrs = (await (
      await piotr.request.post(`/api/v1/issues/${WRITE_ISSUE}/comments`, {
        data: { body: 'Piotr was here.' },
        headers: { origin: new URL(page.url()).origin },
      })
    ).json()) as { id: string };
    await page.reload();
    await row(page, piotrs.id)
      .getByRole('button', { name: /^Actions for / })
      .click();
    await expect(page.getByRole('menuitem')).toHaveText(['Copy link', 'Delete…']);
    await page.getByRole('menuitem', { name: 'Delete…' }).click();
    await expect(page.getByRole('dialog')).toContainText(
      `${WRITER}'s comment is removed for everyone`,
    );
    const gone = page.waitForResponse(
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname === `/api/v1/comments/${piotrs.id}`,
    );
    await page.getByRole('dialog').getByRole('button', { name: 'Delete comment' }).click();
    expect((await gone).ok()).toBe(true);
    await expect(row(page, piotrs.id)).toContainText(`Anna K. deleted ${WRITER}'s comment`);

    // A send under Changes switches to Everything.
    await filter(page, 'Changes').click();
    await expect(filter(page, 'Changes')).toHaveAttribute('aria-pressed', 'true');
    await sendFromComposer(page, 'Sent under Changes.');
    await expect(filter(page, 'Everything')).toHaveAttribute('aria-pressed', 'true');
    await expect(rows(page).first()).toContainText('Sent under Changes.');

    // The composer's draft and an edit's draft across a reload.
    await writeButton(page).click();
    await expect(editorOf(composer(page))).toBeFocused();
    await page.keyboard.type('A draft across a reload.');
    await page.waitForTimeout(300);
    await page.reload();
    await expect(editorOf(composer(page))).toContainText('A draft across a reload.');
    await expect(composer(page)).toContainText('Restored what you were writing.');
    await composer(page).getByRole('button', { name: 'Cancel' }).click();
    const latest = rows(page).first();
    await latest.getByRole('button', { name: /^Actions for / }).click();
    await page.getByRole('menuitem', { name: 'Edit' }).click();
    await expect(editorOf(latest)).toBeFocused();
    await page.keyboard.type(' Edit across a reload.');
    await page.waitForTimeout(300);
    await page.reload();
    await expect(editorOf(rows(page).first())).toContainText('Edit across a reload.');
    await rows(page).first().getByRole('button', { name: 'Cancel' }).click();

    // A send whose first answer is lost after the server wrote it: the text stays, a second press sends the same id and gets the 200 repeat; one comment.
    let lost = false;
    await page.route(`**/api/v1/issues/${WRITE_ISSUE}/comments`, async (route) => {
      if (lost || route.request().method() !== 'POST') return route.continue();
      lost = true;
      await route.fetch();
      await route.abort();
    });
    await sendFromComposer(page, 'Sent once, answer lost.');
    await expect(page.getByText('Your comment was not sent. Try again.')).toBeVisible();
    await expect(editorOf(composer(page))).toContainText('Sent once, answer lost.');
    await editorOf(composer(page)).focus();
    await page.keyboard.press('ControlOrMeta+Enter');
    await expect(writeButton(page)).toBeFocused();
    await expect(rows(page).filter({ hasText: 'Sent once, answer lost.' })).toHaveCount(1);
    const listed = async (text: string) =>
      (
        (await (
          await page.request.get(`/api/v1/issues/${WRITE_ISSUE}/activity?show=comments`)
        ).json()) as {
          items: { body: string }[];
        }
      ).items.filter((item) => item.body === text).length;
    expect(await listed('Sent once, answer lost.')).toBe(1);
    // The same with a reload in between: the restored draft's send, while the stream read on load already holds the comment.
    lost = false;
    await sendFromComposer(page, 'Lost, then a reload.');
    await expect(editorOf(composer(page))).toContainText('Lost, then a reload.');
    await page.reload();
    await expect(rows(page).filter({ hasText: 'Lost, then a reload.' })).toHaveCount(1);
    await editorOf(composer(page)).focus();
    await page.keyboard.press('ControlOrMeta+Enter');
    await expect(writeButton(page)).toBeFocused();
    await expect(rows(page).filter({ hasText: 'Lost, then a reload.' })).toHaveCount(1);
    expect(await listed('Lost, then a reload.')).toBe(1);
    await page.unrouteAll();

    // A send that fails (503) keeps the text.
    await page.route(`**/api/v1/issues/${WRITE_ISSUE}/comments`, (route) =>
      route.request().method() === 'POST'
        ? route.fulfill({ status: 503, body: '' })
        : route.continue(),
    );
    await sendFromComposer(page, 'Marker kept after a 503.');
    await expect(page.getByText('Your comment was not sent. Try again.')).toBeVisible();
    await expect(editorOf(composer(page))).toContainText('Marker kept after a 503.');
    expect(await keptDrafts(page)).toMatchObject({
      '#comment': { markdown: 'Marker kept after a 503.' },
    });
    await page.unrouteAll();
    await composer(page).getByRole('button', { name: 'Cancel' }).click();

    // The editor's toolbar sticks under the top line while a long comment is written.
    await writeButton(page).click();
    await expect(editorOf(composer(page))).toBeFocused();
    for (let line = 0; line < 40; line++) {
      await page.keyboard.type(`Line ${line} of a long comment.`);
      await page.keyboard.press('Enter');
    }
    const toolbar = composer(page).getByRole('toolbar');
    const top = (await toolbar.boundingBox())?.y ?? -1;
    expect(top).toBeGreaterThanOrEqual(0);
    expect(top).toBeLessThan(120);
    await composer(page).getByRole('button', { name: 'Cancel' }).click();

    // Piotr edits his comment while Anna deletes it: the text stays, read-only with Close.
    await openWriting(piotr);
    const his = (await (
      await piotr.request.post(`/api/v1/issues/${WRITE_ISSUE}/comments`, {
        data: { body: 'Piotr again.' },
        headers: origin(piotr),
      })
    ).json()) as { id: string };
    await piotr.reload();
    await row(piotr, his.id)
      .getByRole('button', { name: /^Actions for / })
      .click();
    await piotr.getByRole('menuitem', { name: 'Edit' }).click();
    await expect(editorOf(row(piotr, his.id))).toBeFocused();
    await piotr.keyboard.type(' Typed while it went.');
    expect(
      (await page.request.delete(`/api/v1/comments/${his.id}`, { headers: origin(page) })).status(),
    ).toBe(204);
    await piotr.keyboard.press('ControlOrMeta+Enter');
    await expect(
      piotr.getByText('This comment was deleted, so your change was not saved.'),
    ).toBeVisible();
    await expect(editorOf(row(piotr, his.id))).toContainText('Typed while it went.');
    await expect(row(piotr, his.id).locator('app-editor-foot').getByRole('button')).toHaveText([
      'Close',
    ]);
    await row(piotr, his.id).getByRole('button', { name: 'Close' }).click();
    await expect(row(piotr, his.id)).toContainText(`Anna K. deleted ${WRITER}'s comment`);

    // A lost role mid-edit: Piotr made Viewer through the API; the edit stays read-only, Edit and Delete leave the menus.
    const kept = (await (
      await piotr.request.post(`/api/v1/issues/${WRITE_ISSUE}/comments`, {
        data: { body: 'Before the role went.' },
        headers: origin(piotr),
      })
    ).json()) as { id: string };
    await piotr.reload();
    await row(piotr, kept.id)
      .getByRole('button', { name: /^Actions for / })
      .click();
    await piotr.getByRole('menuitem', { name: 'Edit' }).click();
    await expect(editorOf(row(piotr, kept.id))).toBeFocused();
    await piotr.keyboard.type(' After it went.');
    expect(
      (
        await page.request.put(`/api/v1/projects/${WRITE_KEY}/members/${piotrId}`, {
          data: { role: 'Viewer' },
          headers: origin(page),
        })
      ).ok(),
    ).toBe(true);
    await piotr.keyboard.press('ControlOrMeta+Enter');
    await expect(piotr.getByText('You can no longer change issues in this project.')).toBeVisible();
    await expect(editorOf(row(piotr, kept.id))).toContainText('After it went.');
    await row(piotr, kept.id).getByRole('button', { name: 'Close' }).click();
    await expect(composer(piotr)).toContainText(`You can read Depot floor. Members can comment.`);
    await row(piotr, kept.id)
      .getByRole('button', { name: /^Actions for / })
      .click();
    await expect(piotr.getByRole('menuitem')).toHaveText(['Copy link']);
    await piotr.keyboard.press('Escape');
    await checkAccessibility(piotr, 'the Viewer’s view');

    // 390 × 844 with touch: the composer and an edit, no sideways scroll, axe.
    const narrowContext = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
      storageState: await page.context().storageState(),
    });
    others.push(narrowContext);
    const narrow = await narrowContext.newPage();
    await openWriting(narrow);
    await writeButton(narrow).tap();
    await expect(editorOf(composer(narrow))).toBeVisible();
    await narrow.keyboard.type('Written on a phone.');
    expect(await narrow.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      390,
    );
    await checkAccessibility(narrow, 'the opened composer at 390 px');
    // No key cap where there is no keyboard, anywhere on the page (flow scan 2026-12-18: the phone showed ⌘↵, Edit's E and Link's L).
    await expect(
      composer(narrow)
        .getByRole('button', { name: /^Comment/ })
        .locator('app-key-cap'),
    ).toBeHidden();
    await expect(narrow.locator('app-key-cap:visible')).toHaveCount(0);
    await composer(narrow)
      .getByRole('button', { name: /^Comment/ })
      .tap();
    await expect(rows(narrow).first()).toContainText('Written on a phone.');

    // Reduced motion: a send moves nothing.
    await reduceMotion(page);
    await sendFromComposer(page, 'Reduced motion.');
    await expect(rows(page).first()).toContainText('Reduced motion.');
    expect(await moving(page)).toEqual([]);
    await page.emulateMedia({ reducedMotion: 'no-preference' });

    // An archived project: the read-only line.
    const project = (await (await page.request.get(`/api/v1/projects/${WRITE_KEY}`)).json()) as {
      configVersion: number;
    };
    expect(
      (
        await page.request.post(`/api/v1/projects/${WRITE_KEY}/archive`, {
          data: { version: project.configVersion },
          headers: origin(page),
        })
      ).ok(),
    ).toBe(true);
    await openWriting(page);
    await expect(composer(page)).toContainText(
      'Depot floor is archived. Its comments can be read, not changed.',
    );
    await expect(writeButton(page)).toHaveCount(0);
  } finally {
    for (const context of others) await context.close();
  }
});

test('Escape keeps the composer’s and an edit’s draft with “Draft kept”, Cancel throws it away, and a reload opens neither', async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  await signIn(page, 'anna@example.com', 'Anna K.');
  const key = `D${run.slice(-6).toUpperCase()}`;
  const issueKey = `${key}-1`;
  expect(
    (
      await page.request.post('/api/v1/projects', {
        data: { key, name: `Dispatch ${key}`, template: 'software', visibility: 'organisation' },
        headers: origin(page),
      })
    ).ok(),
  ).toBe(true);
  expect(
    (
      await page.request.post(`/api/v1/projects/${key}/issues`, {
        data: { title: `Retry queue stalls ${key}` },
        headers: origin(page),
      })
    ).ok(),
  ).toBe(true);
  const posted = await page.request.post(`/api/v1/issues/${issueKey}/comments`, {
    data: { body: `Checked the depot ${key}.` },
    headers: origin(page),
  });
  expect(posted.status()).toBe(201);
  const { id } = (await posted.json()) as { id: string };
  const mine = row(page, id);
  const kept = (scope: ReturnType<Page['locator']>) => scope.locator('.kept');
  const go = async (target: Page) => {
    await target.goto(`/issues/${issueKey}`);
    await expect(target.getByRole('list', { name: 'Activity' })).toBeVisible();
  };
  const answered = (method: string, path: string) =>
    page.waitForResponse(
      (response) => response.request().method() === method && response.url().endsWith(path),
    );
  await page.setViewportSize({ width: 1440, height: 900 });
  await go(page);

  // The composer by keyboard: Escape keeps what was typed, "Draft kept" on "Write a comment", said once, focus there.
  await writeButton(page).focus();
  await page.keyboard.press('Enter');
  await expect(editorOf(composer(page))).toBeFocused();
  await page.keyboard.type('Half a comment.');
  await page.keyboard.press('Escape');
  await expect(editorOf(composer(page))).toHaveCount(0);
  await expect(writeButton(page)).toBeFocused();
  await expect(kept(composer(page))).toHaveText('Draft kept');
  await expect.poll(() => say(page)).toBe('The draft is kept. Write a comment brings it back.');
  expect(await keptDrafts(page)).toMatchObject({ '#comment': { closed: true } });
  await checkAccessibility(page, 'the composer with Draft kept');

  // A reload opens no composer; Write a comment brings the text back, said restored; the send takes the line away.
  await page.reload();
  await expect(page.getByRole('list', { name: 'Activity' })).toBeVisible();
  await expect(kept(composer(page))).toHaveText('Draft kept');
  await expect(editorOf(composer(page))).toHaveCount(0);
  await writeButton(page).click();
  await expect(editorOf(composer(page))).toContainText('Half a comment.');
  await expect(composer(page).locator('app-editor-foot .restored')).toHaveText(
    'Restored what you were writing.',
  );
  const sent = answered('POST', `/issues/${issueKey}/comments`);
  await page.keyboard.press('ControlOrMeta+Enter');
  expect((await sent).status()).toBe(201);
  await expect(rows(page).first()).toContainText('Half a comment.');
  await expect(kept(composer(page))).toHaveCount(0);

  // By the pointer: Escape, then Write a comment and Cancel throw it away.
  await writeButton(page).click();
  await expect(editorOf(composer(page))).toBeFocused();
  await page.keyboard.type('Thrown away.');
  await page.keyboard.press('Escape');
  await expect(kept(composer(page))).toBeVisible();
  await writeButton(page).click();
  await expect(editorOf(composer(page))).toContainText('Thrown away.');
  await composer(page).getByRole('button', { name: 'Cancel' }).click();
  await expect(writeButton(page)).toBeFocused();
  await expect(kept(composer(page))).toHaveCount(0);
  expect(await keptDrafts(page)).toEqual({});

  // An edit: Escape keeps it beside the comment's ⋯, focus on its "⋯"; a reload opens no edit; Edit brings it back and Save takes the line away.
  await mine.getByRole('button', { name: /^Actions for / }).click();
  await page.getByRole('menuitem', { name: 'Edit' }).click();
  await expect(editorOf(mine)).toBeFocused();
  await page.keyboard.type(' Twice.');
  await page.keyboard.press('Escape');
  await expect(editorOf(mine)).toHaveCount(0);
  await expect(mine.getByRole('button', { name: /^Actions for / })).toBeFocused();
  await expect(kept(mine)).toHaveText('Draft kept');
  await expect.poll(() => say(page)).toBe('The draft is kept. Edit brings it back.');
  await checkAccessibility(page, 'an edit with Draft kept');
  await page.reload();
  await expect(page.getByRole('list', { name: 'Activity' })).toBeVisible();
  await expect(kept(mine)).toHaveText('Draft kept');
  await expect(editorOf(mine)).toHaveCount(0);
  await mine.getByRole('button', { name: /^Actions for / }).click();
  await page.getByRole('menuitem', { name: 'Edit' }).click();
  await expect(editorOf(mine)).toContainText('Twice.');
  const edited = answered('PATCH', `/comments/${id}`);
  await page.keyboard.press('ControlOrMeta+Enter');
  expect((await edited).ok()).toBe(true);
  await expect(mine).toContainText('Twice.');
  await expect(kept(mine)).toHaveCount(0);

  // A reload in the middle of an edit, with no Escape, reopens it as before.
  await mine.getByRole('button', { name: /^Actions for / }).click();
  await page.getByRole('menuitem', { name: 'Edit' }).click();
  await expect(editorOf(mine)).toBeFocused();
  await page.keyboard.type(' Left open.');
  await expect
    .poll(async () => JSON.stringify((await keptDrafts(page))['#comment-edit'] ?? null))
    .toContain('Left open.');
  await page.reload();
  await expect(editorOf(mine)).toContainText('Left open.');
  await expect(kept(mine)).toHaveCount(0);
  await mine.getByRole('button', { name: 'Cancel' }).click();
  await expect(editorOf(mine)).toHaveCount(0);

  // Reduced motion: Escape moves nothing.
  await reduceMotion(page);
  await writeButton(page).click();
  await expect(editorOf(composer(page))).toBeFocused();
  await page.keyboard.type('Quiet.');
  await page.keyboard.press('Escape');
  await expect(kept(composer(page))).toBeVisible();
  expect(await moving(page)).toEqual([]);
  await page.emulateMedia({ reducedMotion: 'no-preference' });

  // 390 × 844 with touch, in the dark: the line on the closed field, nothing sideways, axe.
  const narrowContext = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    colorScheme: 'dark',
    storageState: await page.context().storageState(),
  });
  try {
    const narrow = await narrowContext.newPage();
    await go(narrow);
    await writeButton(narrow).tap();
    await expect(editorOf(composer(narrow))).toBeVisible();
    await editorOf(composer(narrow)).focus();
    await narrow.keyboard.type('Written on a phone.');
    await narrow.keyboard.press('Escape');
    await expect(writeButton(narrow)).toBeFocused();
    await expect(kept(composer(narrow))).toHaveText('Draft kept');
    expect(await narrow.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      390,
    );
    // axe from the top of the page. When the stamped key wraps the title to two lines, Write a comment starts below the fold and the tap above scrolls it to the window's middle, which this short page clamps at its end: there the Details toggle stands half under the sticky top line, and axe counts Menu and the wilco link over it as a target too small (target-size, partially obscured; issue-comments:714, 2026-12-13). Any scroll position can put a control under that line; at the top none is.
    await narrow.getByRole('heading', { level: 1 }).evaluate((heading) => {
      let page: Element | null = heading.parentElement;
      while (page && !/auto|scroll/.test(getComputedStyle(page).overflowY))
        page = page.parentElement;
      (page ?? document.scrollingElement)?.scrollTo({ top: 0, behavior: 'instant' });
    });
    await checkAccessibility(narrow, 'the composer with Draft kept at 390 px');
  } finally {
    await narrowContext.close();
  }
});
