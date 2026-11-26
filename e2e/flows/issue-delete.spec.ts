import { expect, test, type Page } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';

// Its own project (Dispatch, a key new on every run), archived at the end, as the other flows do. Anna creates it, so she administers it.
const stamp = Date.now().toString(36).toUpperCase().slice(-7);
const DSP = `X${stamp}`;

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

test('Delete an issue from the command menu: typed only, the confirm with Cancel focused, then the issue list with a toast', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  const created = await page.request.post('/api/v1/projects', {
    data: { key: DSP, name: 'Dispatch', template: 'software', visibility: 'organisation' },
    headers: origin(page),
  });
  expect(created.ok()).toBe(true);
  const issue = await page.request.post(`/api/v1/projects/${DSP}/issues`, {
    data: { title: 'Route screen forgets the route after a phone call' },
    headers: origin(page),
  });
  expect(issue.ok()).toBe(true);
  const key = ((await issue.json()) as { key: string }).key;

  await page.goto(`/issues/${key}`);
  const heading = page.getByRole('heading', {
    level: 1,
    name: 'Route screen forgets the route after a phone call',
  });
  await expect(heading).toBeVisible();
  const openMenu = async () => {
    await page.keyboard.press('ControlOrMeta+k');
    await expect(field(page)).toBeFocused();
  };

  // Never in the empty list: the issue's group offers the others only.
  await openMenu();
  await expect(menu(page).getByRole('option', { name: /Move .* to…/ })).toBeVisible();
  await expect(menu(page).getByRole('option', { name: /Delete/ })).toHaveCount(0);

  // "delete issue ↵" opens the confirm; Cancel has focus, so a second Enter deletes nothing.
  await page.keyboard.type('delete issue');
  await expect(selected(page)).toContainText(`Delete ${key}…`);
  await page.keyboard.press('Enter');
  const confirm = page.getByRole('dialog', { name: `Delete ${key}?` });
  await expect(confirm).toBeVisible();
  await expect(confirm.getByRole('button', { name: 'Cancel' })).toBeFocused();
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await checkAccessibility(page, `the Delete issue confirm in ${scheme}`);
  }
  await page.emulateMedia({ colorScheme: 'light' });
  await page.keyboard.press('Enter');
  await expect(confirm).toHaveCount(0);
  await expect(heading).toBeVisible();
  expect((await page.request.get(`/api/v1/issues/${key}`)).status()).toBe(200);

  // Delete issue: the issue list, the toast, and the issue answers 404.
  await openMenu();
  await page.keyboard.type('delete issue');
  await expect(selected(page)).toContainText(`Delete ${key}…`);
  await page.keyboard.press('Enter');
  await expect(confirm).toBeVisible();
  await confirm.getByRole('button', { name: 'Delete issue' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Issues' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Start with the first issue' })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/projects/${DSP}$`));
  await expect(page.getByRole('status').filter({ hasText: `${key} deleted.` })).toBeVisible();
  await expect(page.getByText('Route screen forgets the route after a phone call')).toHaveCount(0);
  expect((await page.request.get(`/api/v1/issues/${key}`)).status()).toBe(404);

  // The archive names the project's configuration version it was read at.
  const { configVersion } = (await (await page.request.get(`/api/v1/projects/${DSP}`)).json()) as {
    configVersion: number;
  };
  const archived = await page.request.post(`/api/v1/projects/${DSP}/archive`, {
    data: { version: configVersion },
    headers: origin(page),
  });
  expect(archived.ok()).toBe(true);
});
