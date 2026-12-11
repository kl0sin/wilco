import { expect, test } from '@playwright/test';

// A board card someone else changed just now (live updates, option B): the who-tag on its top edge, a person's and an assistant's with a long name, kept inside the card at 1280 and 390.
for (const width of [1280, 390]) {
  test(`the who-tag sits on the card's top edge, inside it, at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/styleguide/board');
    await expect(page.getByRole('heading', { level: 2, name: 'Board' })).toBeVisible({
      timeout: 15_000,
    });
    const cards = page.locator('app-board-parts ul.live > li app-board-card');
    await expect(cards.locator('app-who-tag')).toHaveText([
      'Piotr',
      /^\s*Magdalena Wiśniewska-Kowalczyk · Claude Code\s*$/,
    ]);
    for (const card of await cards.all()) {
      const place = await card.evaluate((host) => {
        const box = host.getBoundingClientRect();
        const tag = (host.querySelector('app-who-tag') as HTMLElement).getBoundingClientRect();
        return {
          onEdge: Math.round(tag.top - box.top),
          inside: tag.left >= box.left && tag.right <= box.right,
        };
      });
      expect(place).toEqual({ onEdge: -8, inside: true });
    }
    // The foot line names the assistant too.
    await expect(cards.nth(1).locator('.foot .last')).toContainText(
      'Magdalena Wiśniewska-Kowalczyk · Claude Code',
    );
  });
}
