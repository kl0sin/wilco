import { expect, test, type Locator, type Page } from '@playwright/test';
import { checkAccessibility } from '../../accessibility.js';
import { categoryChecks } from '../checks.js';

// The styleguide's ideas page (/styleguide/ideas): the checks every page takes, then its own.
categoryChecks('ideas');

// The Ideas board's parts in the styleguide (ideas plan, delivery 2): the health and the scale ticks first, measured against the approved prototype's "1. Two zones" row (row=1) and the design's weights.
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
        await page.goto('/styleguide/ideas');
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

// The row, "Two zones" (task 2.3), in the list's own markup: measured against the prototype's take 1 at 1440 (row 125 px, the 64 px gutter, the 420 px zone), between 640 and 900 (32 and 340, the design's step) and at 390 (the zone under the idea). At 1000 the row is narrower than the zone's 420 can leave room beside: the zone takes 42% of the row's width inside its padding, from 340 to 420, and the gutter 6%, from 32 to 64.
const rows = (page: Page) => page.locator('app-ideas-row-parts app-idea-row');
for (const [width, zone, gutter] of [
  [1440, 420, 64],
  [1000, 'share', 'share'],
  [800, 340, 32],
  [390, null, null],
] as const) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test.describe(`the row at ${width} px, ${colorScheme}`, () => {
      test.beforeEach(async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ colorScheme });
        await page.goto('/styleguide/ideas');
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
              inside:
                row.getBoundingClientRect().width -
                2 * parseFloat(getComputedStyle(row).paddingLeft),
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
          const inside = measured[0]!.inside;
          const between = (low: number, share: number, high: number) =>
            Math.round(Math.min(high, Math.max(low, inside * share)));
          expect(new Set(measured.map((each) => each.zone))).toEqual(
            new Set([zone === 'share' ? between(340, 0.42, 420) : zone]),
          );
          expect(new Set(measured.map((each) => each.gutter))).toEqual(
            new Set([gutter === 'share' ? between(32, 0.06, 64) : gutter]),
          );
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

// The status update's composer in the row's state zone (ideas plan, task 3.1), measured against the prototype's open composer on IDEA-3 (`row=1`): 8 px under the line holding Update, the healths' line 28 high, the field 36, the actions 28.
const composer = (page: Page) => page.locator('app-ideas-composer-parts');
const zone = (page: Page, name: string) => composer(page).locator(`li[data-sample="${name}"]`);

for (const width of [1440, 390]) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test.describe(`the composer at ${width} px, ${colorScheme}`, () => {
      test.beforeEach(async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ colorScheme });
        await page.goto('/styleguide/ideas');
        await expect(
          page.getByRole('heading', { level: 2, name: 'Ideas: the composer' }),
        ).toBeVisible();
      });

      test('opening it moves nothing above the line holding Update: the health, the signature and Update stand where they stood at rest', async ({
        page,
      }) => {
        const offsets = async (name: string) =>
          zone(page, name).evaluate((li) => {
            const top = li.getBoundingClientRect().top;
            const at = (selector: string) => {
              const node = li.querySelector(selector);
              if (!node) return null;
              const box = node.getBoundingClientRect();
              return [
                Math.round(box.left - li.getBoundingClientRect().left),
                Math.round(box.top - top),
                Math.round(box.width),
                Math.round(box.height),
              ];
            };
            return {
              health: at('app-health'),
              signature: at('.signature'),
              update: at('button.update'),
            };
          });
        expect(await offsets('open')).toEqual(await offsets('rest'));
        const open = zone(page, 'open');
        const line = await box(open.locator('.signed'));
        const sheet = await box(open.locator('app-update-composer'));
        expect(Math.round(sheet.y - (line.y + line.height))).toBe(8);
        expect(Math.round((await box(open.locator('.healths'))).height)).toBe(28);
        expect(Math.round((await box(open.locator('textarea'))).height)).toBe(36);
        expect(Math.round((await box(open.locator('.acts'))).height)).toBe(28);
      });

      test('the field shows focus with the caret alone: no outline, the same edge as at rest, the caret in the signal colour', async ({
        page,
      }) => {
        const field = zone(page, 'open').locator('textarea');
        const look = () =>
          field.evaluate((node) => {
            const style = getComputedStyle(node);
            return [style.outlineStyle, style.boxShadow];
          });
        await page.mouse.click(1, 1);
        const rest = await look();
        await field.focus();
        expect(await look()).toEqual(rest);
        expect(rest[0]).toBe('none');
        expect(await field.evaluate((node) => getComputedStyle(node).caretColor)).toBe(
          await token(page, '--accent'),
        );
      });

      test('Update and the healths are drawn as the prototype’s: Update 28 high in --text2 at the zone’s right edge, with a 44 px hit area at 390', async ({
        page,
      }) => {
        const update = zone(page, 'rest').locator('button.update');
        const drawn = await box(update);
        const li = await box(zone(page, 'rest'));
        expect(Math.round(drawn.height)).toBe(28);
        expect(Math.round(drawn.x + drawn.width - (li.x + li.width))).toBe(8);
        expect(await update.evaluate((node) => getComputedStyle(node).color)).toBe(
          await token(page, '--text2'),
        );
        if (width === 390) {
          const hit = await update.evaluate((node) => {
            const after = getComputedStyle(node, '::after');
            const box = node.getBoundingClientRect();
            return [box.height - 2 * parseFloat(after.top), box.width - 2 * parseFloat(after.left)];
          });
          expect(hit[0]).toBeGreaterThanOrEqual(44);
          expect(hit[1]).toBeGreaterThanOrEqual(44);
        }
        await expect(zone(page, 'none').locator('input[type="radio"]:checked')).toHaveCount(0);
        await expect(zone(page, 'open').locator('[role="radiogroup"]')).toHaveAttribute(
          'aria-label',
          'Health',
        );
        await expect(zone(page, 'busy').locator('button.post')).toHaveAttribute(
          'aria-busy',
          'true',
        );
        await expect(zone(page, 'refused').locator('.why')).toHaveText(
          'The update was not posted. Try again.',
        );
        // Written in: another health picked and a sentence typed, the field grown to hold it, nothing above the line holding Update moved.
        const typed = zone(page, 'typed');
        await expect(typed.getByRole('radio', { name: 'At risk' })).toBeChecked();
        await expect(typed.locator('textarea')).toHaveValue(
          'Car park test slipped a week: the depot gate needs a new reader.',
        );
        const field = await typed
          .locator('textarea')
          .evaluate((node) => [
            node.scrollHeight <= node.clientHeight,
            node.getBoundingClientRect().height,
          ]);
        expect(field[0]).toBe(true);
        expect(field[1]).toBeGreaterThanOrEqual(36);
        expect(
          await typed.locator('.signed').evaluate((node) => node.getBoundingClientRect().height),
        ).toBe(
          await zone(page, 'rest')
            .locator('.signed')
            .evaluate((node) => node.getBoundingClientRect().height),
        );
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          ),
        ).toBe(0);
        await checkAccessibility(page, 'the styleguide with the composer open');
      });
    });
    test.describe(`the filters at ${width} px, ${colorScheme}`, () => {
      const filters = (page: Page) => page.locator('app-ideas-filter-parts');
      test.beforeEach(async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ colorScheme });
        await page.goto('/styleguide/ideas');
        await expect(page.getByRole('heading', { level: 2, name: 'Ideas: filters' })).toBeVisible();
      });

      test('the Showing line is the app’s result summary on the board’s .summary rules, in words, never a number', async ({
        page,
      }) => {
        const look = (locator: Locator) =>
          locator.evaluate((node) => {
            const style = getComputedStyle(node);
            return [style.fontSize, style.lineHeight, style.color];
          });
        // The app's result summary is a people and filter control, drawn on the controls' page: read there, then back.
        await page.goto('/styleguide/controls');
        const app = await look(page.locator('app-people-controls app-result-summary').first());
        await page.goto('/styleguide/ideas');
        const lines = filters(page).locator('app-ideas-showing');
        expect(await look(lines.first().locator('app-result-summary'))).toEqual(app);
        const line = await box(lines.first().locator('p.summary'));
        expect(line.height).toBe(24);
        expect(
          await lines
            .locator('app-result-summary')
            .evaluateAll((all) => all.map((node) => node.textContent?.trim())),
        ).toEqual([
          'Showing all ideas.',
          'Showing ideas in Billing.',
          'Showing ideas placed in Now.',
          'Showing ideas that are at risk.',
          'Showing the ideas Tom R. owns.',
          'Showing ideas for Pharma.',
          'Showing ideas by your filters.',
        ]);
        await expect(lines.last().getByRole('button', { name: 'Clear filters' })).toBeVisible();
        // The filled line is as tall as the empty one: Clear filters does not grow it.
        expect((await box(lines.last().locator('p.summary'))).height).toBe(24);
      });

      test('the bar is the app’s pills and menus at the board’s sizes; on one line at 1440 with More, wrapping inside the page at 390', async ({
        page,
      }) => {
        const rest = filters(page).locator('[data-sample="rest"] app-ideas-filter-bar');
        const pillLook = (locator: Locator) =>
          locator.evaluate((node) => {
            const style = getComputedStyle(node);
            return [
              Math.round(node.getBoundingClientRect().height),
              style.fontSize,
              style.borderRadius,
            ];
          });
        // The board's pill is drawn on the board's page: read there, then back.
        await page.goto('/styleguide/board');
        const boardPill = await pillLook(
          page.locator('app-board-parts app-filter-pill .pill').first(),
        );
        await page.goto('/styleguide/ideas');
        expect(await pillLook(rest.locator('app-filter-pill .pill').first())).toEqual(boardPill);
        const middles = await rest.locator('app-search-field, app-filter-pill').evaluateAll((all) =>
          all.map((node) => {
            const box = node.getBoundingClientRect();
            return Math.round(box.top + box.height / 2);
          }),
        );
        if (width === 1440) expect(new Set(middles).size).toBe(1);
        else expect(Math.max(...middles)).toBeGreaterThan(Math.min(...middles));
        await expect(rest.locator('app-filter-pill').last()).toHaveText(/More/);
        const two = filters(page).locator('[data-sample="two"]');
        await expect(two.getByRole('button', { name: 'Health: At risk' })).toBeVisible();
        await expect(two.getByRole('button', { name: 'Area: Billing' })).toBeVisible();
        await rest.getByRole('button', { name: 'More', exact: true }).click();
        await expect(page.getByRole('menuitemradio', { name: 'Stage' })).toBeVisible();
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          ),
        ).toBe(0);
        await checkAccessibility(page, 'the styleguide with the Ideas filters and More open');
      });
    });

    test.describe(`the view at ${width} px, ${colorScheme}`, () => {
      const view = (page: Page) => page.locator('app-ideas-view-parts');
      test.beforeEach(async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ colorScheme });
        await page.goto('/styleguide/ideas');
        await expect(page.getByRole('heading', { level: 2, name: 'Ideas: view' })).toBeVisible();
      });

      test('Group, Sort and Columns are quiet text buttons on the filter bar’s line, at its pills’ height; one View menu at 390', async ({
        page,
      }) => {
        const line = view(page).locator('[data-sample="controls"]');
        const group = line.getByRole('button', { name: /^Group/ });
        const pill = line.locator('app-filter-pill .pill').first();
        if (width === 1440) {
          await expect(group).toHaveText('Group: Horizon');
          await expect(line.getByRole('button', { name: /^Sort/ })).toHaveText('Sort: Our order');
          const [a, b] = [await box(group), await box(pill)];
          expect(Math.round(a.y + a.height / 2)).toBe(Math.round(b.y + b.height / 2));
          expect(Math.round(a.height)).toBe(Math.round(b.height));
          const rest = await group.evaluate((node) => {
            const style = getComputedStyle(node);
            return [style.boxShadow, style.backgroundColor];
          });
          expect(rest).toEqual(['none', 'rgba(0, 0, 0, 0)']);
          expect(
            await group.locator('b').evaluate((node) => getComputedStyle(node).fontWeight),
          ).toBe('650');
          await expect(line.getByRole('button', { name: 'View' })).toBeHidden();
          // With filters in use the three keep their values from 640 px (review 5): when the pills leave no room they take their own line under the pills, right-aligned, never the View menu.
          const filtered = view(page).locator('[data-sample="controls-filtered"]');
          const crowded = filtered.getByRole('button', { name: /^Group/ });
          await expect(crowded).toHaveText('Group: Horizon');
          await expect(filtered.getByRole('button', { name: 'View' })).toBeHidden();
          const [c, p, l] = [
            await box(filtered.getByRole('button', { name: 'Columns', exact: true })),
            await box(filtered.locator('app-filter-pill .pill').last()),
            await box(filtered),
          ];
          expect(c.y).toBeGreaterThanOrEqual(p.y + p.height);
          expect(Math.round(c.x + c.width)).toBe(Math.round(l.x + l.width));
          await group.click();
          await expect(page.getByRole('menuitemradio', { name: 'Area' })).toBeVisible();
          await checkAccessibility(page, 'the styleguide with the Group menu open');
          await page.keyboard.press('Escape');
        } else {
          await expect(group).toBeHidden();
          await line.getByRole('button', { name: 'View' }).click();
          await expect(
            page
              .getByRole('group', { name: 'Group by' })
              .getByRole('menuitemradio', { name: 'Horizon' }),
          ).toBeVisible();
          await expect(page.getByRole('menuitem', { name: 'Columns…' })).toBeVisible();
        }
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          ),
        ).toBe(0);
        await checkAccessibility(page, 'the styleguide with the view’s controls');
      });

      test('the view’s line stands on the Showing line, its words quiet and underlined only on hover or focus', async ({
        page,
      }) => {
        const sample = view(page).locator('[data-sample="view-line"]');
        const summary = await box(sample.locator('app-result-summary'));
        const yours = await box(sample.getByText('Your view.'));
        if (width === 1440) {
          // At 1440 on the Showing line's own line; at 390 it wraps under the sentence, inside the page.
          expect(Math.round(yours.y + yours.height / 2)).toBe(
            Math.round(summary.y + summary.height / 2),
          );
          expect((await box(sample.locator('p.summary'))).height).toBe(24);
        } else expect(yours.x + yours.width).toBeLessThanOrEqual(width);
        const reset = sample.getByRole('button', { name: 'Reset to the board’s' });
        expect(await reset.evaluate((node) => getComputedStyle(node).textDecorationLine)).toBe(
          'none',
        );
        await reset.hover();
        expect(await reset.evaluate((node) => getComputedStyle(node).textDecorationLine)).toBe(
          'underline',
        );
      });

      test('the Columns panel: the reorder list’s rows at the prototype’s 34 px, every checkbox at one x, the shared field said, Add a field opening its form', async ({
        page,
      }) => {
        const panel = view(page).locator('[data-sample="columns"] app-columns-panel');
        const rows = panel.locator('app-reorder-list li');
        expect(await rows.count()).toBe(7);
        // Every row 34 px; at 390 the grouping column says "Shown as the groups" under its name, so that one row is taller.
        const heights = await rows.evaluateAll((all) =>
          all
            .filter((node) => !node.querySelector('.grouped.under') || innerWidth >= 640)
            .map((node) => Math.round(node.getBoundingClientRect().height)),
        );
        expect(heights.length).toBe(width === 1440 ? 7 : 6);
        for (const height of heights) expect(height).toBe(34);
        const xs = await panel
          .locator('input[type="checkbox"]')
          .evaluateAll((all) => all.map((node) => Math.round(node.getBoundingClientRect().x)));
        expect(new Set(xs).size).toBe(1);
        await expect(
          panel.getByText('Shared with another project: an Admin changes its options.'),
        ).toBeVisible();
        await panel.getByRole('button', { name: 'Add a field' }).click();
        await expect(panel.getByLabel('Name')).toBeFocused();
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          ),
        ).toBe(0);
        await checkAccessibility(page, 'the styleguide with Add a field open');
      });
    });
  }
}

// A sentence built around a key cap goes whole on a touch screen, where the atom draws no cap (flow fix review I2): on a tablet the adder keeps its room but not "↵ puts it in".
test.describe('touch at 1024', () => {
  test.use({ hasTouch: true });
  test('the adder says no "puts it in" without its key', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 900 });
    await page.goto('/styleguide/ideas');
    const adder = page.locator('app-idea-adder').first();
    await expect(adder.locator('input')).toBeVisible();
    expect(await page.evaluate(() => matchMedia('(hover: none)').matches)).toBe(true);
    await expect(adder.locator('.hint')).toBeHidden();
  });
});
