import { expect, test, type Locator, type Page } from '@playwright/test';
import { checkAccessibility } from '../../accessibility.js';
import { moving } from '../../motion.js';

// Settings, Deleted issues in the styleguide (deleted issues plan task 2.7): its rows against the issue list's, the one grid of cells, the cut title, the quiet words' contrast, the banner's action against Unarchive, and the row that leaves in the reorder motion.
const parts = (page: Page) => page.locator('app-deleted-parts');
const card = (page: Page, name: string) => parts(page).locator(`.card.${name}`);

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
const lefts = (rows: Locator, selector: string) =>
  rows.evaluateAll(
    (nodes, cell) =>
      nodes.map((node) => Math.round(node.querySelector(cell)?.getBoundingClientRect().left ?? -1)),
    selector,
  );

for (const width of [1440, 390]) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test.describe(`at ${width} px, ${colorScheme}`, () => {
      test.beforeEach(async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ colorScheme });
        await page.goto('/styleguide/settings');
        // The project's expect timeout covers the long page's first draw (playwright.config.ts).
        await expect(page.getByRole('heading', { level: 2, name: 'Deleted issues' })).toBeVisible();
      });

      test('a row is the issue list’s row: its height at 1440; at 390 the title on its own line, the face and the whole time under it, no overflow; the cells line up', async ({
        page,
      }) => {
        const rows = card(page, 'rows').locator('li.wl-row');
        if (width > 640) {
          // The issue list's row is drawn on the issue category's page: measured there, then back.
          await page.goto('/styleguide/issue');
          const issueRow = page.locator('app-link-parts .compare app-issue-list .wl-row').first();
          const issueHeight = (await box(issueRow)).height;
          await page.goto('/styleguide/settings');
          expect((await box(rows.nth(0))).height).toBe(issueHeight);
          // Every cell on one grid: the key, the title, the face and the time start at one x in every row.
          for (const cell of ['app-issue-key.key', '.title', 'app-person-label', 'time'])
            expect(new Set(await lefts(rows, cell)).size, cell).toBe(1);
          // The title is never cut: it wraps in whole words (the owner, 2026-12-05).
          await expect(rows.nth(0).locator('.title')).toHaveCSS('white-space', 'normal');
          await expect(rows.nth(0).locator('.title')).toHaveCSS('text-overflow', 'clip');
        } else {
          // Under 640 the title has its own line under the key; the deleter's face and the time share the line under it. In every row the key keeps one line and the time is whole, "Cannot be restored" beside the key included.
          const key = await box(rows.nth(0).locator('app-issue-key.key'));
          const title = await box(rows.nth(0).locator('.title'));
          const face = await box(rows.nth(0).locator('app-person-label'));
          const time = await box(rows.nth(0).locator('time'));
          expect(title.y).toBeGreaterThan(key.y + key.height - 1);
          expect(time.y).toBeGreaterThan(title.y + title.height - 1);
          expect(Math.abs(face.y + face.height / 2 - (time.y + time.height / 2))).toBeLessThan(1);
          // The meta gap alone between the face and the time: the face keeps no room for a name.
          expect(Math.round(time.x - (face.x + face.width))).toBe(6);
          // The skeleton is the row's shape: a waiting row is as tall as a row with a one-line title, so nothing jumps when the list arrives.
          const lineHeight = await rows
            .nth(0)
            .locator('.title')
            .evaluate((node) => parseFloat(getComputedStyle(node).lineHeight));
          const waiting = await box(
            parts(page).locator('app-page-state.loading .wl-row.wait').first(),
          );
          expect(waiting.height).toBe(
            (await box(rows.nth(0))).height - (title.height - lineHeight),
          );
          const cells = await rows.evaluateAll((nodes) =>
            nodes.map((node) => {
              const keyBox = node.querySelector('app-issue-key.key')!.getBoundingClientRect();
              const words = node.querySelector('time')!;
              return {
                keyLines: Math.round(keyBox.height),
                timeCut: words.scrollWidth > words.clientWidth,
              };
            }),
          );
          for (const each of cells)
            expect(each).toEqual({ keyLines: Math.round(key.height), timeCut: false });
        }
        const overflow = await card(page, 'rows').evaluate(
          (node) => node.scrollWidth - node.clientWidth,
        );
        expect(overflow).toBe(0);
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          ),
        ).toBe(0);
      });

      test('“Cannot be restored” and the time meet 4.5:1 against the card', async ({ page }) => {
        const rows = card(page, 'rows').locator('li.wl-row');
        const surface = await card(page, 'rows').evaluate(
          (node) => getComputedStyle(node).backgroundColor,
        );
        for (const words of [rows.nth(2).locator('.cannot'), rows.nth(0).locator('time')]) {
          const colour = await words.evaluate((node) => getComputedStyle(node).color);
          expect(contrast(colour, surface)).toBeGreaterThanOrEqual(4.5);
        }
      });

      test('the banner’s Restore is the Unarchive button: the same height and look', async ({
        page,
      }) => {
        const restore = parts(page).locator('app-banner.with-restore button');
        const unarchive = parts(page).locator('app-banner.unarchive button');
        expect((await box(restore)).height).toBe((await box(unarchive)).height);
        expect(await restore.getAttribute('class')).toBe(await unarchive.getAttribute('class'));
        // Not restorable, or archived: no action.
        await expect(parts(page).locator('app-banner.not-restorable button')).toHaveCount(0);
        await expect(card(page, 'archived').locator('button')).toHaveCount(0);
      });

      test('a restored row leaves in the reorder motion: its picture fades, nothing live moves, the rows sit flush after', async ({
        page,
      }) => {
        const motion = card(page, 'motion');
        await motion.scrollIntoViewIfNeeded();
        // Every animation of the moment, every frame, while the row leaves.
        await page.evaluate(() => {
          const seen = new Set<string>();
          (window as unknown as { seen: Set<string> }).seen = seen;
          const tick = () => {
            const motion = document.querySelector('app-deleted-parts .card.motion');
            for (const animation of document.getAnimations()) {
              const effect = animation.effect as KeyframeEffect | null;
              // The page's other samples run their own loops (a skeleton's shimmer, a beacon): only this list, its card and the transition's pictures count.
              const target = effect?.target ?? null;
              if (
                !effect?.pseudoElement?.startsWith('::view-transition') &&
                !(target && motion?.contains(target))
              )
                continue;
              const props = (effect?.getKeyframes() ?? []).flatMap((frame) =>
                Object.keys(frame).filter(
                  (key) => !['offset', 'easing', 'composite', 'computedOffset'].includes(key),
                ),
              );
              seen.add(`${effect?.pseudoElement ?? 'live'}|${[...new Set(props)].join(',')}`);
            }
            if (seen.size < 500) requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        });
        const first = motion.locator('li.wl-row').first();
        const leaving = await first.evaluate(
          (node) => node.querySelector('app-issue-key.key')?.textContent,
        );
        await motion.getByRole('button', { name: 'Restore DSP-221' }).click();
        await expect(motion.locator('li.wl-row')).toHaveCount(2);
        // Until the slide is over: no picture of the transition runs any more.
        await page.waitForFunction(
          () =>
            !document
              .getAnimations()
              .some((animation) =>
                (animation.effect as KeyframeEffect | null)?.pseudoElement?.startsWith(
                  '::view-transition',
                ),
              ),
        );
        const seen: string[] = await page.evaluate(() => [
          ...(window as unknown as { seen: Set<string> }).seen,
        ]);
        // Live elements animate no geometry: only the transition's pictures move.
        for (const entry of seen.filter((each) => each.startsWith('live|')))
          expect(entry).not.toMatch(/transform|height|width|top|margin|inset/);
        // The leaving row has only its old picture, which fades.
        const old = seen.filter((each) => each.startsWith('::view-transition-old(row-sample-'));
        expect(old.length).toBeGreaterThan(0);
        expect(old.some((each) => each.endsWith('|opacity'))).toBe(true);
        expect(leaving).toBe('DSP-221');
        // Flush: each row starts where the one above it ends, and the card's edge follows the last.
        const gaps = await motion
          .locator('li.wl-row')
          .evaluateAll((rows) =>
            rows
              .slice(1)
              .map((row, i) =>
                Math.round(
                  row.getBoundingClientRect().top - rows[i]!.getBoundingClientRect().bottom,
                ),
              ),
          );
        expect(gaps).toEqual([0]);
        await motion.getByRole('button', { name: 'Put them back' }).click();
        await expect(motion.locator('li.wl-row')).toHaveCount(3);
      });

      test('nothing moves under reduced motion', async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        const motion = card(page, 'motion');
        await motion.scrollIntoViewIfNeeded();
        await motion.getByRole('button', { name: 'Restore DSP-180' }).click();
        expect(await moving(page)).toEqual([]);
        await expect(motion.locator('li.wl-row')).toHaveCount(2);
        expect(await moving(page)).toEqual([]);
      });

      if (width === 1440)
        test('axe finds nothing in the samples', async ({ page }) => {
          await parts(page).scrollIntoViewIfNeeded();
          await checkAccessibility(page, 'deleted issues samples');
        });
    });
  }
}
