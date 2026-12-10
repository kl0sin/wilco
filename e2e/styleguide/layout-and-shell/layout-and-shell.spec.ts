import { expect, test } from '@playwright/test';
import { checkAccessibility } from '../../accessibility.js';
import { catchMotion, caught, moving } from '../../motion.js';
import { categoryChecks, open, pageChecks, tabTo } from '../checks.js';
import { SAMPLES } from '../samples.js';

// The styleguide's layout-and-shell page (/styleguide/layout-and-shell): the checks every page takes, then its own.
categoryChecks('layout-and-shell');

test('every page-level sample has one h1, passes axe in light and dark, and fits 390 px', async ({
  page,
}) => {
  for (const sample of SAMPLES) {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`/styleguide/pages/${sample}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    // The loading sentence and the skeleton show only once the wait has lasted: scan them in sight.
    await page.waitForTimeout(500);
    await checkAccessibility(page, `the ${sample} sample`);
    await page.setViewportSize({ width: 390, height: 844 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
      `${sample} at 390 px`,
    ).toBeLessThanOrEqual(390);
  }
  await page.emulateMedia({ colorScheme: 'light' });
});

test('the page header puts its actions under the heading below 640 px, beside it above', async ({
  page,
}) => {
  const actionsBelow = async () =>
    page.evaluate(() => {
      // The heading's column: the h1 and its lead.
      const heading = document.querySelector('h1')?.parentElement?.getBoundingClientRect();
      const action = [...document.querySelectorAll('a')]
        .find((link) => link.textContent?.trim() === 'New project')
        ?.getBoundingClientRect();
      return !!heading && !!action && action.top >= heading.bottom;
    });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/styleguide/pages/header');
  // The sample renders after the route resolves: measure it once it is there.
  await expect(page.locator('app-page-header [actions]')).toHaveCount(2);
  expect(await actionsBelow()).toBe(false);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(actionsBelow).toBe(true);
});

test('with a long heading at 1280 px the actions keep one row, the help last, and end at the content edge', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/styleguide/pages/header');
  // The sample renders after the route resolves: measure it once it is there. The screen's help button (help prototype) is the row's last control.
  await expect(page.locator('app-page-header [actions], app-page-header .help')).toHaveCount(3);
  const row = await page.evaluate(() => {
    const header = document.querySelector('app-page-header')?.getBoundingClientRect();
    const actions = [
      ...document.querySelectorAll('app-page-header [actions], app-page-header .help'),
    ].map((action) => action.getBoundingClientRect());
    return {
      count: actions.length,
      // One row by the controls' middles: the help is an icon button, shorter than the actions.
      rows: new Set(actions.map((action) => Math.round(action.top + action.height / 2))).size,
      end: Math.round(Math.max(...actions.map((action) => action.right))),
      edge: Math.round(header?.right ?? 0),
    };
  });
  expect(row).toEqual({ count: 3, rows: 1, end: row.edge, edge: row.edge });
});

test('the missing state keeps the lead’s gap under the heading, as the page header does', async ({
  page,
}) => {
  const gap = () =>
    page.evaluate(() => {
      const h1 = document.querySelector('h1')?.getBoundingClientRect();
      const lead = document.querySelector('p.wl-lead, .wl-lead > p')?.getBoundingClientRect();
      return h1 && lead ? Math.round(lead.top - h1.bottom) : null;
    });
  // Measured at rest: the missing state's lead enters with a small rise.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  // Each sample renders after its route resolves: poll until the h1 and the lead are both there.
  await page.goto('/styleguide/pages/header');
  await expect.poll(gap).toBe(8);
  await page.goto('/styleguide/pages/missing');
  await expect.poll(gap).toBe(8);
});

test('the split puts its aside beside the main column, and under it below 900 px', async ({
  page,
}) => {
  const places = () =>
    page.evaluate(() => {
      const main = document.querySelector('app-split [main]')?.getBoundingClientRect();
      const aside = document.querySelector('app-split [aside]')?.getBoundingClientRect();
      return main && aside
        ? { beside: aside.left >= main.right, under: aside.top >= main.bottom }
        : null;
    });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/styleguide/layout-and-shell');
  // The page renders after its route resolves: poll until the split is there.
  await expect.poll(places).toEqual({ beside: true, under: false });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(places).toEqual({ beside: false, under: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('the skeleton waits, then shimmers; under reduced motion it waits and stands still', async ({
  page,
}) => {
  const skeleton = page.locator('.wl-skeleton').first();
  // The fade-in's own clock, not the test's: it is paused and set just before its delay ends and just after it, so a busy machine cannot outrun --delay-busy. Only the fade-in is paused, so a shimmer still runs where it would.
  const look = () =>
    skeleton.evaluate((node) => {
      const fade = node
        .getAnimations()
        .find((animation) => (animation as CSSAnimation).animationName === 'wl-fade-in');
      const timing = fade?.effect?.getComputedTiming();
      const opacityAt = (time: number) => {
        fade?.pause();
        if (fade) fade.currentTime = time;
        return getComputedStyle(node).opacity;
      };
      const delay = Number(timing?.delay);
      return {
        waits: delay > 0,
        before: opacityAt(delay - 1),
        after: opacityAt(delay + Number(timing?.activeDuration)),
        animations: node
          .getAnimations()
          .map((animation) => (animation as CSSAnimation).animationName),
      };
    });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/styleguide/pages/loading');
  expect(await look()).toEqual({
    waits: true,
    before: '0',
    after: '1',
    animations: ['wl-fade-in', 'wl-shimmer'],
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/styleguide/pages/loading');
  expect(await look()).toEqual({
    waits: true,
    before: '0',
    after: '1',
    animations: ['wl-fade-in'],
  });
  expect(await moving(page)).toEqual([]);
});

test('the empty, failed and missing states arrive without moving under reduced motion', async ({
  page,
}) => {
  // Each state's enter is caught as it starts, with the page (the listener goes in before the page's scripts), and read on its own clock: a busy machine cannot hurry past it.
  const state = 'app-empty-state, app-page-state';
  await page.addInitScript(catchMotion, {
    target: 'app-empty-state .wl-enter, app-page-state .wl-enter',
    name: 'wl-enter',
    within: state,
  });
  // What moves and will end: the empty state's stage keeps its backdrop's loops going while it is shown (empty-states take A); under reduced motion they stand still, which the loop below checks.
  const ending = () =>
    page.evaluate(() =>
      document
        .getAnimations()
        .filter(
          (animation) =>
            animation.playState === 'running' &&
            Number(animation.effect?.getTiming().duration) > 1 &&
            animation.effect?.getTiming().iterations !== Infinity,
        )
        .map((animation) => (animation as CSSAnimation).animationName ?? 'transition'),
    );
  const arrival = async () => {
    await expect.poll(() => caught(page)).not.toBeNull();
    await expect.poll(ending).toEqual([]);
    return {
      ...(await caught(page))!,
      settled: await page.evaluate(
        () =>
          (window as unknown as { caughtTarget: Element }).caughtTarget.getBoundingClientRect().top,
      ),
      motions: await page.evaluate(
        () => (window as unknown as { motions: { name: string; duration: number }[] }).motions,
      ),
    };
  };
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const sample of ['empty', 'failed', 'missing']) {
    await page.goto(`/styleguide/pages/${sample}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const { at, settled, motions } = await arrival();
    expect(await moving(page), sample).toEqual([]);
    // Nothing in the state lasts longer than the 0.01 ms the reduced-motion tokens leave, and its box stands where it settles from the first frame drawn.
    expect(
      motions.filter((motion) => motion.duration > 1),
      sample,
    ).toEqual([]);
    expect(
      at.map((point) => [point.y, point.top - settled]),
      sample,
    ).toEqual([
      [0, 0],
      [0, 0],
      [0, 0],
    ]);
  }
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/styleguide/pages/empty');
  // Without the preference it enters: up from 4 px lower, faded in, for --dur-base.
  const { at, duration, settled } = await arrival();
  expect(duration).toBe(180);
  expect(at.map((point) => [point.y, point.top - settled, point.opacity])).toEqual([
    [4, 4, 0],
    [expect.any(Number), expect.any(Number), expect.any(Number)],
    [0, 0, 1],
  ]);
  expect(at[1].y).toBeGreaterThan(0);
  expect(at[1].y).toBeLessThan(4);
});

test('the first and last rows of a list card round with it, so its clip never cuts their ring', async ({
  page,
}) => {
  await page.goto('/styleguide/layout-and-shell');
  const radii = await page
    .locator('.wl-list')
    .first()
    .evaluate((list) => {
      const rows = [...list.querySelectorAll(':scope > .wl-row')];
      const corner = (node: Element | undefined, side: 'Top' | 'Bottom') =>
        node ? getComputedStyle(node)[`border${side}LeftRadius`] : 'none';
      return {
        rows: rows.length > 2,
        card: corner(list, 'Top'),
        firstTop: corner(rows[0], 'Top'),
        firstBottom: corner(rows[0], 'Bottom'),
        lastBottom: corner(rows.at(-1), 'Bottom'),
      };
    });
  expect(radii).toEqual({
    rows: true,
    card: '16px',
    firstTop: '16px',
    firstBottom: '0px',
    lastBottom: '16px',
  });
});

test('the sidebar: every item one 36 px box on one axis, open and folded, the words at its edge, nothing moving up or down; the folded beacon unfolds on hover and focus', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, '/styleguide/layout-and-shell');
  // Each box, glyph and label against the sample's own corner (the app's sidebar starts at x 0).
  const geometry = (rail: string) =>
    page.locator(`.shell-sample[data-rail="${rail}"]`).evaluate((sample) => {
      const at = sample.getBoundingClientRect();
      return [...sample.querySelectorAll('.wl-box')].map((box) => {
        const b = box.getBoundingClientRect();
        const glyph = box.querySelector('svg')!.getBoundingClientRect();
        const words = box.parentElement?.querySelector(':scope > .wl-nav-label, :scope > .wl-word');
        return {
          x: b.left - at.left,
          y: Math.round(b.top - at.top),
          size: [b.width, b.height],
          centre: glyph.left + glyph.width / 2 - at.left,
          glyph: glyph.width,
          words: words ? words.getBoundingClientRect().left - at.left : null,
        };
      });
    });
  const opened = await geometry('open');
  const folded = await geometry('folded');
  expect(opened).toHaveLength(8);
  for (const box of [...opened, ...folded]) {
    expect(box).toMatchObject({ x: 14, size: [36, 36], centre: 32 });
    expect([16, 24]).toContain(box.glyph);
  }
  expect(folded.map((box) => box.y)).toEqual(opened.map((box) => box.y));
  expect(opened.flatMap((box) => (box.words === null ? [] : [box.words]))).toEqual(
    Array(8).fill(50),
  );
  // Folded, from the search down: rows 2 apart, and one 28 px slot (2 + 28 + 2) between groups.
  const gaps = folded
    .slice(2)
    .map((box, i) => box.y - folded[i + 1]!.y - 36)
    .filter((gap) => gap !== 2);
  expect(gaps).toEqual([32, 32]);
  const shut = page.locator('.shell-sample[data-rail="folded"] .wl-fold-shut');
  const beacon = page.locator('.shell-sample[data-rail="folded"] .wl-beacon');
  await expect(shut.locator('app-icon')).toHaveCSS('opacity', '0');
  await expect(beacon).toHaveCSS('opacity', '1');
  await shut.hover();
  await expect(shut.locator('app-icon')).toHaveCSS('opacity', '1');
  await expect(beacon).toHaveCSS('opacity', '0');
  await page.mouse.move(0, 0);
  await expect(beacon).toHaveCSS('opacity', '1');
  // The next stop after the open sample's last row (the open sample's own Unfold is inert).
  await page.locator('.shell-sample[data-rail="open"] .wl-nav-link').last().focus();
  await page.keyboard.press('Tab');
  await expect(shut).toBeFocused();
  await expect(shut.locator('app-icon')).toHaveCSS('opacity', '1');
  await expect(beacon).toHaveCSS('opacity', '0');
});

// Connect and people design, option A: until the person's first assistant connects, Connect's words are in ink and its beacon's inner, then outer, waves dim and come back; opacity only, at rest under reduced motion.
test('Connect sends until an assistant connects, opacity only, and rests under reduced motion', async ({
  page,
}) => {
  await open(page, '/styleguide/layout-and-shell');
  const row = page.locator('.shell-sample[data-rail="open"] .wl-sends');
  await expect(row).toHaveAccessibleName('Connect your assistant, not connected yet');
  const waves = () =>
    row.locator('.wl-box path').evaluateAll((paths) =>
      paths.map((path) => {
        const style = getComputedStyle(path);
        return [style.animationName, style.animationDuration];
      }),
    );
  expect(await waves()).toEqual([
    ['none', '0s'],
    ['wl-send-in', '5s'],
    ['wl-send-out', '5s'],
  ]);
  const plain = page.locator('.shell-sample[data-rail="open"] .wl-nav-link').nth(3);
  const ink = await row.evaluate((node) => getComputedStyle(node).color);
  expect(await plain.evaluate((node) => getComputedStyle(node).color)).not.toBe(ink);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect((await waves()).map(([name]) => name)).toEqual(['none', 'none', 'none']);
  expect(await row.evaluate((node) => getComputedStyle(node).color)).toBe(ink);
});

test.describe('keys', () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
  });

  test('Enter follows a link, and focus lands on the new page’s heading', async ({ page }) => {
    await open(page, '/styleguide/layout-and-shell');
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

// The page-level samples, each a page of its own that the page layout links.
for (const sample of SAMPLES) pageChecks(`/styleguide/pages/${sample}`);
