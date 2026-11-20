import { expect, test } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';

// The styleguide runs on the development server (the production build has none), with no database and no API behind it.
test('the styleguide passes axe in light and dark', async ({ page }) => {
  await page.goto('/styleguide');
  await expect(page.getByRole('heading', { level: 1, name: 'Styleguide' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Glyphs' })).toBeVisible();
  await checkAccessibility(page, 'the styleguide');
});
