import { expect, test, type Page } from '@playwright/test';
import { checkAccessibility } from '../../accessibility.js';
import { SCHEMES, categoryChecks, open } from '../checks.js';
import { serveFiles } from '../files.js';

// The open list or menu of a control: the styleguide's command menu samples draw listboxes and options of their own on the page, so the popups are found in the overlay container.
const popup = (page: Page) => page.locator('.cdk-overlay-container');

// The styleguide's issue page (/styleguide/issue): the checks every page takes, then its own. Every test on it gets the files' bytes, as the page's Files section draws them.
test.beforeEach(({ page }) => serveFiles(page));
categoryChecks('issue');

test('the issue parts pass axe with the status menu, a rail picker and the move panel open', async ({
  page,
}) => {
  await page.goto('/styleguide/issue');
  const parts = page.locator('app-issue-parts');
  await expect(page.getByRole('heading', { level: 2, name: 'Issue parts' })).toBeVisible();
  // The status pill opens its moves; Escape gives focus back to it.
  const pill = parts.getByRole('button', { name: 'To do', exact: true }).first();
  await pill.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menu')).toBeVisible();
  await expect(page.getByRole('menuitem').first()).toBeFocused();
  await checkAccessibility(page, 'the issue parts with the status menu open');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(pill).toBeFocused();
  // A rail's assignee picker, opened from the keyboard, with its search.
  const assignee = parts.getByRole('button', { name: 'Assignee: Piotr' }).first();
  await assignee.focus();
  await page.keyboard.press('Enter');
  await expect(popup(page).getByRole('listbox')).toBeVisible();
  await checkAccessibility(page, 'the issue parts with the assignee picker open');
  await page.keyboard.press('Escape');
  await expect(popup(page).getByRole('listbox')).toHaveCount(0);
  await expect(assignee).toBeFocused();
  // The move panel takes focus on its first radio when it opens.
  await parts.getByRole('button', { name: 'Move to Closed' }).click();
  await expect(parts.getByRole('radio', { name: 'Duplicate' })).toBeFocused();
  await checkAccessibility(page, 'the issue parts with the move panel open');
  await parts.getByRole('button', { name: 'Show a conflict' }).click();
  await expect(parts.getByRole('alert')).toHaveText(
    'This issue changed while you were editing. Your change was not saved.',
  );
  await checkAccessibility(page, 'the issue parts with the conflict banner');
  await parts.getByRole('button', { name: 'Dismiss' }).click();
  await expect(parts.getByRole('alert')).toHaveCount(0);
  // An issue row is one stop, named by its key and title: Tab goes from one row's link to the next row's.
  const row = parts.getByRole('link', { name: /^LOGISTICS1-1234 Bulk order/ });
  await expect(row).toHaveCount(1);
  const links = parts.getByRole('list', { name: 'Issues' }).first().getByRole('link');
  await links.nth(0).focus();
  await page.keyboard.press('Tab');
  await expect(links.nth(1)).toBeFocused();
});

test('the description editor in the styleguide: a kept block, the toolbar from the keyboard, the link popover, axe in light and dark', async ({
  page,
}) => {
  await page.goto('/styleguide/issue');
  await expect(page.getByRole('heading', { level: 2, name: 'Issue parts' })).toBeVisible();
  const bar = page.getByRole('toolbar', { name: 'Formatting' }).first();
  await bar.scrollIntoViewIfNeeded();
  await expect(bar).toBeVisible();
  await expect(page.getByRole('group', { name: 'Kept as Markdown' }).first()).toContainText(
    '<details>',
  );
  const text = page.getByRole('textbox', { name: 'Description', exact: true }).first();
  await text.getByText('Steps', { exact: true }).click();
  await expect(text).toBeFocused();
  // One tab stop: Shift+Tab from the text lands on it, arrows move along it.
  await page.keyboard.press('Shift+Tab');
  await expect(bar.getByRole('button', { name: 'Bold' })).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(bar.getByRole('button', { name: 'Italic' })).toBeFocused();
  await expect(page.getByRole('tooltip')).toContainText('Italic');
  await page.keyboard.press('End');
  await expect(bar.getByRole('button', { name: 'Markdown source' })).toBeFocused();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(text).toBeFocused();
  await checkAccessibility(page, 'the styleguide with the description editor');
  await page.keyboard.press('ControlOrMeta+k');
  await expect(page.getByRole('dialog', { name: 'Link' })).toBeVisible();
  await checkAccessibility(page, 'the styleguide with the link popover');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Link' })).toHaveCount(0);
  await expect(text).toBeFocused();
});

test('the Activity samples: the filter and a comment’s actions from the keyboard, Show earlier busy, axe with the menu open in light and dark', async ({
  page,
}) => {
  await page.goto('/styleguide/issue');
  const stream = page.locator('app-issue-parts app-activity-section').first();
  await expect(stream.getByRole('list', { name: 'Activity' })).toBeVisible();
  // The filter: three stops in a named group, the pressed one said; focus stays on the one pressed.
  const filter = stream.getByRole('group', { name: 'Show' });
  await filter.getByRole('button', { name: 'Everything' }).focus();
  await page.keyboard.press('Tab');
  await expect(filter.getByRole('button', { name: 'Comments' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(filter.getByRole('button', { name: 'Comments', pressed: true })).toBeFocused();
  await expect(stream.locator('ol.wl-entries > li.deleted')).toHaveCount(0);
  await filter.getByRole('button', { name: 'Everything' }).click();
  await expect(stream.locator('ol.wl-entries > li.deleted')).toHaveCount(2);
  // "⋯" opens its menu with focus in it; Escape gives focus back.
  const more = stream.getByRole('button', { name: /^Actions for Anna K\.'s comment, / });
  await more.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menuitem', { name: 'Copy link' })).toBeFocused();
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await checkAccessibility(
      page,
      `the Activity samples with a comment's menu open, ${colorScheme}`,
    );
  }
  await page.keyboard.press('Escape');
  await expect(more).toBeFocused();
  // Show earlier: busy while it waits, said once the wait lasted, then the older rows arrive and the foot goes.
  const foot = stream.getByRole('button', { name: 'Show earlier comments and changes' });
  await foot.click();
  await expect(foot).toHaveAttribute('aria-busy', 'true');
  await expect(page.locator('#wl-announcer')).toHaveText('Loading earlier comments and changes…');
  await expect(foot).toHaveCount(0);
  // The empty Comments sample: the heading, the filter and the lead, no card.
  const empty = page.locator('app-issue-parts app-activity-section').nth(3);
  await expect(empty.getByRole('button', { name: 'Comments', pressed: true })).toBeVisible();
  await expect(empty.locator('.wl-card')).toHaveCount(0);
});

// Windows contrast themes drop box-shadow, which is the only edge of the app's overlays: a menu panel keeps a 1 px outline there, and none without forced colours.
test('forced colours: a menu panel keeps an edge', async ({ page }) => {
  const edge = (locator: ReturnType<Page['locator']>) =>
    locator.evaluate((node) => {
      const style = getComputedStyle(node);
      return `${style.outlineStyle} ${style.outlineWidth}`;
    });
  for (const forced of ['active', 'none'] as const) {
    const expected = forced === 'active' ? 'solid 1px' : /^none /;
    await page.emulateMedia({ forcedColors: forced });
    await page.goto('/styleguide/issue');
    const pill = page
      .locator('app-issue-parts')
      .getByRole('button', { name: 'To do', exact: true })
      .first();
    await pill.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('menu')).toBeVisible();
    expect(await edge(popup(page).locator('.wl-menu-panel').first())).toMatch(expected);
    await page.keyboard.press('Escape');
  }
});
// Issue preview plan, task 1b.4: in a preview the parts step to their narrow look by the frame's width; on the page, by the window's, as before.
test.describe('issue parts by their container', () => {
  /** The title's size, the description card's side padding and whether Details is a closed disclosure, inside `scope`. */
  const look = (page: Page, scope: string) =>
    page.locator(scope).evaluate((root) => {
      const card = root.querySelector('app-description-card section');
      return {
        title: getComputedStyle(root.querySelector('app-issue-title .title')!).fontSize,
        card: card && getComputedStyle(card).paddingInlineStart,
        closed: root.querySelector('app-details-rail app-disclosure') !== null,
      };
    });
  const box = (width: 'narrow' | 'wide') => `app-issue-parts .container[data-container="${width}"]`;

  for (const colorScheme of SCHEMES)
    test(`at a 1440 window, the narrow look in a 639 px container and the wide one in 641, Details open in both, ${colorScheme}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      await open(page, '/styleguide/issue');
      expect([
        await page.locator(box('narrow')).evaluate((node) => node.getBoundingClientRect().width),
        await page.locator(box('wide')).evaluate((node) => node.getBoundingClientRect().width),
      ]).toEqual([639, 641]);
      expect([await look(page, box('narrow')), await look(page, box('wide'))]).toEqual([
        { title: '28px', card: '16px', closed: false },
        { title: '44px', card: '24px', closed: false },
      ]);
    });

  test('outside a container, a part keeps the window’s step: narrow at a 639 px window, wide at 641', async ({
    page,
  }) => {
    const card = 'app-issue-parts app-description-card.kept-description section';
    const padding: string[] = [];
    for (const width of [639, 641]) {
      await page.setViewportSize({ width, height: 900 });
      await open(page, '/styleguide/issue');
      padding.push(
        await page.locator(card).evaluate((node) => getComputedStyle(node).paddingInlineStart),
      );
    }
    expect(padding).toEqual(['16px', '24px']);
  });
});

// A key never breaks at its hyphen (review d2 minor: "… ships. DSP-" / "51 is in 1.1" at 390): the hear line's words narrowed pixel by pixel keep "FLT-455" on one line at every width.
test('a key in the hear line stays whole at any width', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, '/styleguide/issue');
  const words = page
    .locator('app-request-parts app-request-line .hear .words', { hasText: 'FLT-455' })
    .first();
  await expect(words).toBeVisible();
  const split = await words.evaluate((el: HTMLElement) => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let node: Text | null = null;
    while (walker.nextNode()) {
      const text = walker.currentNode as Text;
      if (text.data.includes('FLT-455')) node = text;
    }
    if (!node) return ['no key'];
    const start = node.data.indexOf('FLT-455');
    const range = document.createRange();
    range.setStart(node, start);
    range.setEnd(node, start + 'FLT-455'.length);
    const broken: number[] = [];
    for (let width = 120; width <= 390; width++) {
      el.style.maxInlineSize = `${width}px`;
      const tops = new Set(
        [...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top)),
      );
      if (tops.size > 1) broken.push(width);
    }
    el.style.maxInlineSize = '';
    return broken;
  });
  expect(split, 'widths at which FLT-455 breaks').toEqual([]);
});

// The targets line's clock hangs in the line's start (CS D1 review): when the line wraps at a wide window, the parts of the second line start under the words, not under the glyph.
test('a wrapped targets line starts under its words, not under the clock', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, '/styleguide/issue');
  const line = page
    .locator('app-request-parts app-request-line .targets')
    .filter({ has: page.locator(':scope > app-icon') })
    .filter({ has: page.locator(':scope > .part + .part') })
    .first();
  await expect(line).toBeVisible();
  const placed = await line.evaluate((el: HTMLElement) => {
    // Narrow enough that the line takes two rows, at a window wide enough for the one-line layout.
    el.style.maxInlineSize = '240px';
    const glyph = el.querySelector(':scope > app-icon')!.getBoundingClientRect();
    const parts = [...el.querySelectorAll(':scope > .part')].map((part) =>
      part.getBoundingClientRect(),
    );
    el.style.maxInlineSize = '';
    const first = parts[0]!;
    return {
      rows: new Set(parts.map((part) => Math.round(part.top))).size,
      glyphBeforeWords: glyph.left < first.left,
      wrappedStarts: parts
        .filter((part) => Math.round(part.top) > Math.round(first.top))
        .map((part) => Math.round(part.left - first.left)),
    };
  });
  expect(placed.rows).toBeGreaterThan(1);
  expect(placed.glyphBeforeWords).toBe(true);
  // Every part that starts a later row starts where the first part's words do (the dot comes after that start).
  expect(placed.wrappedStarts.length).toBeGreaterThan(0);
  expect(Math.min(...placed.wrappedStarts)).toBe(0);
});
