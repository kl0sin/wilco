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

// A week to answer (solved-when-shipped design, "The portal (Lena P.)"): the day it was solved in bold over the box, which then has no divider of its own, and until when to write.
test('a solved request within its week says the day over the box and until when to write', async ({
  page,
}) => {
  await page.goto('/styleguide/support');
  const week = page.locator('.week');
  await expect(week).toHaveText('Solved on Thu 24 Dec. The fix came with that day’s update.');
  await expect(week).toHaveCSS('font-weight', '600');
  const box = week.locator('+ app-reply-box');
  await expect(box).toContainText(
    'Still something wrong? Tell us here until Thu 31 Dec. The team gets it back.',
  );
  await expect(box).toHaveCSS('box-shadow', 'none');
});

// Beside a side panel the list has far less room than the page: it lays itself out by its own width, so a title keeps room for its words.
test('a request list with little room of its own stacks its rows and keeps the titles readable', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/styleguide/support');
  const lists = page.locator('app-request-list:has(.req)');
  await expect(lists).toHaveCount(2);
  for (const list of await lists.all()) {
    await expect(list.locator('.head')).toBeVisible();
    await list.evaluate((node) => (node.style.inlineSize = '520px'));
    await expect(list.locator('.head')).toBeHidden();
    for (const what of await list.locator('.what').all())
      expect((await what.boundingBox())!.width).toBeGreaterThan(400);
  }
});
