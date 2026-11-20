import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

// The development database is kept between runs and nothing deletes a project, so every run makes a project of its own.
const KEY = `F${Date.now().toString(36).toUpperCase().slice(-7)}`;
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function checkAccessibility(page: Page, name: string): Promise<void> {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    const found = violations.map(
      (violation) =>
        `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`,
    );
    expect(found, `${name} in ${colorScheme}`).toEqual([]);
  }
}

test('a person creates an issue, edits it and moves it, and the activity shows each change', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/sign-in$/);
  // The development form shows once /auth/methods answered: scan the page that is used.
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  await checkAccessibility(page, 'the sign-in page');
  await page.getByLabel('Email', { exact: true }).fill('anna@example.com');
  await page.getByLabel('Name', { exact: true }).fill('Anna K.');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();

  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
  await expect(page.getByText('Loading projects…')).toHaveCount(0);
  await checkAccessibility(page, 'the project list');
  await page.getByRole('link', { name: 'New project' }).click();

  await expect(page.getByRole('heading', { level: 1, name: 'New project' })).toBeVisible();
  await page.getByLabel('Name', { exact: true }).fill('Fleet');
  await expect(page.getByLabel('Key', { exact: true })).toHaveValue('FLT');
  await page.getByLabel('Key', { exact: true }).fill(KEY);
  await expect(page.getByRole('radio', { name: /Software team/ })).toBeChecked();
  await checkAccessibility(page, 'the new-project page');
  await page.getByRole('button', { name: 'Create project' }).click();

  await expect(page).toHaveURL(new RegExp(`/projects/${KEY}$`));
  await expect(page.getByRole('heading', { level: 1, name: 'Fleet' })).toBeVisible();
  await expect(page.getByText('No issues yet. Add the first one above.')).toBeVisible();
  await checkAccessibility(page, 'the issue list');
  await page
    .getByRole('textbox', { name: 'Add an issue, press Enter' })
    .fill('Sign-in loop with single sign-on');
  await page.keyboard.press('Enter');
  await page.getByRole('link', { name: new RegExp(`${KEY}-1`) }).click();

  await expect(page).toHaveURL(new RegExp(`/issues/${KEY}-1$`));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Sign-in loop with single sign-on',
  );
  await page.getByRole('heading', { level: 1 }).getByRole('button').click();
  await page.getByRole('textbox', { name: 'Title' }).fill('Sign-in loop on tablets');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sign-in loop on tablets');

  await page.getByRole('button', { name: 'To do', exact: true }).click();
  await page.getByRole('menuitem', { name: 'In progress', exact: true }).click();
  // The pill shows the new status before the server answered: wait for the answer, which brings the next moves.
  const moved = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      response.url().endsWith(`/issues/${KEY}-1/transition`),
  );
  await page.getByRole('button', { name: 'Move', exact: true }).click();
  expect((await moved).ok()).toBe(true);
  await expect(page.getByRole('button', { name: 'In progress', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'In progress', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Closed', exact: true }).click();
  await expect(page.getByRole('radio', { name: 'Duplicate' })).toBeVisible();
  await checkAccessibility(page, 'the issue page with the move panel open');
  await page.getByRole('radio', { name: 'Duplicate' }).check();
  await page
    .getByRole('textbox', { name: 'Note (optional)' })
    .fill('Same as the token expiry issue.');
  await page.getByRole('button', { name: 'Move', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Closed', exact: true })).toBeVisible();

  const activity = page.getByRole('list', { name: 'Activity' }).getByRole('listitem');
  await expect(activity).toHaveCount(4);
  await expect(activity).toContainText([
    'moved this from In progress to Closed',
    'moved this from To do to In progress',
    'changed the title from “Sign-in loop with single sign-on” to “Sign-in loop on tablets”',
    'created this issue',
  ]);
  await expect(activity.first()).toContainText('set the resolution to Duplicate');
  await expect(activity.first()).toContainText('Same as the token expiry issue.');
  for (const entry of await activity.all()) {
    await expect(entry).toContainText('Anna K.');
    await expect(entry).toContainText('web');
  }
  await checkAccessibility(page, 'the issue page');
});
