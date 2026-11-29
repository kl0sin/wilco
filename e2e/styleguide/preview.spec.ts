import { expect, test, type Page } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';

// The issue preview's head in the styleguide (issue preview plan, task 2a.3): 52 px with its hairline under it, the key caps beside the buttons and never inside a ringed one, at 1440 and 390, light and dark.
const head = (page: Page, which: 'pane' | 'missing') =>
  page.locator(`app-preview-parts [data-head="${which}"] app-preview-head`);

for (const width of [1440, 390]) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test.describe(`at ${width} px, ${colorScheme}`, () => {
      test.beforeEach(async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ colorScheme });
        await page.goto('/styleguide');
        // The whole styleguide draws first: longer than an assertion's 5 s on a busy machine.
        await expect(page.getByRole('heading', { level: 2, name: 'Issue preview' })).toBeVisible({
          timeout: 15_000,
        });
        await page.evaluate(() => document.fonts.ready);
      });

      test('the head is 52 px with a hairline under it, Open with its ↵ cap beside it, Close alone', async ({
        page,
      }) => {
        const pane = head(page, 'pane');
        const box = await pane.boundingBox();
        expect(box?.height).toBe(52);
        expect(await pane.evaluate((el) => getComputedStyle(el).boxShadow)).toMatch(
          /inset$|0px -1px 0px 0px inset/,
        );
        const open = pane.getByRole('button', { name: 'Open DSP-221' });
        await expect(open).toHaveAttribute('aria-keyshortcuts', 'Enter');
        // No cap inside a ringed button (the owner, 2026-11-28): the ↵ stands after it, ringed itself.
        expect(await open.locator('app-key-cap').count()).toBe(0);
        const cap = pane.locator('.open > app-key-cap');
        await expect(cap).toHaveText('↵');
        const [openBox, capBox] = [await open.boundingBox(), await cap.boundingBox()];
        expect(capBox!.x).toBeGreaterThanOrEqual(openBox!.x + openBox!.width);
        expect(
          await cap.locator('kbd').evaluate((kbd) => getComputedStyle(kbd).boxShadow),
        ).not.toBe('none');
        const close = pane.getByRole('button', { name: 'Close the preview' });
        await expect(close).toHaveAttribute('aria-keyshortcuts', 'Escape');
        expect(await close.locator('app-key-cap').count()).toBe(0);
        // The walk hint only where a pointer hovers: Chrome on a desktop here.
        await expect(pane.locator('.walk')).toBeVisible();
      });

      test('the missing state’s head has Close and no Open', async ({ page }) => {
        const missing = head(page, 'missing');
        await expect(missing.getByRole('button', { name: /^Open/ })).toHaveCount(0);
        await expect(missing.getByRole('button', { name: 'Close the preview' })).toBeVisible();
        await checkAccessibility(
          page,
          `the styleguide with the preview's heads at ${width}, ${colorScheme}`,
        );
      });
    });
  }
}
