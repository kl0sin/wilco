import { expect, test, type Page } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import { createIssue, expectIssueList } from '../issues.js';
import { stampNow } from '../stamp.js';

// The flows share one database during a run and nothing deletes a project: every test makes a project of its own, so no test writes to data another flow reads.
const run = stampNow().toString(36).toUpperCase();
const keyFor = (letter: string) => `${letter}${run.slice(-7)}`;

async function signIn(page: Page): Promise<void> {
  await page.goto('/sign-in');
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  await page.getByLabel('Email', { exact: true }).fill('anna@example.com');
  await page.getByLabel('Name', { exact: true }).fill('Anna K.');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
}

/** A software-template project through the API (the new-project page has its own flow), then its settings through the issue list's Settings link. */
async function openSettings(page: Page, key: string, name: string): Promise<void> {
  const created = await page.request.post('/api/v1/projects', {
    data: { key, name, template: 'software', visibility: 'organisation' },
    headers: { origin: new URL(page.url()).origin },
  });
  expect(created.ok()).toBe(true);
  await page.goto(`/projects/${key}/issues`);
  await expectIssueList(page, name);
  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/projects/${key}/settings$`));
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'General' })).toBeVisible();
}

/** Settings commands are never optimistic: wait for the answer to the command a click sends (registered before the click). */
const command = (page: Page, key: string) =>
  page.waitForResponse(
    (response) =>
      response.request().method() !== 'GET' && response.url().includes(`/api/v1/projects/${key}`),
  );

async function section(page: Page, name: string): Promise<void> {
  await page.getByRole('link', { name, exact: true }).click();
  await expect(page.getByRole('heading', { level: 2, name })).toBeVisible();
}

async function addIssue(page: Page, key: string, title: string): Promise<void> {
  await page.goto(`/projects/${key}/issues`);
  await createIssue(page, title);
  // Enter on the row's link goes to the issue's page (a plain click only previews it beside the list).
  await page.getByRole('link', { name: new RegExp(`${key}-1 `) }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
}

test('General: a rename saved from the save bar, then archived read-only with the banner, and unarchived', async ({
  page,
}) => {
  const KEY = keyFor('P');
  // Named after the run, so this run's row is the one found among the archived projects other runs left.
  const RENAMED = `Fleet north ${run.slice(-7)}`;
  await signIn(page);
  await openSettings(page, KEY, 'Fleet');
  await checkAccessibility(page, 'General');

  const name = page.getByLabel('Name', { exact: true });
  await name.fill(RENAMED);
  const bar = page.getByRole('region', { name: 'Unsaved changes' });
  await expect(bar).toBeVisible();
  // The aside previews the project as others will see it, following the draft as it is typed.
  const preview = page.locator('app-split aside');
  await expect(preview.getByRole('heading', { level: 2, name: 'How others see it' })).toBeVisible();
  await expect(preview.getByText(RENAMED, { exact: true })).toBeVisible();
  await expect(preview.getByText('The preview updates as you type.')).toBeVisible();
  // Archive waits while the draft is unsaved, and says why.
  await expect(page.getByRole('button', { name: 'Archive project' })).toHaveAccessibleDescription(
    'Save or discard your changes first.',
  );
  await checkAccessibility(page, 'General with unsaved changes');
  const saved = command(page, KEY);
  await bar.getByRole('button', { name: 'Save' }).click();
  expect((await saved).ok()).toBe(true);
  const done = page.getByRole('region', { name: 'Changes saved' });
  await expect(done).toContainText('Saved');
  await expect(done.getByRole('button', { name: 'Save' })).toBeFocused();

  // The Changes section lists the rename, newest first, above the creation.
  await section(page, 'Changes');
  const changes = page.getByRole('list', { name: 'Changes' }).getByRole('listitem');
  await expect(changes.first()).toContainText(/Anna K\.\s+changed the project.s name/);
  await expect(changes.last()).toContainText('created');
  await checkAccessibility(page, 'Changes');

  // Archive: asked first, then the banner offers Unarchive and the form is read-only.
  await section(page, 'General');
  await page.getByRole('button', { name: 'Archive project' }).click();
  const dialog = page.getByRole('dialog', { name: `Archive ${RENAMED}?` });
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await checkAccessibility(page, 'the archive dialog');
  const archived = command(page, KEY);
  await dialog.getByRole('button', { name: `Archive ${RENAMED}` }).click();
  expect((await archived).ok()).toBe(true);
  const banner = page.getByRole('status').filter({ hasText: `${RENAMED} is archived.` });
  await expect(banner.getByRole('button', { name: 'Unarchive' })).toBeFocused();
  await expect(page.getByLabel('Name', { exact: true })).toHaveCount(0);
  await checkAccessibility(page, 'General, archived');

  // The issue list is read-only with the banner and its way back to settings.
  await page.goto(`/projects/${KEY}/issues`);
  await expectIssueList(page, RENAMED);
  await expect(page.getByText(`${RENAMED} is archived. It is read-only.`)).toBeVisible();
  await expect(page.getByRole('button', { name: 'New issue' })).toHaveCount(0);
  await checkAccessibility(page, 'the archived issue list');
  // At 390 the banner keeps its icon beside the sentence's first line and only its link wraps under; nothing scrolls sideways.
  const wide = page.viewportSize();
  await page.setViewportSize({ width: 390, height: 844 });
  const words = page.getByText(`${RENAMED} is archived. It is read-only.`);
  const icon = page.getByRole('status').filter({ has: words }).locator('app-icon');
  const [iconBox, wordsBox] = [await icon.boundingBox(), await words.boundingBox()];
  expect(iconBox && wordsBox && iconBox.y + iconBox.height > wordsBox.y).toBe(true);
  expect(iconBox && wordsBox && iconBox.x < wordsBox.x).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await checkAccessibility(page, 'the archived issue list at 390 px');
  if (wide) await page.setViewportSize(wide);
  // The project list keeps it after the others, under a closed Archived disclosure, still a link.
  await page.goto('/');
  const disclosure = page.getByRole('button', { name: 'Archived', exact: true });
  await expect(disclosure).toHaveAttribute('aria-expanded', 'false');
  await disclosure.click();
  await expect(page.getByRole('link', { name: RENAMED })).toBeVisible();
  await checkAccessibility(page, 'the project list with Archived open');
  await page.goto(`/projects/${KEY}/issues`);
  await page.getByRole('link', { name: 'Unarchive in settings' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
  const unarchived = command(page, KEY);
  await page.getByRole('button', { name: 'Unarchive' }).click();
  expect((await unarchived).ok()).toBe(true);
  await expect(page.getByText(`${RENAMED} is no longer archived.`)).toBeVisible();
  await expect(page.getByLabel('Name', { exact: true })).toBeFocused();
  await page.goto(`/projects/${KEY}/issues`);
  await expect(
    page.locator('app-page-header').getByRole('button', { name: 'New issue' }),
  ).toBeVisible();
});

test('Issue types, statuses and resolutions: added, moved from the keyboard, and a status removed with its issue moved', async ({
  page,
}) => {
  const KEY = keyFor('Q');
  await signIn(page);
  await openSettings(page, KEY, 'Harbour');

  // Issue types: Story added at the end, then moved up from the keyboard.
  await section(page, 'Issue types');
  const addType = page.getByRole('form', { name: 'Add issue type' });
  await addType.getByLabel('Name', { exact: true }).fill('Story');
  let sent = command(page, KEY);
  await addType.getByRole('button', { name: 'Add', exact: true }).click();
  expect((await sent).ok()).toBe(true);
  const types = page.getByRole('list', { name: 'Issue types' });
  await expect(types.getByRole('listitem').last()).toContainText('Story');
  sent = command(page, KEY);
  await types.getByRole('button', { name: 'Move Story up' }).focus();
  await page.keyboard.press('Enter');
  expect((await sent).ok()).toBe(true);
  await expect(page.locator('#wl-announcer')).toHaveText('Story moved to position 3.');
  await expect(types.getByRole('button', { name: 'Move Story up' })).toBeFocused();
  await checkAccessibility(page, 'Issue types');

  // Statuses: Blocked added in progress, offered only the in-progress colours, then moved up from the keyboard.
  await section(page, 'Statuses');
  const addStatus = page.getByRole('form', { name: 'Add status' });
  await addStatus.getByLabel('Name', { exact: true }).fill('Blocked');
  await addStatus.getByRole('button', { name: /^Category/ }).click();
  await page.getByRole('option', { name: 'In progress' }).click();
  const colours = addStatus.getByRole('group', { name: 'Colour' }).getByRole('radio');
  await expect(colours).toHaveCount(4);
  // One-way, as every swatch group: the radio follows the value the page sets after the choice, so click and then look.
  await addStatus.getByRole('radio', { name: 'Pink' }).click();
  await expect(addStatus.getByRole('radio', { name: 'Pink' })).toBeChecked();
  sent = command(page, KEY);
  await addStatus.getByRole('button', { name: 'Add', exact: true }).click();
  expect((await sent).ok()).toBe(true);
  const inProgress = page.getByRole('list', { name: 'In progress', exact: true });
  await expect(inProgress.getByRole('listitem').last()).toContainText('Blocked');
  await expect(inProgress.getByRole('button', { name: 'Colour of Blocked: Pink' })).toBeVisible();
  sent = command(page, KEY);
  await inProgress.getByRole('button', { name: 'Move Blocked up' }).focus();
  await page.keyboard.press('Enter');
  expect((await sent).ok()).toBe(true);
  await expect(page.locator('#wl-announcer')).toHaveText('Blocked moved to position 4.');
  await expect(inProgress.getByRole('listitem').nth(3)).toContainText('Blocked');

  // Resolutions: Closed gains Obsolete.
  await page.getByRole('button', { name: 'Edit resolutions' }).click();
  const editor = page.locator('app-resolutions-editor');
  await expect(editor.getByRole('textbox', { name: 'Resolution 1' })).toBeFocused();
  await editor.getByRole('textbox', { name: 'Add a resolution' }).fill('Obsolete');
  await editor.getByRole('button', { name: 'Add', exact: true }).click();
  await checkAccessibility(page, 'the resolutions editor');
  sent = command(page, KEY);
  await editor.getByRole('button', { name: 'Save', exact: true }).click();
  expect((await sent).ok()).toBe(true);
  const done = page.getByRole('list', { name: 'Done', exact: true });
  await expect(done.getByText('Obsolete', { exact: true })).toBeVisible();
  await checkAccessibility(page, 'Statuses');

  // An issue in Code review, then Code review removed: the dialog asks where its issues go.
  await addIssue(page, KEY, 'Mooring sensors report twice');
  await page.getByRole('button', { name: 'To do', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Code review', exact: true }).click();
  const moved = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      response.url().endsWith(`/issues/${KEY}-1/transition`),
  );
  await page.getByRole('button', { name: 'Move', exact: true }).click();
  expect((await moved).ok()).toBe(true);
  await page.goto(`/projects/${KEY}/settings/statuses`);
  await page.getByRole('button', { name: 'More for Code review' }).click();
  await page.getByRole('menuitem', { name: /^Remove Code review/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Remove Code review?' });
  await expect(dialog).toContainText('Issues use Code review. Choose the status they move to.');
  await expect(dialog.getByRole('button', { name: 'Remove Code review' })).toHaveAttribute(
    'aria-disabled',
    'true',
  );
  await dialog.getByRole('button', { name: /^Move its issues to/ }).click();
  await page.getByRole('option', { name: 'In progress', exact: true }).click();
  await checkAccessibility(page, 'the remove dialog');
  sent = command(page, KEY);
  await dialog.getByRole('button', { name: 'Remove Code review' }).click();
  expect((await sent).ok()).toBe(true);
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'More for Code review' })).toHaveCount(0);

  await page.goto(`/issues/${KEY}-1`);
  await expect(page.getByRole('button', { name: 'In progress', exact: true })).toBeVisible();
  await expect(
    page.getByRole('list', { name: 'Activity' }).getByRole('listitem').first(),
  ).toContainText('moved this from Code review to In progress');
});

test('Workflow: In QA narrowed to Ready for QA, and the issue’s status menu follows', async ({
  page,
}) => {
  const KEY = keyFor('R');
  await signIn(page);
  await openSettings(page, KEY, 'Depot');
  await section(page, 'Workflow');
  await checkAccessibility(page, 'Workflow');

  const toggle = page.getByRole('button', { name: 'Can reach In QA from' });
  await expect(toggle).toHaveAccessibleDescription('From any status');
  await toggle.click();
  const sources = page.getByRole('group', { name: 'Can reach In QA from' });
  const bar = page.getByRole('region', { name: 'Unsaved changes' });
  const top = (part: typeof bar) => part.evaluate((el) => el.getBoundingClientRect().top);
  // The first change of a clean form, a box ticked with Space just above the window's bottom: the bar entering there moves the page up so the box stays in sight above it (WCAG 2.2 2.4.11).
  const any = sources.getByRole('checkbox', { name: 'Any status' });
  await page.evaluate(
    (by) => window.scrollBy(0, by),
    (await any.evaluate((el) => el.getBoundingClientRect().bottom)) -
      (await page.evaluate(() => innerHeight)) +
      8,
  );
  await any.evaluate((el: HTMLElement) => el.focus({ preventScroll: true }));
  await page.keyboard.press('Space');
  await expect(any).not.toBeChecked();
  await expect
    .poll(
      async () =>
        (await top(bar)) - (await any.evaluate((el) => el.getBoundingClientRect().bottom)),
    )
    .toBeGreaterThanOrEqual(0);
  // Unchecking Any status starts from every other status: keep Ready for QA alone.
  for (const name of ['To do', 'Reopened', 'In progress', 'Code review', 'Done', 'Closed'])
    await sources.getByRole('checkbox', { name, exact: true }).uncheck();
  await expect(sources.getByRole('checkbox', { name: 'Ready for QA', exact: true })).toBeChecked();
  // Tab never leaves focus under the bar stuck at the window's bottom (WCAG 2.2 2.4.11): with Closed scrolled to just below the bar's top, Tab from Done brings it into view above the bar.
  const closed = sources.getByRole('checkbox', { name: 'Closed', exact: true });
  await expect(bar).toBeVisible();
  await page.evaluate((by) => window.scrollBy(0, by), (await top(closed)) - (await top(bar)) - 4);
  await sources
    .getByRole('checkbox', { name: 'Done', exact: true })
    .evaluate((el: HTMLElement) => el.focus({ preventScroll: true }));
  await page.keyboard.press('Tab');
  await expect(closed).toBeFocused();
  expect(await closed.evaluate((el) => el.getBoundingClientRect().bottom)).toBeLessThanOrEqual(
    await top(bar),
  );
  await checkAccessibility(page, 'Workflow with a target narrowed');
  const saved = command(page, KEY);
  await bar.getByRole('button', { name: 'Save' }).click();
  expect((await saved).ok()).toBe(true);
  await expect(page.getByRole('region', { name: 'Changes saved' })).toContainText('Saved');
  await toggle.click();
  await expect(toggle).toHaveAccessibleDescription('From Ready for QA');

  // A new issue in To do can no longer go straight to In QA.
  await addIssue(page, KEY, 'Gate camera drops frames at night');
  await page.getByRole('button', { name: 'To do', exact: true }).click();
  await expect(page.getByRole('menuitem', { name: 'In progress', exact: true })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'In QA', exact: true })).toHaveCount(0);
  await page.keyboard.press('Escape');
});

test('Workflow uses the width: two fixed columns of targets at 1440, one at 390 without sideways scroll', async ({
  page,
}) => {
  const KEY = keyFor('W');
  await signIn(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openSettings(page, KEY, 'Dispatch');
  await section(page, 'Workflow');
  // Reading order: the first half of the targets in the left column, the rest in the right (settings-width option 3, 2026-12-14).
  const rows = page.locator('app-transition-list li');
  const count = await rows.count();
  const right = rows.nth(Math.ceil(count / 2));
  const box = (row: typeof right) => row.evaluate((el) => el.getBoundingClientRect().toJSON());
  expect((await box(right)).left).toBeGreaterThan((await box(rows.first())).left);
  // A target opened grows its own column only: the right column's rows stay where they are.
  const before = await box(right);
  await page.getByRole('button', { name: 'Can reach To do from' }).click();
  await expect(page.getByRole('group', { name: 'Can reach To do from' })).toBeVisible();
  expect(await box(right)).toEqual(before);
  // Tab runs down the first column, then the second: from the first column's last target to the second's first.
  await page.getByRole('button', { name: 'Can reach Code review from' }).focus();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Can reach Ready for QA from' })).toBeFocused();
  await checkAccessibility(page, 'Workflow at 1440 px');
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(async () => (await box(right)).left).toBe((await box(rows.first())).left);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('every settings section fits 390 px without sideways scroll and passes axe there', async ({
  page,
}) => {
  const KEY = keyFor('S');
  await signIn(page);
  await openSettings(page, KEY, 'Sicherheitsanforderungen für die Nordlager');
  await page.setViewportSize({ width: 390, height: 844 });
  for (const name of ['General', 'Issue types', 'Statuses', 'Workflow', 'Fields', 'Changes']) {
    await section(page, name);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
      `${name} at 390 px`,
    ).toBeLessThanOrEqual(390);
    await checkAccessibility(page, `${name} at 390 px`);
  }
});
