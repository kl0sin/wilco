import { expect, test, type Locator, type Page } from '@playwright/test';
import { checkAccessibility } from '../../accessibility.js';

// The board card's one chip line in the styleguide (links plan task 3.4): one line inside the card in a 314 px column, no card taller for being blocked, the blocked chip's contrast, every word kept in the card link's description whatever form the stuck chip takes, forced colours and the popover's edge.
const parts = (page: Page) => page.locator('app-board-parts');
const blocked = (page: Page) => parts(page).locator('ul.blocked > li');
const blockedCard = (page: Page, key: string) =>
  parts(page).locator(`ul.blocked > li[data-blocked="${key}"] app-board-card`);
const twin = (page: Page, key: string) =>
  parts(page).locator(`ul.twins > li[data-twin="${key}"] app-board-card`);
const chip = (page: Page, key: string) => blockedCard(page, key).locator('app-blocked-chip');

/** The worst card (two blockers, stuck, labels with no room even for "+N"), the long key with "+9" where the stuck chip hides, and the others. */
const KEYS = ['DSP-246', 'DSP-214', 'DSP-219', 'DSP-240', 'DSP-217', 'DSP-209'] as const;
const BLOCKED_212 =
  'Blocked by DSP-212, Keep the active route when the app goes to the background, In progress';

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

/** The chips a card draws on its line (the blocked chip, the stuck chip, the labels and "+N"), those with a box: their tops and how far the rightmost passes the card's inner edge (its content box). The labels' measuring probe and the sr-only sentences are not chips. */
const line = (card: Locator) =>
  card.evaluate((host) => {
    const row = host.querySelector('.chips');
    if (!row) return null;
    const chips = [...row.querySelectorAll('app-chip, button.more')]
      .filter((node) => !node.closest('.probe'))
      .map((node) => node.getBoundingClientRect())
      .filter((box) => box.width > 0);
    const inner =
      host.getBoundingClientRect().right - parseFloat(getComputedStyle(host).paddingRight);
    return {
      lines: new Set(chips.map((box) => Math.round(box.top))).size,
      past: Math.max(0, ...chips.map((box) => Math.round(box.right - inner))),
    };
  });

/** The stuck chip's form, as the card shows it. */
const form = (card: Locator) =>
  card.evaluate((host) => {
    const stuck = host.querySelector<HTMLElement>('.chips > app-chip[data-tone="warn"]');
    if (!stuck) return 'none';
    // One form since code and releases (design, "The board"): "N days here", or hidden where even it passes the line.
    return getComputedStyle(stuck).display === 'none' ? 'hidden' : 'short';
  });

for (const width of [1280, 390]) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test.describe(`at ${width} px, ${colorScheme}`, () => {
      test.beforeEach(async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ colorScheme });
        await page.goto('/styleguide/board');
        // The whole styleguide draws first: longer than an assertion's 5 s on a busy machine.
        await expect(page.getByRole('heading', { level: 2, name: 'Board' })).toBeVisible({
          timeout: 15_000,
        });
        await expect(blocked(page)).toHaveCount(KEYS.length);
        await page.evaluate(() => document.fonts.ready);
      });

      test('every card keeps one chip line inside its 314 px column, in the form the line has room for', async ({
        page,
      }) => {
        for (const key of KEYS) {
          const card = blockedCard(page, key);
          // A 314 px column holds a 302 px card (its 6 px sides), 278 px for chips.
          expect((await card.boundingBox())?.width, key).toBe(302);
          // Polled: the line fits itself again once the fonts are in.
          await expect.poll(() => line(card), key).toEqual({ lines: 1, past: 0 });
        }
        // The one-line rule (links design): blocked first and whole, stuck short beside it, hidden on the long key, short without a blocker too (code-and-releases design, "The board").
        await expect.poll(() => form(blockedCard(page, 'DSP-219'))).toBe('short');
        await expect.poll(() => form(blockedCard(page, 'DSP-240'))).toBe('short');
        await expect.poll(() => form(blockedCard(page, 'DSP-217'))).toBe('hidden');
        await expect.poll(() => form(blockedCard(page, 'DSP-209'))).toBe('short');
        await expect(
          blockedCard(page, 'DSP-219').locator('app-chip[data-tone="warn"]'),
        ).toHaveAttribute('title', '4 days in In progress. Usually 2 days.');
        // The worst card: the labels give way entirely, "+N" too; DSP-214 keeps a label and "+N".
        await expect(
          blockedCard(page, 'DSP-240').locator('app-label-chips app-chip:visible'),
        ).toHaveCount(0);
        await expect(
          blockedCard(page, 'DSP-240').locator('app-label-chips button.more:visible'),
        ).toHaveCount(0);
        await expect(
          blockedCard(page, 'DSP-214').locator('app-label-chips button.more'),
        ).toBeVisible();
        await expect(chip(page, 'DSP-240')).toHaveText(/^\s*Blocked by\s+DSP-212\s+\+1\s*$/);
        await expect(chip(page, 'DSP-217')).toHaveText(
          /^\s*Blocked by\s+DEPOTFLOOR-10412\s+\+9\s*$/,
        );
      });

      // The card blocked alone (DSP-246) is compared with the same card carrying one label: unblocked and without labels it has no chip line at all, so it gains that line, as a card does with its first label: exactly one chip line, which the owner accepted. Every card that already has a chip line keeps its height.
      test('a blocked card is as tall as its twin: the same card unblocked, or for the card blocked alone the same card with one label', async ({
        page,
      }) => {
        for (const key of KEYS.filter((one) => one !== 'DSP-209')) {
          await expect
            .poll(async () => {
              const [a, b] = await Promise.all([
                blockedCard(page, key).boundingBox(),
                twin(page, key).boundingBox(),
              ]);
              return Math.round(a?.height ?? 0) - Math.round(b?.height ?? -1);
            }, key)
            .toBe(0);
        }
      });

      test('the blocked chip’s words keep their tokens’ contrast on its fill', async ({ page }) => {
        const words = chip(page, 'DSP-214').locator('app-chip');
        const [colour, fill] = await words.evaluate((node) => {
          const style = getComputedStyle(node);
          return [style.color, style.backgroundColor];
        });
        expect(fill).toMatch(/^rgb\(/);
        expect(contrast(colour, fill)).toBeGreaterThanOrEqual(colorScheme === 'light' ? 6.1 : 8.2);
      });

      test('the card link says every blocker, the whole stuck sentence and the labels, whatever form the stuck chip takes', async ({
        page,
      }) => {
        const link = (key: string) => blockedCard(page, key).getByRole('link');
        await expect(link('DSP-219')).toHaveAccessibleDescription(
          /Blocked by DPF-41, Update the depot tablets to the new OS build, To do\. Stuck: 4 days in In progress, usually 2 days Labels: reports, billing\./,
        );
        await expect(link('DSP-240')).toHaveAccessibleDescription(
          new RegExp(
            `${BLOCKED_212}; DPF-41, Update the depot tablets to the new OS build, To do\\. Stuck: 3 days in In progress, usually 1 day Labels: route planning, notifications\\.`,
          ),
        );
        await expect(link('DSP-217')).toHaveAccessibleDescription(
          /Blocked by DEPOTFLOOR-10412, .*; DPF-49, .*, To do\. Stuck: 5 days in In progress, usually 1 day Labels: accessibility\./,
        );
        await expect(link('DSP-209')).toHaveAccessibleDescription(
          /Stuck: 4 days in In progress, usually 2 days Labels: driver app\./,
        );
        await expect(link('DSP-246')).toHaveAccessibleDescription(new RegExp(`${BLOCKED_212}\\.`));
        // The chip itself is not heard and takes no tab stop.
        await expect(chip(page, 'DSP-214')).toHaveAttribute('aria-hidden', 'true');
        await expect(chip(page, 'DSP-214').locator('button')).toHaveAttribute('tabindex', '-1');
      });

      test('the popover: its blockers and the note, inside the window; no horizontal scroll; axe passes with it open', async ({
        page,
      }) => {
        await chip(page, 'DSP-240').locator('button').click();
        const pop = page.locator('.wl-blocked-pop');
        await expect(pop.locator('.head')).toHaveText('Blocked by');
        await expect(pop.locator('a')).toHaveCount(2);
        await expect(pop.locator('a').first()).toContainText('DSP-212');
        await expect(pop.locator('a').first()).toContainText('In progress, Anna K.');
        await expect(pop.locator('a').nth(1)).toContainText('To do, Unassigned');
        await expect(pop).toContainText('A blocker stops showing here once it is done.');
        const box = (await pop.boundingBox())!;
        expect(box.width).toBeLessThanOrEqual(300);
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          ),
        ).toBeLessThanOrEqual(0);
        await checkAccessibility(
          page,
          `the blocked chips and their popover at ${width} px, ${colorScheme}`,
        );
        await page.keyboard.press('Escape');
        await expect(pop).toHaveCount(0);
      });
    });
  }
}

/** The chip's fill as drawn, filter and all: the commonest pixel of a screenshot of it, as `rgb()` (a computed background does not change under a filter). */
async function drawnFill(page: Page, target: Locator): Promise<string> {
  const png = (await target.screenshot({ animations: 'disabled' })).toString('base64');
  return page.evaluate(async (data) => {
    const bitmap = await createImageBitmap(
      await (await fetch(`data:image/png;base64,${data}`)).blob(),
    );
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext('2d')!;
    context.drawImage(bitmap, 0, 0);
    const pixels = context.getImageData(0, 0, bitmap.width, bitmap.height).data;
    const seen = new Map<string, number>();
    for (let i = 0; i < pixels.length; i += 4) {
      const one = `rgb(${pixels[i]}, ${pixels[i + 1]}, ${pixels[i + 2]})`;
      seen.set(one, (seen.get(one) ?? 0) + 1);
    }
    return [...seen].sort((a, b) => b[1] - a[1])[0]![0];
  }, png);
}

test('open, the blocked chip takes its open look with the pointer gone, drawn apart from closed as the labels’ "+N" is', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/styleguide/board');
  const button = chip(page, 'DSP-214').locator('button');
  const look = () => button.locator('app-chip').evaluate((node) => getComputedStyle(node).filter);
  await button.scrollIntoViewIfNeeded();
  expect(await look()).toBe('none');
  const closed = await drawnFill(page, button.locator('app-chip'));
  await button.click();
  await expect(page.locator('.wl-blocked-pop')).toBeVisible();
  await page.mouse.move(0, 0);
  expect(await look()).not.toBe('none');
  // Measured in light: the hover step alone (brightness 0.97) drew a contrast of 1.06 to closed, which reads the same; the open step draws 1.17.
  expect(
    contrast(await drawnFill(page, button.locator('app-chip')), closed),
  ).toBeGreaterThanOrEqual(1.1);
  await page.keyboard.press('Escape');
  await expect(page.locator('.wl-blocked-pop')).toHaveCount(0);
  expect(await look()).toBe('none');
});

test('at 390 px with touch a tap just under the blocked chip opens its blockers, not the issue, as a tap under a label chip does', async ({
  browser,
  baseURL,
}) => {
  // The project's own styleguide server, which a slot moves from 4300.
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    baseURL: baseURL!,
  });
  try {
    const page = await context.newPage();
    await page.goto('/styleguide/board');
    const button = chip(page, 'DSP-214').locator('button');
    await button.scrollIntoViewIfNeeded();
    const box = (await button.boundingBox())!;
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height + 1);
    await expect(page.locator('.wl-blocked-pop')).toBeVisible();
    await expect(page).toHaveURL(/\/styleguide\/board$/);
  } finally {
    await context.close();
  }
});

test('on a short window the popover of many blockers stays inside it, its heading and note in reach', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 500 });
  await page.goto('/styleguide/board');
  const open = chip(page, 'DSP-217').locator('button');
  await open.scrollIntoViewIfNeeded();
  await open.click();
  const pop = page.locator('.wl-blocked-pop');
  await expect(pop.locator('a')).toHaveCount(10);
  // Measured once its entry has settled.
  await pop.evaluate((node) =>
    Promise.all(node.getAnimations({ subtree: true }).map((one) => one.finished)),
  );
  const box = (await pop.boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(500);
  // Past the window's height the panel scrolls inside itself, its note at the end of it.
  await pop.evaluate((node) => node.scrollTo({ top: node.scrollHeight }));
  await expect(pop.getByText('A blocker stops showing here once it is done.')).toBeInViewport();
});

test('forced colours: the blocked chip’s words and glyph stand out from the canvas, and the open popover keeps the menu panel’s edge', async ({
  page,
}) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await page.goto('/styleguide/board');
  const blocked = chip(page, 'DSP-214');
  const seen = await blocked.evaluate((host) => {
    const words = host.querySelector('app-chip')!;
    const glyph = host.querySelector('svg')!;
    // The canvas behind the chip: the first ancestor with a fill of its own.
    let at: Element | null = words;
    let canvas = 'rgba(0, 0, 0, 0)';
    while (at && /rgba\(0, 0, 0, 0\)|transparent/.test(canvas)) {
      canvas = getComputedStyle(at).backgroundColor;
      at = at.parentElement;
    }
    return {
      canvas,
      words: getComputedStyle(words).color,
      glyph: getComputedStyle(glyph).stroke,
      glyphWidth: glyph.getBoundingClientRect().width,
    };
  });
  expect(seen.words).not.toBe(seen.canvas);
  expect(seen.glyph).not.toBe(seen.canvas);
  expect(seen.glyph).not.toBe('none');
  expect(seen.glyphWidth).toBe(12);
  await blocked.locator('button').click();
  const pop = page.locator('.wl-blocked-pop');
  await expect(pop).toBeVisible();
  expect(
    await pop.evaluate((node) => {
      const style = getComputedStyle(node);
      return `${style.outlineStyle} ${style.outlineWidth}`;
    }),
  ).toBe('solid 1px');
});

// Both features on one card (after the epics reached main): the epic's tag on the key line and the blocked chip first on the chip line cost no height against the same card with its tag and labels, and the chip line stays one row inside the card.
for (const width of [1280, 390] as const)
  test(`a card with an epic's tag and a blocked chip is as tall as with the tag and labels, at ${width} px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/styleguide/board');
    const card = (key: string) => page.locator(`.epic-cards li[data-key="${key}"] app-board-card`);
    await card('DPF-223').scrollIntoViewIfNeeded();
    await page.evaluate(() => document.fonts.ready);
    for (const [both, twin] of [
      ['DPF-271', 'DPF-272'],
      ['DPF-223', 'DPF-221'],
    ] as const) {
      await expect(card(both).locator('.meta app-epic-tag')).toBeVisible();
      await expect(card(both).locator('app-blocked-chip')).toBeVisible();
      await expect.poll(() => line(card(both)), both).toEqual({ lines: 1, past: 0 });
      await expect
        .poll(async () => {
          const [a, b] = await Promise.all([card(both).boundingBox(), card(twin).boundingBox()]);
          return Math.round(a?.height ?? 0) - Math.round(b?.height ?? -1);
        }, both)
        .toBe(0);
    }
    await expect(card('DPF-223').getByRole('link')).toHaveAccessibleDescription(
      /^Epic: Driver app works offline in tunnels and car parks\. .*Blocked by DSP-212, .*; DPF-41, .*\. Stuck: 4 days in In progress, usually 2 days Labels: offline, sync, performance\./,
    );
  });
