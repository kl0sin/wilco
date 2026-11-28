import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import { SAMPLES } from './samples.js';

// Step 13 of docs/design/design-system.md 10: every wave A part in the styleguide, walked with the keyboard and fitted into 390 px, in light and dark.

const PAGES = ['/styleguide', ...SAMPLES.map((sample) => `/styleguide/pages/${sample}`)];
const SCHEMES = ['light', 'dark'] as const;
const WIDTHS = [1280, 390] as const;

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
      // A radio drawn by its tile, or a link stretched over its row (a board card and a done panel row too): the part the eye follows is the tile, row or card.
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

/** What the focused element shows: its walk index, whether it matches :focus-visible, and the ring the eye sees: its own when it is visible and outlined, otherwise the one on the tile (label) or row that draws it. Nothing further up counts. */
const focused = (page: Page) =>
  page.evaluate(() => {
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
    // A board card and a done panel row ring the whole card or row when their stretched link has focus (design-system.md 5.3).
    const ring =
      own ?? outline(node.closest('label, .wl-row, app-board-card, app-board-done-panel .row'));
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
      // The description editor’s text, the command menu’s field, the link picker’s field, the Ideas adder’s field and the update composer’s field show focus with their caret in the signal colour alone (the owner’s ruling, command menu design invariant 6; links design "The picker"; ideas design "Putting an idea in" and "The web: the composer"): no ring by design.
      caret:
        (node.isContentEditable && getComputedStyle(node).caretColor !== 'rgba(0, 0, 0, 0)') ||
        (node.matches(
          '.wl-command-menu [role="combobox"], app-link-picker [role="combobox"], app-idea-adder input, app-update-composer textarea',
        ) &&
          getComputedStyle(node).caretColor === resolve('var(--accent)')),
      ring,
      expected,
    };
  });

/** Opens a page with nothing focused yet, so the first Tab lands on the first stop, once what enters has entered (a part in its first frame is still transparent and shows no ring). */
async function open(page: Page, path: string) {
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
  for (const stop of stops) {
    await page.keyboard.press('Tab');
    const now = await focused(page);
    expect(now, `${label}: Tab ${stop.index} (${stop.name}) left the page`).not.toBeNull();
    reached.push(now?.walk ?? 'none');
    expect(now?.visible, `${label}: ${stop.name} matches :focus-visible`).toBe(true);
    if (now?.caret) continue;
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

test.describe('keyboard walk', () => {
  for (const width of WIDTHS)
    for (const colorScheme of SCHEMES)
      test(`every stop of the styleguide takes focus in order with a visible ring, ${colorScheme} at ${width} px`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
        const stops = await walk(page, '/styleguide', `styleguide ${colorScheme} ${width}`);
        // Not vacuous: the walk met the parts by name.
        expect(stops.length).toBeGreaterThan(40);
        const names = stops.map((stop) => stop.name);
        for (const name of [
          'Make it busy',
          'Create project',
          'Software team',
          'Show a failure',
          'Move Bug up',
          'Grey dashed ring',
          'Move FLT-531',
          'Plan the first sprint',
        ])
          expect(
            names.some((stop) => stop.includes(name)),
            name,
          ).toBe(true);
      });

  test('every page-level sample takes focus in order with a visible ring, light and dark, 1280 and 390 px', async ({
    page,
  }) => {
    for (const path of PAGES.slice(1))
      for (const width of WIDTHS)
        for (const colorScheme of SCHEMES) {
          await page.setViewportSize({ width, height: 900 });
          await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
          await walk(page, path, `${path} ${colorScheme} ${width}`);
        }
  });
});

test.describe('keys', () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
  });

  /** Tabs until the element named `name` (by role) has focus, at most the whole page (about 390 stops before "Show a failure" since the comment samples; the cap leaves room). */
  async function tabTo(page: Page, role: 'button' | 'link' | 'radio' | 'textbox', name: string) {
    const target = page.getByRole(role, { name, exact: true }).first();
    for (let i = 0; i < 1000; i++) {
      if (await target.evaluate((node) => node === document.activeElement)) return target;
      await page.keyboard.press('Tab');
    }
    throw new Error(`Tab never reached the ${role} ${name}`);
  }

  test('Space and Enter press a toggle button, and the busy submit keeps its place in the walk and sends nothing', async ({
    page,
  }) => {
    await open(page, '/styleguide');
    const sent = page.locator('#styleguide-sent');
    // Not busy, Space on the submit sends the form once: the count can move.
    const submit = await tabTo(page, 'button', 'Create project');
    await page.keyboard.press('Space');
    await expect(sent).toHaveText('Forms sent: 1');
    await page.keyboard.press('Tab');
    const toggle = page.getByRole('button', { name: 'Make it busy' });
    await expect(toggle).toBeFocused();
    await page.keyboard.press('Space');
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Enter');
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await page.keyboard.press('Enter');
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    // Busy, the submit button is aria-disabled, not disabled: Shift+Tab still reaches it, and Space and Enter send nothing.
    await page.keyboard.press('Shift+Tab');
    await expect(submit).toBeFocused();
    await expect(submit).toHaveAttribute('aria-busy', 'true');
    await page.keyboard.press('Space');
    await page.keyboard.press('Enter');
    // Turning busy off renders the page again, so the count read after it is the settled one.
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await expect(sent).toHaveText('Forms sent: 1');
  });

  test('arrows move the choice between radio tiles, and Tab leaves the group in one step', async ({
    page,
  }) => {
    await open(page, '/styleguide');
    const software = await tabTo(page, 'radio', 'Software team');
    const simple = page.getByRole('radio', { name: 'Simple' });
    await expect(software).toBeChecked();
    await page.keyboard.press('ArrowDown');
    await expect(simple).toBeChecked();
    await expect(simple).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(software).toBeChecked();
    await page.keyboard.press('ArrowLeft');
    await expect(simple).toBeChecked();
    await page.keyboard.press('ArrowUp');
    await expect(software).toBeChecked();
    await page.keyboard.press('Space');
    await expect(software).toBeChecked();
    await page.keyboard.press('Tab');
    await expect(simple).not.toBeFocused();
    await expect(software).not.toBeFocused();
  });

  test('Space and Enter show and hide the enter sample', async ({ page }) => {
    await open(page, '/styleguide');
    await tabTo(page, 'button', 'Show the sample');
    await page.keyboard.press('Space');
    await expect(page.getByText('A part that enters and leaves')).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(page.getByText('A part that enters and leaves')).toHaveCount(0);
  });

  test('a toast opens from the keyboard, its Dismiss is reached with Tab, rings in on-ink, and closes it with Enter', async ({
    page,
  }) => {
    await open(page, '/styleguide');
    await tabTo(page, 'button', 'Show a failure');
    await page.keyboard.press('Enter');
    await expect(page.locator('app-toasts').getByRole('alert')).toContainText(
      'Your change was not saved.',
    );
    await tabTo(page, 'button', 'Dismiss');
    // Read once the toast has entered: while it fades in it is transparent, and a transparent part shows no ring.
    await expect
      .poll(async () => {
        const now = await focused(page);
        return now?.ring?.color === now?.expected && now?.ring?.width;
      })
      .toBeGreaterThanOrEqual(2);
    await page.keyboard.press('Enter');
    await expect(page.locator('app-toasts').getByRole('alert')).toHaveCount(0);
  });

  test('Enter follows a link, and focus lands on the new page’s heading', async ({ page }) => {
    await open(page, '/styleguide');
    await tabTo(page, 'link', 'Not there, with the way back');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/styleguide\/pages\/missing$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Project not found' })).toBeFocused();
    // The way back is the next stop after the heading.
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'All projects' })).toBeFocused();
  });

  test('Try again is reached and pressed from the keyboard; while it retries it stays focusable', async ({
    page,
  }) => {
    await open(page, '/styleguide/pages/failed');
    const again = await tabTo(page, 'button', 'Try again');
    await expect(page.getByText('Tries so far: 0')).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(page.getByText('Tries so far: 1')).toBeVisible();
    await page.keyboard.press('Space');
    await expect(page.getByText('Tries so far: 2')).toBeVisible();
    await expect(again).toBeFocused();
    await open(page, '/styleguide/pages/retrying');
    const busy = await tabTo(page, 'button', 'Try again');
    await expect(busy).toHaveAttribute('aria-busy', 'true');
  });
});

test.describe('390 px', () => {
  for (const colorScheme of SCHEMES)
    test(`no page scrolls sideways and every target is at least 24 × 24 px, ${colorScheme}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      for (const path of PAGES) {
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
              // What the pointer hits: a native radio's label takes its click, and a row link is stretched over its row (a board card's over the card, a done panel row's over the row).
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
    });

  test('the stage sample’s card takes the sign-in card’s narrow padding at 390 px', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, '/styleguide/pages/stage');
    const padding = await page.locator('app-stage .wl-card').evaluate((card) => {
      const style = getComputedStyle(card);
      return [style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft];
    });
    expect(padding).toEqual(['28px', '20px', '24px', '20px']);
  });

  test('the styleguide and every sample pass axe at 390 px, light and dark', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    for (const path of PAGES) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
      // Skeletons and busy spinners show once the wait has lasted: scan them in sight.
      await page.waitForTimeout(500);
      await checkAccessibility(page, `${path} at 390 px`);
    }
    await page.emulateMedia({ colorScheme: 'light' });
  });
});

/** Saves a screenshot per styleguide section, or of a whole sample page, into the test's output and the report. */
async function shoot(page: Page, testInfo: TestInfo, width: number) {
  await page.setViewportSize({ width, height: 900 });
  for (const colorScheme of SCHEMES) {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await page.goto('/styleguide');
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    await page.waitForTimeout(400);
    const sections = page.locator('app-styleguide > section');
    const count = await sections.count();
    expect(count).toBeGreaterThan(5);
    for (let i = 0; i < count; i++) {
      const id = (await sections.nth(i).getAttribute('aria-labelledby')) ?? `section-${i}`;
      const path = testInfo.outputPath(`${id}-${colorScheme}-${width}.png`);
      await sections.nth(i).screenshot({ path });
      await testInfo.attach(`${id} ${colorScheme} ${width}`, { path, contentType: 'image/png' });
    }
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
      await open(page, '/styleguide');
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
      await open(page, '/styleguide');
      padding.push(
        await page.locator(card).evaluate((node) => getComputedStyle(node).paddingInlineStart),
      );
    }
    expect(padding).toEqual(['16px', '24px']);
  });
});

test.describe('screenshots, saved for the report, not compared', () => {
  for (const width of WIDTHS)
    test(`every section and sample at ${width} px, light and dark, motion reduced`, async ({
      page,
    }, testInfo) => {
      await shoot(page, testInfo, width);
    });
});
