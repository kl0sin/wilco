import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import { moving } from '../motion.js';
import { CATEGORIES, SAMPLES, type Category } from './samples.js';

// Step 13 of docs/design/design-system.md 10: every part in the styleguide walked with the keyboard, fitted into 390 px with 24 px targets, scanned by axe in light and dark, still under reduced motion. The styleguide is a page per category: each category's spec runs these checks on its own page (categoryChecks), and the index and the page-level samples take the page checks (pageChecks), so a change to one category runs only that category's checks.

export const SCHEMES = ['light', 'dark'] as const;
export const WIDTHS = [1280, 390] as const;

type Stop = {
  index: number;
  name: string;
  top: number;
  left: number;
  right: number;
  bottom: number;
};

/** Marks every Tab stop of the page in DOM order (one radio per group: the checked one, or the first) and describes each. */
const tabStops = (page: Page): Promise<Stop[]> =>
  page.evaluate(() => {
    const candidates = [
      ...document.querySelectorAll<HTMLElement>(
        'a[href], button, input, textarea, select, [tabindex]',
      ),
    ].filter(
      (node) =>
        node.tabIndex >= 0 &&
        // :disabled, not .disabled: a control inside a disabled fieldset (a read-only swatch group) is disabled too.
        !node.matches(':disabled') &&
        !node.closest('[inert], [aria-hidden="true"]') &&
        node.checkVisibility({ visibilityProperty: true }),
    );
    const groups = new Map<string, HTMLInputElement[]>();
    for (const node of candidates)
      if (node instanceof HTMLInputElement && node.type === 'radio')
        groups.set(node.name, [...(groups.get(node.name) ?? []), node]);
    const stops = candidates.filter((node) => {
      if (!(node instanceof HTMLInputElement) || node.type !== 'radio') return true;
      const group = groups.get(node.name) ?? [];
      return node === (group.find((radio) => radio.checked) ?? group[0]);
    });
    return stops.map((node, index) => {
      // Kept in a list, not written on the node: an attribute written into a rich text editor's DOM makes it draw that node again, and the marker is gone.
      (window as unknown as { walkStops: HTMLElement[] }).walkStops = stops;
      // A radio drawn by its tile, or a link stretched over its row (a board card and a Done column row too): the part the eye follows is the tile, row or card.
      const box = (
        node.closest('label, .wl-row, app-board-card, app-board-done-panel .row') ?? node
      ).getBoundingClientRect();
      return {
        index,
        name: (
          node.getAttribute('aria-label') ??
          node
            .getAttribute('aria-labelledby')
            ?.split(' ')
            .map((id) => document.getElementById(id)?.textContent ?? '')
            .join(' ') ??
          ((node as HTMLInputElement).labels?.[0]?.textContent || node.textContent) ??
          ''
        )
          .trim()
          .slice(0, 60),
        top: Math.round(box.top + window.scrollY),
        left: Math.round(box.left),
        right: Math.round(box.right),
        bottom: Math.round(box.bottom + window.scrollY),
      };
    });
  });

/** A writing field, as base.css names it: a text input, a text area or an editor's host. One that can be changed takes the caret rule from base.css; one held read-only while it sends (the update composer's, busy) keeps the accent caret its own styles give it. */
const WRITING = ":is(input:not([type='checkbox'], [type='radio']), textarea, [contenteditable])";

/** What the focused element shows: its walk index, whether it matches :focus-visible, and the ring the eye sees: its own when it is visible and outlined, otherwise the one on the tile (label) or row that draws it. Nothing further up counts. */
export const focused = (page: Page) =>
  page.evaluate((WRITING) => {
    const node = document.activeElement as HTMLElement | null;
    if (!node || node === document.body) return null;
    const resolve = (value: string) => {
      const probe = document.createElement('span');
      probe.style.color = value;
      document.body.append(probe);
      const color = getComputedStyle(probe).color;
      probe.remove();
      return color;
    };
    const outline = (part: Element | null) => {
      if (!part) return null;
      const style = getComputedStyle(part);
      const width = parseFloat(style.outlineWidth);
      return style.outlineStyle !== 'none' && width > 0 && style.outlineColor !== 'rgba(0, 0, 0, 0)'
        ? { color: style.outlineColor, width }
        : null;
    };
    // A transparent native radio over its tile keeps the base outline nobody sees: skip it and read the tile's.
    const own = node.checkVisibility({ opacityProperty: true }) ? outline(node) : null;
    // A board card and a Done column row ring the whole card or row when their stretched link has focus (design-system.md 5.3); a row of the sidebar folded to icons rings its box (shell.css).
    const ring =
      own ??
      outline(node.closest('label, .wl-row, app-board-card, app-board-done-panel .row')) ??
      outline(node.querySelector(':scope > .wl-box'));
    // A control on the ink toast rings in --on-ink; every other ring is --text (design-system.md 2.4).
    const expected = resolve(node.closest('.toast') ? 'var(--on-ink)' : 'var(--text)');
    return {
      walk: (() => {
        const at = ((window as unknown as { walkStops?: HTMLElement[] }).walkStops ?? []).indexOf(
          node,
        );
        return at < 0 ? null : String(at);
      })(),
      visible: node.matches(':focus-visible'),
      // A writing field (a text input, a text area, the description editor's text) shows focus with its caret alone, in the signal colour, and no ring (CLAUDE.md's UI rules; design-system.md 5.1, Input). A field that cannot be changed draws no caret and keeps the ring.
      writing:
        node.matches(WRITING) &&
        (node.matches(':read-write') ||
          getComputedStyle(node).caretColor === resolve('var(--accent)')),
      caret: node.isContentEditable
        ? getComputedStyle(node).caretColor !== 'rgba(0, 0, 0, 0)'
        : getComputedStyle(node).caretColor === resolve('var(--accent)'),
      ring,
      expected,
    };
  }, WRITING);

/** Opens a page with nothing focused yet, so the first Tab lands on the first stop, once what enters has entered (a part in its first frame is still transparent and shows no ring). */
export async function open(page: Page, path: string) {
  await page.goto(path);
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .every(
        (animation) =>
          !animation.pending &&
          (animation.playState !== 'running' ||
            animation.effect?.getComputedTiming().iterations === Infinity),
      ),
  );
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
}

/** Tabs through the whole page: every stop in DOM order, each with a visible ring in the theme's ring colour, in visual order, and nothing traps the walk. */
async function walk(page: Page, path: string, label: string) {
  await open(page, path);
  const stops = await tabStops(page);
  const reached: string[] = [];
  let previous: string | null = null;
  for (const stop of stops) {
    await page.keyboard.press('Tab');
    let now = await focused(page);
    // A native time or date field is one stop with a Tab per part (hours, minutes, AM or PM): Tab past its other parts.
    for (let part = 0; part < 4 && previous !== null && now?.walk === previous; part++) {
      await page.keyboard.press('Tab');
      now = await focused(page);
    }
    previous = now?.walk ?? null;
    expect(now, `${label}: Tab ${stop.index} (${stop.name}) left the page`).not.toBeNull();
    reached.push(now?.walk ?? 'none');
    expect(now?.visible, `${label}: ${stop.name} matches :focus-visible`).toBe(true);
    if (now?.writing) {
      expect(now.caret, `${label}: ${stop.name} shows focus by its caret`).toBe(true);
      expect(now.ring, `${label}: ${stop.name} draws no ring`).toBeNull();
      continue;
    }
    expect(now?.ring, `${label}: ${stop.name} shows a ring`).not.toBeNull();
    expect(now?.ring?.width, `${label}: ${stop.name} ring width`).toBeGreaterThanOrEqual(2);
    expect(now?.ring?.color, `${label}: ${stop.name} ring colour`).toBe(now?.expected);
  }
  expect(reached, `${label}: Tab order`).toEqual(stops.map((stop) => String(stop.index)));
  // Visual order: a stop never starts above the one before it, unless the two share a line or it opens a column to the right (two panes side by side, as on the backlog).
  const backwards = stops
    .slice(1)
    .filter((stop, i) => {
      const before = stops[i];
      return (
        !!before && stop.top < before.top && stop.bottom <= before.top && stop.left < before.right
      );
    })
    .map((stop) => stop.name);
  expect(backwards, `${label}: stops above the one before`).toEqual([]);
  return stops;
}

/** Tabs from where focus is until the element named `name` (by role) has it, so a part Tab skips is never reached. On a category's page the walk is short; the long page of every part took minutes. */
export async function tabTo(
  page: Page,
  role: 'button' | 'link' | 'radio' | 'textbox',
  name: string,
) {
  const target = page.getByRole(role, { name, exact: true }).first();
  for (let i = 0; i < 1000; i++) {
    if (await target.evaluate((node) => node === document.activeElement)) return target;
    await page.keyboard.press('Tab');
  }
  throw new Error(`Tab never reached the ${role} ${name}`);
}

/** No sideways scroll at 390 px, and every Tab stop's target at least 24 × 24 px (WCAG 2.5.8). */
async function fits390(page: Page, path: string) {
  await open(page, path);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
    `${path} scroll width`,
  ).toBeLessThanOrEqual(390);
  await tabStops(page);
  const small = await page.evaluate(() =>
    ((window as unknown as { walkStops?: HTMLElement[] }).walkStops ?? [])
      // A link inside a sentence of rendered Markdown (a comment's body) is the target size's inline exception: its size is the line's.
      .filter((node) => !node.matches('.prose a'))
      .map((node) => {
        // What the pointer hits: a native radio's label takes its click, and a row link is stretched over its row (a board card's over the card, a Done column row's over the row).
        const target =
          node.closest('label, .wl-row, app-board-card, app-board-done-panel .row') ?? node;
        const box = target.getBoundingClientRect();
        return {
          name: (node.getAttribute('aria-label') ?? node.textContent ?? '').trim(),
          width: Math.floor(box.width),
          height: Math.floor(box.height),
        };
      })
      .filter((target) => target.width < 24 || target.height < 24),
  );
  expect(small, `${path} targets under 24 px`).toEqual([]);
}

/** axe at 390 px, light and dark, once skeletons and busy spinners show (after the wait). */
async function axe390(page: Page, path: string) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(path);
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
  await page.waitForTimeout(500);
  await checkAccessibility(page, `${path} at 390 px`);
}

/** The checks of a page that is not a category: the index, a page-level sample. */
export function pageChecks(path: string) {
  test(`${path} takes focus in order with a visible ring, light and dark, 1280 and 390 px`, async ({
    page,
  }) => {
    for (const width of WIDTHS)
      for (const colorScheme of SCHEMES) {
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
        await walk(page, path, `${path} ${colorScheme} ${width}`);
      }
  });
  for (const colorScheme of SCHEMES)
    test(`${path} scrolls not sideways and every target is at least 24 × 24 px, ${colorScheme}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      await fits390(page, path);
    });
  test(`${path} passes axe at 390 px, light and dark`, async ({ page }) => {
    await axe390(page, path);
  });
}

/** Stops each category's walk must meet by name, so a walk that met none of its parts fails. */
const NAMED: Record<keyof typeof CATEGORIES, string[]> = {
  foundations: ['Show the sample', 'Show a failure'],
  'buttons-and-fields': ['Make it busy', 'Create project', 'Software team'],
  'layout-and-shell': ['Not there, with the way back', 'Members'],
  controls: ['Only these', 'Person to add', 'Search or jump to'],
  settings: ['Move Bug up', 'Grey dashed ring', 'Restore DSP-221', 'Start Ideas for Depot floor'],
  issue: ['Link an issue', 'Close the preview'],
  backlog: ['Move FLT-531', 'Plan the first sprint', 'Save as a view'],
  board: ['Show the Done column', 'Move FLT-527'],
  ideas: ['Put in an idea', 'Post', 'Find an idea'],
  'for-you': ['Retry queue stalls after 200 photos'],
  code: ['Open #133 on GitHub'],
  connect: ['Download for Claude Desktop', 'Copy the line', 'Revoke'],
  help: ['Plan and ship a release', 'Search every category', 'opens larger'],
  support: [
    'Lena P.',
    'Back to wilco',
    'Route export leaves out the last stop',
    'Ask about Dispatch',
    'route-export-14-12.csv',
    'Attach files',
    'Try again',
    'Team members: sign in with Google',
  ],
};

// The busy buttons of every category, in each page's order: a part that turns busy shows here, on its category's page.
const BUSY: Record<string, (string | RegExp)[]> = {
  'buttons-and-fields': ['Saving', 'Saving a line', 'Saving a ghost'],
  controls: ['Revoking'],
  // Settings, Deleted issues: a row busy restoring (deleted issues plan task 2.7).
  settings: ['Restore'],
  // The composer sending (comments plan Task 3.9): Comment with its key cap, whose keys differ by platform.
  issue: [/^Comment/],
  // The Ideas composer posting (ideas plan task 3.1): Post with its ↵ key cap.
  ideas: ['Post↵'],
};

/** Shows every motion a category's page has: its parts' own, and the ones on demand: on Buttons and fields a busy button past its wait (the spinner), on Foundations the enter sample and the toast. */
export async function startEverything(page: Page, category: string) {
  await page.goto(`/styleguide/${category}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
  if (category === 'buttons-and-fields')
    await page.getByRole('button', { name: 'Make it busy' }).click();
  if (category === 'foundations') {
    await page.getByRole('button', { name: 'Show the sample' }).click();
    await page.getByRole('button', { name: 'Show a failure' }).click();
  }
}

/** Saves a screenshot per styleguide section, or of a whole sample page, into the test's output and the report. */
async function shoot(page: Page, testInfo: TestInfo, width: number, category: string) {
  await page.setViewportSize({ width, height: 900 });
  for (const colorScheme of SCHEMES) {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await page.goto(`/styleguide/${category}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    await page.waitForTimeout(400);
    const sections = page.locator('app-styleguide > section');
    const count = await sections.count();
    expect(count).toBe(CATEGORIES[category as keyof typeof CATEGORIES].length);
    for (let i = 0; i < count; i++) {
      const id = (await sections.nth(i).getAttribute('aria-labelledby')) ?? `section-${i}`;
      const path = testInfo.outputPath(`${id}-${colorScheme}-${width}.png`);
      await sections.nth(i).screenshot({ path });
      await testInfo.attach(`${id} ${colorScheme} ${width}`, { path, contentType: 'image/png' });
    }
    // The page-level samples go with the page layout's category, which links them.
    if (category !== 'layout-and-shell') continue;
    for (const sample of SAMPLES) {
      await page.goto(`/styleguide/pages/${sample}`);
      await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
      await page.waitForTimeout(400);
      const path = testInfo.outputPath(`page-${sample}-${colorScheme}-${width}.png`);
      await page.screenshot({ path, fullPage: true });
      await testInfo.attach(`page ${sample} ${colorScheme} ${width}`, {
        path,
        contentType: 'image/png',
      });
    }
  }
}

/** Every check a category's page takes, on that page alone. */
export function categoryChecks(category: Category) {
  const path = `/styleguide/${category}`;
  const headings: readonly string[] = CATEGORIES[category];
  const first = headings[0] ?? '';

  test(`the ${category} page draws its sections and passes axe in light and dark`, async ({
    page,
  }) => {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    await expect(page.locator('app-styleguide > section > h2').first()).toHaveText(first);
    expect(await page.locator('app-styleguide > section > h2').allTextContents()).toEqual(headings);
    // The skeleton shows once the wait has lasted: scan it in sight.
    await page.waitForTimeout(500);
    await checkAccessibility(page, `the ${category} page`);
  });

  for (const width of WIDTHS)
    for (const colorScheme of SCHEMES)
      test(`every stop of the ${category} page takes focus in order with a visible ring, ${colorScheme} at ${width} px`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
        const stops = await walk(page, path, `${category} ${colorScheme} ${width}`);
        // Not vacuous: the walk met the parts by name.
        const seen = stops.map((stop) => stop.name);
        for (const name of NAMED[category])
          expect(
            seen.some((stop) => stop.includes(name)),
            name,
          ).toBe(true);
      });

  for (const colorScheme of SCHEMES)
    test(`the ${category} page scrolls not sideways and every target is at least 24 × 24 px, ${colorScheme}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      await fits390(page, path);
    });

  test(`the ${category} page passes axe at 390 px, light and dark`, async ({ page }) => {
    await axe390(page, path);
  });

  test(`nothing moves under reduced motion on the ${category} page`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await startEverything(page, category);
    expect(await moving(page)).toEqual([]);
    // The final state is the same: the sample, the toast, and after the wait the spinner, frozen as a three-quarter ring.
    if (category === 'foundations') {
      await expect(page.getByText('A part that enters and leaves')).toBeVisible();
      await expect(page.locator('app-toasts').getByRole('alert')).toBeVisible();
    }
    await page.waitForTimeout(400);
    if (category === 'buttons-and-fields') {
      const spinner = await page
        .getByRole('button', { name: 'Create project' })
        .evaluate((button) => {
          const style = getComputedStyle(button, '::after');
          return { opacity: style.opacity, animation: style.animationName };
        });
      expect(spinner).toEqual({ opacity: '1', animation: 'wl-fade-in' });
    }
    expect(await moving(page)).toEqual([]);
  });

  test(`every busy button on the ${category} page shows its spinner once the wait has lasted`, async ({
    page,
  }) => {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    // Past the wait, and past the spinner's fade-in (a page with more parts starts it a little later).
    await page.waitForTimeout(500);
    await page.evaluate(() =>
      Promise.all(
        document
          .getAnimations()
          .filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity)
          .map((animation) => animation.finished.catch(() => undefined)),
      ),
    );
    const busy = await page.locator('.wl-btn[aria-busy="true"]').evaluateAll((buttons) =>
      buttons.map((button) => {
        const ring = getComputedStyle(button, '::after');
        return {
          name: button.textContent?.trim(),
          ring: ring.borderTopColor,
          shown: ring.opacity,
          label: getComputedStyle(button).webkitTextFillColor,
          // A key cap goes with the label, so no empty cap stands beside the spinner.
          cap: getComputedStyle(button.querySelector('app-key-cap') ?? button).opacity,
        };
      }),
    );
    expect(busy.map((button) => button.name)).toEqual(
      (BUSY[category] ?? []).map((name) =>
        typeof name === 'string' ? name : expect.stringMatching(name),
      ),
    );
    for (const button of busy) {
      expect(button, button.name).toMatchObject({ shown: '1', label: 'rgba(0, 0, 0, 0)' });
      if (button.name?.startsWith('Comment')) expect(button.cap, button.name).toBe('0');
      expect(button.ring, button.name).not.toBe('rgba(0, 0, 0, 0)');
    }
  });

  test(`the ${category} page's fields and line buttons keep an edge in a forced-colours theme`, async ({
    page,
  }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await page.goto(path);
    // The styleguide is a lazy route: read the controls once it has rendered, not the empty shell (0 matched once in a full run).
    await expect(page.locator('app-styleguide > section > h2').first()).toHaveText(first);
    const edges = await page
      .locator('#styleguide-sizes .wl-btn--line, .wl-input')
      .evaluateAll((controls) => controls.map((control) => getComputedStyle(control).outlineStyle));
    // Buttons and fields holds the size samples' line buttons and the field samples: not vacuous there.
    if (category === 'buttons-and-fields') expect(edges.length).toBeGreaterThan(3);
    expect(edges.filter((edge) => edge !== 'solid')).toEqual([]);
  });

  for (const width of WIDTHS)
    test(`every section of the ${category} page at ${width} px, light and dark, motion reduced, saved for the report, not compared`, async ({
      page,
    }, testInfo) => {
      await shoot(page, testInfo, width, category);
    });
}
