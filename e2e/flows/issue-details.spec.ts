import { expect, test, type Page } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import { createIssue } from '../issues.js';
import { stampNow } from '../stamp.js';

// The flows share one database during a run and nothing deletes a project, so every flow makes a project of its own.
const KEY = `D${stampNow().toString(36).toUpperCase().slice(-7)}`;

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
  await page.goto(`/projects/${KEY}/issues`);
  await expect(page.getByRole('heading', { level: 1, name: 'Issues' })).toBeVisible();
  await createIssue(page, 'Crew switcher in the header');
  const row = page.getByRole('link', { name: new RegExp(`${KEY}-1 Crew switcher`) });
  await expect(row).toBeVisible();
  await checkAccessibility(page, 'the issue list with one row');
  await row.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(new RegExp(`/issues/${KEY}-1$`));
  // The header comes first; Details is drawn once the project's code settings and where the issue's code is are read. A Tab before that has no rail to go to.
  await expect(page.getByRole('button', { name: 'Assignee: Unassigned' })).toBeVisible();

  // From the status pill, Tab goes to "Send to" beside it (the next status on, passing over one drawn with the red ring), then to the copy line for an assistant (an open issue, P2B decision 22), then to "Copy branch name", then to the follow line's toggle, then the page's help, then into the rail: its first control is the assignee. The order the row reads in. A fresh To do issue is sent to In progress, not to Reopened beside it in the software template's lanes (To do, Reopened, In progress): the next step passes over a status drawn with the red ring (flow scan 2026-12-18; the owner, 2026-12-24).
  const pill = page.getByRole('button', { name: 'To do', exact: true });
  const sendTo = page.getByRole('button', { name: 'Send to In progress', exact: true });
  const copy = page.getByRole('button', { name: 'Copy line for assistant' });
  await pill.focus();
  await page.keyboard.press('Tab');
  await expect(sendTo).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(copy).toBeFocused();
  // Then "Copy branch name" beside it (code-and-releases design, "Header").
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Copy branch name' })).toBeFocused();
  // Then the follow line's toggle under the row (For you plan, delivery 3), then the rail.
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: /^Follow(ing)?$/ })).toBeFocused();
  // Then the page's help, the header's last and quietest control (help prototype, recommendation 8).
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: "Help: Change an issue's details" })).toBeFocused();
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

  // One click on the title puts the caret where it was clicked and selects nothing, so the next key does not replace the title (flow scan 2026-12-18); Escape leaves it as it was.
  const words = page.locator('app-issue-title .title-text');
  const wordsBox = await words.boundingBox();
  if (!wordsBox) throw new Error('the title has no box');
  await page.mouse.click(wordsBox.x + 2, wordsBox.y + wordsBox.height / 2);
  const titleField = page.getByRole('textbox', { name: 'Title' });
  await expect(titleField).toBeFocused();
  expect(
    await titleField.evaluate((field: HTMLTextAreaElement) => [
      field.selectionStart,
      field.selectionEnd,
    ]),
  ).toEqual([0, 0]);
  await page.keyboard.type('Z');
  await expect(titleField).toHaveValue('ZCrew switcher in the header');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Crew switcher in the header');

  await page.reload();
  await expect(page.getByRole('button', { name: 'Assignee: Anna K.' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Priority: Low' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Size: None' })).toBeVisible();
  await expect(details.getByText('auth', { exact: true })).toBeVisible();
  await expect(details.getByText('sso', { exact: true })).toBeVisible();

  // At 1440 Details is the 380 side rail, one column; at 768 (a sheet 640 to 960 wide) it is as wide as the description card, its rows in two columns from one top: who and what on the left, the plan from Sprint on the right (option B, details-768 prototype).
  const rail = page.locator('app-details-rail');
  const card = page.locator('app-description-card .wl-card');
  const columns = () =>
    rail.evaluate((node) => {
      const top = (term: string) =>
        [...node.querySelectorAll('dl > div')]
          .find((row) => row.querySelector('dt')?.textContent?.trim() === term)!
          .getBoundingClientRect();
      const xs = new Set(
        [...node.querySelectorAll('dt')].map((dt) => Math.round(dt.getBoundingClientRect().x)),
      );
      return { xs: xs.size, status: top('Status'), sprint: top('Sprint') };
    });
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect.poll(async () => (await rail.boundingBox())?.width).toBe(380);
  expect((await columns()).xs).toBe(1);
  await page.setViewportSize({ width: 768, height: 900 });
  await expect.poll(async () => (await columns()).xs).toBe(2);
  expect((await rail.boundingBox())?.width).toBe((await card.boundingBox())?.width);
  const at768 = await columns();
  expect(at768.sprint.y).toBe(at768.status.y);
  expect(at768.sprint.x).toBeGreaterThan(at768.status.x + at768.status.width - 1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(768);
  // At a 640 window the sheet is 624: Details still takes the column's width, as at 600 and 768, never the 380 rail's (minors round 3, review-cs2 note).
  await page.setViewportSize({ width: 640, height: 900 });
  await expect
    .poll(async () => (await rail.boundingBox())!.width - (await card.boundingBox())!.width)
    .toBe(0);

  // At 390 px Details comes right after the header, before the description, and nothing scrolls sideways.
  await page.setViewportSize({ width: 390, height: 844 });
  const top = async (name: string) =>
    (await page.getByRole('heading', { level: 2, name }).boundingBox())?.y ?? Number.NaN;
  await expect(page.getByRole('heading', { level: 2, name: 'Details' })).toBeVisible();
  // Polled: right after the resize the rail is swapped for the narrow disclosure, and a heading read in between has no box.
  await expect.poll(async () => (await top('Details')) < (await top('Description'))).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  // The keyboard still reads the row as it is drawn: "Send to" beside the pill, the copy line under them.
  const box = async (button: typeof pill) => {
    const found = await button.boundingBox();
    if (!found) throw new Error('a header button has no box');
    return found;
  };
  const pillBox = await box(pill);
  const sendBox = await box(sendTo);
  const copyBox = await box(copy);
  expect(
    Math.abs(sendBox.y + sendBox.height / 2 - (pillBox.y + pillBox.height / 2)),
  ).toBeLessThanOrEqual(1);
  expect(sendBox.x).toBeGreaterThan(pillBox.x + pillBox.width);
  expect(copyBox.y).toBeGreaterThanOrEqual(pillBox.y + pillBox.height);
  await pill.focus();
  await page.keyboard.press('Tab');
  await expect(sendTo).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(copy).toBeFocused();
  await checkAccessibility(page, 'the issue page at 390 px');
});
