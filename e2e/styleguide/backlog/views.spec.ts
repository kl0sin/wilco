import { expect, test, type Locator, type Page } from '@playwright/test';
import { checkAccessibility } from '../../accessibility.js';

// Saved views in the styleguide (design 2026-11-30-wilco-views): the head's crumb in the title row, a long name wrapping whole at 390, each state of the Showing line's view part, the bare name field, the options panel, an empty lane and the since-line's outside sentence, in both themes, with no count and no sideways scroll.
const parts = (page: Page) => page.locator('app-views-parts');
const head0 = (page: Page) => parts(page).locator('.head').first();

const box = async (locator: Locator) => {
  const found = await locator.boundingBox();
  if (!found) throw new Error('not drawn');
  return found;
};

for (const width of [1440, 390]) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test.describe(`at ${width} px, ${colorScheme}`, () => {
      test.beforeEach(async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ colorScheme });
        await page.goto('/styleguide/backlog');
        await expect(page.getByRole('heading', { level: 2, name: 'Saved views' })).toBeVisible();
      });

      test('the crumb sits in the title row before the name; a long name wraps whole under it at 390', async ({
        page,
      }) => {
        // Measured once the display face has loaded: the title's line box depends on it.
        await page.evaluate(() => document.fonts.ready);
        await head0(page).scrollIntoViewIfNeeded();
        const head = parts(page).locator('.head').first();
        // The crumb's words, not its link's 24 px hit area.
        const crumb = await box(head.locator('app-view-crumb .sep'));
        const title = await box(head.locator('h2.wl-page-title'));
        expect(crumb.x).toBeLessThan(title.x);
        expect(crumb.y + crumb.height).toBeLessThanOrEqual(title.y + title.height);
        expect(crumb.y).toBeGreaterThanOrEqual(title.y);
        await expect(head.locator('.crumb')).toBeHidden();
        const long = parts(page).locator('.head.long');
        const longTitle = await box(long.locator('h2.wl-page-title'));
        const longCrumb = await box(long.locator('app-view-crumb .sep'));
        if (width < 640) expect(longTitle.y).toBeGreaterThan(longCrumb.y);
        const words = await long
          .locator('h2.wl-page-title')
          .evaluate((h1) => h1.scrollWidth <= h1.clientWidth);
        expect(words).toBe(true);
      });

      test('each state of the view part says itself in words, with no digit', async ({ page }) => {
        const line = (name: string) => parts(page).locator(`.line.${name} app-view-line`);
        await expect(line('save')).toHaveText(/^\s*Save as a view\s*V\s*$/);
        await expect(line('copy')).toHaveText('Copy the address');
        await expect(line('changed')).toHaveText(
          /^\s*Customer bugs changed, for you until it is saved\.\s*Save for everyone\s*Save as a new view\s*Reset\s*$/,
        );
        await expect(line('changed-reader')).toHaveText(
          /^\s*Customer bugs changed, for you only\.\s*Reset\s*$/,
        );
        await expect(line('gone')).toHaveText('Drop what no longer exists');
        await expect(line('removed')).toHaveText(
          /^\s*This view was removed\.\s*Save as a view\s*V\s*$/,
        );
        const said = await parts(page).locator('.lines, .view-menu').allInnerTexts();
        // The menu's date of the last change is the one number the design writes.
        expect(
          said
            .join(' ')
            .replace(/Alt [↑↓]/g, '')
            .replace(/Fri 27 Nov/, ''),
        ).not.toMatch(/\d/);
      });

      test('the name field shows focus by its caret alone: no ring, box or outline; Escape gives focus back', async ({
        page,
      }) => {
        const save = parts(page)
          .locator('.line.save')
          .getByRole('button', { name: 'Save as a view' });
        await save.click();
        const field = parts(page).getByRole('textbox', { name: 'A name for this view' });
        await expect(field).toBeFocused();
        const look = await field.evaluate((input) => {
          const style = getComputedStyle(input);
          return {
            outline: style.outlineStyle,
            shadow: style.boxShadow,
            border: style.borderTopWidth,
            background: style.backgroundColor,
          };
        });
        expect(look).toEqual({
          outline: 'none',
          shadow: 'none',
          border: '0px',
          background: 'rgba(0, 0, 0, 0)',
        });
        const fieldBox = await box(field);
        const line = await box(parts(page).locator('.line.save'));
        if (width < 640) expect(fieldBox.width).toBeGreaterThan(line.width * 0.8);
        await page.keyboard.press('Escape');
        await expect(save).toBeFocused();
      });

      test('the Backlog’s line and the Ideas list’s line carry the view part; a retired option a view keeps reads "(not found)"', async ({
        page,
      }) => {
        await expect(parts(page).locator('.backlog-line app-view-line')).toHaveText(
          /^\s*Bugs not planned changed, for you until it is saved\.\s*Save for everyone\s*Save as a new view\s*Reset\s*$/,
        );
        const ideas = parts(page).locator('.ideas-line');
        await expect(ideas.locator('app-view-line')).toHaveText(
          /^\s*Sales changed, for you only\.\s*Reset\s*$/,
        );
        // The view's part stands before the person's own display: beside it on one line at 1440, above it once the line wraps at 390.
        const viewPart = await box(ideas.locator('app-view-line'));
        const yours = await box(ideas.locator('.yours'));
        if (width === 1440) {
          expect(viewPart.x).toBeLessThan(yours.x);
          expect(Math.abs(viewPart.y - yours.y)).toBeLessThan(4);
        } else expect(viewPart.y + viewPart.height).toBeLessThanOrEqual(yours.y + 1);
        await expect(
          parts(page).locator('.ideas-gone app-filter-pill').filter({ hasText: 'Area' }),
        ).toContainText('Billing (not found)');
        await expect(parts(page).locator('.view-menu.org .whose')).toHaveText(
          'The organisation’s Ideas’ view, for everyone who reads it. Made by Olek B.',
        );
      });

      test('the options panel, an empty lane in a view and the since-line’s outside sentence', async ({
        page,
      }) => {
        await expect(parts(page).locator('.view-menu:not(.org) .whose')).toHaveText(
          'Dispatch’s view, for everyone who reads it. Made by Maja W. Changed by Jan S., Fri 27 Nov.',
        );
        await expect(parts(page).locator('app-board-column .none')).toHaveText(
          'Nothing in In progress in this view.',
        );
        await expect(parts(page).locator('app-board-since .outside')).toHaveText(
          'Some changes are outside this view: the whole board.',
        );
        const sideways = await page.evaluate(
          () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
        );
        expect(sideways).toBe(false);
        if (width === 1440) await checkAccessibility(page, `saved views samples, ${colorScheme}`);
      });
    });
  }
}

// A sentence built around a key cap goes whole on a touch screen, where the atom draws no cap (flow fix review I2): a tablet keeps the room, so only the hover rule takes it.
test.describe('touch at 1024', () => {
  test.use({ hasTouch: true });
  test('the name field’s "↵ saves it for everyone" hint is not drawn', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 900 });
    await page.goto('/styleguide/backlog');
    await parts(page).locator('.line.save').getByRole('button', { name: 'Save as a view' }).click();
    await expect(parts(page).getByRole('textbox', { name: 'A name for this view' })).toBeFocused();
    expect(await page.evaluate(() => matchMedia('(hover: none)').matches)).toBe(true);
    await expect(parts(page).locator('.line.save .hint')).toBeHidden();
  });
});
