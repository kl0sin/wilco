import {
  expect,
  test,
  type APIResponse,
  type Browser,
  type BrowserContext,
  type Page,
  type Request,
} from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import { uploadAttachment } from '../attachments.js';
import { oneList } from '../backlog-view.js';
import { stampNow } from '../stamp.js';
import { reduceMotion } from '../motion.js';

// Live updates (design 2026-12-11-wilco-live-updates, "Testing"): two people each signed in on their own, Anna watching and Piotr (or his assistant) changing things, with nothing reloaded on Anna's side. The flows share one database: this one makes its own project, writes only inside it, and archives it at the end.
test.beforeEach(({ page }) => oneList(page));

const run = stampNow().toString(36);
const KEY = `L${run.toUpperCase().slice(-7)}`;
const PIOTR = { email: `piotr.l.${run}@example.com`, name: `Piotr ${run}` };
/** How long a change may take to show without a reload (the design's 5 s). */
const LIVE = { timeout: 5000 };

async function signIn(page: Page, email: string, name: string): Promise<void> {
  await page.goto('/sign-in');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
}

const origin = (page: Page) => ({ origin: new URL(page.url()).origin });

async function ok(response: Promise<APIResponse>): Promise<APIResponse> {
  const answer = await response;
  expect(answer.ok(), `${answer.url()} answered ${answer.status()}`).toBe(true);
  return answer;
}

async function json<T>(response: Promise<APIResponse>): Promise<T> {
  return (await (await ok(response)).json()) as T;
}

interface Issue {
  key: string;
  version: number;
  title: string;
}
interface Status {
  id: string;
  name: string;
}

const create = (page: Page, title: string) =>
  json<Issue>(
    page.request.post(`/api/v1/projects/${KEY}/issues`, { data: { title }, headers: origin(page) }),
  );
const card = (page: Page, key: string) => page.locator(`li[data-key="${key}"] app-board-card`);
const column = (page: Page, name: string) =>
  page.locator('app-board-column').filter({ has: page.locator('h2', { hasText: name }) });

test('another person’s changes show on the board, the issue page, the list and the backlog as they happen', async ({
  page,
  browser,
  request,
}) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, 'anna@example.com', 'Anna K.');
  const others: BrowserContext[] = [];
  let token: string | null = null;
  try {
    const piotrContext = await (browser as Browser).newContext({
      viewport: { width: 1440, height: 900 },
    });
    others.push(piotrContext);
    const piotr = await piotrContext.newPage();
    await signIn(piotr, PIOTR.email, PIOTR.name);
    const piotrId = (await json<{ user: { id: string } }>(piotr.request.get('/api/v1/me'))).user.id;

    // Anna's project, read by the whole organisation; Piotr is its Admin, so he may also delete.
    await ok(
      page.request.post('/api/v1/projects', {
        data: { key: KEY, name: 'Dispatch', template: 'software' },
        headers: origin(page),
      }),
    );
    await ok(
      page.request.put(`/api/v1/projects/${KEY}/members/${piotrId}`, {
        data: { role: 'Admin' },
        headers: origin(page),
      }),
    );
    const window = await create(page, 'Show the arrival window on the driver’s app');
    const gate = await create(page, 'Depot gate times wrong after the clock change');
    const export_ = await create(page, 'Export a shift’s stops as CSV');
    const { statuses } = await json<{ statuses: Status[] }>(
      page.request.get(`/api/v1/projects/${KEY}`),
    );
    const status = (name: string) => statuses.find((each) => each.name === name) as Status;
    const move = (key: string, from: string, to: string) =>
      ok(
        piotr.request.post(`/api/v1/projects/${KEY}/board/move`, {
          data: { key, fromStatusId: status(from).id, toStatusId: status(to).id },
          headers: origin(piotr),
        }),
      );

    // 1. Piotr moves a card: Anna's board shows it in the new column, with his tag, without a reload.
    await page.goto(`/projects/${KEY}/board?scope=open`);
    await expect(card(page, window.key)).toBeVisible();
    // The stream's catch-up read after the page opened lands first: a change gathered with it marks nobody.
    await page.waitForTimeout(1500);
    let reloaded = false;
    page.on('load', () => (reloaded = true));
    await move(window.key, 'To do', 'In progress');
    await expect(column(page, 'In progress').locator(`li[data-key="${window.key}"]`)).toBeVisible(
      LIVE,
    );
    await expect(card(page, window.key).locator('app-who-tag')).toHaveText(PIOTR.name, LIVE);
    // The column's first card: once its arrival has faded in, its tag sits whole over the column's sticky head, never under it. (The tag lets the pointer through, so it is hit-tested here with the pointer on.)
    await expect
      .poll(() =>
        card(page, window.key)
          .locator('app-who-tag')
          .evaluate((tag: HTMLElement) => {
            tag.style.pointerEvents = 'auto';
            const box = tag.getBoundingClientRect();
            const hit = document.elementFromPoint(box.left + box.width / 2, box.top + 1);
            tag.style.pointerEvents = '';
            return hit !== null && tag.contains(hit);
          }),
      )
      .toBe(true);
    await expect(card(page, window.key).locator('.foot .last')).toContainText(PIOTR.name);
    // Nothing toasts, nothing counts.
    await expect(page.locator('app-toasts [role="status"], app-toasts [role="alert"]')).toHaveCount(
      0,
    );
    await checkAccessibility(page, 'the board with a who-tag');
    // The tag goes after 4 s.
    await expect(card(page, window.key).locator('app-who-tag')).toHaveCount(0, { timeout: 8000 });

    // 2. Under reduced motion nothing moves: no animation runs after a remote move.
    const still = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      reducedMotion: 'reduce',
    });
    others.push(still);
    const calm = await still.newPage();
    await signIn(calm, 'anna@example.com', 'Anna K.');
    await calm.goto(`/projects/${KEY}/board?scope=open`);
    await expect(card(calm, gate.key)).toBeVisible();
    await calm.waitForTimeout(1500);
    await move(gate.key, 'To do', 'In progress');
    await expect(column(calm, 'In progress').locator(`li[data-key="${gate.key}"]`)).toBeVisible(
      LIVE,
    );
    await expect(card(calm, gate.key).locator('app-who-tag')).toBeVisible();
    expect(
      await calm.evaluate(
        () =>
          document.getAnimations().filter((animation) => animation.playState === 'running').length,
      ),
    ).toBe(0);
    await still.close();

    // 3. A comment through /mcp with Piotr's token appears in Anna's Activity, said politely.
    expect(reloaded).toBe(false);
    // A nudge gathered into a catch-up marks nothing (the owner's default, 2026-12-12), so the comment waits until the page is read and quiet. The shell's stream opens before the lazy issue page watches, so its ready usually reaches no issue watcher and no catch-up comes: after the stream answered, the comment waits until no read of the links has come for longer than a catch-up's gather and spacing (400 ms and 2 s).
    let linksAt = Date.now();
    const linkRead = (request: Request) => {
      if (
        request.method() === 'GET' &&
        new URL(request.url()).pathname === `/api/v1/issues/${export_.key}/links`
      )
        linksAt = Date.now();
    };
    page.on('request', linkRead);
    page.on('requestfinished', linkRead);
    const stream = page.waitForResponse(
      (response) => new URL(response.url()).pathname === '/api/v1/live',
    );
    await page.goto(`/issues/${export_.key}`);
    await stream;
    await expect(page.getByRole('list', { name: 'Activity' })).toBeVisible();
    await expect.poll(() => Date.now() - linksAt, { timeout: 10_000 }).toBeGreaterThan(2500);
    page.off('request', linkRead);
    page.off('requestfinished', linkRead);
    reloaded = false;
    const made = await json<{ token: { id: string }; secret: string }>(
      piotr.request.post('/api/v1/tokens', {
        data: { name: `Shift helper ${run}`, scope: 'issues:write', expiresInDays: 1 },
        headers: origin(piotr),
      }),
    );
    token = made.token.id;
    const added = await request.post('/mcp', {
      headers: {
        Authorization: `Bearer ${made.secret}`,
        Accept: 'application/json, text/event-stream',
        'MCP-Protocol-Version': '2025-11-25',
        'User-Agent': 'Claude Code',
      },
      data: {
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: {
          name: 'add_comment',
          arguments: { key: export_.key, body: 'The CSV needs the stop window too.' },
        },
      },
    });
    expect(added.status()).toBe(200);
    await expect(page.locator('ol.wl-entries')).toContainText(
      'The CSV needs the stop window too.',
      LIVE,
    );
    await expect(page.locator('#wl-announcer')).toHaveText(`${PIOTR.name} commented.`, LIVE);
    expect(reloaded).toBe(false);

    // 4. Anna writes the title while Piotr changes it: the note shows, her text stays, and Enter keeps hers.
    await page.locator('.title-button').click();
    const field = page.locator('textarea.title-input');
    await field.fill('Export a shift’s stops and windows as CSV');
    const now = await json<Issue>(piotr.request.get(`/api/v1/issues/${export_.key}`));
    await ok(
      piotr.request.patch(`/api/v1/issues/${export_.key}`, {
        data: { version: now.version, title: 'CSV export of a shift' },
        headers: origin(piotr),
      }),
    );
    await expect(page.locator('app-issue-title .note')).toHaveText(
      `${PIOTR.name} changed the title while you were writing. Enter puts yours in its place; Escape shows theirs.`,
      LIVE,
    );
    await expect(field).toHaveValue('Export a shift’s stops and windows as CSV');
    // A file Piotr adds shows in the strip meanwhile, her text and its focus kept (round 7).
    await uploadAttachment(piotr, export_.key, Buffer.from('stop,window\n'), {
      name: 'stop-windows.csv',
    });
    await expect(page.locator('app-file-strip').getByText('stop-windows.csv')).toBeVisible(LIVE);
    await expect(field).toHaveValue('Export a shift’s stops and windows as CSV');
    await expect(field).toBeFocused();
    await field.press('Enter');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Export a shift’s stops and windows as CSV',
    );
    await expect(page.locator('app-conflict-banner')).toHaveCount(0);
    expect((await json<Issue>(page.request.get(`/api/v1/issues/${export_.key}`))).title).toBe(
      'Export a shift’s stops and windows as CSV',
    );

    // 5. Piotr deletes the issue Anna has open: her page shows the deleted state.
    await ok(piotr.request.delete(`/api/v1/issues/${export_.key}`, { headers: origin(piotr) }));
    await expect(page.locator('app-banner.deleted')).toBeVisible(LIVE);

    // 6. Anna creates an issue: it appears in Piotr's list, then in his backlog.
    await piotr.goto(`/projects/${KEY}/issues`);
    await expect(piotr.locator(`li[data-key="${window.key}"]`)).toBeVisible();
    const fresh = await create(page, 'Driver app: copy for the arrival window');
    await expect(piotr.locator(`li[data-key="${fresh.key}"]`)).toBeVisible(LIVE);
    await piotr.goto(`/projects/${KEY}/backlog`);
    await expect(piotr.locator(`li[data-key="${fresh.key}"]`)).toBeVisible();
    const later = await create(page, 'Stop card shows the depot’s phone');
    await expect(piotr.locator(`li[data-key="${later.key}"]`)).toBeVisible(LIVE);

    // 7. At 390 with touch: Anna's issue list follows Piotr, and nothing scrolls sideways.
    const phoneContext = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    others.push(phoneContext);
    const phone = await phoneContext.newPage();
    await signIn(phone, 'anna@example.com', 'Anna K.');
    await phone.goto(`/projects/${KEY}/issues`);
    await expect(phone.locator(`li[data-key="${later.key}"]`)).toBeVisible();
    const fromPiotr = await create(piotr, 'Ferry times on the route sheet');
    await expect(phone.locator(`li[data-key="${fromPiotr.key}"]`)).toBeVisible(LIVE);
    expect(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await phone.goto(`/issues/${window.key}`);
    await expect(phone.getByRole('heading', { level: 1 })).toBeVisible();
    await move(window.key, 'In progress', 'Code review');
    await expect(phone.locator('app-details-rail')).toContainText('Code review', LIVE);
    // The read shows the issue first and Activity after its own answer, which brings his tag beside the status: axe reads the page once both are there.
    await expect(phone.getByRole('list', { name: 'Activity' })).toContainText(
      'moved this from In progress to Code review',
      LIVE,
    );
    await checkAccessibility(phone, 'the issue page at 390 after a live change');

    // 8. The board at 390 shows one column (next-020 set 3, option A): a card Piotr moves out of it stays in its place with his tag and "moved this to In progress", then leaves and the card below takes its place. Nothing scrolls sideways meanwhile; under reduced motion nothing moves and the end is the same.
    /** Watches the card `key`, frame by frame in the page, until it has left the column on screen: whether the page scrolled sideways meanwhile and whether the card itself moved. */
    const leaves = (key: string) =>
      phone.evaluate(
        (card) =>
          new Promise<{ gone: boolean; wide: boolean; moving: boolean }>((resolve) => {
            const seen = { wide: false, moving: false };
            const ends = Date.now() + 6000;
            const frame = () => {
              const item = document.querySelector(`li[data-key="${card}"]`);
              seen.wide ||= document.documentElement.scrollWidth > innerWidth;
              seen.moving ||= (item?.getAnimations().length ?? 0) > 0;
              if (item && Date.now() < ends) requestAnimationFrame(frame);
              else resolve({ gone: !item, ...seen });
            };
            frame();
          }),
        key,
      );
    await phone.goto(`/projects/${KEY}/board?scope=open`);
    await expect(card(phone, fresh.key)).toBeVisible();
    await phone.waitForTimeout(1500);
    await move(fresh.key, 'To do', 'In progress');
    const leaving = column(phone, 'To do').locator(`li[data-key="${fresh.key}"]`);
    await expect(leaving.locator('app-who-tag')).toHaveText(PIOTR.name, LIVE);
    await expect(leaving.locator('.foot .last')).toContainText(
      `${PIOTR.name} moved this to In progress`,
    );
    expect(await leaves(fresh.key)).toEqual({ gone: true, wide: false, moving: true });
    await expect(card(phone, later.key)).toBeVisible();
    await checkAccessibility(phone, 'the board at 390 after a card left the column');
    await reduceMotion(phone);
    await move(later.key, 'To do', 'In progress');
    await expect(
      column(phone, 'To do').locator(`li[data-key="${later.key}"] app-who-tag`),
    ).toHaveText(PIOTR.name, LIVE);
    expect(await leaves(later.key)).toEqual({ gone: true, wide: false, moving: false });
    await expect(card(phone, fromPiotr.key)).toBeVisible();
  } finally {
    if (token) await page.request.post(`/api/v1/tokens/${token}/revoke`, { headers: origin(page) });
    for (const context of others) await context.close().catch(() => undefined);
    await page.request.post(`/api/v1/projects/${KEY}/archive`, { headers: origin(page) });
  }
});
