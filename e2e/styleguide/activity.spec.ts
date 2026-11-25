import { expect, test, type Locator, type Page } from '@playwright/test';

// The shared styles of the issue's Activity and a project's settings Changes (comments plan, Task 2.4): layout is checked here, since jsdom has none. The numbers were measured on the styleguide's history card before entries.css changed (1280 and 390, light and dark), so a change row must draw exactly as it did.
const style = (locator: Locator, property: string, pseudo?: string) =>
  locator.evaluate(
    (node, [name, after]) => getComputedStyle(node, after ?? null).getPropertyValue(name as string),
    [property, pseudo] as const,
  );

const resolved = (page: Page, value: string) =>
  page.evaluate((colour) => {
    const probe = document.createElement('span');
    probe.style.color = colour;
    document.body.append(probe);
    const result = getComputedStyle(probe).color;
    probe.remove();
    return result;
  }, value);

/** What a change row measured before the change, by width. */
const BEFORE = {
  1280: {
    padding: '14px 20px',
    columns: /^24px [\d.]+px [\d.]+px$/,
    rule: '20px',
    timePad: '2px',
    timeColumn: 'auto',
    timeEnd: 20,
  },
  390: {
    padding: '14px 16px',
    columns: /^24px [\d.]+px$/,
    rule: '16px',
    timePad: '6px',
    timeColumn: '2',
    timeEnd: 16,
  },
} as const;
/** The time face, size and colour, by scheme. */
const TIME = {
  light: 'rgb(84, 94, 118)',
  dark: 'rgb(161, 170, 193)',
} as const;

for (const width of [1280, 390] as const)
  for (const colorScheme of ['light', 'dark'] as const)
    test(`settings Changes' rows draw as before, ${colorScheme} at ${width} px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme });
      await page.goto('/styleguide');
      const row = page.getByRole('list', { name: 'Sample changes' }).locator(':scope > li').nth(1);
      await expect(row).toBeVisible();
      const before = BEFORE[width];
      expect(await style(row, 'padding')).toBe(before.padding);
      expect(await style(row, 'grid-template-columns')).toMatch(before.columns);
      expect(await style(row, 'column-gap')).toBe('12px');
      expect(await style(row, 'left', '::before')).toBe(before.rule);
      expect(await style(row, 'right', '::before')).toBe(before.rule);
      expect(await style(row, 'background-color', '::before')).toBe(
        await resolved(page, 'var(--hairline2)'),
      );
      const time = row.locator('time');
      expect(await style(time, 'font-family')).toContain('Martian Mono');
      expect(await style(time, 'font-size')).toBe('11px');
      expect(await style(time, 'line-height')).toBe('16px');
      expect(await style(time, 'font-variant-numeric')).toBe('tabular-nums');
      expect(await style(time, 'color')).toBe(TIME[colorScheme]);
      expect(await style(time, 'padding-top')).toBe(before.timePad);
      expect(await style(time, 'grid-column-start')).toBe(before.timeColumn);
      const [rowBox, timeBox] = [await row.boundingBox(), await time.boundingBox()];
      expect(
        Math.round(
          (rowBox?.x ?? 0) + (rowBox?.width ?? 0) - (timeBox?.x ?? 0) - (timeBox?.width ?? 0),
        ),
      ).toBe(before.timeEnd);
    });

test('forced colours: the chosen segmented tab is told apart from the others', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/styleguide');
  const tabs = page.getByRole('tablist', { name: 'Assistant' }).getByRole('tab');
  await expect(tabs.first()).toBeVisible();
  const chosen = tabs.and(page.locator('[aria-selected="true"]'));
  const other = tabs.and(page.locator('[aria-selected="false"]')).first();
  expect(await style(chosen, 'background-color')).toBe(await resolved(page, 'Highlight'));
  expect(await style(chosen, 'background-color')).not.toBe(await style(other, 'background-color'));
});
