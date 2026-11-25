import { expect, test, type APIResponse, type Browser, type Page } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import { createIssue, expectIssueList } from '../issues.js';
import { moving } from '../motion.js';

// Comments on an issue, read on the page (comments plan Task 2.9): comments arrive through the API and MCP, and the issue's Activity shows them among the changes, newest first, with the filter, the deleted line, the link to one comment and Copy link. Nobody writes on the page yet (plan decision 9). The flows share one database during a run: the project and the people are new on every run.
const run = Date.now().toString(36);
const KEY = `C${run.slice(-6).toUpperCase()}`;
const ISSUE = `${KEY}-1`;
const PIOTR = `Piotr ${run}`;
const JAN = `Jan S. ${run}`;
const ANNA_SHOW = 'wilco.activity-show.';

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
    await page.getByRole('link', { name: 'New project' }).click();
    await page.getByLabel('Name', { exact: true }).fill('Dispatch');
    await page.getByLabel('Key', { exact: true }).fill(KEY);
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
    await expect(page.getByRole('menuitem', { name: 'Copy link' })).toBeFocused();
    await checkAccessibility(page, 'the stream with a comment’s menu open');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('status').filter({ hasText: 'Link copied.' })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(
      new RegExp(`/issues/${ISSUE}#comment-${edited.id}$`),
    );
    await expect(more).toBeFocused();

    // Comments: no change rows and no deleted line; two pages; remembered across a reload.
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
    await expect(filter(page, 'Comments')).toHaveAttribute('aria-pressed', 'true');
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

    // A link to a comment on the first page (Changes hides it: Everything for this visit, Changes still remembered).
    await open(page, `#comment-${edited.id}`);
    await expect(editedRow).toBeFocused();
    await expect(filter(page, 'Everything')).toHaveAttribute('aria-pressed', 'true');
    const remembered = await page.evaluate(
      (prefix) => Object.entries(localStorage).find(([key]) => key.startsWith(prefix))?.[1],
      ANNA_SHOW,
    );
    expect(remembered).toBe('changes');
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

    // Reduced motion: a link lands with focus and nothing moves.
    await page.emulateMedia({ reducedMotion: 'reduce' });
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
    await expect(rows(narrow).and(narrow.locator(':not([id])')).first()).toBeVisible();
    expect(await narrow.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      390,
    );
    const narrowMore = row(narrow, edited.id).getByRole('button', { name: /^Actions for / });
    expect(await narrowMore.evaluate((node) => getComputedStyle(node).opacity)).toBe('1');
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
