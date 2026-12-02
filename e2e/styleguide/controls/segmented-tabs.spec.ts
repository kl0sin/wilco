import { expect, test, type Locator, type Page } from '@playwright/test';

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

test('forced colours: the chosen segmented tab is told apart from the others', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/styleguide/controls');
  const tabs = page.getByRole('tablist', { name: 'Assistant' }).getByRole('tab');
  await expect(tabs.first()).toBeVisible();
  const chosen = tabs.and(page.locator('[aria-selected="true"]'));
  const other = tabs.and(page.locator('[aria-selected="false"]')).first();
  expect(await style(chosen, 'background-color')).toBe(await resolved(page, 'Highlight'));
  expect(await style(chosen, 'background-color')).not.toBe(await style(other, 'background-color'));
  // The label reads in the pair: without opting out, the browser draws a Canvas backplate behind HighlightText and the label vanishes.
  expect(await style(chosen, 'color')).toBe(await resolved(page, 'HighlightText'));
  expect(await style(chosen, 'forced-color-adjust')).toBe('none');
});
