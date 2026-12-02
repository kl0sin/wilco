import { expect, test, type Locator, type Page } from '@playwright/test';
import { catchMotion, caught, moving } from '../../motion.js';

// The command menu's panel in the styleguide (plan 2026-11-24 part 2, task 2.3): what jsdom cannot judge, layout, media queries and motion. Samples in the section's order: 0 the live issue page, 1 the board, 2 a typed list, 3 Move, 4 resolution, 5 sprint, 6 End sprint, 7 and 8 no match, 9 a missing key, 10 the lookup row.

const section = (page: Page) => page.locator('section[aria-labelledby="styleguide-command"]');
const panel = (page: Page, index: number) => section(page).locator('app-command-panel').nth(index);

async function open(page: Page) {
  await page.goto('/styleguide/controls');
  await expect(page.getByRole('heading', { level: 2, name: 'Command menu' })).toBeVisible();
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .every(
        (animation) =>
          animation.playState !== 'running' ||
          animation.effect?.getComputedTiming().iterations === Infinity,
      ),
  );
}

/** What a CSS colour value resolves to here (a system colour in forced colours). */
const resolved = (page: Page, value: string) =>
  page.evaluate((colour) => {
    const probe = document.createElement('span');
    probe.style.color = colour;
    document.body.append(probe);
    const result = getComputedStyle(probe).color;
    probe.remove();
    return result;
  }, value);

const style = (locator: Locator, property: string, pseudo?: string) =>
  locator.evaluate(
    (node, [name, after]) => getComputedStyle(node, after ?? null).getPropertyValue(name as string),
    [property, pseudo] as const,
  );

test.describe('wide, with a fine pointer', () => {
  test('the Esc cap and the hints show, Close is out of sight and out of the tab order, rows keep their caps and value words', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await open(page);
    const live = panel(page, 0);
    await expect(live.locator('app-key-cap.esc')).toBeVisible();
    await expect(live.getByRole('button', { name: 'Close' })).toBeHidden();
    expect(await style(live.locator('button.close'), 'display')).toBe('none');
    await expect(live.locator('.hints')).toBeVisible();
    await expect(live.locator('.value-text').first()).toBeVisible();
    await expect(panel(page, 1).locator('app-command-row app-key-cap')).toBeVisible();
    // The card's width comes from its container, up to 620 px.
    expect((await live.boundingBox())?.width).toBe(620);
    expect(await style(live.locator('[role="listbox"]'), 'max-height')).toBe('420px');
    expect(await style(live.locator('[role="listbox"]'), 'overscroll-behavior-y')).toBe('contain');
    expect(await style(live.locator('[role="listbox"]'), 'min-height')).toBe('0px');
  });

  test('under 900 px the list takes its cap from --command-list-cap', async ({ page }) => {
    await page.setViewportSize({ width: 800, height: 900 });
    await open(page);
    const live = panel(page, 0);
    await live.evaluate((node) =>
      (node as HTMLElement).style.setProperty('--command-list-cap', '200px'),
    );
    expect(await style(live.locator('[role="listbox"]'), 'max-height')).toBe('200px');
  });
});

test.describe('390 px', () => {
  test('Close shows and the Esc cap does not; the footer keeps its scope alone or goes with none, rows lose their caps and the value words on screen but not for screen readers, another project keeps its name, and the breadcrumb stops at 55 %', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page);
    const live = panel(page, 0);
    await expect(live.getByRole('button', { name: 'Close' })).toBeVisible();
    await expect(live.locator('app-key-cap.esc')).toBeHidden();
    await expect(live.locator('.hints')).toBeHidden();
    await expect(panel(page, 2).locator('.scope')).toBeVisible();
    // The root has no scope note: no empty footer band under the list.
    await expect(panel(page, 1).locator('.foot')).toBeHidden();
    await expect(
      panel(page, 2)
        .getByRole('option', { name: /^DPF-4 / })
        .locator('.project-name'),
    ).toBeVisible();
    await expect(panel(page, 1).locator('app-command-row app-key-cap')).toBeHidden();
    const move = live.getByRole('option', { name: /^Move DSP-14 to/ });
    // Clipped to one pixel, not removed: the glyph beside it is decorative, so the words are what a screen reader says.
    expect(
      await move.locator('.value-text').evaluate((node) => node.getBoundingClientRect().width),
    ).toBeLessThanOrEqual(1);
    await expect(move).toHaveAccessibleName(/Code review/);
    await expect(move.locator('.value app-status-glyph')).toBeVisible();
    const resolution = panel(page, 4);
    const row = await resolution.locator('.input-row').boundingBox();
    const crumbs = await resolution.locator('.crumbs').boundingBox();
    expect(crumbs!.width).toBeLessThanOrEqual(row!.width * 0.55 + 1);
    // Only the step shown is named, so "Pick a resolution" keeps its room in the focused field.
    expect(
      await resolution
        .locator('.crumbs')
        .evaluate((node) => (node as HTMLElement).innerText.trim()),
    ).toBe('Done');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      390,
    );
  });
});

test.describe('touch at 1280', () => {
  test.use({ hasTouch: true });
  test('a coarse pointer gets Close and no key hints, as a narrow screen does', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await open(page);
    expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true);
    const live = panel(page, 0);
    await expect(live.getByRole('button', { name: 'Close' })).toBeVisible();
    await expect(live.locator('app-key-cap.esc')).toBeHidden();
    await expect(live.locator('.hints')).toBeHidden();
    await expect(panel(page, 1).locator('app-command-row app-key-cap')).toBeHidden();
  });
});

test.describe('the highlight', () => {
  test('is one element under the rows that moves by transform on --dur-fast, its height never transitioned, and is hidden when nothing is selected', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await open(page);
    const live = panel(page, 0);
    const highlight = live.locator('.highlight');
    await expect(highlight).toHaveCount(1);
    expect(await highlight.getAttribute('aria-hidden')).toBe('true');
    expect(await style(highlight, 'transition-property')).toBe('transform');
    const fast = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue('--dur-fast').trim(),
    );
    expect(await style(highlight, 'transition-duration')).toBe(
      fast.endsWith('ms') ? `${parseFloat(fast) / 1000}s` : fast,
    );
    const before = await highlight.evaluate(
      (node) => new DOMMatrix(getComputedStyle(node).transform).f,
    );
    const height = await highlight.evaluate((node) => node.getBoundingClientRect().height);
    await live.getByRole('combobox').focus();
    await page.keyboard.press('ArrowDown');
    await expect(live.getByRole('option', { name: /^Assign DSP-14 to/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect
      .poll(() => highlight.evaluate((node) => new DOMMatrix(getComputedStyle(node).transform).f))
      .toBe(before + 38);
    expect(await highlight.evaluate((node) => node.getBoundingClientRect().height)).toBe(height);
    // The accent bar at the end of the selected row.
    expect(await style(highlight, 'background-color', '::after')).toBe(
      await resolved(page, 'var(--accent)'),
    );
    await expect(panel(page, 4).locator('.highlight')).toBeHidden();
  });

  test('follows a real pointer move and never lands on a locked row', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await open(page);
    const live = panel(page, 0);
    await live.getByRole('combobox').focus();
    await page.keyboard.press('Enter');
    await expect(live.locator('.crumbs')).toHaveText('Move DSP-14 to');
    const locked = live.getByRole('option', { name: /^To do/ });
    await locked.hover();
    await page.mouse.move(10, 10);
    await locked.hover();
    await expect(locked).toHaveAttribute('aria-selected', 'false');
    await live.getByRole('option', { name: /^Done/ }).hover();
    await expect(live.getByRole('option', { name: /^Done/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    // The field kept focus through the pointer's presses.
    await live.getByRole('option', { name: /^In progress/ }).click();
    await expect(live.getByRole('combobox')).toBeFocused();
  });
});

test.describe('motion', () => {
  test('a step slides in from its side, and back slides the other way', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.setViewportSize({ width: 1280, height: 900 });
    await open(page);
    const live = panel(page, 0);
    // Each slide is caught as it starts and read on its own clock, at its start, its middle and its end: a busy machine cannot hurry past it.
    const slide = { target: 'app-command-panel .view', name: 'transform' };
    const sideways = async () => {
      await expect.poll(() => caught(page)).not.toBeNull();
      const { at } = (await caught(page))!;
      return at.map((point) => Math.round(point.x * 10) / 10);
    };
    await live.getByRole('combobox').focus();
    await page.evaluate(catchMotion, slide);
    await page.keyboard.press('Enter');
    await expect(live.locator('.view')).toHaveAttribute('data-slide', 'forward');
    // Forward: in from the right, part of the way at its middle, home at the end.
    const forward = await sideways();
    expect(forward[0]).toBe(8);
    expect(forward[1]).toBeGreaterThan(0);
    expect(forward[1]).toBeLessThan(8);
    expect(forward[2]).toBe(0);
    await page.evaluate(catchMotion, slide);
    await live.getByRole('button', { name: 'Back' }).click();
    await expect(live.locator('.view')).toHaveAttribute('data-slide', 'back');
    await expect(live.getByRole('combobox')).toHaveAttribute('aria-label', 'Search or jump to');
    // Back: in from the left, the other way.
    const back = await sideways();
    expect(back[0]).toBe(-8);
    expect(back[1]).toBeLessThan(0);
    expect(back[1]).toBeGreaterThan(-8);
    expect(back[2]).toBe(0);
  });

  test('under reduced motion nothing translates and the highlight jumps', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 1280, height: 900 });
    await open(page);
    expect(await moving(page)).toEqual([]);
    const live = panel(page, 0);
    await live.getByRole('combobox').focus();
    await page.keyboard.press('ArrowDown');
    expect(await moving(page)).toEqual([]);
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Enter');
    // A step is a new view element: read the one Enter brought, not the one it replaces (detached, it has no computed style).
    await expect(live.locator('.view')).toHaveAttribute('data-slide', 'forward');
    expect(await moving(page)).toEqual([]);
    expect(await style(live.locator('.view'), 'transform')).toBe('none');
    await page.keyboard.press('Escape');
    expect(await moving(page)).toEqual([]);
  });
});

test('forced colours: the selected row draws a 2 px Highlight outline, the bar is Highlight, locked rows are GrayText', async ({
  page,
}) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await page.setViewportSize({ width: 1280, height: 900 });
  await open(page);
  const highlight = await resolved(page, 'Highlight');
  const live = panel(page, 0);
  const selected = live.locator('[role="option"][aria-selected="true"]');
  expect(await style(selected, 'outline-style')).toBe('solid');
  expect(await style(selected, 'outline-width')).toBe('2px');
  expect(await style(selected, 'outline-color')).toBe(highlight);
  expect(await style(live.locator('.highlight'), 'background-color', '::after')).toBe(highlight);
  const locked = panel(page, 3).getByRole('option', { name: /^To do/ });
  expect(await style(locked, 'color')).toBe(await resolved(page, 'GrayText'));
});
