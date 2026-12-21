import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import { stampNow } from '../stamp.js';

// Following (For you plan, delivery 3): "You follow it: …" on the issue's page, in the issue list's pane, in the board's modal and under an idea's title, the same line and toggle everywhere; F with the toast and its Undo; F on a For you row turning its line in place; a stop holding through the next comment, so the next look has no row. Every person is new on each run and every title carries the run's stamp, so the flow never meets another flow's rows and is safe when retried.
const run = stampNow().toString(36);
const tail = run.slice(-6).toUpperCase();

type Person = { page: Page; id: string; name: string };

async function signIn(page: Page, email: string, name: string): Promise<void> {
  await page.goto('/sign-in');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
}

/** The contexts this file's tests open, closed after each test: a worker's browser would otherwise carry and trace them through a night run (issue-delete hang, 2026-12-13). */
const opened: BrowserContext[] = [];
test.afterEach(async () => {
  for (const context of opened.splice(0)) await context.close();
});

async function person(browser: Browser, slug: string, name: string, options = {}): Promise<Person> {
  const context = await browser.newContext(options);
  opened.push(context);
  const page = await context.newPage();
  await signIn(page, `${slug}.${run}@example.com`, name);
  const me = (await (await page.request.get('/api/v1/me')).json()) as { user: { id: string } };
  return { page, id: me.user.id, name };
}

/** A write through the API as the page's person, waiting for its answer. */
async function send(
  page: Page,
  path: string,
  data: object,
  ok: readonly number[] = [200, 201],
  method: 'post' | 'put' = 'post',
) {
  const answer = await page.request[method](`/api/v1${path}`, {
    data,
    headers: { origin: new URL(page.url()).origin },
  });
  expect(ok, `${path} answered ${answer.status()}`).toContain(answer.status());
  return (await answer.json().catch(() => ({}))) as Record<string, unknown>;
}

async function archive(page: Page, key: string): Promise<void> {
  const project = (await (await page.request.get(`/api/v1/projects/${key}`)).json()) as {
    configVersion: number;
  };
  await send(page, `/projects/${key}/archive`, { version: project.configVersion }, [200, 201, 204]);
}

const followLine = (scope: Page | ReturnType<Page['locator']>) => scope.locator('app-follow-line');
const toggle = (scope: Page | ReturnType<Page['locator']>) =>
  followLine(scope).getByRole('button', { name: /^Follow(ing)?$/ });
const answered = (page: Page) =>
  page.waitForResponse(
    (response) =>
      response.url().includes('/follow') && response.request().method() === 'PUT' && response.ok(),
  );

test('Following: the line in every holder, F with Undo, F on a For you row, and a stop that holds', async ({
  browser,
  page,
}) => {
  test.slow();
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, 'anna@example.com', 'Anna K.');
  const KEY = `W${tail}`;
  await send(page, '/projects', {
    key: KEY,
    name: `Dispatch ${run}`,
    template: 'software',
    visibility: 'organisation',
  });
  const board = await send(
    page,
    '/projects',
    { key: 'IDEA', name: 'Ideas', template: 'ideas' },
    [201, 409],
  );
  if ('code' in board) expect(board.code).toBe('ideas_board_exists');
  const ideas = (await (await page.request.get('/api/v1/ideas')).json()) as {
    project: { key: string };
  };

  const tom = await person(browser, 'tom', `Tom ${run}`);
  const piotr = await person(browser, 'piotr', `Piotr ${run}`);
  const ROUTE = `Route sheet prints the old depot ${run}`;
  const route = await send(tom.page, `/projects/${KEY}/issues`, { title: ROUTE });
  const key = String(route.key);
  // Retried on the same database, nothing is left of an earlier choice.
  await send(tom.page, `/issues/${key}/follow`, { state: 'default' }, [200], 'put');

  // The issue's page: the line under the status row, F, the toast and its Undo.
  const you = tom.page;
  await you.setViewportSize({ width: 1440, height: 900 });
  await you.goto(`/issues/${key}`);
  await expect(followLine(you).locator('.words')).toHaveText('You follow it: you reported it.');
  await expect(toggle(you)).toHaveAttribute('aria-pressed', 'true');
  await expect(toggle(you)).toHaveText('Following');
  await checkAccessibility(you, 'the follow line on the issue page');
  let put = answered(you);
  await you.getByRole('heading', { level: 1 }).focus();
  await you.keyboard.press('f');
  await put;
  await expect(followLine(you).locator('.words')).toHaveText('You do not follow it.');
  await expect(toggle(you)).toHaveText('Follow');
  const toast = you.getByRole('status').filter({ hasText: `You no longer follow ${key}.` });
  await expect(toast).toBeVisible();
  put = answered(you);
  await toast.getByRole('button', { name: 'Undo' }).click();
  await put;
  await expect(followLine(you).locator('.words')).toHaveText('You follow it: you reported it.');
  await expect(toggle(you)).toBeFocused();

  // The same line and F in the issue list's pane.
  await you.goto(`/projects/${KEY}/issues?peek=${key}`);
  const pane = you.getByRole('region', { name: /^Preview of / });
  await expect(pane.locator('app-details-rail')).toBeVisible();
  await expect(followLine(pane).locator('.words')).toHaveText('You follow it: you reported it.');
  put = answered(you);
  await toggle(pane).focus();
  await you.keyboard.press('f');
  await put;
  await expect(followLine(pane).locator('.words')).toHaveText('You do not follow it.');
  put = answered(you);
  await toggle(pane).click();
  await put;
  // Following again by hand over a stop: the default reason holds again.
  await expect(followLine(pane).locator('.words')).toHaveText('You follow it: you reported it.');
  await send(you, `/issues/${key}/follow`, { state: 'default' }, [200], 'put');

  // And in the board's modal.
  await you.goto(`/projects/${KEY}/board?scope=open&peek=${key}`);
  const modal = you.locator('.wl-issue-modal section.modal');
  await expect(modal.locator('app-details-rail')).toBeVisible();
  await expect(followLine(modal).locator('.words')).toHaveText('You follow it: you reported it.');
  await expect(toggle(modal)).toHaveAttribute('aria-keyshortcuts', 'F');
  await checkAccessibility(you, 'the follow line in the board’s modal');

  // An idea's page: the line under its title.
  const IDEA = `Night shift handover in the app ${run}`;
  const idea = await send(page, `/projects/${ideas.project.key}/issues`, {
    title: IDEA,
    assigneeId: tom.id,
  });
  await you.goto(`/issues/${String(idea.key)}`);
  await expect(you.getByRole('heading', { level: 1 })).toHaveText(IDEA);
  await expect(followLine(you).locator('.words')).toHaveText('You follow it: you own it.');
  await expect(you.locator('app-issue-title + app-follow-line')).toHaveCount(1);

  // For you: Piotr comments; F on Tom's focused row turns its line in place.
  await send(piotr.page, `/issues/${key}/comments`, { body: `Seen on the Monday batch ${run}` });
  const looked = you.waitForResponse(
    (response) => response.url().endsWith('/me/for-you/look') && response.ok(),
  );
  await you.goto('/for-you');
  await looked;
  const row = you.locator('tr[data-for-you]', { hasText: ROUTE });
  await expect(row.locator('.why')).toHaveText(
    `${piotr.name} commented: “Seen on the Monday batch ${run}”`,
  );
  put = answered(you);
  await row.getByRole('link', { name: ROUTE }).focus();
  await you.keyboard.press('f');
  await put;
  // The words stand over the reason, which keeps its room unseen so the row never changes height.
  await expect(row.locator('.why .acted')).toHaveText('You stopped following it');
  await expect(row.getByRole('link', { name: ROUTE })).toBeFocused();
  await expect(
    you.getByRole('status').filter({ hasText: `You no longer follow ${key}.` }),
  ).toBeVisible();
  await checkAccessibility(you, 'For you after F on a row');

  // The stop holds: Piotr's next comment reaches Tom nowhere on his next look.
  await send(piotr.page, `/issues/${key}/comments`, { body: `Any news? ${run}` });
  await you.reload();
  await expect(you.getByRole('heading', { level: 1, name: 'For you' })).toBeVisible();
  await expect(you.locator('tr[data-for-you]', { hasText: ROUTE })).toHaveCount(0);

  await archive(page, KEY);
});

test('Following at 390 × 844 with touch, dark: the line wraps on the page, a tap turns it, no sideways scroll', async ({
  browser,
  page,
}) => {
  await signIn(page, 'anna@example.com', 'Anna K.');
  const KEY = `V${tail}`;
  await send(page, '/projects', {
    key: KEY,
    name: `Depot floor ${run}`,
    template: 'software',
    visibility: 'organisation',
  });
  const maja = await person(browser, 'maja', `Maja ${run}`, {
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    colorScheme: 'dark',
  });
  const BAY = `Bay screen shows the previous van ${run}`;
  const bay = await send(page, `/projects/${KEY}/issues`, { title: BAY, assigneeId: maja.id });
  const you = maja.page;
  await you.goto(`/issues/${String(bay.key)}`);
  await expect(followLine(you).locator('.words')).toHaveText('You follow it: you are assigned.');
  // No hover: the F cap is left out.
  await expect(followLine(you).locator('app-key-cap')).toBeHidden();
  const put = answered(you);
  await toggle(you).tap();
  await put;
  await expect(followLine(you).locator('.words')).toHaveText('You do not follow it.');
  const sideways = await you.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(sideways).toBeLessThanOrEqual(0);
  await checkAccessibility(you, 'the follow line at 390');
  await archive(page, KEY);
});
