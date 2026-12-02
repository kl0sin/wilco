import { expect, test } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import { pageChecks } from './checks.js';
import { CATEGORIES } from './samples.js';

// The styleguide runs on the development server (the production build has none), with no database and no API behind it.
test('the index links every category and draws no part', async ({ page }) => {
  await page.goto('/styleguide');
  await expect(page.getByRole('heading', { level: 1, name: 'Styleguide' })).toBeVisible();
  expect(
    await page
      .getByRole('navigation', { name: 'Categories' })
      .getByRole('link')
      .evaluateAll((links) => links.map((link) => link.getAttribute('href'))),
  ).toEqual(Object.keys(CATEGORIES).map((category) => `/styleguide/${category}`));
  // No part on the index: what is checked is on the categories' pages.
  await expect(page.locator('app-styleguide > section')).toHaveCount(0);
  await checkAccessibility(page, 'the styleguide index');
});

pageChecks('/styleguide');
