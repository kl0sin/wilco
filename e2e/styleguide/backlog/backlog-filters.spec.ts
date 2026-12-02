import { expect, test, type Locator, type Page } from '@playwright/test';
import { checkAccessibility } from '../../accessibility.js';

// The backlog's Showing line (filters design, "The web: the page"; plan Task 3.2): the board's line and rules, measured where jsdom cannot. The samples sit in the Planning section, filtered, one epic, updating, a first filter on its way and failed.
const samples = (page: Page) =>
  page.locator('section[aria-labelledby="styleguide-planning"] .showing app-backlog-filters');
const style = (locator: Locator, property: string) =>
  locator.evaluate((node, name) => getComputedStyle(node).getPropertyValue(name), property);
/** A token as the page computes it for `property`, read from a probe that uses it. */
const token = (page: Page, property: string, value: string) =>
  page.evaluate(
    ([name, wanted]) => {
      const probe = document.createElement('p');
      probe.style.setProperty(name, wanted);
      document.body.append(probe);
      const said = getComputedStyle(probe).getPropertyValue(name);
      probe.remove();
      return said;
    },
    [property, value] as const,
  );

for (const width of [1280, 390] as const)
  for (const colorScheme of ['light', 'dark'] as const)
    test(`the backlog's Showing line reads as the board's, ${colorScheme} at ${width} px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme });
      await page.goto('/styleguide/backlog');
      const lines = samples(page);
      await expect(lines).toHaveCount(4);
      // The failed line is an alert: the styleguide shows it on demand.
      await page
        .locator('section[aria-labelledby="styleguide-planning"]')
        .getByRole('button', { name: 'Show the failed update' })
        .click();
      await expect(lines).toHaveCount(5);
      const small = await token(page, 'font-size', 'var(--fs-small)');
      const text2 = await token(page, 'color', 'var(--text2)');
      const danger = await token(page, 'color', 'var(--danger-text)');
      for (const line of await lines.all()) {
        await line.scrollIntoViewIfNeeded();
        const paragraph = line.locator('p.summary');
        // The board's .summary: small type in --text2, its parts 16 px apart and 4 px between wrapped lines, 16 px under it.
        expect(await style(paragraph, 'font-size')).toBe(small);
        expect(await style(paragraph, 'color')).toBe(text2);
        expect(await style(paragraph, 'column-gap')).toBe('16px');
        expect(await style(paragraph, 'row-gap')).toBe('4px');
        expect(await style(paragraph, 'margin-bottom')).toBe('16px');
        expect(await style(paragraph, 'flex-wrap')).toBe('wrap');
        // Nothing wider than its container, at 390 too.
        const box = await line.boundingBox();
        for (const part of await paragraph.locator(':scope > *:visible').all()) {
          const inner = await part.boundingBox();
          expect((inner?.x ?? 0) + (inner?.width ?? 0)).toBeLessThanOrEqual(
            (box?.x ?? 0) + (box?.width ?? 0) + 0.5,
          );
        }
        // No count anywhere.
        expect(await paragraph.innerText()).not.toMatch(/\d/);
      }
      // Filtered: the sentence, then Clear filters.
      await expect(lines.nth(0).locator('app-result-summary')).toHaveText(
        'Showing issues assigned to Anna K.',
      );
      await expect(lines.nth(0).getByRole('button', { name: 'Clear filters' })).toBeVisible();
      // One epic: its tag in the line, Show all and Open the epic.
      await expect(lines.nth(1).locator('app-epic-shown app-epic-tag')).toBeVisible();
      await expect(lines.nth(1).getByRole('button', { name: 'Show all' })).toBeVisible();
      await expect(lines.nth(1).getByRole('link', { name: 'Open the epic' })).toBeVisible();
      // Updating: the spinner and the word once the wait lasted.
      await expect(lines.nth(2).locator('app-result-summary')).toHaveText('Updating…');
      // A first filter on its way: the word once the wait lasted, and no Clear filters until the lists shown are filtered, as the board's line.
      await expect(lines.nth(3).locator('app-result-summary')).toHaveText('Updating…');
      await expect(lines.nth(3).getByRole('button', { name: 'Clear filters' })).toHaveCount(0);
      // Without Clear filters the line is as tall as with it: it does not grow when the answer brings the link.
      const height = (line: Locator) =>
        line.locator('p.summary').evaluate((node) => node.getBoundingClientRect().height);
      expect(await height(lines.nth(3))).toBe(await height(lines.nth(0)));
      // Failed: the sentence in --danger-text, then Try again.
      const alert = lines.nth(4).getByRole('alert');
      await expect(alert).toHaveText('The backlog could not be updated.');
      expect(await style(alert, 'color')).toBe(danger);
      await expect(lines.nth(4).getByRole('button', { name: 'Try again' })).toBeVisible();
      // No horizontal scroll.
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true);
      await checkAccessibility(page, `backlog Showing line ${colorScheme} ${width}`);
    });
