import { expect, test } from '@playwright/test';

// Live updates in the styleguide (live updates design, "Styleguide"): the who-tag of option B for a person, an assistant, and in a narrow row a short and a long name with an assistant, kept inside its box, and the note under a title and a description being written, in light and dark, at 1280 and 390.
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
      await expect(tags).toHaveText([
        'Piotr',
        'Jan S. · Claude Code',
        /^\s*Maja W\./,
        /^\s*Magdalena/,
      ]);
      for (const tag of await tags.all()) {
        await expect(tag).toBeVisible();
        await expect(tag).toHaveAttribute('aria-hidden', 'true');
      }
      // Where there is room the tag names both; in a narrow row it keeps the person's name whole and drops the assistant, which Activity names (owner's call, 2026-12-11). A name too long for the row alone is cut last, inside it.
      const shown = await parts.locator('.live-tags li').evaluateAll((rows) =>
        rows.map((row) => {
          const tag = row.querySelector('app-who-tag') as HTMLElement;
          const name = tag.querySelector('.name') as HTMLElement;
          const client = tag.querySelector('.client') as HTMLElement | null;
          return {
            inside: tag.getBoundingClientRect().right <= row.getBoundingClientRect().right + 0.5,
            nameWhole: name.scrollWidth <= name.clientWidth,
            client: client ? client.getBoundingClientRect().width > 0 : null,
          };
        }),
      );
      expect(shown).toEqual([
        { inside: true, nameWhole: true, client: null },
        { inside: true, nameWhole: true, client: true },
        { inside: true, nameWhole: true, client: false },
        { inside: true, nameWhole: false, client: false },
      ]);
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
