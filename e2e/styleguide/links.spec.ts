import { expect, test, type Locator, type Page } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';

// The issue page's "Linked issues" section in the styleguide (links plan task 2.8): its rows against the issue list's, the one grid of keys, the section's gaps, the "Blocked by" label's contrast, square corners mid-card, the wording pills, forced colours and 390 px.
const parts = (page: Page) => page.locator('app-link-parts');
const sample = (page: Page, name: 'few' | 'empty' | 'picking') =>
  parts(page).locator(`app-links-section.${name}`);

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

const box = async (locator: Locator) => {
  const found = await locator.boundingBox();
  if (!found) throw new Error('not drawn');
  return found;
};
const style = (locator: Locator, property: string) =>
  locator.evaluate((node, name) => getComputedStyle(node).getPropertyValue(name), property);

for (const width of [1280, 390]) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test.describe(`at ${width} px, ${colorScheme}`, () => {
      test.beforeEach(async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ colorScheme });
        await page.goto('/styleguide');
        // The styleguide is one long page: on a busy machine it draws this far in more than the default five seconds.
        await expect(
          page.getByRole('heading', { level: 2, name: 'Links between issues' }),
        ).toBeVisible({ timeout: 15_000 });
      });

      test('a link row is the issue list’s row: its height, divider, hover and ring', async ({
        page,
      }) => {
        const compare = parts(page).locator('.compare');
        const list = compare.locator('app-issue-list .wl-row');
        const links = compare.locator('app-links-section li.wl-row');
        // At 390 the issue list's row takes two lines and the link row keeps one (links design "390 px").
        if (width > 640)
          expect((await box(links.nth(0))).height).toBe((await box(list.nth(0))).height);
        expect((await box(links.nth(0))).height).toBeGreaterThanOrEqual(44);
        expect(await style(links.nth(1), 'box-shadow')).toBe(
          await style(list.nth(1), 'box-shadow'),
        );
        // The inset is Activity's (links design "The card"): 20, and 16 under 640, as the issue list's is there.
        const inset =
          (await box(links.nth(0).locator('app-status-glyph'))).x - (await box(links.nth(0))).x;
        expect(inset).toBe(width > 640 ? 20 : 16);
        // Hover: --canvas on both, once the colour's transition has run.
        const canvas = await page.evaluate(() => {
          const probe = document.createElement('div');
          probe.style.background = 'var(--canvas)';
          document.body.append(probe);
          const colour = getComputedStyle(probe).backgroundColor;
          probe.remove();
          return colour;
        });
        await list.nth(1).hover();
        await expect(list.nth(1)).toHaveCSS('background-color', canvas);
        await links.nth(1).hover();
        await expect(links.nth(1)).toHaveCSS('background-color', canvas);
        // The ring: on the row, inside it, as the list's.
        await list.nth(0).locator('a').first().focus();
        await page.keyboard.press('Shift+Tab');
        await page.keyboard.press('Tab');
        const ring = async (row: Locator) =>
          row.evaluate((node) => {
            const s = getComputedStyle(node);
            return [s.outlineStyle, s.outlineWidth, s.outlineColor, s.outlineOffset].join(' ');
          });
        const listRing = await ring(list.nth(0));
        await links.nth(0).locator('a').focus();
        await page.keyboard.press('Shift+Tab');
        await page.keyboard.press('Tab');
        expect(await ring(links.nth(0))).toBe(listRing);
        expect(listRing).toMatch(/^solid 2px/);
      });

      test('keys line up across every group and with the picker’s results', async ({ page }) => {
        const picking = sample(page, 'picking');
        const keys = picking.locator('li.wl-row app-issue-key, [role="option"] app-issue-key');
        await expect(picking.locator('[role="option"]').first()).toBeVisible();
        const lefts = new Set(
          (
            await keys.evaluateAll((nodes) =>
              nodes.map((node) => node.getBoundingClientRect().left),
            )
          ).map(Math.round),
        );
        expect(lefts.size).toBe(1);
        const titles = picking.locator('li.wl-row .title, [role="option"] .title');
        const titleLefts = new Set(
          (
            await titles.evaluateAll((nodes) =>
              nodes.map((node) => node.getBoundingClientRect().left),
            )
          ).map(Math.round),
        );
        expect(titleLefts.size).toBe(1);
      });

      test('the section’s gaps: the card 12 under the heading, the lead 8 under it and the card 16 under the lead', async ({
        page,
      }) => {
        const gaps = (section: Locator) =>
          section.evaluate((node) => {
            const at = (selector: string) => node.querySelector(selector)?.getBoundingClientRect();
            const head = at('.head');
            const lead = at('p.lead');
            const card = at('.wl-card');
            return {
              lead: head && lead ? Math.round(lead.top - head.bottom) : null,
              card: card ? Math.round(card.top - (lead ?? head)!.bottom) : null,
            };
          });
        expect(await gaps(sample(page, 'few'))).toEqual({ lead: null, card: 12 });
        const empty = sample(page, 'empty');
        expect(await gaps(empty)).toEqual({ lead: 8, card: null });
        await empty.getByRole('button', { name: 'Link an issue' }).click();
        await expect(empty.getByRole('combobox', { name: 'Find an issue to link' })).toBeVisible();
        expect(await gaps(empty)).toEqual({ lead: 8, card: 16 });
      });

      test('“Blocked by” keeps its token’s contrast on the card', async ({ page }) => {
        const few = sample(page, 'few');
        const label = few.locator('h3.blocked');
        const ratio = contrast(
          await style(label, 'color'),
          await style(few.locator('.wl-card'), 'background-color'),
        );
        expect(ratio).toBeGreaterThanOrEqual(colorScheme === 'light' ? 7.0 : 9.4);
      });

      test('in a card of three groups the middle group’s first row is square on hover and focus, and only the card’s corners round', async ({
        page,
      }) => {
        const few = sample(page, 'few');
        const middle = few.locator('ul.wl-list').nth(1).locator('li.wl-row').first();
        await middle.hover();
        await expect(middle).toHaveCSS('border-radius', '0px');
        await middle.locator('a').focus();
        await page.keyboard.press('Shift+Tab');
        await page.keyboard.press('Tab');
        await expect(middle).toHaveCSS('border-radius', '0px');
        const radius = await style(few.locator('.wl-card'), 'border-radius');
        expect(radius).not.toBe('0px');
        const lists = few.locator('ul.wl-list');
        const count = await lists.count();
        for (let i = 0; i < count - 1; i++)
          await expect(lists.nth(i)).toHaveCSS('border-radius', '0px');
        await expect(lists.nth(count - 1)).toHaveCSS('border-bottom-left-radius', radius);
        await expect(lists.nth(count - 1)).toHaveCSS('border-top-left-radius', '0px');
      });

      test('the wording pills: no ring round the group, the chosen one in the chosen segment’s fill, wrapping under the legend at 390', async ({
        page,
      }) => {
        const picking = sample(page, 'picking');
        const group = picking.locator('fieldset.wl-choice');
        await expect(group).toHaveCSS('box-shadow', 'none');
        const chosen = group.locator('label:has(input:checked)');
        const toggle = page
          .locator('app-issue-parts app-activity-section')
          .first()
          .locator('.wl-segmented button[aria-pressed="true"]');
        expect(await style(chosen, 'background-color')).toBe(
          await style(toggle, 'background-color'),
        );
        const pills = group.locator('label');
        // Read in one go, so a scroll between two reads cannot move one of them.
        const [first, last] = await pills.evaluateAll((nodes) =>
          [nodes[0], nodes.at(-1)].map((node) =>
            Math.round(node?.getBoundingClientRect().top ?? 0),
          ),
        );
        if (width < 640) expect(last).toBeGreaterThan(first ?? 0);
        else expect(last).toBe(first);
      });

      test('no horizontal scroll, and axe passes with the picker and its refused results open', async ({
        page,
      }) => {
        await expect(
          sample(page, 'picking').locator('[role="option"][aria-disabled="true"]'),
        ).toHaveCount(4);
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          ),
        ).toBeLessThanOrEqual(0);
        await checkAccessibility(page, `the linked issues at ${width} px, ${colorScheme}`);
      });
    });
  }
}

test('forced colours: the chosen wording pill differs from the others', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await page.goto('/styleguide');
  const group = sample(page, 'picking').locator('fieldset.wl-choice');
  const chosen = await style(group.locator('label:has(input:checked)'), 'background-color');
  const other = await style(
    group.locator('label:not(:has(input:checked))').first(),
    'background-color',
  );
  expect(chosen).not.toBe(other);
});

test('the note line says each refusal in turn', async ({ page }) => {
  await page.goto('/styleguide');
  const note = sample(page, 'picking').locator('.note');
  await expect(note).toHaveText('DSP-212 is already linked: blocks.');
  await parts(page).getByRole('button', { name: 'Next refusal in the note line' }).click();
  await expect(note).toHaveText(
    'Not linked: it would close a loop of blockers (DSP-214, DSP-209, DSP-212).',
  );
});
