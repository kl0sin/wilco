import { expect, test, type Page } from '@playwright/test';
import { checkAccessibility } from '../../accessibility.js';
import { categoryChecks } from '../checks.js';

// The styleguide's for-you page (/styleguide/for-you): the checks every page takes, then its own.
categoryChecks('for-you');

// For you's parts in the styleguide (2026-12-21 For you home plan, Task 2.7): the desk's row is the table's own row, never a card; the strip's facts are text on the sheet; the desk stacks under 720 px of card and moves the plan under the title under 1000; no digit in the desk's chrome; every word reads at 4.5:1 or more; the sidebar's mark sits inside its row's box; light and dark, 1440 and 390.
const parts = (page: Page) => page.locator('app-for-you-parts');
const strip = (page: Page) => page.locator('app-for-you-strip-parts');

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
          page.getByRole('heading', { level: 2, name: 'For you: the desk' }),
        ).toBeVisible();
      });

      test('a desk row is the table’s row: no card, ring, shadow or fill of its own, nothing cut, the words at 4.5:1 or more', async ({
        page,
      }) => {
        const rows = parts(page).locator('tr[data-for-you]');
        expect(await rows.count()).toBeGreaterThan(10);
        const looks = await rows.evaluateAll((nodes) =>
          nodes.map((node) => {
            const style = getComputedStyle(node);
            const card = node.closest('.wl-card') as HTMLElement;
            const surface = getComputedStyle(card).backgroundColor;
            const words = [
              ...node.querySelectorAll<HTMLElement>(
                '.title, .status .name, .why, .why b, .fact, .when, td.plan, .plan-under, .late, .company, .place',
              ),
            ]
              .filter((part) => part.checkVisibility({ visibilityProperty: true }))
              .map((part) => getComputedStyle(part).color);
            const cut = [
              ...node.querySelectorAll<HTMLElement>('td, .title, .why span, .fact, .company'),
            ].some(
              (part) =>
                getComputedStyle(part).textOverflow === 'ellipsis' ||
                // The plan's folded cell beside the pane is hidden, not cut.
                (part.checkVisibility({ visibilityProperty: true }) &&
                  part.scrollWidth > part.clientWidth + 1),
            );
            return {
              background: style.backgroundColor,
              shadow: style.boxShadow,
              border: style.borderTopWidth + style.borderLeftWidth,
              outline: style.outlineStyle,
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
          // The divider between rows is the table's own inset hairline, never a card's shadow.
          expect(look.shadow === 'none' || look.shadow.includes('inset'), `row ${at}`).toBe(true);
          for (const colour of look.words)
            expect(contrast(colour, look.surface), `row ${at}`).toBeGreaterThanOrEqual(4.5);
        }
        // Nothing to answer is text on the row, not a pill: no fill, no ring, no border.
        const release = parts(page).locator('tr[data-for-you] button.release').first();
        await expect(release).toHaveText('Nothing to answer');
        await expect(release).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
        await expect(release).toHaveCSS('border-top-width', '0px');
        await expect(release).toHaveCSS('box-shadow', 'none');
        // The row carries no mark: the beacon is the shell's and the board's alone.
        await expect(parts(page).locator('tr app-changed-mark')).toHaveCount(0);
        // Review Focus 4: the long title, company and fact line are said whole.
        const long = parts(page).locator('tr[data-for-you="DSP-1240"]').first();
        await expect(long.locator('.fact')).toHaveText(
          'Blocked by DSP-1234, Waiting for parts from the depot with Maja W.',
        );
        // No sideways scroll.
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow).toBeLessThanOrEqual(0);
      });

      test('the strip’s facts are text on the sheet: no card, ring, shadow or fill; late in the danger red, soon in the accent', async ({
        page,
      }) => {
        const facts = strip(page).locator('.fact');
        expect(await facts.count()).toBeGreaterThan(6);
        const looks = await facts.evaluateAll((nodes) =>
          nodes.map((node) => {
            const style = getComputedStyle(node);
            return [style.backgroundColor, style.boxShadow, style.borderTopWidth];
          }),
        );
        for (const look of looks) expect(look).toEqual(['rgba(0, 0, 0, 0)', 'none', '0px']);
        await expect(strip(page).locator('.wl-card, .card')).toHaveCount(0);
        // The tokens' own colours, as the page resolves them.
        const token = (name: string) =>
          page.evaluate((name) => {
            const probe = document.body.appendChild(document.createElement('span'));
            probe.style.color = `var(${name})`;
            const colour = getComputedStyle(probe).color;
            probe.remove();
            return colour;
          }, name);
        const late = strip(page).locator('.fact.request.late').first();
        await expect(late.locator('.big')).toHaveText(/late$/);
        await expect(late.locator('.big')).toHaveCSS('color', await token('--danger-text'));
        await expect(late.locator('.clock')).toHaveCSS('color', await token('--danger-text'));
        // Soon: the clock in the accent's mark, and on the wide strip the big line too (display text, 3:1); a passed release is plain.
        const soon = strip(page).locator('.wide .fact.request.soon').first();
        await expect(soon.locator('.clock')).toHaveCSS('color', await token('--accent-mark'));
        await expect(soon.locator('.big')).toHaveCSS('color', await token('--accent-mark'));
        const passed = strip(page).locator('.fact.release', { hasText: 'Was due' }).first();
        await expect(passed.locator('.big')).toHaveCSS('color', await token('--text'));
      });

      test('a status on two lines starts on the row’s line, its glyph beside the first line', async ({
        page,
      }) => {
        test.skip(width < 1000, 'the stacked row puts the status under the title');
        const row = parts(page).locator('.frame.whole tr[data-for-you="IDEA-15"]');
        await expect(row.locator('.state .name')).toHaveText('New, waiting to be looked at');
        const at = await row.evaluate((tr) => {
          // The text's own line boxes: the name is a flex item, one box however many lines it takes.
          const lines = (el: Element) => {
            const range = document.createRange();
            range.selectNodeContents(el);
            return [...range.getClientRects()].filter((rect) => rect.width > 0);
          };
          const name = lines(tr.querySelector('.state .name')!);
          const glyph = tr.querySelector('.state svg')!.getBoundingClientRect();
          return {
            lines: new Set(name.map((rect) => Math.round(rect.top))).size,
            name: name[0]!,
            title: lines(tr.querySelector('.title')!)[0]!,
            glyph: glyph.top + glyph.height / 2,
          };
        });
        expect(at.lines).toBe(2);
        expect(Math.abs(at.name.top - at.title.top)).toBeLessThanOrEqual(1);
        expect(at.glyph).toBeGreaterThan(at.name.top);
        expect(at.glyph).toBeLessThan(at.name.bottom);
      });

      test('Where it stands starts on the title’s baseline, on a row that tells an act and on a row with a fact only', async ({
        page,
      }) => {
        test.skip(width < 1000, 'the stacked row puts Where it stands under the title');
        for (const name of ['whole', 'beside', 'fold']) {
          const steps = await parts(page)
            .locator(`.frame.${name} app-for-you-desk`)
            .evaluate((desk) => {
              // A probe with no box of its own sits on its line's baseline.
              const baseline = (el: Element) => {
                const probe = document.createElement('span');
                probe.style.display = 'inline-block';
                el.prepend(probe);
                const at = probe.getBoundingClientRect().bottom;
                probe.remove();
                return at;
              };
              return [...desk.querySelectorAll('tr[data-for-you]')].flatMap((tr) => {
                const act = tr.querySelector('.said:not(.gone) .reason');
                const where = act ?? tr.querySelector('.fact');
                if (!where) return [];
                const step = baseline(where) - baseline(tr.querySelector('.title')!);
                return [{ key: (tr as HTMLElement).dataset['forYou'], act: !!act, step }];
              });
            });
          expect(steps.some((row) => row.act)).toBe(true);
          expect(steps.some((row) => !row.act)).toBe(true);
          for (const row of steps)
            expect(Math.abs(row.step), `${name} ${row.key}`).toBeLessThan(0.5);
        }
      });

      test('a request’s company is one piece: its glyph never ends a line without the name', async ({
        page,
      }) => {
        const splits = await parts(page).evaluate((host) =>
          [...host.querySelectorAll('.company')].map((company) => {
            const glyph = company.querySelector('app-icon')!.getBoundingClientRect();
            const text = [...company.childNodes].find((node) => node.nodeType === Node.TEXT_NODE)!;
            const range = document.createRange();
            range.selectNodeContents(text);
            return Math.abs(range.getClientRects()[0]!.top - glyph.top);
          }),
        );
        expect(splits.length).toBeGreaterThan(0);
        for (const split of splits) expect(split).toBeLessThanOrEqual(4);
      });

      test('Where it stands keeps 200 px or more while the columns stand: the whole sheet, beside the pane and at 760', async ({
        page,
      }) => {
        for (const name of ['whole', 'beside', 'fold']) {
          const desk = parts(page).locator(`.frame.${name} app-for-you-desk`);
          if ((await desk.locator('.wl-card').evaluate((card) => card.clientWidth)) < 720) continue;
          const where = await desk
            .locator('thead th.where')
            .evaluate((th) => th.getBoundingClientRect().width);
          expect(where, name).toBeGreaterThanOrEqual(200);
        }
      });

      test('the desk stacks under 720 px of card and moves the plan under the title under 1000', async ({
        page,
      }) => {
        const frame = (name: string) => parts(page).locator(`.frame.${name} app-for-you-desk`);
        // The phone's frame: no column names, each row's cells stacked, the strip under Needs you.
        const phone = frame('phone');
        await expect(phone.locator('thead')).toBeHidden();
        await expect(phone.locator('tr[data-for-you]').first()).toHaveCSS('display', 'grid');
        await expect(phone.locator('app-coming-strip.narrow')).toHaveCount(1);
        // Beside the pane at 1920: the columns stay, the plan goes under the title.
        const beside = frame('beside');
        if ((await beside.locator('.wl-card').evaluate((card) => card.clientWidth)) >= 720) {
          await expect(beside.locator('thead')).toBeVisible();
          await expect(beside.locator('thead th.plan')).toBeHidden();
          await expect(beside.locator('tr[data-for-you="DSP-216"] td.plan')).toBeHidden();
          await expect(beside.locator('tr[data-for-you="DSP-216"] .plan-under')).toHaveText(
            'Sprint 2 · 1.1',
          );
          // The four columns fill the card: Last move ends at the card's edge, no empty column after it.
          const gaps = await beside.evaluate((desk) => {
            const card = desk.querySelector('.wl-card')!.getBoundingClientRect().right;
            return [...desk.querySelectorAll('th.when, td.when')].map(
              (cell) => card - cell.getBoundingClientRect().right,
            );
          });
          for (const gap of gaps) expect(gap).toBeLessThanOrEqual(1);
        }
        // The whole sheet: five columns from 1000 px of card.
        const whole = frame('whole');
        if ((await whole.locator('.wl-card').evaluate((card) => card.clientWidth)) >= 1000)
          await expect(whole.locator('thead th')).toHaveCount(5);
      });

      test('no digit in the desk’s headings, notes or Show all', async ({ page }) => {
        const chrome = parts(page).locator(
          'app-for-you-desk thead th, app-for-you-desk tr.group, app-for-you-desk .note, app-for-you-desk button.show-all',
        );
        expect(await chrome.count()).toBeGreaterThan(10);
        for (const text of await chrome.allTextContents()) expect(text).not.toMatch(/\d/);
        await expect(parts(page).locator('button.show-all').first()).toHaveText(
          'Show all your next work',
        );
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
