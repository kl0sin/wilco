import { expect, test } from '@playwright/test';
import { checkAccessibility } from '../../accessibility.js';
import { categoryChecks, focused, open, tabTo } from '../checks.js';

// The styleguide's foundations page (/styleguide/foundations): the checks every page takes, then its own.
categoryChecks('foundations');

// The states that appear on demand: the enter sample, and the toast in both tones.
test('the enter sample and the toast in both tones pass axe', async ({ page }) => {
  await page.goto('/styleguide/foundations');
  await page.getByRole('button', { name: 'Show the sample' }).click();
  await page.getByRole('button', { name: 'Show a failure' }).click();
  await expect(page.locator('app-toasts').getByRole('alert')).toContainText(
    'Your change was not saved.',
  );
  await page.waitForTimeout(500);
  await checkAccessibility(page, 'foundations with a failure toast');
  await page.getByRole('button', { name: 'Show a confirmation' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'FLT-449 moved' })).toBeVisible();
  await checkAccessibility(page, 'foundations with a confirmation toast');
});

test('the count chip’s number is bold, whoever renders the chip', async ({ page }) => {
  await page.goto('/styleguide/foundations');
  const number = page.locator('app-chip[data-tone="count"] b').first();
  expect(await number.evaluate((node) => getComputedStyle(node).fontWeight)).toBe('700');
});

test.describe('keys', () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
  });

  test('Space and Enter show and hide the enter sample', async ({ page }) => {
    await open(page, '/styleguide/foundations');
    await tabTo(page, 'button', 'Show the sample');
    await page.keyboard.press('Space');
    await expect(page.getByText('A part that enters and leaves')).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(page.getByText('A part that enters and leaves')).toHaveCount(0);
  });

  test('a toast opens from the keyboard, its Dismiss is reached with Tab, rings in on-ink, and closes it with Enter', async ({
    page,
  }) => {
    await open(page, '/styleguide/foundations');
    await tabTo(page, 'button', 'Show a failure');
    await page.keyboard.press('Enter');
    await expect(page.locator('app-toasts').getByRole('alert')).toContainText(
      'Your change was not saved.',
    );
    await tabTo(page, 'button', 'Dismiss');
    // Read once the toast has entered: while it fades in it is transparent, and a transparent part shows no ring.
    await expect
      .poll(async () => {
        const now = await focused(page);
        return now?.ring?.color === now?.expected && now?.ring?.width;
      })
      .toBeGreaterThanOrEqual(2);
    await page.keyboard.press('Enter');
    await expect(page.locator('app-toasts').getByRole('alert')).toHaveCount(0);
  });
});
