import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import { stampNow } from '../stamp.js';

// Saved views on the Backlog and on the Ideas list (design 2026-11-30-wilco-views, delivery B). The Backlog's views live on a project the flow makes with the run's stamp; the Ideas views live on the seeded organisation's Ideas, which every run shares, so every name carries the stamp and the flow removes what it made, also when an earlier run stopped half way. A value no board has is a well-formed id nobody made, so nothing is retired on the shared board.
const run = stampNow().toString(36);
const KEY = `B${run.slice(-6).toUpperCase()}`;
const NAME = `Dispatch ${run}`;
const NOT_PLANNED = `Bugs not planned ${run}`;
const RENAMED = `Customer bugs waiting ${run}`;
const SALES = `Sales ${run}`;
const SALES_RENAMED = `Sales and billing ${run}`;
const LOST = `Lost area ${run}`;
const NOBODY = '019aa0c0-0000-7000-8000-00000000dead';

interface View {
  id: string;
  name: string;
  query: string;
  version: number;
}
interface Board {
  project: { key: string };
  fields: { id: string; role: string | null; options: { id: string; retired: boolean }[] }[];
}

async function signIn(page: Page, email: string, name: string): Promise<void> {
  await page.goto('/sign-in');
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
}

async function api<T>(page: Page, method: string, path: string, data?: object): Promise<T> {
  const response = await page.request.fetch(`/api/v1${path}`, {
    method,
    ...(data ? { data } : {}),
    headers: { origin: new URL(page.url()).origin },
  });
  expect(response.ok(), `${method} ${path} answered ${response.status()}`).toBe(true);
  return (response.status() === 204 ? null : await response.json()) as T;
}

async function person(browser: Browser, email: string, name: string) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await signIn(page, email, name);
  return { context, page };
}

/** Removes every view of the place whose name carries a stamp of this flow (this run's, or one an earlier run left). */
async function sweep(page: Page, key: string): Promise<void> {
  const mine =
    /^(Bugs not planned|Customer bugs waiting|Sales|Sales and billing|Lost area) [0-9a-z]+$/;
  for (const view of await api<View[]>(page, 'GET', `/projects/${key}/views`))
    if (mine.test(view.name))
      await api(page, 'DELETE', `/projects/${key}/views/${view.id}?version=${view.version}`);
}

const root = fileURLToPath(new URL('../..', import.meta.url));

// The organisation's Ideas comes from the demo seed, as the Ideas flows have it (a second run skips what is there).
test.beforeAll(async ({}, testInfo) => {
  testInfo.setTimeout(300_000);
  execFileSync(process.execPath, ['scripts/demo-seed.mjs'], {
    cwd: root,
    env: { ...process.env, WILCO_URL: String(testInfo.project.use.baseURL) },
    stdio: 'pipe',
  });
});

const status = (page: Page, text: string) => page.getByRole('status').filter({ hasText: text });

async function saveAs(page: Page, name: string): Promise<void> {
  await page.locator('body').press('v');
  const field = page.getByRole('textbox', { name: 'A name for this view' });
  await expect(field).toBeFocused();
  await field.fill(name);
  await field.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
}

test('saved views on the Backlog and on the organisation’s Ideas: made, changed, renamed, removed and put back; a reader off the board copies; a lost option reads "(not found)"', async ({
  page,
  browser,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, 'anna@example.com', 'Anna K.');
  const board = await api<Board>(page, 'GET', '/ideas');
  const IDEA = board.project.key;
  await sweep(page, IDEA);
  const area = board.fields.find((field) => field.role === 'area');
  const option = area?.options.find((each) => !each.retired);
  if (!area || !option) throw new Error('The seeded board has no Area option.');
  const ewa = await person(browser, 'ewa@example.com', 'Ewa N.');
  try {
    // The Backlog: Anna's project with a bug labelled for customers.
    await api(page, 'POST', '/projects', {
      key: KEY,
      name: NAME,
      template: 'software',
      visibility: 'private',
    });
    const project = await api<{ types: { id: string; name: string }[] }>(
      page,
      'GET',
      `/projects/${KEY}`,
    );
    const bug = project.types.find((type) => type.name === 'Bug')?.id;
    await api(page, 'POST', `/projects/${KEY}/issues`, {
      title: 'Route sheet prints twice',
      typeId: bug,
      labels: ['customer'],
    });

    // A view's crumb and a name of thirteen characters keep the filter row where it was: the lead's sentence gives way, it does not wrap under the title.
    const filtersTop = async () =>
      (await page.locator('app-page-header .filters').boundingBox())?.y;
    await page.goto(`/projects/${KEY}/backlog?assignee=none`);
    await expect(page.getByRole('heading', { level: 1, name: 'Backlog' })).toBeVisible();
    await expect(page.locator('app-page-header .filters')).toBeVisible();
    await expect(page.locator('app-page-header .context p')).toBeVisible();
    const plain = await filtersTop();
    const short = await api<{ id: string }>(page, 'POST', `/projects/${KEY}/views`, {
      page: 'backlog',
      name: 'Customer bugs',
      query: 'assignee=none',
    });
    await page.goto(`/projects/${KEY}/backlog?assignee=none&view=${short.id}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Customer bugs' })).toBeVisible();
    await expect(page.locator('app-page-header .filters')).toBeVisible();
    await expect(page.locator('app-page-header .context p')).toBeVisible();
    expect(await filtersTop()).toBe(plain);
    await api(page, 'DELETE', `/projects/${KEY}/views/${short.id}?version=1`);

    const answer = page.waitForResponse(
      (response) =>
        response.request().method() === 'GET' &&
        /\/api\/v1\/projects\/[A-Z0-9]+\/issues\?sprint=backlog/.test(response.url()),
    );
    await page.goto(`/projects/${KEY}/backlog?label=customer`);
    await answer;
    await expect(page.getByRole('button', { name: 'Save as a view' })).toBeVisible();
    await saveAs(page, NOT_PLANNED);
    await expect(status(page, `Saved ${NOT_PLANNED} for everyone on ${NAME}.`)).toBeVisible();
    const rows = page.getByRole('navigation', { name: 'Views', exact: true });
    await expect(rows.getByRole('link', { name: NOT_PLANNED })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await checkAccessibility(page, 'the backlog with a view open');

    // Changed: one more filter, then Save for everyone.
    const [saved] = await api<View[]>(page, 'GET', `/projects/${KEY}/views`);
    await page.goto(`/projects/${KEY}/backlog?type=Bug&label=customer&view=${saved?.id}`);
    await expect(
      page.getByText(`${NOT_PLANNED} changed, for you until it is saved.`),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Save for everyone' }).click();
    await expect(status(page, `Saved ${NOT_PLANNED} for everyone.`)).toBeVisible();

    // Renamed from its options in the sidebar.
    await rows.getByRole('link', { name: NOT_PLANNED }).hover();
    await page.getByRole('button', { name: `Options of the view ${NOT_PLANNED}` }).click();
    await page.getByRole('menuitem', { name: 'Rename' }).click();
    const rename = page.getByRole('textbox', { name: 'A new name for the view' });
    await expect(rename).toBeFocused();
    await rename.fill(RENAMED);
    await rename.press('Enter');
    await expect(page.getByRole('heading', { level: 1, name: RENAMED })).toBeVisible();

    // Removed for everyone, then put back.
    await rows.getByRole('link', { name: RENAMED }).hover();
    await page.getByRole('button', { name: `Options of the view ${RENAMED}` }).click();
    await page.getByRole('menuitem', { name: 'Remove for everyone' }).click();
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.tagName ?? 'BODY'))
      .not.toBe('BODY');
    await expect(status(page, `Removed ${RENAMED} for everyone.`)).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name: 'Backlog' })).toBeVisible();
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(rows.getByRole('link', { name: RENAMED })).toBeVisible();

    // The organisation's Ideas: Area, Save as a view; its row hangs under Ideas, which keeps its weight.
    const ideas = page.waitForResponse(
      (response) =>
        response.request().method() === 'GET' && /\/api\/v1\/ideas$/.test(response.url()),
    );
    await page.goto(`/ideas?f-${area.id}=${option.id}`);
    await ideas;
    await expect(page.locator('app-idea-row').first()).toBeVisible();
    await saveAs(page, SALES);
    await expect(status(page, `Saved ${SALES} for everyone on the board.`)).toBeVisible();
    const workspace = page.getByRole('navigation', { name: 'Workspace' });
    const orgRows = page.getByRole('navigation', { name: 'Views of the organisation’s Ideas' });
    const salesRow = orgRows.getByRole('link', { name: SALES });
    await expect(salesRow).toHaveAttribute('aria-current', 'true');
    // All ideas stays the page, with its weight but without the card, which the view's row takes.
    const ideasRow = workspace.getByRole('link', { name: 'All ideas', exact: true });
    await expect(ideasRow).toHaveAttribute('aria-current', 'page');
    // The card is the row's fill layer (shell.css, ::after), shown by its opacity.
    const card = (row: typeof ideasRow) =>
      row.evaluate((node) => {
        const fill = getComputedStyle(node, '::after');
        return fill.opacity === '1' && fill.boxShadow !== 'none';
      });
    await expect.poll(() => card(ideasRow)).toBe(false);
    await expect.poll(() => card(salesRow)).toBe(true);
    await expect(page.locator('app-page-header .row')).toContainText(`Ideas›${SALES}`);
    // No "Views" heading in the organisation's part.
    await expect(page.locator('.wl-nav-group').filter({ hasText: /^Views$/ })).toHaveCount(0);
    await checkAccessibility(page, 'the Ideas list with a view open');

    // Changed, saved for everyone, renamed from its row's options.
    const sales = (await api<View[]>(page, 'GET', `/projects/${IDEA}/views`)).find(
      (view) => view.name === SALES,
    );
    if (!sales) throw new Error('The Ideas view is not there.');
    await page.goto(`/ideas?${sales.query}&health=at_risk&view=${sales.id}`);
    await expect(page.getByText(`${SALES} changed, for you until it is saved.`)).toBeVisible();
    await page.getByRole('button', { name: 'Save for everyone' }).click();
    await expect(status(page, `Saved ${SALES} for everyone.`)).toBeVisible();
    await orgRows.getByRole('link', { name: SALES }).hover();
    await page.getByRole('button', { name: `Options of the view ${SALES}` }).click();
    await page.getByRole('menuitem', { name: 'Rename' }).click();
    await page.getByRole('textbox', { name: 'A new name for the view' }).fill(SALES_RENAMED);
    await page.getByRole('textbox', { name: 'A new name for the view' }).press('Enter');
    await expect(page.getByRole('heading', { level: 1, name: SALES_RENAMED })).toBeVisible();

    // Ewa, a reader off the board, reads the view and gets only Copy its address; with filters of her own, Copy the address.
    const renamed = (await api<View[]>(page, 'GET', `/projects/${IDEA}/views`)).find(
      (view) => view.name === SALES_RENAMED,
    );
    await ewa.page.goto(`/ideas?${renamed?.query}&view=${renamed?.id}`);
    await expect(ewa.page.getByRole('heading', { level: 1, name: SALES_RENAMED })).toBeVisible();
    const hers = ewa.page.getByRole('navigation', { name: 'Views of the organisation’s Ideas' });
    await hers.getByRole('link', { name: SALES_RENAMED }).hover();
    await ewa.page.getByRole('button', { name: `Options of the view ${SALES_RENAMED}` }).click();
    await expect(ewa.page.getByRole('menuitem')).toHaveText(['Copy its address']);
    await ewa.page.keyboard.press('Escape');
    await ewa.page.goto(`/ideas?health=at_risk`);
    await expect(ewa.page.getByRole('button', { name: 'Copy the address' })).toBeVisible();
    await expect(ewa.page.getByRole('button', { name: 'Save as a view' })).toHaveCount(0);

    // A view that keeps an option no board has, beside a value still there: "(not found)", said whole, Drop offered (it leaves the health to keep).
    const lost = await api<View>(page, 'POST', `/projects/${IDEA}/views`, {
      page: 'ideas',
      name: LOST,
      query: `health=at_risk&f-${area.id}=${NOBODY}`,
    });
    await page.goto(`/ideas?health=at_risk&f-${area.id}=${NOBODY}&view=${lost.id}`);
    await expect(page.getByRole('heading', { level: 1, name: LOST })).toBeVisible();
    await expect(page.locator('app-filter-pill').filter({ hasText: '(not found)' })).toBeVisible();
    await expect(
      page.getByText(
        'Showing ideas matching your filters. Some of them name something that no longer exists.',
      ),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Drop what no longer exists' })).toBeVisible();

    // Removed from its row with Undo.
    await page.goto(`/ideas?${renamed?.query}&view=${renamed?.id}`);
    await orgRows.getByRole('link', { name: SALES_RENAMED }).hover();
    await page.getByRole('button', { name: `Options of the view ${SALES_RENAMED}` }).click();
    await page.getByRole('menuitem', { name: 'Remove for everyone' }).click();
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.tagName ?? 'BODY'))
      .not.toBe('BODY');
    await expect(status(page, `Removed ${SALES_RENAMED} for everyone.`)).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name: 'Ideas' })).toBeVisible();
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(orgRows.getByRole('link', { name: SALES_RENAMED })).toBeVisible();
  } finally {
    await sweep(page, IDEA);
    await sweep(page, KEY).catch(() => undefined);
    await ewa.context.close();
  }
});
