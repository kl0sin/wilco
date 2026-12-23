import { expect, test, type Page } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import { expectIssueList } from '../issues.js';
import { stampNow } from '../stamp.js';

// The flows share one database during a run and nothing deletes a project, so every flow makes a project of its own.
const run = stampNow().toString(36);
const tail = run.slice(-6).toUpperCase();
const KEY = `F${tail}`;

async function signIn(page: Page, email: string, name: string): Promise<void> {
  await page.goto('/sign-in');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
}

/** wilco's own routes, as the signed-in person, with wilco's Origin. */
async function api<T>(page: Page, method: string, path: string, data?: object): Promise<T> {
  const response = await page.request.fetch(`/api/v1${path}`, {
    method,
    ...(data ? { data } : {}),
    headers: { origin: new URL(page.url()).origin },
  });
  expect(response.ok(), `${method} ${path}`).toBe(true);
  return (await response.json()) as T;
}

interface Named {
  id: string;
  name: string;
}

test('filters on the issue list live in the URL: pasted, toggled, Back, cleared, empty, reloaded and by sprint', async ({
  page,
}) => {
  await signIn(page, 'anna@example.com', 'Anna K.');
  const me = await api<{ user: { id: string } }>(page, 'GET', '/me');
  await api(page, 'POST', '/projects', {
    key: KEY,
    name: `Filters ${run}`,
    template: 'software',
    visibility: 'organisation',
  });
  const project = await api<{ types: Named[]; statuses: Named[] }>(page, 'GET', `/projects/${KEY}`);
  const typeId = (name: string) => project.types.find((type) => type.name === name)?.id;
  const anna = me.user.id;
  const issues: [string, string, string | null, string, string[]][] = [
    ['Bug one', 'Bug', anna, 'medium', []],
    ['Bug two', 'Bug', null, 'high', []],
    ['Task three', 'Task', anna, 'medium', []],
    ['Task four', 'Task', null, 'high', []],
    ['Task five', 'Task', null, 'medium', ['sso']],
    ['Task six', 'Task', anna, 'medium', []],
  ];
  for (const [title, type, assigneeId, priority, labels] of issues)
    await api(page, 'POST', `/projects/${KEY}/issues`, {
      title,
      typeId: typeId(type),
      assigneeId,
      priority,
      labels,
    });
  const six = await api<{ version: number }>(page, 'GET', `/issues/${KEY}-6`);
  await api(page, 'POST', `/issues/${KEY}-6/transition`, {
    version: six.version,
    toStatusId: project.statuses.find((status) => status.name === 'Done')?.id,
  });

  const row = (title: string) =>
    page.getByRole('link', { name: new RegExp(`${KEY}-\\d+ ${title}`) });
  const shown = async (titles: string[]) => {
    for (const title of issues.map(([t]) => t))
      await expect(row(title)).toHaveCount(titles.includes(title) ? 1 : 0);
  };

  // A pasted address: Bugs assigned to the viewer.
  await page.goto(`/projects/${KEY}/issues?type=Bug&assignee=me`);
  await expectIssueList(page, `Filters ${run}`);
  await shown(['Bug one']);
  await expect(
    page.getByRole('main').getByText('Showing issues matching your filters.'),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Type: Bug' })).toBeVisible();

  // Status "To do" from its menu: the address gains it, in the canonical key order.
  await page.getByRole('button', { name: 'Status', exact: true }).click();
  await page.getByRole('menuitemcheckbox', { name: 'To do', exact: true }).click();
  await expect(page).toHaveURL(
    new RegExp(`/projects/${KEY}/issues\\?status=To%20do&type=Bug&assignee=me$`),
  );
  await expect(page.getByRole('menu', { name: 'Status' })).toBeVisible();
  await checkAccessibility(page, 'the issue list with the status menu open');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Status: To do' })).toBeFocused();

  // The assignee off with the "Me" toggle: every To do bug.
  await page.getByRole('button', { name: 'Show issues assigned to Me' }).click();
  await expect(page).toHaveURL(new RegExp(`\\?status=To%20do&type=Bug$`));
  await shown(['Bug one', 'Bug two']);

  // Back restores the filters before that toggle.
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`\\?status=To%20do&type=Bug&assignee=me$`));
  await shown(['Bug one']);

  // Clear filters: everything, done issues too, and no query.
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page).toHaveURL(new RegExp(`/projects/${KEY}/issues$`));
  await shown(issues.map(([title]) => title));
  await expect(page.getByRole('main').getByText('Showing all issues.')).toBeVisible();
  await expect(page.getByRole('searchbox', { name: 'Filter by title or key' })).toBeFocused();

  // A label from its menu (read from the project's issues).
  await page.getByRole('button', { name: 'Label', exact: true }).click();
  await page.getByRole('menuitemcheckbox', { name: 'sso', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(new RegExp(`\\?label=sso$`));
  await shown(['Task five']);
  await expect(page.getByRole('main').getByText('Showing issues labelled sso.')).toBeVisible();

  // A text that matches nothing: the empty result, said and drawn, with its own Clear filters.
  await page.getByRole('searchbox', { name: 'Filter by title or key' }).fill('tachograph');
  await expect(page).toHaveURL(new RegExp(`\\?text=tachograph&label=sso$`));
  await expect(page.getByRole('main').getByText('Nothing matches these filters.')).toBeVisible();
  await checkAccessibility(page, 'the empty filtered result');

  // A reload keeps the filters.
  await page.reload();
  await expect(page.getByRole('main').getByText('Nothing matches these filters.')).toBeVisible();
  await expect(page.getByRole('searchbox', { name: 'Filter by title or key' })).toHaveValue(
    'tachograph',
  );
  await expect(page.getByRole('button', { name: 'Label: sso' })).toBeVisible();

  // The sprint: one open sprint holds two issues; the pill offers "Backlog" and the sprint, one at a time, last in the address.
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await shown(issues.map(([title]) => title));
  // The first open sprint names its day (decision 13): the organisation's today, as the API reads it.
  const { today } = await api<{ today: string }>(page, 'GET', `/projects/${KEY}/sprints`);
  const sprints = await api<{ sprints: { number: number; name: string }[] }>(
    page,
    'POST',
    `/projects/${KEY}/sprints`,
    { name: `Depot floor ${run}`, startDate: today },
  );
  const planned = sprints.sprints.find((sprint) => sprint.name === `Depot floor ${run}`);
  await api(page, 'POST', `/projects/${KEY}/order`, {
    keys: [`${KEY}-3`, `${KEY}-4`],
    sprint: planned?.number,
    at: 'bottom',
  });
  await page.getByRole('button', { name: 'Sprint', exact: true }).click();
  await page.getByRole('menuitemradio', { name: `Depot floor ${run}` }).click();
  await expect(page).toHaveURL(new RegExp(`\\?sprint=${planned?.number}$`));
  await shown(['Task three', 'Task four']);
  await page.getByRole('button', { name: `Sprint: Depot floor ${run}` }).click();
  await expect(page.getByRole('menu', { name: 'Sprint' })).toBeVisible();
  await checkAccessibility(page, 'the issue list with the sprint menu open');
  await page.getByRole('menuitemradio', { name: 'Backlog' }).click();
  await expect(page).toHaveURL(new RegExp(`\\?sprint=backlog$`));
  // The backlog, as the API reads it: open issues only, so the done Task six is not among them.
  await shown(['Bug one', 'Bug two', 'Task five']);
  // A sprint that is not open reads "(not found)", as any missing value does.
  await page.goto(`/projects/${KEY}/issues?sprint=999999`);
  await expect(
    page.getByRole('button', { name: 'Sprint: Sprint 999999 (not found)' }),
  ).toBeVisible();

  // At 390 the bar wraps with the text field on its own line, and nothing scrolls sideways.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await shown(issues.map(([title]) => title));
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await checkAccessibility(page, 'the issue list with its filters at 390 px');
});

// Flow fixes 2026-12-18, items 3 and 4: an issue opened from a long filtered list keeps the list's filters in its "Issues" crumb, and Back puts the list's place back: its scroll and focus on the row that was opened, past a Show more. Opened directly, the crumb is plain.
test('Back from an issue opened in a long filtered list keeps the place, also when the issue left it; its Issues crumb keeps the filters for that issue only', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, 'anna@example.com', 'Anna K.');
  const key = `B${tail}`;
  await api(page, 'POST', '/projects', {
    key,
    name: `Yard check ${run}`,
    template: 'software',
    visibility: 'organisation',
  });
  // 60 labelled "yard" (a page of 50, then Show more) and one without, which the filter leaves out.
  const me = await api<{ user: { id: string } }>(page, 'GET', '/me');
  const gate = await api<{ key: string }>(page, 'POST', `/projects/${key}/issues`, {
    title: 'Gate camera misses the plate',
  });
  for (let n = 1; n <= 60; n++)
    await api(page, 'POST', `/projects/${key}/issues`, {
      title: `Yard bay ${n} needs a new sign`,
      labels: ['yard'],
    });
  // Triage: the unassigned ones.
  const list = `/projects/${key}/issues?assignee=none&label=yard`;
  await page.goto(list);
  await expectIssueList(page, `Yard check ${run}`);
  await page.getByRole('button', { name: 'Show more', exact: true }).click();
  const rows = page.locator('a[data-peek]');
  await expect(rows).toHaveCount(60);
  // The 55th row, past the first page: Enter on it opens the issue's page.
  const opened = (await rows.nth(54).getAttribute('data-peek'))!;
  await rows.nth(54).focus();
  await rows.nth(54).scrollIntoViewIfNeeded();
  const scrolled = await page.evaluate(() => window.scrollY);
  expect(scrolled).toBeGreaterThan(500);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(new RegExp(`/issues/${opened}$`));
  const crumb = page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', {
    name: 'Issues',
    exact: true,
  });
  await expect(crumb).toHaveAttribute('href', list);

  // Back: the filters, the rows past Show more, the scroll and the row that was opened, focused.
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`${list.replace('?', '\\?')}$`));
  await expect(page.locator(`a[data-peek="${opened}"]`)).toBeFocused();
  expect(Math.abs((await page.evaluate(() => window.scrollY)) - scrolled)).toBeLessThanOrEqual(2);

  // An issue reached by a link from there is not in that list: its crumb is plain (review I2); back on the opened one, the crumb leads to the same list, forward.
  await api(page, 'POST', `/issues/${opened}/links`, { as: 'relates', other: gate.key });
  await page.locator(`a[data-peek="${opened}"]`).press('Enter');
  await expect(page).toHaveURL(new RegExp(`/issues/${opened}$`));
  await expect(crumb).toHaveAttribute('href', list);
  await page.getByRole('link', { name: /Gate camera misses the plate/ }).click();
  await expect(page).toHaveURL(new RegExp(`/issues/${gate.key}$`));
  await expect(crumb).toHaveAttribute('href', `/projects/${key}/issues`);
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`/issues/${opened}$`));
  await expect(crumb).toHaveAttribute('href', list);
  await crumb.click();
  await expect(page).toHaveURL(new RegExp(`${list.replace('?', '\\?')}$`));
  await expectIssueList(page, `Yard check ${run}`);

  // Opened directly, the crumb is plain.
  await page.goto(`/issues/${opened}`);
  await expect(crumb).toHaveAttribute('href', `/projects/${key}/issues`);

  // Assigned on its page, the issue leaves the list: Back focuses the row now at its place, the scroll kept (review I1). A row halfway down, so the list, one row shorter, still reaches the scroll.
  await page.goto(list);
  await expectIssueList(page, `Yard check ${run}`);
  await page.getByRole('button', { name: 'Show more', exact: true }).click();
  await expect(rows).toHaveCount(60);
  const triaged = (await rows.nth(30).getAttribute('data-peek'))!;
  const next = (await rows.nth(31).getAttribute('data-peek'))!;
  await rows.nth(30).focus();
  await rows.nth(30).scrollIntoViewIfNeeded();
  const kept = await page.evaluate(() => window.scrollY);
  expect(kept).toBeGreaterThan(500);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(new RegExp(`/issues/${triaged}$`));
  const issue = await api<{ version: number }>(page, 'GET', `/issues/${triaged}`);
  await api(page, 'PATCH', `/issues/${triaged}`, {
    version: issue.version,
    assigneeId: me.user.id,
  });
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`${list.replace('?', '\\?')}$`));
  await expect(rows).toHaveCount(59);
  await expect(page.locator(`a[data-peek="${next}"]`)).toBeFocused();
  expect(Math.abs((await page.evaluate(() => window.scrollY)) - kept)).toBeLessThanOrEqual(2);
});
