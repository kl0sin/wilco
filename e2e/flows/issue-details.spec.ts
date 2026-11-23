import { expect, test, type Page } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';

// The development database is kept between runs and nothing deletes a project, so every run makes a project of its own.
const KEY = `D${Date.now().toString(36).toUpperCase().slice(-7)}`;

/** Waits until every save the page sent has answered, so a reload reads what was saved. */
const saved = (page: Page) =>
  page.waitForResponse(
    (response) =>
      response.request().method() === 'PATCH' && response.url().includes(`/issues/${KEY}-1`),
  );

test('the Details rail works with the keyboard alone, keeps its values after a reload, and reads at 390 px', async ({
  page,
}) => {
  await page.goto('/sign-in');
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  await page.getByLabel('Email', { exact: true }).fill('anna@example.com');
  await page.getByLabel('Name', { exact: true }).fill('Anna K.');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();

  const created = await page.request.post('/api/v1/projects', {
    data: { key: KEY, name: 'Harbour', template: 'software', visibility: 'organisation' },
    headers: { origin: new URL(page.url()).origin },
  });
  expect(created.ok()).toBe(true);
  await page.goto(`/projects/${KEY}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Harbour' })).toBeVisible();
  await page
    .getByRole('textbox', { name: 'Add an issue, press Enter' })
    .fill('Crew switcher in the header');
  await page.keyboard.press('Enter');
  const row = page.getByRole('link', { name: new RegExp(`${KEY}-1 Crew switcher`) });
  await expect(row).toBeVisible();
  await checkAccessibility(page, 'the issue list with one row');
  await row.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(new RegExp(`/issues/${KEY}-1$`));

  // From the status pill, Tab goes to the copy line for an assistant (an open issue, P2B decision 22), then into the rail: its first control is the assignee.
  await page.getByRole('button', { name: 'To do', exact: true }).focus();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Copy line for assistant' })).toBeFocused();
  await page.keyboard.press('Tab');
  const assignee = page.getByRole('button', { name: 'Assignee: Unassigned' });
  await expect(assignee).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('listbox')).toBeVisible();
  await page.keyboard.type('Anna');
  await expect(page.getByRole('option')).toHaveCount(1);
  await expect(page.getByRole('option', { name: 'Anna K.' })).toBeVisible();
  await checkAccessibility(page, 'the issue page with the assignee picker open');
  await page.keyboard.press('ArrowDown');
  let save = saved(page);
  await page.keyboard.press('Enter');
  await save;
  await expect(page.getByRole('button', { name: 'Assignee: Anna K.' })).toBeFocused();

  // The priority by type-ahead.
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Priority: Medium' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('option', { name: 'Medium' })).toBeFocused();
  await page.keyboard.type('lo');
  await expect(page.getByRole('option', { name: 'Low', exact: true })).toBeFocused();
  save = saved(page);
  await page.keyboard.press('Enter');
  await save;
  await expect(page.getByRole('button', { name: 'Priority: Low' })).toBeFocused();

  // The size to Medium, then back to None.
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Size: None' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('option', { name: 'None' })).toBeFocused();
  await page.keyboard.type('m');
  await expect(page.getByRole('option', { name: 'Medium' })).toBeFocused();
  save = saved(page);
  await page.keyboard.press('Enter');
  await save;
  await expect(page.getByRole('button', { name: 'Size: Medium' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('option', { name: 'Medium' })).toBeFocused();
  await page.keyboard.press('Home');
  await expect(page.getByRole('option', { name: 'None' })).toBeFocused();
  save = saved(page);
  await page.keyboard.press('Enter');
  await save;
  await expect(page.getByRole('button', { name: 'Size: None' })).toBeFocused();

  // Escape on an open picker closes it and leaves the value.
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Shift+Tab');
  const type = page.getByRole('button', { name: /^Type: / });
  await expect(type).toBeFocused();
  const before = await type.textContent();
  await page.keyboard.press('Enter');
  // The picker opened with focus on its chosen option, so the keys below reach it.
  await expect(page.getByRole('listbox')).toBeVisible();
  await expect(page.getByRole('option', { selected: true })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await expect(type).toBeFocused();
  expect(await type.textContent()).toBe(before);

  // The labels: the field in place, Enter saves them as chips.
  await page.getByRole('button', { name: 'Edit labels' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('textbox', { name: 'Labels' })).toBeFocused();
  await page.keyboard.type('auth, sso');
  save = saved(page);
  await page.keyboard.press('Enter');
  await save;
  const details = page.getByRole('complementary', { name: 'Details' });
  await expect(details.getByText('auth', { exact: true })).toBeVisible();
  await expect(details.getByText('sso', { exact: true })).toBeVisible();

  await page.reload();
  await expect(page.getByRole('button', { name: 'Assignee: Anna K.' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Priority: Low' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Size: None' })).toBeVisible();
  await expect(details.getByText('auth', { exact: true })).toBeVisible();
  await expect(details.getByText('sso', { exact: true })).toBeVisible();

  // At 390 px Details comes right after the header, before the description, and nothing scrolls sideways.
  await page.setViewportSize({ width: 390, height: 844 });
  const top = async (name: string) =>
    (await page.getByRole('heading', { level: 2, name }).boundingBox())?.y ?? Number.NaN;
  await expect(page.getByRole('heading', { level: 2, name: 'Details' })).toBeVisible();
  // Polled: right after the resize the rail is swapped for the narrow disclosure, and a heading read in between has no box.
  await expect.poll(async () => (await top('Details')) < (await top('Description'))).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await checkAccessibility(page, 'the issue page at 390 px');
});
