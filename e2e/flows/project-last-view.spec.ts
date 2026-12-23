import { expect, test, type Page } from '@playwright/test';
import { expectIssueList } from '../issues.js';
import { stampNow } from '../stamp.js';

// A project opens on the view each person used last in it, kept in their browser (design 2026-12-10-wilco-project-last-view). Its own project, a key new on every run, archived at the end. Invented data only.
const run = stampNow().toString(36);
const KEY = `L${run.slice(-6).toUpperCase()}`;
const NAME = `Dispatch ${run}`;

async function signIn(page: Page, email: string, name: string): Promise<void> {
  await page.goto('/sign-in');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
}

const origin = (page: Page) => ({ origin: new URL(page.url()).origin });

/** A view in the sidebar's project nav, then its heading, and the switcher naming the project: the project list is read, so the view is remembered. */
async function openView(page: Page, view: 'Issues' | 'Backlog' | 'Board'): Promise<void> {
  await page.getByRole('navigation', { name: 'Project' }).getByRole('link', { name: view }).click();
  await expect(page.getByRole('heading', { level: 1, name: view })).toBeVisible();
  await expect(page.getByRole('button', { name: new RegExp(`^${NAME} `) })).toBeVisible();
}

test('a project opens on the view its person used last; an explicit view address never changes', async ({
  page,
  browser,
}) => {
  await signIn(page, 'anna@example.com', 'Anna K.');
  const created = await page.request.post('/api/v1/projects', {
    data: { key: KEY, name: NAME, template: 'software', visibility: 'organisation' },
    headers: origin(page),
  });
  expect(created.ok()).toBe(true);

  // The first time: Issues, at its own address.
  await page.goto(`/projects/${KEY}`);
  await expect(page).toHaveURL(new RegExp(`/projects/${KEY}/issues$`));
  await expectIssueList(page, NAME);

  // Board, then Projects in a fresh tab (only Projects has read the list), then the project again: Board, without the issue list asked for on the way.
  await openView(page, 'Board');
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
  await expect(page.getByRole('link', { name: NAME }).first()).toBeVisible();
  const listAsked: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === `/api/v1/projects/${KEY}/issues`)
      listAsked.push(request.url());
  });
  // A slow project list never holds the click back: Projects already read it.
  const slowList = (url: URL) => url.pathname === '/api/v1/projects';
  await page.route(slowList, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 3000));
    await route.continue().catch(() => undefined);
  });
  await page.getByRole('link', { name: NAME }).first().click();
  await expect(page).toHaveURL(new RegExp(`/projects/${KEY}/board$`), { timeout: 1500 });
  await page.unroute(slowList);
  await expect(page.getByRole('heading', { level: 1, name: 'Board' })).toBeVisible();
  expect(listAsked).toEqual([]);
  // Back goes to Projects, not through the project's own address back to Board.
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
  await page.goForward();
  await expect(page).toHaveURL(new RegExp(`/projects/${KEY}/board$`));

  // The address typed in: Board too, without the issue list; Back goes to the page before, not through the project's address back to Board.
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
  await page.goto(`/projects/${KEY}`);
  await expect(page).toHaveURL(new RegExp(`/projects/${KEY}/board$`));
  await expect(page.getByRole('heading', { level: 1, name: 'Board' })).toBeVisible();
  expect(listAsked).toEqual([]);
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();

  // An address of before with the list's filters: Issues with them.
  await page.goto(`/projects/${KEY}?type=Bug`);
  await expect(page).toHaveURL(new RegExp(`/projects/${KEY}/issues\\?type=Bug$`));
  await expect(page.getByRole('heading', { level: 1, name: 'Issues' })).toBeVisible();

  // Members and Settings are not where one works: the project still opens on Board.
  await page.goto(`/projects/${KEY}/board`);
  await expect(page.getByRole('button', { name: new RegExp(`^${NAME} `) })).toBeVisible();
  await page.goto(`/projects/${KEY}/settings`);
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
  await page.goto(`/projects/${KEY}`);
  await expect(page).toHaveURL(new RegExp(`/projects/${KEY}/board$`));

  // Issues by its own address is Issues, and is then the last view.
  await page.goto(`/projects/${KEY}/issues`);
  await expectIssueList(page, NAME);
  await page.goto(`/projects/${KEY}`);
  await expect(page).toHaveURL(new RegExp(`/projects/${KEY}/issues$`));

  // Another person on a fresh browser: Issues.
  const second = await browser.newContext();
  try {
    const lena = await second.newPage();
    await signIn(lena, `lena.${run}@example.com`, `Lena ${run}`);
    await lena.goto(`/projects/${KEY}`);
    await expect(lena).toHaveURL(new RegExp(`/projects/${KEY}/issues$`));
    await expectIssueList(lena, NAME);
    // On a phone too: Backlog is remembered and opened.
    await lena.setViewportSize({ width: 390, height: 844 });
    await lena.goto(`/projects/${KEY}/backlog`);
    await expect(lena.getByRole('heading', { level: 1, name: 'Backlog' })).toBeVisible();
    // The switcher sits in the folded sidebar: it names the project once the list is read.
    await expect(lena.locator('app-project-switcher button').first()).toContainText(NAME);
    await lena.goto(`/projects/${KEY}`);
    await expect(lena).toHaveURL(new RegExp(`/projects/${KEY}/backlog$`));
  } finally {
    await second.close();
  }

  // "1 assigned to you" on Projects is a link to the project's issues assigned to you (flow fixes 2026-12-18), not to its last view.
  const me = (await (await page.request.get('/api/v1/me')).json()) as { user: { id: string } };
  const mine = await page.request.post(`/api/v1/projects/${KEY}/issues`, {
    data: { title: 'Scanner drops the route id at the dock door', assigneeId: me.user.id },
    headers: origin(page),
  });
  expect(mine.ok()).toBe(true);
  await page.goto('/');
  const count = page
    .locator('app-project-row', { hasText: NAME })
    .getByRole('link', { name: '1 assigned to you' });
  await expect(count).toBeVisible();
  await count.click();
  await expect(page).toHaveURL(new RegExp(`/projects/${KEY}/issues\\?assignee=me$`));
  await expect(page.getByRole('main').getByText('Showing issues assigned to you.')).toBeVisible();
  await expect(page.locator('a[data-peek]')).toHaveCount(1);

  const project = (await (await page.request.get(`/api/v1/projects/${KEY}`)).json()) as {
    configVersion: number;
  };
  const archived = await page.request.post(`/api/v1/projects/${KEY}/archive`, {
    data: { version: project.configVersion },
    headers: origin(page),
  });
  expect(archived.ok()).toBe(true);
});
