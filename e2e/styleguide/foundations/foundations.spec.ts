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

test('three rows leave at once: each stays in its place, inert and hidden while it fades, then all go', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/styleguide/foundations');
  const rows = page.locator('.leave-rows li');
  await expect(rows).toHaveCount(5);
  // Each leave is paused as it starts, so its middle is read on its own clock, not the test's.
  await page.evaluate(() =>
    document.addEventListener(
      'animationstart',
      (event) => {
        if ((event.target as Element).matches('.leave-rows li'))
          for (const animation of (event.target as Element).getAnimations()) animation.pause();
      },
      { capture: true },
    ),
  );
  await page.getByRole('button', { name: 'Remove three rows' }).click();
  const state = () =>
    rows.evaluateAll((items) =>
      items.map((item) => ({
        text: item.textContent?.trim(),
        leaving: (item as HTMLElement).inert && item.getAttribute('aria-hidden') === 'true',
        paused: item.getAnimations().some((animation) => animation.playState === 'paused'),
      })),
    );
  await expect.poll(state).toEqual(
    [101, 102, 103, 104, 105].map((n) => ({
      text: `DSP-${n}`,
      leaving: n !== 101 && n !== 105,
      paused: n !== 101 && n !== 105,
    })),
  );
  await rows.evaluateAll((items) => {
    for (const item of items) for (const animation of item.getAnimations()) animation.finish();
  });
  await expect(rows).toHaveText(['DSP-101', 'DSP-105']);
  await expect(page.locator('.leave-rows [inert]')).toHaveCount(0);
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
