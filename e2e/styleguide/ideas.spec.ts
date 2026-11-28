import { expect, test, type Locator, type Page } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';

// The Ideas board's parts in the styleguide (ideas plan, delivery 2): the health and the scale ticks first, measured against the approved prototype's "1. Two zones" row (.superpowers/prototypes/ideas, row=1) and the design's weights.
const parts = (page: Page) => page.locator('app-ideas-parts');
const healths = (page: Page) => parts(page).locator('.health-samples app-health');
const scales = (page: Page) => parts(page).locator('.scale-samples li:not(.other) app-scale-ticks');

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

/** A colour token as the browser computes it, read through a probe so it compares with a computed colour. */
const token = (page: Page, name: string) =>
  page.evaluate((name) => {
    const probe = document.createElement('span');
    probe.style.color = `var(${name})`;
    document.body.append(probe);
    const colour = getComputedStyle(probe).color;
    probe.remove();
    return colour;
  }, name);

for (const width of [1440, 390]) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test.describe(`at ${width} px, ${colorScheme}`, () => {
      test.beforeEach(async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ colorScheme });
        await page.goto('/styleguide');
        await expect(
          page.getByRole('heading', { level: 2, name: 'Ideas: health and scale' }),
        ).toBeVisible();
      });

      test('the health: each word in its colour and weight, 14/20 in the row’s size, the dial 14 px and 7 px from the word, 4.5:1 or more on the card', async ({
        page,
      }) => {
        const surface = await parts(page)
          .locator('.health-samples')
          .evaluate((node) => getComputedStyle(node).backgroundColor);
        const expected = [
          ['On track', '--text2', '500'],
          ['At risk', '--chip-warn', '600'],
          ['Off track', '--danger-text', '600'],
          ['No update yet', '--text3', '450'],
          ['Shipped', '--text2', '500'],
          ['Not doing', '--text3', '500'],
        ] as const;
        for (const [at, [word, colour, weight]] of expected.entries()) {
          const health = healths(page).nth(at);
          await expect(health).toHaveText(word);
          const drawn = await health.evaluate((node) => {
            const style = getComputedStyle(node);
            return [style.color, style.fontWeight, style.fontSize, style.lineHeight];
          });
          expect(drawn, word).toEqual([await token(page, colour), weight, '14px', '20px']);
          expect(contrast(drawn[0] as string, surface), word).toBeGreaterThanOrEqual(4.5);
          const dial = health.locator('svg').first();
          if (word === 'No update yet') {
            await expect(dial).toHaveCount(0);
            continue;
          }
          const glyph = await box(dial);
          const text = await box(health.locator('span').last());
          expect(
            [glyph.width, glyph.height, Math.round(text.x - glyph.x - glyph.width)],
            word,
          ).toEqual([14, 14, 7]);
        }
        // "No update yet" starts where the dials start: one x for the health down a list.
        const lefts = await healths(page).evaluateAll((nodes) =>
          nodes.map((node) => Math.round(node.getBoundingClientRect().left)),
        );
        expect(new Set(lefts).size).toBe(1);
      });

      test('the scale: ticks 3 by 10 px, 3 px apart, filled in --text2 on the strip’s track; the name 12 px, the word 12.5 px; every level as wide, so the ticks and the words line up', async ({
        page,
      }) => {
        const filled = await token(page, '--text2');
        const track = await page.evaluate(() => {
          const probe = document.createElement('span');
          probe.style.backgroundColor = 'var(--strip-track)';
          document.body.append(probe);
          const colour = getComputedStyle(probe).backgroundColor;
          probe.remove();
          return colour;
        });
        const first = scales(page).first();
        const ticks = first.locator('.ticks i');
        await expect(ticks).toHaveCount(5);
        const one = await box(ticks.nth(0));
        const two = await box(ticks.nth(1));
        expect([one.width, one.height, Math.round(two.x - one.x - one.width)]).toEqual([3, 10, 3]);
        // "very low": the first tick filled, the rest the track.
        expect(
          await ticks.evaluateAll((nodes) =>
            nodes.map((node) => getComputedStyle(node).backgroundColor),
          ),
        ).toEqual([filled, track, track, track, track]);
        expect(
          await first.evaluate((node) => [
            getComputedStyle(node.querySelector('.label') as Element).fontSize,
            getComputedStyle(node.querySelector('.word.shown') as Element).fontSize,
          ]),
        ).toEqual(['12px', '12.5px']);
        const measures = await scales(page).evaluateAll((nodes) =>
          nodes.map((node) => [
            Math.round(node.getBoundingClientRect().width * 100) / 100,
            Math.round(node.querySelector('.ticks')?.getBoundingClientRect().left ?? -1),
            Math.round(node.querySelector('.words')?.getBoundingClientRect().left ?? -1),
          ]),
        );
        // Five levels, none, and Effort: one width, one x for the ticks and one for the words.
        expect(measures).toHaveLength(7);
        for (const column of [0, 1, 2])
          expect(new Set(measures.map((each) => each[column])).size, `column ${column}`).toBe(1);
      });

      test('nothing of the parts is wider than the page, and axe finds nothing', async ({
        page,
      }) => {
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          ),
        ).toBe(0);
        if (width === 1440 && colorScheme === 'light')
          await checkAccessibility(page, 'the styleguide with the Ideas parts');
      });
    });
  }
}

// The row, "Two zones" (task 2.3), in the list's own markup: measured against the prototype's take 1 at 1440 (row 125 px, the 64 px gutter, the 420 px zone), between 640 and 900 (32 and 340, the design's step) and at 390 (the zone under the idea). At 1000 the design keeps 420: its narrower step starts below 900.
const rows = (page: Page) => page.locator('app-ideas-row-parts app-idea-row');
for (const [width, zone, gutter] of [
  [1440, 420, 64],
  [1000, 420, 64],
  [800, 340, 32],
  [390, null, null],
] as const) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test.describe(`the row at ${width} px, ${colorScheme}`, () => {
      test.beforeEach(async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ colorScheme });
        await page.goto('/styleguide');
        await expect(page.getByRole('heading', { level: 2, name: 'Ideas: the row' })).toBeVisible();
        await expect(rows(page)).toHaveCount(8);
      });

      test('the health at one x down the eight rows, the share at one x, the ticks at one x, the zone’s width and its gutter', async ({
        page,
      }) => {
        const measured = await rows(page).evaluateAll((nodes) =>
          nodes.map((row) => {
            const left = (selector: string) =>
              Math.round(row.querySelector(selector)?.getBoundingClientRect().left ?? -1);
            const idea = row.querySelector('.idea')!.getBoundingClientRect();
            const state = row.querySelector('.state')!.getBoundingClientRect();
            return {
              health: left('app-health'),
              share: left('.share'),
              ticks: left('.scale .ticks'),
              zone: Math.round(state.width),
              gutter: Math.round(state.left - idea.right),
              under: state.top >= idea.bottom,
            };
          }),
        );
        expect(new Set(measured.map((each) => each.health)).size).toBe(1);
        expect(new Set(measured.map((each) => each.share).filter((x) => x >= 0)).size).toBe(1);
        expect(new Set(measured.map((each) => each.ticks).filter((x) => x >= 0)).size).toBe(1);
        if (zone === null) {
          expect(measured.every((each) => each.under)).toBe(true);
        } else {
          expect(new Set(measured.map((each) => each.zone))).toEqual(new Set([zone]));
          expect(new Set(measured.map((each) => each.gutter))).toEqual(new Set([gutter]));
        }
      });

      test('putting an idea in moves no row: the preview, “Just put in” and the next preview take turns in one room under the field', async ({
        page,
      }) => {
        const field = page.locator('app-ideas-row-parts app-idea-adder input');
        const first = rows(page).first();
        await field.fill(
          'Weekly delivery summary for each customer. Every Monday each customer gets last week’s deliveries.',
        );
        await expect(page.locator('app-ideas-row-parts .preview')).toBeVisible();
        const typed = await box(first);
        await field.press('Enter');
        await expect(page.locator('app-ideas-row-parts .just')).toBeVisible();
        const said = await box(first);
        await field.fill('Returns at the door. Drivers ask for it.');
        await expect(page.locator('app-ideas-row-parts .preview')).toBeVisible();
        const again = await box(first);
        expect([said.y, again.y]).toEqual([typed.y, typed.y]);
        await expect(field).toBeFocused();
      });

      test('title, pitch and sentence cut at two lines, the signature never cut, and nothing wider than the page', async ({
        page,
      }) => {
        const cut = await rows(page).evaluateAll((nodes) =>
          nodes.map((row) => {
            const lines = (selector: string) => {
              const node = row.querySelector(selector);
              if (!node) return 0;
              const style = getComputedStyle(node);
              return Math.round(node.getBoundingClientRect().height / parseFloat(style.lineHeight));
            };
            const signature = row.querySelector('.signature') as HTMLElement | null;
            return {
              title: lines('.title'),
              pitch: lines('.pitch'),
              say: lines('.say'),
              signature: signature ? signature.scrollWidth <= signature.clientWidth + 1 : true,
            };
          }),
        );
        for (const each of cut) {
          expect(each.title).toBeLessThanOrEqual(2);
          expect(each.pitch).toBeLessThanOrEqual(2);
          expect(each.say).toBeLessThanOrEqual(2);
          expect(each.signature).toBe(true);
        }
        // The 255-character title is cut, not grown.
        expect(cut.at(-1)?.title).toBe(2);
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          ),
        ).toBe(0);
      });

      test('no row is coloured, edged or filled: no side border, no coloured shadow, no gradient, no background but the card’s', async ({
        page,
      }) => {
        const looks = await rows(page).evaluateAll((nodes) =>
          nodes.flatMap((row) =>
            [row, row.querySelector('.idea'), row.querySelector('.state')].map((node) => {
              const style = getComputedStyle(node!);
              return [
                style.borderLeftWidth,
                style.boxShadow,
                style.backgroundImage,
                style.backgroundColor,
              ].join(' ');
            }),
          ),
        );
        expect(new Set(looks)).toEqual(new Set(['0px none none rgba(0, 0, 0, 0)']));
        if (width === 1440) expect(Math.round((await box(rows(page).first())).height)).toBe(125);
      });
    });
  }
}
