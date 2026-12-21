import { expect, test } from '@playwright/test';
import { categoryChecks } from '../checks.js';

// The styleguide's support page (/styleguide/support): the customer's portal parts, with the checks every page takes.
categoryChecks('support');

// The request list as the approved screens draw it: the state in ink at the row's body size, each product's tile with its initials.
test('a request row reads its state in ink at body size, its product tile with letters', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/styleguide/support');
  const row = page.locator('app-request-list .req').first();
  const state = row.locator('app-state-words');
  const title = row.locator('.what b');
  await expect(state).toHaveCSS(
    'font-size',
    await title.evaluate((node) => getComputedStyle(node).fontSize),
  );
  await expect(state).toHaveCSS(
    'color',
    await title.evaluate((node) => getComputedStyle(node).color),
  );
  await expect(row.locator('app-project-tile text')).toHaveText('D');
});

// Fixed, on its way (solved-when-shipped design): a ring and its tick in Solved's own colour, done for the team and not yet with the customer; never orange.
test('Fixed, on its way draws a ring and its tick in the done colour', async ({ page }) => {
  await page.goto('/styleguide/support');
  const states = page.locator('.states');
  await expect(states.locator('app-state-words')).toHaveText([
    'The team replied',
    'With the team',
    'Fixed, on its way',
    'Solved',
    'Closed',
  ]);
  const done = await states
    .locator('app-state-words.solved circle')
    .evaluate((node) => getComputedStyle(node).fill);
  const fixed = states.locator('app-state-words.fixed');
  await expect(fixed.locator('circle')).toHaveCSS('stroke', done);
  await expect(fixed.locator('circle')).toHaveCSS('fill', 'none');
  await expect(fixed.locator('path')).toHaveCSS('stroke', done);
});
