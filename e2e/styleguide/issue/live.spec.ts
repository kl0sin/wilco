import { expect, test } from '@playwright/test';

// Live updates in the styleguide (live updates design, "Styleguide"): the who-tag of option B for a person, an assistant and a long name in a narrow row, kept inside its box, and the note under a title and a description being written, in light and dark, at 1280 and 390.
for (const width of [1280, 390]) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`the who-tags and the edit notes at ${width} px, ${colorScheme}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme });
      await page.goto('/styleguide/issue');
      const parts = page.locator('app-issue-parts');
      await expect(page.getByRole('heading', { level: 2, name: 'Issue parts' })).toBeVisible({
        timeout: 15_000,
      });
      const tags = parts.locator('.live-tags app-who-tag');
      await expect(tags).toHaveText(['Piotr', 'Jan S. · Claude Code', /^\s*Magdalena/]);
      for (const tag of await tags.all()) {
        await expect(tag).toBeVisible();
        await expect(tag).toHaveAttribute('aria-hidden', 'true');
      }
      // The long name is cut inside its 160 px row, never past it.
      const fits = await parts.locator('.narrow-tag').evaluate((row) => {
        const tag = row.querySelector('app-who-tag') as HTMLElement;
        const name = tag.querySelector('.name') as HTMLElement;
        const client = tag.querySelector('.client') as HTMLElement;
        return {
          inside: tag.getBoundingClientRect().right <= row.getBoundingClientRect().right + 0.5,
          cut: name.scrollWidth > name.clientWidth,
          // The name is cut first: the assistant stays named whole (review 2026-12-11).
          client:
            client.scrollWidth <= client.clientWidth && client.textContent === ' · Claude Code',
        };
      });
      expect(fits).toEqual({ inside: true, cut: true, client: true });
      await expect(parts.locator('.live-notes app-issue-title .note[role="status"]')).toHaveText(
        'Piotr changed the title while you were writing. Enter puts yours in its place; Escape shows theirs.',
      );
      await expect(
        parts.locator('.live-notes app-description-card .note[role="status"]'),
      ).toHaveText(
        'Maja W. changed the description over MCP · Claude Code while you were writing. Save puts yours in its place; Cancel shows theirs.',
      );
      // Nothing scrolls sideways.
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      );
    });
  }
}
