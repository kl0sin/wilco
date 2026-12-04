import { expect, type Page } from '@playwright/test';

/** Creates an issue through the page header's New issue dialog (Issues, Backlog or Board; the header's button, not an empty page's stage's): opens it, types the title, presses Enter in it, and waits until the dialog has closed. */
export async function createIssue(page: Page, title: string): Promise<void> {
  await page.locator('app-page-header').getByRole('button', { name: 'New issue' }).click();
  const dialog = page.getByRole('dialog', { name: 'New issue' });
  await expect(dialog.getByRole('textbox', { name: 'Title' })).toBeFocused();
  await dialog.getByRole('textbox', { name: 'Title' }).fill(title);
  await page.keyboard.press('Enter');
  await expect(dialog).toHaveCount(0);
}

/** The issue list of a project: its title is the view's name, and the sidebar's project switcher names the project (design 2026-11-23, rule 4). */
export async function expectIssueList(page: Page, project: string): Promise<void> {
  await expect(page.getByRole('heading', { level: 1, name: 'Issues' })).toBeVisible();
  await expect(
    page.getByRole('button', {
      name: new RegExp(`^${project.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} `),
    }),
  ).toBeVisible();
}
