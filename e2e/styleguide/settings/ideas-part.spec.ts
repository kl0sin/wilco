import { expect, test, type Page } from '@playwright/test';

// Settings › General's Ideas part in the styleguide (Ideas per project design, "Switching on"; plan task 2.7): a plain row with no frame (the owner, 2026-12-01), nothing boxed inside it, orange on Start alone as on the page's own Start, no digit, every state in words; light and dark, 1440 and 390, with no sideways scroll.
const parts = (page: Page) => page.locator('section[aria-labelledby="styleguide-ideas-part"]');

for (const width of [1440, 390]) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test.describe(`at ${width} px, ${colorScheme}`, () => {
      test.beforeEach(async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ colorScheme });
        await page.goto('/styleguide/settings');
        await expect(
          page.getByRole('heading', { level: 2, name: "A project's own Ideas in Settings" }),
        ).toBeVisible();
      });

      test('says each state in words, with its one act', async ({ page }) => {
        const part = (name: string) => parts(page).locator(`app-ideas-part.${name}`);
        await expect(part('started')).toHaveText(
          /^\s*Ideas\s*Dispatch has its own Ideas\. Everyone who reads Dispatch reads them; its Members and Admins change them\.\s*Open Ideas\s*Stages and fields\s*$/,
        );
        await expect(part('started').getByRole('link', { name: 'Open Ideas' })).toHaveAttribute(
          'href',
          '/projects/DSP/ideas',
        );
        await expect(
          part('started').getByRole('link', { name: 'Stages and fields' }),
        ).toHaveAttribute('href', '/projects/DSPI/settings');
        await expect(part('start')).toHaveText(
          /^\s*Ideas\s*Depot floor has no Ideas yet\.\s*Start Ideas for Depot floor\s*$/,
        );
        await expect(part('refused').getByRole('alert')).toHaveText(
          'Ideas for Depot floor were not started. Try again.',
        );
        await expect(part('none')).toHaveText(
          /^\s*Ideas\s*Depot floor has no Ideas yet\. A project Admin can start them here\.\s*$/,
        );
        await expect(part('none').locator('a, button')).toHaveCount(0);
        expect(await parts(page).locator('app-ideas-part').allInnerTexts()).not.toContainEqual(
          expect.stringMatching(/[0-9]/),
        );
      });

      test('is a plain row: no frame, box or fill, orange on Start alone, nothing wider than the page', async ({
        page,
      }) => {
        const looks = await parts(page)
          .locator('app-ideas-part')
          .evaluateAll((nodes) =>
            nodes.map((node) => {
              const inner = [...node.querySelectorAll<HTMLElement>('*')].filter((each) => {
                const style = getComputedStyle(each);
                const boxed =
                  style.boxShadow !== 'none' && !each.matches('a, button') ? 'shadow' : null;
                const filled =
                  !each.matches('a, button') &&
                  style.backgroundColor !== 'rgba(0, 0, 0, 0)' &&
                  style.backgroundColor !== 'transparent';
                return boxed || filled;
              });
              const own = getComputedStyle(node);
              return {
                ring: own.boxShadow !== 'none',
                fill: own.backgroundColor,
                inner: inner.length,
                accent: [...node.querySelectorAll('[appButton="accent"], .accent')].map((each) =>
                  each.textContent?.trim().startsWith('Start Ideas for'),
                ),
              };
            }),
          );
        for (const look of looks)
          expect({ ...look, accent: look.accent.every(Boolean) }).toEqual({
            ring: false,
            fill: 'rgba(0, 0, 0, 0)',
            inner: 0,
            accent: true,
          });
        expect(looks.flatMap((look) => look.accent).length).toBeGreaterThan(0);
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
        ).toBeLessThanOrEqual(0);
      });
    });
  }
}
