import { expect, test, type Page } from '@playwright/test';

// Signing out ends the session of this browser context, so this journey has a context and a sign-in of its own and never depends on the order of the other journeys.

async function signIn(page: Page): Promise<void> {
  await page.goto('/sign-in');
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  await page.getByLabel('Email', { exact: true }).fill('anna@example.com');
  await page.getByLabel('Name', { exact: true }).fill('Anna K.');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
}

test('the command menu signs out through its confirm: "log out", Enter, Down, Enter', async ({
  browser,
}) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await signIn(page);
  const menu = page.getByRole('dialog', { name: 'Search or jump to' });
  const field = menu.getByRole('combobox');
  const selected = menu.locator('[role="option"][aria-selected="true"]');

  await page.keyboard.press('ControlOrMeta+k');
  await expect(field).toBeFocused();
  await page.keyboard.type('log out');
  // A General row is selected only once the title search has answered.
  await expect(selected).toHaveText(/^\s*Sign out/);
  await page.keyboard.press('Enter');
  await expect(menu.locator('.crumbs')).toHaveText('Sign out of wilco?');
  await expect(selected).toContainText('Stay signed in');
  await page.keyboard.press('ArrowDown');
  await expect(selected).toHaveText(/^\s*Sign out/);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/sign-in$/);
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  await expect(menu).toHaveCount(0);
  // The session is over on the server too.
  expect((await page.request.get('/api/v1/me')).status()).toBe(401);
  await context.close();
});
