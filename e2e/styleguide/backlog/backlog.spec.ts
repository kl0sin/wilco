import { expect, test } from '@playwright/test';
import { checkAccessibility } from '../../accessibility.js';
import { categoryChecks } from '../checks.js';

// The styleguide's backlog page (/styleguide/backlog): the checks every page takes, then its own.
categoryChecks('backlog');

test('the planning parts pass axe with a Move to menu, the sprint dialog and the busy end confirm open, and keep a meter of four weeks inside 390 px', async ({
  page,
}) => {
  await page.goto('/styleguide/backlog');
  const parts = page.locator('app-planning-parts');
  await expect(page.getByRole('heading', { level: 2, name: 'Planning' })).toBeVisible();
  // A backlog row's handle opens Move to from the keyboard; Escape gives focus back to it.
  const handle = parts.getByRole('button', { name: 'Move FLT-530' });
  await handle.focus();
  await page.keyboard.press('Enter');
  const menu = page.getByRole('menu', { name: 'Move to' });
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('menuitem')).toHaveText([
    'Move up',
    'Move down',
    'To the top',
    'To the bottom',
    'Sprint 14 · active',
    'Sprint 15',
  ]);
  await checkAccessibility(page, 'the planning parts with Move to open');
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(handle).toBeFocused();
  // The active card's More menu offers the edit and the early end, never a start.
  await parts.getByRole('button', { name: 'More for Sprint 14' }).click();
  await expect(page.getByRole('menuitem')).toHaveText(['Edit sprint', 'End sprint now']);
  await page.keyboard.press('Escape');
  // The dialog that plans the first sprint, with its focus in Name.
  await parts.getByRole('button', { name: 'Plan the first sprint' }).click();
  const dialog = page.getByRole('dialog', { name: 'Plan a sprint' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('textbox', { name: /^Name/ })).toBeFocused();
  await checkAccessibility(page, 'the planning parts with the plan dialog open');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await parts.getByRole('button', { name: 'Edit a sprint' }).click();
  await expect(page.getByRole('dialog', { name: 'Edit Sprint 15' })).toBeVisible();
  await checkAccessibility(page, 'the planning parts with the edit dialog open');
  await page.keyboard.press('Escape');
  // The end confirm, busy while its run is on its way: the action keeps its place, Cancel waits, Escape is held.
  await parts.getByRole('button', { name: 'End Sprint 14 now' }).click();
  const confirm = page.getByRole('dialog', { name: 'End Sprint 14 now?' });
  await expect(confirm.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await confirm.getByRole('button', { name: 'End sprint' }).click();
  await expect(confirm.getByRole('button', { name: 'End sprint' })).toHaveAttribute(
    'aria-busy',
    'true',
  );
  // Escape is held at once, before the scans, so the check never races the run (held 10 s, planning-parts END_HOLD_MS).
  await page.keyboard.press('Escape');
  await expect(confirm).toBeVisible();
  await page.waitForTimeout(500);
  await checkAccessibility(page, 'the planning parts with the end confirm busy');
  await expect(confirm.getByRole('button', { name: 'End sprint' })).toHaveAttribute(
    'aria-busy',
    'true',
  );
  await expect(confirm).toHaveCount(0, { timeout: 15_000 });
  await expect(parts.getByText('Last answer: ended')).toBeVisible();
  // At 390 the four-week meter, the cards and the rows fit without sideways scroll.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(parts.locator('app-sprint-meter').nth(5)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
