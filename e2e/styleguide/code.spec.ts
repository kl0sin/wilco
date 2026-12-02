import { expect, test, type Locator, type Page } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';

// The issue's Code section in the styleguide (code-and-releases plan, delivery 2, task 7): what jsdom cannot measure. The head is one line of round 2's 56 px; the fold opens at once and only fades (nothing animates height); the empty state is one line; nothing scrolls sideways at 390. Light and dark.
const sample = (page: Page, name: 'folded' | 'open' | 'draft' | 'empty') =>
  page.locator(`app-code-parts app-code-section.${name}`);
const style = (locator: Locator, property: string) =>
  locator.evaluate((node, name) => getComputedStyle(node).getPropertyValue(name), property);

for (const width of [1280, 390] as const)
  for (const colorScheme of ['light', 'dark'] as const)
    test(`the Code section draws as round 2 does, ${colorScheme} at ${width} px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme });
      await page.goto('/styleguide');
      const folded = sample(page, 'folded');
      await folded.scrollIntoViewIfNeeded();
      const head = folded.locator('.head');
      const toggle = folded.getByRole('button', { name: 'Code', exact: true });
      await expect(toggle).toHaveAttribute('aria-expanded', 'false');
      await expect(folded.locator('.counts')).toHaveText('Pull requests 2 · Commits 7');
      if (width === 1280) expect((await head.boundingBox())?.height).toBe(56);
      // The whole head is the toggle's target: a click on the counts opens it.
      const counts = await folded.locator('.counts').boundingBox();
      await page.mouse.click(counts!.x + counts!.width / 2, counts!.y + counts!.height / 2);
      await expect(toggle).toHaveAttribute('aria-expanded', 'true');
      const body = folded.locator('.body');
      await expect(body).toBeVisible();
      expect(await style(body, 'animation-name')).toBe('wl-fade-in');
      // No transition on the body at all (the computed property is "all" by default, with no duration).
      expect(await style(body, 'transition-duration')).toBe('0s');
      // Show all commits opens every fold; its rows only fade in too.
      await folded.getByRole('button', { name: 'Show all commits' }).click();
      await expect(folded.getByRole('button', { name: 'Fold all commits' })).toBeVisible();
      for (const rows of await folded.locator('ul.rows').all()) await expect(rows).toBeVisible();
      expect(await style(folded.locator('ul.rows').first(), 'animation-name')).toBe('wl-fade-in');
      // The empty state: one line, no toggle.
      const empty = sample(page, 'empty');
      await expect(empty.locator('.head')).toHaveText(/Code\s+No code yet\.\s+Copy branch name/);
      await expect(empty.locator('button.toggle')).toHaveCount(0);
      if (width === 1280) expect((await empty.locator('.head').boundingBox())?.height).toBe(56);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      );
      // Axe on the page with the folds open, in both themes (once per width).
      if (colorScheme === 'light')
        await checkAccessibility(page, `the Code section at ${width} px`);
    });
