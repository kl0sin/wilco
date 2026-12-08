import { expect, test } from '@playwright/test';
import { categoryChecks } from '../checks.js';

// The styleguide's help page (/styleguide/help): the checks every page takes, then its own.
categoryChecks('help');

// A guide picture opens larger over the page, and Escape gives focus back to it (help prototype, recommendation 6).
test('a picture of the guide opens larger in the middle, and Escape or a click beside it brings focus back', async ({
  page,
}) => {
  await page.goto('/styleguide/help');
  const picture = page.locator('app-help-article.article .zoom');
  await picture.click();
  const larger = page.getByRole('dialog', {
    name: 'The Releases page of Dispatch, drawn plainly.',
  });
  await expect(larger).toBeVisible();
  // In the middle of the window, Close in its corner and never over the picture (the owner, 2026-12-08: it stuck to the top left).
  const view = page.viewportSize()!;
  const shot = (await larger.locator('img').boundingBox())!;
  expect(Math.abs(shot.x + shot.width / 2 - view.width / 2)).toBeLessThan(2);
  expect(Math.abs(shot.y + shot.height / 2 - view.height / 2)).toBeLessThan(2);
  const close = (await larger.getByRole('button', { name: 'Close the picture' }).boundingBox())!;
  const apart =
    close.x >= shot.x + shot.width ||
    close.x + close.width <= shot.x ||
    close.y + close.height <= shot.y ||
    close.y >= shot.y + shot.height;
  expect(apart).toBe(true);
  // A click beside the picture leaves, as Escape does.
  await page.mouse.click(view.width / 2, view.height - 4);
  await expect(larger).toBeHidden();
  await expect(picture).toBeFocused();
  await picture.click();
  await expect(larger).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(larger).toBeHidden();
  await expect(picture).toBeFocused();
});

// Steps are numbered in a ring, and a link to a self-host page keeps its words and says where it lives.
test('the guide’s text numbers its steps and keeps a self-host link as words', async ({ page }) => {
  await page.goto('/styleguide/help');
  const article = page.locator('app-help-article.article');
  const step = await article
    .locator('ol > li')
    .first()
    .evaluate((li) => getComputedStyle(li, '::before').content);
  expect(step).toBe('counter(step)');
  await expect(article.getByText('(in the self-host guide, outside the app)')).toBeVisible();
  await expect(article.getByRole('link', { name: 'Let Claude reach your wilco' })).toHaveCount(0);
  await expect(article.getByRole('link', { name: 'Plan a sprint' })).toHaveAttribute(
    'href',
    '/help/plan/plan-a-sprint',
  );
});
