import { expect, test, type Page } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';

// The development database is kept between runs: the project and the person are new on every run (the kept database holds a Piotr from every earlier one).
const run = Date.now().toString(36);
const tail = run.slice(-6).toUpperCase();
const KEY = `S${tail}`;
const SECRET = `Secret ${run}`;
const PIOTR = `Piotr P. ${run}`;

async function signIn(page: Page, email: string, name: string): Promise<void> {
  await page.goto('/sign-in');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
}

test('a private project: hidden from a Member, read-only for a Viewer, hidden again once removed', async ({
  page,
  browser,
}) => {
  await signIn(page, 'anna@example.com', 'Anna K.');
  const second = await browser.newContext();
  try {
    const piotr = await second.newPage();
    await signIn(piotr, `piotr.p.${run}@example.com`, PIOTR);

    // Anna creates it as private, with one issue.
    await page.getByRole('link', { name: 'New project' }).click();
    await page.getByLabel('Name', { exact: true }).fill(SECRET);
    await page.getByLabel('Key', { exact: true }).fill(KEY);
    await page.getByRole('radio', { name: 'Private' }).check();
    await page.getByRole('button', { name: 'Create project' }).click();
    await expect(page.getByRole('heading', { level: 1, name: SECRET })).toBeVisible();
    await expect(page.getByText('Visible to its members and to organisation Owners')).toBeVisible();
    await page
      .getByRole('textbox', { name: 'Add an issue, press Enter' })
      .fill('Contract renewal for the depot lease');
    await page.keyboard.press('Enter');
    await expect(
      page.getByRole('link', { name: new RegExp(`${KEY}-1 Contract renewal`) }),
    ).toBeVisible();

    // Piotr, an organisation Member without a role in it, cannot tell it from a missing project.
    await piotr.goto(`/projects/${KEY}`);
    await expect(piotr.getByRole('heading', { level: 1, name: 'Project not found' })).toBeVisible();

    // Anna adds him as a Viewer on its members screen.
    await page.getByRole('link', { name: 'Members' }).click();
    await page.getByRole('button', { name: /^Person to add/ }).click();
    await page.getByRole('searchbox', { name: 'Find a person' }).fill(PIOTR);
    await page.getByRole('option', { name: PIOTR, exact: true }).click();
    await page.getByRole('button', { name: /^Role to give/ }).click();
    await page.getByRole('option', { name: 'Viewer', exact: true }).click();
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    const members = page.getByRole('list', { name: 'Members' });
    await expect(members.getByText(PIOTR, { exact: true })).toBeVisible();
    await checkAccessibility(page, 'the members screen');

    // Piotr reads it, and changes nothing: no quick add, no edit controls.
    await piotr.goto(`/projects/${KEY}`);
    await expect(piotr.getByRole('heading', { level: 1, name: SECRET })).toBeVisible();
    await expect(piotr.getByRole('textbox', { name: 'Add an issue, press Enter' })).toHaveCount(0);
    await piotr.getByRole('link', { name: new RegExp(`${KEY}-1 Contract renewal`) }).click();
    await expect(piotr.getByRole('heading', { level: 1 })).toHaveText(
      'Contract renewal for the depot lease',
    );
    await expect(piotr.getByRole('heading', { level: 1 }).getByRole('button')).toHaveCount(0);
    await expect(piotr.getByRole('button', { name: /^Assignee/ })).toHaveCount(0);
    await checkAccessibility(piotr, 'the issue page for a Viewer');

    // Anna removes him: the dialog says what he loses.
    await page.getByRole('button', { name: `More for ${PIOTR}` }).click();
    await page.getByRole('menuitem', { name: /^Remove/ }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText(`${PIOTR} will no longer see ${SECRET}`);
    await checkAccessibility(page, 'the remove dialog');
    await dialog.getByRole('button', { name: `Remove ${PIOTR}` }).click();
    await expect(members.getByText(PIOTR, { exact: true })).toHaveCount(0);

    // And he no longer finds it.
    await piotr.goto(`/projects/${KEY}`);
    await expect(piotr.getByRole('heading', { level: 1, name: 'Project not found' })).toBeVisible();
  } finally {
    await second.close();
  }
});
