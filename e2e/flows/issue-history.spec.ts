import { expect, test } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import { createIssue, expectIssueList } from '../issues.js';
import { stampNow } from '../stamp.js';

// The flows share one database during a run and nothing deletes a project, so every flow makes a project of its own.
const KEY = `F${stampNow().toString(36).toUpperCase().slice(-7)}`;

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
  await page.locator('app-page-header').getByRole('link', { name: 'New project' }).click();

  await expect(page.getByRole('heading', { level: 1, name: 'New project' })).toBeVisible();
  // The page change runs as a view transition; focus still lands on the new page's heading, not on the snapshot.
  await expect(page.getByRole('heading', { level: 1, name: 'New project' })).toBeFocused();
  await page.getByLabel('Name', { exact: true }).fill('Fleet');
  await expect(page.getByLabel('Key', { exact: true })).toHaveValue('FLT');
  await page.getByLabel('Key', { exact: true }).fill(KEY);
  await expect(page.getByRole('radio', { name: /Software team/ })).toBeChecked();
  await checkAccessibility(page, 'the new-project page');
  await page.getByRole('button', { name: 'Create project' }).click();

  await expect(page).toHaveURL(new RegExp(`/projects/${KEY}/issues$`));
  await expectIssueList(page, 'Fleet');
  await expect(page.getByRole('heading', { name: 'Start with the first issue' })).toBeVisible();
  await checkAccessibility(page, 'the issue list');
  await createIssue(page, 'Sign-in loop with single sign-on');
  // A click on the row previews the issue in the pane beside the list; "Open" in its head goes to the page.
  await page.getByRole('link', { name: new RegExp(`${KEY}-1`) }).click();
  const pane = page.getByRole('region', { name: `Preview of ${KEY}-1` });
  await expect(pane).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/projects/${KEY}/issues\\?peek=${KEY}-1$`));
  await pane.getByRole('button', { name: `Open ${KEY}-1` }).click();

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
  // "Send to" beside the pill moves one step on at once, with no panel, and names the step after it.
  const sent = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      response.url().endsWith(`/issues/${KEY}-1/transition`),
  );
  await page.getByRole('button', { name: 'Send to Code review', exact: true }).click();
  expect((await sent).ok()).toBe(true);
  await expect(page.getByRole('button', { name: 'Code review', exact: true })).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Send to Ready for QA', exact: true }),
  ).toBeVisible();
  // At 390 the copy line takes its own line, its icon flush with the status pill's edge, as "Assigned to" is.
  await page.setViewportSize({ width: 390, height: 844 });
  const pill = await page.getByRole('button', { name: 'Code review', exact: true }).boundingBox();
  const copyIcon = await page
    .getByRole('button', { name: 'Copy line for assistant' })
    .locator('app-icon')
    .boundingBox();
  const assigned = await page.getByText('Assigned to', { exact: true }).boundingBox();
  expect(Math.abs((copyIcon?.x ?? 0) - (pill?.x ?? -99))).toBeLessThanOrEqual(1);
  expect(Math.abs((assigned?.x ?? 0) - (pill?.x ?? -99))).toBeLessThanOrEqual(1);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.getByRole('button', { name: 'Code review', exact: true }).click();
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
  await expect(activity).toHaveCount(5);
  await expect(activity).toContainText([
    'moved this from Code review to Closed',
    'moved this from In progress to Code review',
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

  // The sidebar's popovers from the keyboard (design-system.md 9): Enter opens with focus inside (the switcher's search field, the account menu's first item), Escape closes and gives focus back to the trigger.
  for (const [trigger, inside] of [
    [page.getByRole('button', { name: new RegExp(`Fleet ${KEY}`) }), page.getByRole('dialog')],
    [page.getByRole('button', { name: 'Signed in as Anna K.' }), page.getByRole('menu')],
  ] as const) {
    await trigger.focus();
    await page.keyboard.press('Enter');
    await expect(inside).toBeVisible();
    expect(await inside.evaluate((node) => node.contains(document.activeElement))).toBe(true);
    await page.keyboard.press('Escape');
    await expect(inside).toHaveCount(0);
    await expect(trigger).toBeFocused();
  }
});
