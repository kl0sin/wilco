import { expect, test, type Locator, type Page } from '@playwright/test';

// The epic's tag and where it goes (epics plan, delivery 2): every measure jsdom cannot take lives here. The look is the prototype's "Tag alone" with the outlined glyph (.superpowers/prototypes/epics, card=tag).
const section = (page: Page) => page.locator('section[aria-labelledby="styleguide-epics"]');
const style = (locator: Locator, property: string) =>
  locator.evaluate((node, name) => getComputedStyle(node).getPropertyValue(name), property);

/** The WCAG contrast of two computed `rgb(r, g, b)` colours. */
function contrast(a: string, b: string): number {
  const luminance = (rgb: string) => {
    const [r, g, bl] = (rgb.match(/\d+(\.\d+)?/g) ?? []).slice(0, 3).map((part) => {
      const c = Number(part) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!;
  };
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light! + 0.05) / (dark! + 0.05);
}

for (const width of [1280, 390] as const)
  for (const colorScheme of ['light', 'dark'] as const)
    test(`the epic tag draws as the prototype's, ${colorScheme} at ${width} px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme });
      await page.goto('/styleguide/board');
      const tags = section(page).locator('.tags app-epic-tag, .cut app-epic-tag');
      await expect(tags).toHaveCount(11);
      for (const tag of await tags.all()) {
        await tag.scrollIntoViewIfNeeded();
        expect((await tag.boundingBox())?.height).toBe(20);
        expect(await style(tag, 'border-radius')).toBe('5px');
        expect(await style(tag, 'font-size')).toBe('12px');
        expect(await style(tag, 'line-height')).toBe('16px');
        expect(await style(tag, 'font-weight')).toBe('600');
        const glyph = await tag.locator('svg').boundingBox();
        expect([glyph?.width, glyph?.height]).toEqual([12, 12]);
        // The name on its tint, read from what the page computed.
        const ratio = contrast(await style(tag, 'color'), await style(tag, 'background-color'));
        expect(ratio, String(await tag.getAttribute('data-color'))).toBeGreaterThanOrEqual(4.5);
        const named = (await tag.getAttribute('data-name')) === 'shown';
        expect(await style(tag, 'padding')).toBe(named ? '0px 7px 0px 5px' : '0px 4px');
        if (named) expect(await style(tag, 'column-gap')).toBe('4px');
        else expect((await tag.boundingBox())?.width).toBe(20);
      }
      // A 49-character name ends in an ellipsis inside a 120 px box, the whole name in the title.
      const cut = section(page).locator('.cut app-epic-tag');
      const box = await section(page).locator('.cut').boundingBox();
      const tag = await cut.boundingBox();
      expect(tag!.x + tag!.width).toBeLessThanOrEqual(box!.x + box!.width);
      expect(tag!.width).toBeLessThanOrEqual(120);
      const name = cut.locator('.name');
      expect(await style(name, 'text-overflow')).toBe('ellipsis');
      expect(await name.evaluate((node) => node.scrollWidth > node.clientWidth)).toBe(true);
      await expect(cut).toHaveAttribute(
        'title',
        'Driver app works offline in tunnels and car parks',
      );
      await expect(cut).toHaveAttribute('aria-hidden', 'true');
    });

// Task 2.3: the tag on a board card costs no height (the prototype's worst card, DSP-221, drawn here as DPF-221: stuck, changed, three labels, a 49-character epic; 154 px there, +0).
for (const width of [1280, 390] as const)
  for (const colorScheme of ['light', 'dark'] as const)
    test(`a board card is as tall with its epic's tag as without, ${colorScheme} at ${width} px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme });
      await page.goto('/styleguide/board');
      const card = (key: string) =>
        page.locator(`.epic-cards li[data-key="${key}"] app-board-card`);
      await card('DPF-221').scrollIntoViewIfNeeded();
      await page.evaluate(() => document.fonts.ready);
      const bare = await card('DPF-220').boundingBox();
      const tagged = await card('DPF-221').boundingBox();
      expect(tagged!.width).toBe(bare!.width);
      expect(tagged!.height).toBe(bare!.height);
      // On the key line, right after the key, inside the card, its name cut with an ellipsis.
      const tag = card('DPF-221').locator('.meta app-epic-tag');
      const box = await tag.boundingBox();
      expect(box!.height).toBe(20);
      expect(box!.x + box!.width).toBeLessThanOrEqual(tagged!.x + tagged!.width);
      const key = await card('DPF-221').locator('.meta app-issue-key').boundingBox();
      expect(box!.x).toBeGreaterThan(key!.x + key!.width);
      expect(box!.x - (key!.x + key!.width)).toBeLessThanOrEqual(8);
      const name = tag.locator('.name');
      expect(await name.evaluate((node) => node.scrollWidth > node.clientWidth)).toBe(true);
      expect(await style(name, 'text-overflow')).toBe('ellipsis');
      // The meta line keeps its height: the tag fits the line the chips set.
      const lines = await Promise.all(
        ['DPF-220', 'DPF-221'].map(
          async (each) => (await card(each).locator('.meta').boundingBox())!.height,
        ),
      );
      expect(lines[1]).toBe(lines[0]);
    });

// Task 2.7: the Parent row is one line, as tall as the Sprint row (28 px at 640 and wider, 36 below), the key then the tag, the name cut with an ellipsis inside the row; the whole name in the title and the trigger's name.
for (const width of [1280, 390] as const)
  for (const colorScheme of ['light', 'dark'] as const)
    test(`the Parent row is one line as tall as the Sprint row, ${colorScheme} at ${width} px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme });
      await page.goto('/styleguide/board');
      await page.evaluate(() => document.fonts.ready);
      for (const rail of ['parent-long', 'parent-none', 'parent-read']) {
        const details = section(page).locator(`app-details-rail.${rail}`);
        await details.scrollIntoViewIfNeeded();
        // Under 640 the rows are behind the closed Details disclosure.
        const toggle = details.getByRole('button', { name: 'Details', exact: true });
        if ((await toggle.count()) > 0 && (await toggle.getAttribute('aria-expanded')) === 'false')
          await toggle.click();
        const row = (term: string) =>
          details.locator('dl > div').filter({ has: page.locator(`dt:text-is("${term}")`) });
        await expect(row('Parent')).toBeVisible();
        const sprint = await row('Sprint').boundingBox();
        const parent = await row('Parent').boundingBox();
        expect(parent!.height, rail).toBe(sprint!.height);
        expect(parent!.height, rail).toBe(width < 640 ? 36 : 28);
        if (rail === 'parent-none') continue;
        const value = row('Parent').locator('dd');
        const key = await value.locator('.key').boundingBox();
        const tag = value.locator('app-epic-tag');
        const tagBox = await tag.boundingBox();
        const valueBox = await value.boundingBox();
        // Key first, then the tag, on one line, inside the row.
        expect(tagBox!.x).toBeGreaterThan(key!.x + key!.width);
        expect(
          Math.abs(tagBox!.y + tagBox!.height / 2 - (key!.y + key!.height / 2)),
        ).toBeLessThanOrEqual(1);
        expect(tagBox!.x + tagBox!.width).toBeLessThanOrEqual(valueBox!.x + valueBox!.width);
        const name = tag.locator('.name');
        expect(await style(name, 'text-overflow')).toBe('ellipsis');
        expect(await name.evaluate((node) => node.scrollWidth > node.clientWidth)).toBe(true);
        await expect(tag).toHaveAttribute(
          'title',
          'Driver app works offline in tunnels and car parks',
        );
      }
      await expect(
        section(page).locator('app-details-rail.parent-long').getByRole('button', {
          name: 'Parent: DSP-180, Driver app works offline in tunnels and car parks',
        }),
      ).toBeVisible();
    });

// Delivery 4, task 4.3: an epic's Colour row is a Details row like its neighbours, one line as tall as the Sprint row (28 px at 640 and wider, 36 below): the tag's glyph on its tint, then the colour's name. A select for a project Admin, text for a Member. No Size row for an epic without one.
for (const width of [1280, 390] as const)
  for (const colorScheme of ['light', 'dark'] as const)
    test(`the Colour row is one line as tall as the Sprint row, ${colorScheme} at ${width} px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme });
      await page.goto('/styleguide/board');
      await page.evaluate(() => document.fonts.ready);
      for (const rail of ['colour-admin', 'colour-read']) {
        const details = section(page).locator(`app-details-rail.${rail}`);
        await details.scrollIntoViewIfNeeded();
        const toggle = details.getByRole('button', { name: 'Details', exact: true });
        if ((await toggle.count()) > 0 && (await toggle.getAttribute('aria-expanded')) === 'false')
          await toggle.click();
        const row = (term: string) =>
          details.locator('dl > div').filter({ has: page.locator(`dt:text-is("${term}")`) });
        await expect(row('Colour')).toBeVisible();
        await expect(row('Size')).toHaveCount(0);
        const sprint = await row('Sprint').boundingBox();
        const colour = await row('Colour').boundingBox();
        expect(colour!.height, rail).toBe(sprint!.height);
        expect(colour!.height, rail).toBe(width < 640 ? 36 : 28);
        const value = row('Colour').locator('dd');
        const tag = value.locator('app-epic-tag');
        await expect(tag).toHaveAttribute('data-name', 'hidden');
        await expect(tag).toHaveAttribute('data-color', 'violet');
        await expect(value).toContainText('Violet');
      }
      await expect(
        section(page)
          .locator('app-details-rail.colour-admin')
          .getByRole('button', { name: 'Colour: Violet' }),
      ).toBeVisible();
      await expect(
        section(page)
          .locator('app-details-rail.colour-read')
          .getByRole('button', { name: /^Colour/ }),
      ).toHaveCount(0);
    });
