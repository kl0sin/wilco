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

/** The web client gives up on a request after 10 s (`TIMEOUT_MS`, apps/web/src/app/api/api-client.ts): an answer held in a route longer is aborted, and the page rightly says it could not load. */
const HELD_AT_MOST_MS = 7000;

/** `held`, or 7 s, whichever comes first: for a route that holds an answer while axe reads the loading state. Under load axe can take longer than the client waits; the answer then comes while it reads, and the state it meets passes axe too. */
export function heldAtMost(held: Promise<void>): Promise<void> {
  return Promise.race([held, new Promise<void>((done) => setTimeout(done, HELD_AT_MOST_MS))]);
}
