import { expect, test } from '@playwright/test';
import { checkAccessibility } from '../../accessibility.js';
import { categoryChecks } from '../checks.js';

// The styleguide's board page (/styleguide/board): the checks every page takes, then its own.
categoryChecks('board');

test('the board parts pass axe with a card’s Move to open, toggle the changed pill, refuse a card on the refused surface, and fit 390 px', async ({
  page,
}) => {
  await page.goto('/styleguide/board');
  const parts = page.locator('app-board-parts');
  await expect(page.getByRole('heading', { level: 2, name: 'Board' })).toBeVisible();
  // A card's handle opens Move to from the keyboard: the statuses, the steps, back to the backlog and the copy line; Escape gives focus back.
  const handle = parts.locator('ul.cards').getByRole('button', { name: 'Move FLT-508' });
  await handle.focus();
  await page.keyboard.press('Enter');
  const menu = page.getByRole('menu', { name: 'Move to' });
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: 'Copy line for assistant' })).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: 'Back to the backlog' })).toBeVisible();
  await checkAccessibility(page, 'the board parts with Move to open');
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(handle).toBeFocused();
  // A done row's Move to offers statuses only.
  await parts.locator('app-board-done-panel').getByRole('button', { name: 'Move FLT-516' }).click();
  await expect(menu.getByRole('menuitem', { name: 'Move up' })).toHaveCount(0);
  await menu.getByRole('menuitem', { name: 'Reopened', exact: true }).click();
  await expect(parts.getByText('Last pick: FLT-516: Reopened')).toBeVisible();
  // No card is wider than its lane, however long its last-change line is.
  const widths = await parts.locator('.lanes app-board-column').evaluateAll((columns) =>
    columns.flatMap((column) =>
      [...column.querySelectorAll('app-board-card')].map((card) => ({
        card: Math.round(card.getBoundingClientRect().right),
        lane: Math.round(column.getBoundingClientRect().right),
      })),
    ),
  );
  expect(widths.length).toBeGreaterThan(0);
  for (const { card, lane } of widths) expect(card).toBeLessThanOrEqual(lane);
  // Every last-change line is whole: it wraps in whole words, never ending in an ellipsis (the owner's whole words over a kept height).
  const lines = await parts
    .locator('app-board-card p.last > span')
    .evaluateAll((spans) =>
      spans.map(
        (words) =>
          getComputedStyle(words).textOverflow === 'ellipsis' ||
          words.scrollWidth > words.clientWidth + 1,
      ),
    );
  expect(lines.length).toBeGreaterThan(0);
  expect(lines).toEqual(lines.map(() => false));
  // The face stands beside the first line, centred on it, also when the line wraps (the owner's choice B, 2026-12-10).
  const faces = await parts.locator('app-board-card .last').evaluateAll((feet) =>
    feet.flatMap((foot) => {
      const face = foot.querySelector('app-face');
      const words = foot.querySelector('span');
      if (!face || !words) return [];
      const first = words.getClientRects()[0]!;
      const box = face.getBoundingClientRect();
      return [Math.round(Math.abs(box.top + box.height / 2 - (first.top + first.height / 2)))];
    }),
  );
  expect(faces.length).toBeGreaterThan(0);
  expect(
    faces.every((off) => off <= 1),
    `face off its first line by ${faces.join(', ')} px`,
  ).toBe(true);
  // The toggle pill turns off and on, and says so in aria-pressed.
  const toggle = parts.locator('app-filter-pill button[aria-pressed]').nth(1);
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  // The refusing column says why, on its own surface.
  const refused = parts.locator('app-board-column.refused');
  await expect(refused.getByRole('heading', { level: 2 })).toContainText(
    'The workflow does not go here from Reopened.',
  );
  // A column stands on the --lane surface (d-beacon-signal); the refusing one takes --refused-surface. A lit one (the folded Done sample's neighbour) is tinted in its status colour, so it is not the plain surface.
  const [plain, lane] = await parts
    .locator('app-board-column:not(.refused):not(.wl-lit)')
    .first()
    .evaluate((column) => {
      const probe = document.createElement('span');
      probe.style.backgroundColor = 'var(--lane)';
      document.body.append(probe);
      const value = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return [getComputedStyle(column).backgroundColor, value];
    });
  expect(plain).toBe(lane);
  // The token's own value, resolved in this theme by a probe that uses it.
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    // The lane's surface fades between themes (--dur-base): read it once the fade has ended.
    await refused.evaluate((column) =>
      Promise.all(
        column.getAnimations().map((animation) => animation.finished.catch(() => undefined)),
      ),
    );
    const [taken, token] = await refused.evaluate((column) => {
      const probe = document.createElement('span');
      probe.style.backgroundColor = 'var(--refused-surface)';
      document.body.append(probe);
      const value = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return [getComputedStyle(column).backgroundColor, value];
    });
    expect(token).not.toBe('rgba(0, 0, 0, 0)');
    expect(taken, `the refused surface in ${colorScheme}`).toBe(token);
  }
  await page.emulateMedia({ colorScheme: 'light' });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(parts.locator('ul.cards app-board-card').first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await checkAccessibility(page, 'the board parts at 390 px');
});

test('the labelled board cards: one line of chips inside each card, "+N" equal to what it hides, the filtered label ringed in place or taken from behind "+N", the popover by click, and axe with it open', async ({
  page,
}) => {
  await page.goto('/styleguide/board');
  const parts = page.locator('app-board-parts');
  await expect(page.getByRole('heading', { level: 2, name: 'Board' })).toBeVisible();
  const cards = parts.locator('li[data-key^="DSP-"] app-board-card');
  await expect(cards).toHaveCount(6);
  const fits = await cards.evaluateAll((all) =>
    all.map((card) => {
      const row = card.querySelector('app-label-chips') as HTMLElement;
      const labels = [...row.querySelectorAll<HTMLElement>(':scope > .label')];
      const shown = labels.filter((label) => !label.hidden);
      const more = row.querySelector<HTMLElement>(':scope > button.more');
      const edge = card.getBoundingClientRect().right;
      return {
        key: card.closest('li')?.dataset['key'],
        lines: new Set(shown.map((label) => Math.round(label.getBoundingClientRect().top))).size,
        inside: shown.every((label) => label.getBoundingClientRect().right <= edge),
        count: more && !more.hidden ? Number(more.textContent?.trim().slice(1)) : 0,
        hidden: labels.length - shown.length,
        ringed: shown
          .filter((label) => label.classList.contains('on'))
          .map((label) => label.textContent?.trim()),
      };
    }),
  );
  for (const fit of fits) {
    expect(fit.lines, fit.key).toBe(1);
    expect(fit.inside, fit.key).toBe(true);
    expect(fit.count, fit.key).toBe(fit.hidden);
  }
  // "customer reported" is filtered: ringed in place on DSP-205 (first), taken from behind "+N" on DSP-231 and DSP-213.
  expect(
    fits.filter((fit) => fit.ringed.includes('customer reported')).map((fit) => fit.key),
  ).toEqual(['DSP-231', 'DSP-213', 'DSP-205']);
  await parts.locator('li[data-key="DSP-213"] app-label-chips > button.more').click();
  const pop = page.locator('.wl-label-pop');
  await expect(pop.getByText('Labels on DSP-213')).toBeVisible();
  await expect(pop.locator('app-chip')).toHaveCount(20);
  await checkAccessibility(page, 'the styleguide with the labels popover open');
  await page.keyboard.press('Escape');
  await expect(pop).toHaveCount(0);
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await checkAccessibility(page, `the labelled cards in ${scheme}`);
  }
});

test('the lane switcher names the open lanes in whole words, the chosen one marked, and a press chooses another; its targets are 24 px or more and it wraps at 390 px without scrolling sideways', async ({
  page,
}) => {
  await page.goto('/styleguide/board');
  const lanes = page.locator('app-board-parts app-board-lane-switch').getByRole('navigation', {
    name: 'Lanes',
  });
  await expect(lanes.getByRole('button')).toHaveText([
    'To do',
    'Reopened',
    'In progress',
    'Code review',
    'Ready for QA',
    'In QA',
  ]);
  await expect(lanes.locator('[aria-current="true"]')).toHaveText('To do');
  await lanes.getByRole('button', { name: 'In progress' }).click();
  await expect(lanes.locator('[aria-current="true"]')).toHaveText('In progress');
  // The lane in view is drawn as the chosen segment (segmented.css, `.wl-choice`), in both themes: the chosen fill, which the others do not take (minors round 6, fix round, review I2).
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    const fills = () =>
      lanes.getByRole('button').evaluateAll((buttons) => {
        const probe = document.createElement('span');
        probe.style.backgroundColor = 'var(--select-dot)';
        document.body.append(probe);
        const chosen = getComputedStyle(probe).backgroundColor;
        probe.remove();
        return {
          chosen,
          current: buttons
            .filter((button) => button.getAttribute('aria-current') === 'true')
            .map((button) => getComputedStyle(button).backgroundColor),
          others: buttons
            .filter((button) => button.getAttribute('aria-current') !== 'true')
            .map((button) => getComputedStyle(button).backgroundColor === chosen),
        };
      });
    // The theme's fill fades in (--dur-base): read it once the lane in view has taken it.
    await expect
      .poll(
        async () => {
          const { chosen, current } = await fills();
          return chosen !== 'rgba(0, 0, 0, 0)' && current.length === 1 && current[0] === chosen;
        },
        { message: `the lane in view in ${colorScheme}` },
      )
      .toBe(true);
    expect((await fills()).others, `the other lanes in ${colorScheme}`).not.toContain(true);
  }
  await page.emulateMedia({ colorScheme: 'light' });
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 900 });
    const boxes = await lanes
      .getByRole('button')
      .evaluateAll((buttons) =>
        buttons.map((button) => [
          button.getBoundingClientRect(),
          button.scrollWidth > button.clientWidth,
        ]),
      );
    for (const [box, cut] of boxes as [DOMRect, boolean][]) {
      expect(box.height, `${width}`).toBeGreaterThanOrEqual(24);
      expect(cut, `${width}: a name cut`).toBe(false);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  }
});
