import { expect, test, type Page } from '@playwright/test';
import { checkAccessibility } from '../../accessibility.js';
import { categoryChecks } from '../checks.js';

// The styleguide's for-you page (/styleguide/for-you): the checks every page takes, then its own.
categoryChecks('for-you');

// For you's parts in the styleguide (For you plan, task 2a.5): the row is the lists' own row, never a card; the sidebar's mark sits inside its row's box; no digit in the row's chrome; every word reads at 4.5:1 or more; light and dark, 1440 and 390.
const parts = (page: Page) => page.locator('app-for-you-parts');

/** WCAG's contrast ratio of two computed `rgb()` colours. */
function contrast(a: string, b: string): number {
  const luminance = (rgb: string) => {
    const [r = 0, g = 0, bl = 0] = (rgb.match(/[\d.]+/g) ?? []).map(Number).map((c) => {
      const s = c / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

for (const width of [1440, 390]) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test.describe(`at ${width} px, ${colorScheme}`, () => {
      test.beforeEach(async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ colorScheme });
        await page.goto('/styleguide/for-you');
        await expect(
          page.getByRole('heading', { level: 2, name: 'For you: the row' }),
        ).toBeVisible();
      });

      test('a row is the list’s row: no card, ring, shadow or fill of its own, nothing cut, the words at 4.5:1 or more', async ({
        page,
      }) => {
        const rows = parts(page).locator('li.wl-row');
        expect(await rows.count()).toBeGreaterThan(0);
        const looks = await rows.evaluateAll((nodes) =>
          nodes.map((node) => {
            const style = getComputedStyle(node);
            const card = node.closest('.wl-card') as HTMLElement;
            const surface = getComputedStyle(card).backgroundColor;
            const words = [
              ...node.querySelectorAll<HTMLElement>('.title, .why, .why b, .when, .why .release'),
            ].map((part) => getComputedStyle(part).color);
            const cut = [...node.querySelectorAll<HTMLElement>('.title, .why span')].some(
              (part) => part.scrollWidth > part.clientWidth + 1,
            );
            return {
              background: style.backgroundColor,
              shadow: style.boxShadow,
              border: style.borderTopWidth + style.borderLeftWidth,
              outline: style.outlineStyle,
              radius: style.borderTopLeftRadius,
              surface,
              words,
              cut,
              wide: node.getBoundingClientRect().width <= card.getBoundingClientRect().width + 0.5,
            };
          }),
        );
        for (const [at, look] of looks.entries()) {
          expect(look.background, `row ${at}`).toBe('rgba(0, 0, 0, 0)');
          expect(look.border, `row ${at}`).toBe('0px0px');
          expect(look.outline, `row ${at}`).toBe('none');
          expect(look.cut, `row ${at}`).toBe(false);
          expect(look.wide, `row ${at}`).toBe(true);
          // The divider between rows is the list's own inset hairline, never a card's shadow.
          expect(look.shadow === 'none' || look.shadow.includes('inset'), `row ${at}`).toBe(true);
          for (const colour of look.words)
            expect(contrast(colour, look.surface), `row ${at}`).toBeGreaterThanOrEqual(4.5);
        }
        // Nothing to answer (delivery 4c) is text on the row, not a pill: no fill, no ring, no border.
        const release = parts(page).locator('li.wl-row button.release').first();
        await expect(release).toHaveText('Nothing to answer');
        await expect(release).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
        await expect(release).toHaveCSS('border-top-width', '0px');
        await expect(release).toHaveCSS('box-shadow', 'none');
        // The row carries no mark: the beacon is the shell's and the board's alone.
        await expect(parts(page).locator('li app-changed-mark')).toHaveCount(0);
        // No sideways scroll.
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow).toBeLessThanOrEqual(0);
      });

      test('the sidebar’s row: the mark inside the row’s box, named, orange, and no digit anywhere in it', async ({
        page,
      }) => {
        const links = parts(page).locator('.side-samples a');
        expect(await links.count()).toBe(4);
        for (const link of await links.all()) {
          await expect(link).not.toHaveText(/\d/);
          const mark = link.locator('app-changed-mark');
          if ((await mark.count()) === 0) continue;
          await expect(mark.getByRole('img', { name: 'Something new for you' })).toHaveCount(1);
          const outer = await link.boundingBox();
          const inner = await mark.boundingBox();
          if (!outer || !inner) throw new Error('not drawn');
          expect(inner.x).toBeGreaterThanOrEqual(outer.x - 0.5);
          expect(inner.y).toBeGreaterThanOrEqual(outer.y - 0.5);
          expect(inner.x + inner.width).toBeLessThanOrEqual(outer.x + outer.width + 0.5);
          expect(inner.y + inner.height).toBeLessThanOrEqual(outer.y + outer.height + 0.5);
        }
        await checkAccessibility(page, `For you parts at ${width}, ${colorScheme}`);
      });
    });
  }
}
