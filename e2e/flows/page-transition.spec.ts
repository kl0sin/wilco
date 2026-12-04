import { expect, test, type Page } from '@playwright/test';
import { moving } from '../motion.js';

declare global {
  interface Window {
    transitions: { started: number; skipped: number };
  }
}

/** Counts the view transitions the router starts, and those it skips at once. */
async function countTransitions(page: Page) {
  await page.addInitScript(() => {
    window.transitions = { started: 0, skipped: 0 };
    const start = document.startViewTransition?.bind(document);
    if (!start) return;
    document.startViewTransition = (update) => {
      const transition = start(update);
      window.transitions.started += 1;
      const skip = transition.skipTransition.bind(transition);
      transition.skipTransition = () => {
        window.transitions.skipped += 1;
        skip();
      };
      return transition;
    };
  });
}

async function signIn(page: Page) {
  await page.goto('/sign-in');
  await expect(page.getByLabel('Email', { exact: true })).toBeVisible();
  // The backdrop is the one place that loops: under reduced motion its faces stand still at their start angles, and the pulses at their quiet pose.
  await expect(page.locator('app-beacon-backdrop .orbit')).toHaveCount(5);
  expect(await moving(page)).toEqual([]);
  // Its faces fade out before the top bar, so none sits against the wordmark.
  expect(
    await page
      .locator('app-beacon-backdrop .orbits')
      .evaluate((node) => getComputedStyle(node).maskImage),
  ).toContain('linear-gradient');
  await page.getByLabel('Email', { exact: true }).fill('anna@example.com');
  await page.getByLabel('Name', { exact: true }).fill('Anna K.');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
}

test('a page change is a view transition, skipped before it starts under reduced motion', async ({
  page,
}) => {
  await countTransitions(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signIn(page);
  await page.locator('app-page-header').getByRole('link', { name: 'New project' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'New project' })).toBeFocused();
  const reduced = await page.evaluate(() => window.transitions);
  expect(reduced.started).toBeGreaterThan(0);
  expect(reduced.skipped).toBe(reduced.started);

  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goBack();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeFocused();
  const moving = await page.evaluate(() => window.transitions);
  expect([moving.started, moving.skipped]).toEqual([reduced.started + 1, reduced.skipped]);
});
