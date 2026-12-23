import { expect, test, type Page } from '@playwright/test';
import { checkAccessibility } from '../../accessibility.js';

// The issue preview's head in the styleguide (issue preview plan, task 2a.3): 52 px with its hairline under it, the key caps beside the buttons and never inside a ringed one, at 1440 and 390, light and dark.
const head = (page: Page, which: 'pane' | 'modal' | 'idea' | 'missing') =>
  page.locator(`app-preview-parts [data-head="${which}"] app-preview-head`);

for (const width of [1440, 390]) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test.describe(`at ${width} px, ${colorScheme}`, () => {
      test.beforeEach(async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ colorScheme });
        await page.goto('/styleguide/issue');
        // The whole styleguide draws first: longer than an assertion's 5 s on a busy machine.
        await expect(page.getByRole('heading', { level: 2, name: 'Issue preview' })).toBeVisible({
          timeout: 15_000,
        });
        await page.evaluate(() => document.fonts.ready);
      });

      test('the head is 52 px with a hairline under it, Open with its ↵ cap beside it, Close alone', async ({
        page,
      }) => {
        const pane = head(page, 'pane');
        const box = await pane.boundingBox();
        expect(box?.height).toBe(52);
        expect(await pane.evaluate((el) => getComputedStyle(el).boxShadow)).toMatch(
          /inset$|0px -1px 0px 0px inset/,
        );
        const open = pane.getByRole('button', { name: 'Open DSP-221' });
        await expect(open).toHaveAttribute('aria-keyshortcuts', 'Enter');
        // No cap inside a ringed button (the owner, 2026-11-28): the ↵ stands after it, ringed itself.
        expect(await open.locator('app-key-cap').count()).toBe(0);
        const cap = pane.locator('.open > app-key-cap');
        await expect(cap).toHaveText('↵');
        const [openBox, capBox] = [await open.boundingBox(), await cap.boundingBox()];
        expect(capBox!.x).toBeGreaterThanOrEqual(openBox!.x + openBox!.width);
        expect(
          await cap.locator('kbd').evaluate((kbd) => getComputedStyle(kbd).boxShadow),
        ).not.toBe('none');
        const close = pane.getByRole('button', { name: 'Close the preview' });
        await expect(close).toHaveAttribute('aria-keyshortcuts', 'Escape');
        expect(await close.locator('app-key-cap').count()).toBe(0);
        // The walk hint only where a pointer hovers: Chrome on a desktop here.
        await expect(pane.locator('.walk')).toBeVisible();
      });

      test('More for the preview opens its menu inside the pane with 8 px to spare: the heading, the two values, the note', async ({
        page,
      }) => {
        test.skip(width < 900, 'there is no preview below 900 px');
        const pane = head(page, 'pane');
        await pane.getByRole('button', { name: 'More for the preview' }).click();
        const menu = page.locator('.cdk-overlay-container .choice');
        await expect(menu.getByRole('menuitemradio')).toHaveText([
          'Shows a preview',
          'Opens the page',
        ]);
        await expect(menu.getByRole('menuitemradio', { name: 'Shows a preview' })).toHaveAttribute(
          'aria-checked',
          'true',
        );
        await expect(menu.locator('.note')).toHaveText('Space and Alt-click always preview.');
        const [strip, panel] = [await pane.boundingBox(), await menu.boundingBox()];
        expect(panel!.x).toBeGreaterThanOrEqual(strip!.x + 8);
        expect(panel!.x + panel!.width).toBeLessThanOrEqual(strip!.x + strip!.width - 8);
        await checkAccessibility(page, `the preview's menu at ${width}, ${colorScheme}`);
        await page.keyboard.press('Escape');
      });

      test('the header drawn from a seed stands in the live header’s boxes, its controls held', async ({
        page,
      }) => {
        for (const frame of ['pane', 'wide']) {
          const at = (state: string) =>
            page.locator(
              `app-preview-parts [data-frame="${frame}"] [data-state="${state}"] app-issue-header`,
            );
          const boxes = (header: ReturnType<typeof at>) =>
            header.evaluate((el) => {
              const top = el.getBoundingClientRect();
              // A part drawn as display: contents has no box of its own.
              return [...el.querySelectorAll('.keyline, app-issue-title, .row, .row *')]
                .map((part) => part.getBoundingClientRect())
                .filter((box) => box.width > 0)
                .map((box) =>
                  [box.x - top.x, box.y - top.y, box.width, box.height].map(Math.round),
                );
            });
          expect(await boxes(at('seeded'))).toEqual(await boxes(at('live')));
          for (const control of ['.send', '[id$="status-button"]'])
            await expect(at('seeded').locator(control)).toHaveAttribute('aria-disabled', 'true');
          // Copy line for assistant and Copy branch name, both held.
          const copies = at('seeded').locator('.copies button');
          await expect(copies).toHaveCount(2);
          for (const copy of await copies.all())
            await expect(copy).toHaveAttribute('aria-disabled', 'true');
        }
      });

      // The skeleton with its head, as a frame draws it while an issue or an idea is read: in each frame, and inside it. An idea never opens in the board's modal, so only the pane draws its skeleton.
      test('the skeletons with their heads, an issue’s and an idea’s, stand inside each frame', async ({
        page,
      }) => {
        for (const [frame, states] of [
          ['pane', ['skeleton-issue', 'skeleton-idea']],
          ['wide', ['skeleton-issue']],
        ] as const) {
          const at = (state: string) =>
            page.locator(`app-preview-parts [data-frame="${frame}"] [data-state="${state}"]`);
          await expect(at('skeleton-issue').locator('app-issue-skeleton-head')).toHaveCount(1);
          await expect(at('skeleton-idea').locator('app-idea-skeleton-head')).toHaveCount(
            states.length - 1,
          );
          for (const state of states)
            expect(
              await at(state).evaluate((el) => el.scrollWidth - el.clientWidth),
              `${frame} ${state} overflows`,
            ).toBeLessThanOrEqual(0);
        }
      });

      // The skeletons on the issue page's grid: in the wide frame at 1440 (the board's modal), Details 32 beside the head and the body, as the app draws them; in the pane, one column, Details between them.
      test('the skeletons stand on the issue page’s grid, Details beside them in the wide frame', async ({
        page,
      }) => {
        for (const frame of ['pane', 'wide']) {
          for (const state of ['skeleton', 'skeleton-issue']) {
            const boxes = await page
              .locator(`app-preview-parts [data-frame="${frame}"] [data-state="${state}"]`)
              .evaluate((el) => {
                const box = (part: string) => {
                  const r = el
                    .querySelector(`app-issue-skeleton > ${part}`)
                    ?.getBoundingClientRect();
                  if (!r) return null;
                  const [x, y, right, bottom, width] = [r.x, r.y, r.right, r.bottom, r.width].map(
                    Math.round,
                  );
                  return { x: x!, y: y!, right: right!, bottom: bottom!, width: width! };
                };
                return { head: box('.head'), rail: box('.rail'), body: box('.body') };
              });
            const { head, rail, body } = boxes;
            const top = head ?? body!;
            if (frame === 'wide' && width === 1440) {
              expect(rail!.x - top.right, `${state}: Details 32 beside`).toBe(32);
              expect(rail!.width, `${state}: Details 380 wide`).toBe(380);
              expect(rail!.y, `${state}: Details at the top`).toBe(top.y);
              if (head)
                expect(body!.y - head.bottom, `${state}: the body 28 under the head`).toBe(28);
            } else {
              expect(rail!.x, `${frame} ${state}: one column`).toBe(body!.x);
              if (head)
                expect(rail!.y - head.bottom, `${frame} ${state}: Details under the head`).toBe(24);
              expect(body!.y - rail!.bottom, `${frame} ${state}: the body under Details`).toBe(24);
            }
          }
        }
      });

      // Issue preview plan, task 3.1: the board's modal has the pane's head with "← → lanes" after "J K walk", and nothing else.
      test('the modal’s head is the pane’s, 52 px, with ← → lanes after J K walk', async ({
        page,
      }) => {
        const modal = head(page, 'modal');
        expect((await modal.boundingBox())?.height).toBe(52);
        await expect(modal.locator('.walk')).toHaveText(/^\s*J\s*K\s*walk\s*←\s*→\s*lanes\s*$/);
        await expect(modal.getByRole('button')).toHaveText([/Open DSP-221/, '', '']);
      });

      // Issue preview plan, task 4b.3: the Ideas pane's head is the pane's, Open reading "Open the idea" with its ↵ cap beside it, the walk hint kept.
      test('the Ideas head is the pane’s, 52 px, with “Open the idea” and its cap outside the button', async ({
        page,
      }) => {
        const idea = head(page, 'idea');
        expect((await idea.boundingBox())?.height).toBe(52);
        await expect(idea.locator('.walk')).toHaveText(/^\s*J\s*K\s*walk\s*$/);
        const open = idea.getByRole('button', { name: 'Open the idea' });
        await expect(open).toHaveAttribute('aria-keyshortcuts', 'Enter');
        expect(await open.locator('app-key-cap').count()).toBe(0);
        const [openBox, capBox] = [
          await open.boundingBox(),
          await idea.locator('.open > app-key-cap').boundingBox(),
        ];
        expect(capBox!.x).toBeGreaterThanOrEqual(openBox!.x + openBox!.width);
      });

      test('the missing state’s head has Close and no Open', async ({ page }) => {
        const missing = head(page, 'missing');
        await expect(missing.getByRole('button', { name: /^Open/ })).toHaveCount(0);
        await expect(missing.getByRole('button', { name: 'Close the preview' })).toBeVisible();
        await checkAccessibility(
          page,
          `the styleguide with the preview's heads at ${width}, ${colorScheme}`,
        );
      });
    });
  }
}
