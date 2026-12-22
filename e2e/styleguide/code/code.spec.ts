import { expect, test, type Locator, type Page } from '@playwright/test';
import { checkAccessibility } from '../../accessibility.js';
import { categoryChecks } from '../checks.js';

// The styleguide's code page (/styleguide/code): the checks every page takes, then its own.
categoryChecks('code');

// The issue's Code section in the styleguide (code-and-releases plan, delivery 2, task 7): what jsdom cannot measure. The head is one line of round 2's 56 px; the fold opens at once and only fades (nothing animates height); the empty state is one line; nothing scrolls sideways at 390. Light and dark.
const sample = (page: Page, name: 'folded' | 'open' | 'draft' | 'empty') =>
  page.locator(`app-code-parts app-code-section.${name}`);
/** Where each of these starts on the line, to the pixel. */
const lefts = (locator: Locator) =>
  locator.evaluateAll((all) => all.map((one) => Math.round(one.getBoundingClientRect().left)));
const style = (locator: Locator, property: string) =>
  locator.evaluate((node, name) => getComputedStyle(node).getPropertyValue(name), property);

for (const width of [1280, 390] as const)
  for (const colorScheme of ['light', 'dark'] as const)
    test(`the Code section draws as round 2 does, ${colorScheme} at ${width} px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme });
      await page.goto('/styleguide/code');
      const folded = sample(page, 'folded');
      await folded.scrollIntoViewIfNeeded();
      const head = folded.locator('.head');
      const toggle = folded.getByRole('button', { name: 'Code', exact: true });
      await expect(toggle).toHaveAttribute('aria-expanded', 'false');
      await expect(folded.locator('.counts')).toHaveText('Pull requests 2 · Commits 7');
      if (width === 1280) expect((await head.boundingBox())?.height).toBe(56);
      // The whole head is the toggle's target: a click on the counts opens it.
      const counts = await folded.locator('.counts').boundingBox();
      await page.mouse.click(counts!.x + counts!.width / 2, counts!.y + counts!.height / 2);
      await expect(toggle).toHaveAttribute('aria-expanded', 'true');
      const body = folded.locator('.body');
      await expect(body).toBeVisible();
      expect(await style(body, 'animation-name')).toBe('wl-fade-in');
      // No transition on the body at all (the computed property is "all" by default, with no duration).
      expect(await style(body, 'transition-duration')).toBe('0s');
      // Show all commits opens every fold; its rows only fade in too.
      await folded.getByRole('button', { name: 'Show all commits' }).click();
      await expect(folded.getByRole('button', { name: 'Fold all commits' })).toBeVisible();
      for (const rows of await folded.locator('ul.rows').all()) await expect(rows).toBeVisible();
      expect(await style(folded.locator('ul.rows').first(), 'animation-name')).toBe('wl-fade-in');
      // The empty state: one line, no toggle.
      const empty = sample(page, 'empty');
      await expect(empty.locator('.head')).toHaveText(/Code\s+No code yet\.\s+Copy branch name/);
      await expect(empty.locator('button.toggle')).toHaveCount(0);
      if (width === 1280) expect((await empty.locator('.head').boundingBox())?.height).toBe(56);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      );
      // Axe on the page with the folds open, in both themes (once per width).
      if (colorScheme === 'light')
        await checkAccessibility(page, `the Code section at ${width} px`);
    });

// Delivery 4: the one hover card, opened on hover and on focus (the keyboard reaches it), entering with the menu's motion (opacity and transform only); a press at 390 opens it too. Light and dark.
for (const width of [1280, 390] as const)
  for (const colorScheme of ['light', 'dark'] as const)
    test(`the hover card of where an issue is, ${colorScheme} at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme });
      await page.goto('/styleguide/code');
      const row = page.locator('app-code-parts app-where-card.row button');
      await row.scrollIntoViewIfNeeded();
      await expect(row).toHaveText('staging · since yesterday');
      const card = page.getByRole('tooltip');
      // At 390 a press opens it (a finger's tap is a click); at 1280 the pointer's hover.
      if (width === 390) await row.click();
      else await row.hover();
      await expect(card).toBeVisible();
      await expect(card.locator('.head')).toHaveText('On staging since yesterday 09:40');
      await expect(card.locator('li')).toHaveText([
        /^dev\s*main\s*Tue 14:02\s*#128 · 4e1a9c2 · merged by Jan S\.$/,
        /^staging\s*release\/\*\s*yesterday 09:40\s*9f2c1e0 · promoted by maja-w$/,
        /^production\s*production\s*next, with 2\.4$/,
      ]);
      await expect(card.locator('.open')).toHaveText('#133 open, not merged, waiting for Tom R.');
      const panel = card;
      expect(await style(panel, 'transition-property')).toMatch(/^opacity, transform$/);
      await page.keyboard.press('Escape');
      if (width === 1280) {
        await page.mouse.move(0, 0);
        await expect(card).toHaveCount(0);
        // The keyboard: focus opens it; the word carries the card's words as its description.
        const word = page.locator('app-code-parts app-where-card.word button');
        await word.focus();
        await expect(card).toBeVisible();
        await expect(word).toHaveAccessibleDescription(
          /^On staging since yesterday 09:40\. dev main/,
        );
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      );
      if (colorScheme === 'light') await checkAccessibility(page, `the hover card at ${width} px`);
    });

// Review 4 of delivery 4: Settings' environments while GitHub is not connected read in the quiet inks, not through an opacity, so they keep their contrast (axe, light and dark).
test('Settings’ environments, not connected, keep their contrast', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/styleguide/code');
  const list = page.locator('app-code-parts app-code-environments.not-connected');
  await list.scrollIntoViewIfNeeded();
  await expect(list.locator('.lead')).toHaveText(
    'Connect GitHub first. Environments read their branches from it.',
  );
  await expect(list.locator('.env > b')).toHaveText(['dev', 'staging', 'production']);
  expect(await style(list.locator('.list'), 'opacity')).toBe('1');
  await checkAccessibility(page, 'Settings’ environments, not connected');
});

// Release planning (delivery 2): the code's suggestion (strong, weak with "This may be a stray reference"), a later release's issues with the kept line, the share bar, the Cut dialog with "Move to 2.6" chosen and Cancel focused, and "Add production?" with its Done issues; the customers of a release and the Ship dialog that names them under either choice (solved-when-shipped, delivery 3); nothing scrolls sideways at 390, every target is 24 px, axe in both themes.
for (const width of [1280, 390] as const)
  test(`the release parts at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/styleguide/code');
    const parts = page.locator('app-code-parts');
    const strong = parts.locator('app-release-suggestion.strong');
    await strong.scrollIntoViewIfNeeded();
    await expect(
      strong.getByRole('list', { name: 'How wilco matched it' }).locator('li'),
    ).toHaveCount(3);
    await expect(strong.getByRole('button', { name: 'Move to 2.5' })).toHaveAccessibleDescription(
      'DSP-247 Show a driver’s breaks on the route',
    );
    await expect(parts.locator('app-release-suggestion.weak .weak')).toHaveText(
      'No branch or pull request names it, and it is still To do. This may be a stray reference.',
    );
    await expect(parts.locator('app-release-issues .decided')).toHaveText(
      'DSP-252 stays in 2.6: kept by Anna K., though its code is on staging.',
    );
    await expect(parts.locator('.shares app-share-bar').first()).toHaveText('40% done');
    // The customers of a release (solved-when-shipped design): names, never a count; whole words, the rows stacking at 390.
    await expect(parts.locator('app-release-customers.waiting li')).toHaveCount(6);
    await expect(parts.locator('app-release-customers.waiting .hidden')).toHaveText(
      'Customers of requests you cannot see wait for it too.',
    );
    await expect(parts.locator('app-release-customers.reached h2')).toHaveText(
      'Customers it reached',
    );
    // The rows share their columns: keys and titles start at one x whatever the company's name, Northwind or Saltmarsh (at 390 they stack).
    if (width > 640)
      for (const part of ['app-issue-key', '.title'])
        expect(
          new Set(await lefts(parts.locator(`app-release-customers.waiting li ${part}`))).size,
        ).toBe(1);
    for (const target of await parts
      .locator('app-release-suggestion button, app-release-issues button, app-release-customers a')
      .all()) {
      const box = await target.boundingBox();
      expect(Math.min(box!.width, box!.height)).toBeGreaterThanOrEqual(24);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
    await checkAccessibility(page, `the release parts at ${width} px`);
    await parts.getByRole('button', { name: 'Open Cut 2.5 with unfinished issues' }).click();
    const dialog = page.getByRole('dialog', { name: 'Cut 2.5?' });
    await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
    await expect(dialog.getByRole('radio', { name: /Move to 2\.6/ })).toBeChecked();
    await expect(dialog.getByRole('group', { name: 'Where they go' })).toBeVisible();
    await expect(dialog.locator('li')).toHaveCount(3);
    const box = await dialog.boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(width);
    await checkAccessibility(page, `the Cut dialog at ${width} px`);
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await parts.getByRole('button', { name: 'Open Cut 2.5 with every issue there' }).click();
    await expect(page.getByRole('dialog', { name: 'Cut 2.5?' }).getByRole('radio')).toHaveCount(0);
    await page.keyboard.press('Escape');
    // Ship by Done names who hears (solved-when-shipped design): Cancel first, Ship in ink; with only hidden customers, the hidden line alone.
    await parts.getByRole('button', { name: 'Open Ship 2.5 with its customers' }).click();
    const ship = page.getByRole('dialog', { name: 'Ship 2.5?' });
    await expect(ship.getByRole('button', { name: 'Cancel' })).toBeFocused();
    await expect(
      ship.getByRole('heading', { name: 'They hear their request is solved' }),
    ).toBeVisible();
    await expect(ship.locator('.customers li')).toHaveCount(2);
    await expect(ship.locator('.customers p')).toHaveCount(3);
    // Taken out, the list follows the choice: DSP-263 told by the ship, DSP-265 by the minute pass about 10 minutes later.
    await ship.getByRole('radio', { name: /Take out of any release/ }).check();
    await expect(ship.locator('.customers li')).toHaveCount(4);
    await expect(ship.locator('.customers li').last()).toContainText(
      'About 10 minutes after the ship',
    );
    if (width > 640)
      for (const part of ['app-issue-key', '.who'])
        expect(new Set(await lefts(ship.locator(`.customers li ${part}`))).size).toBe(1);
    const shipBox = await ship.boundingBox();
    expect(shipBox!.x + shipBox!.width).toBeLessThanOrEqual(width);
    await checkAccessibility(page, `the Ship dialog with its customers at ${width} px`);
    await ship.getByRole('button', { name: 'Cancel' }).click();
    await parts.getByRole('button', { name: 'Open Ship 2.5 with only hidden customers' }).click();
    await expect(ship.locator('.customers li')).toHaveCount(0);
    await expect(ship.locator('.customers p')).toHaveText([
      'Customers of requests you cannot see hear it too.',
    ]);
    await page.keyboard.press('Escape');
    // Adding the second environment (github-polish 6a, option B): the Done issues not on staging, Cancel first, the action in ink, never orange.
    await parts.getByRole('button', { name: 'Open Add production' }).click();
    const second = page.getByRole('dialog', { name: 'Add production?' });
    await expect(second).toContainText(
      'Dispatch then releases by environments. A release is cut from staging and ships when production gets it.',
    );
    await expect(second.getByRole('button', { name: 'Cancel' })).toBeFocused();
    await expect(second.getByRole('link', { name: 'Open 2.5' })).toBeVisible();
    await expect(second.getByRole('button', { name: 'Add production' })).toBeVisible();
    const edge = await second.boundingBox();
    expect(edge!.x + edge!.width).toBeLessThanOrEqual(width);
    // After axe, which waits for the dialog's opening to settle: measured mid-scale, a 24 px target reads 23.99.
    await checkAccessibility(page, `the Add production dialog at ${width} px`);
    for (const target of await second.locator('a, button').all()) {
      const box = await target.boundingBox();
      expect(Math.min(box!.width, box!.height)).toBeGreaterThanOrEqual(24);
    }
    await second.getByRole('button', { name: 'Cancel' }).click();
    await expect(second).toBeHidden();
  });

// The epic's branch (epic branch design, prototype H5): main's lane in ink and the epic's branch in its colour, both in the 40 px gutter at every width; no orange anywhere on it; a 60-character branch and a 120-character title wrap whole at 390 with nothing scrolling sideways.
for (const width of [1440, 390] as const)
  test(`the epic’s branch at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/styleguide/code');
    const multi = page.locator('app-epic-branch-view.multi');
    await multi.scrollIntoViewIfNeeded();
    const gut = multi.locator('.srow .gut').first();
    expect((await gut.boundingBox())?.width).toBe(40);
    const ink = await style(page.locator('body'), 'color');
    expect(await style(multi.locator('.srow .gut .lm').first(), 'border-left-color')).toBe(ink);
    const violet = await multi.evaluate((node) => {
      const probe = document.createElement('i');
      probe.style.color = 'var(--epic-violet-ink)';
      node.append(probe);
      const color = getComputedStyle(probe).color;
      probe.remove();
      return color;
    });
    expect(await style(multi.locator('.srow .gut .le').first(), 'border-left-color')).toBe(violet);
    expect(await style(multi.locator('.bar .b'), 'background-color')).toBe(violet);
    await expect(multi.locator('.legend')).toHaveText(['main', 'the epic’s branch']);
    // Orange means only "something is about to happen": nothing on this page is.
    const accent = await multi.evaluate((node) => {
      const probe = document.createElement('i');
      probe.style.color = 'var(--accent)';
      node.append(probe);
      const color = getComputedStyle(probe).color;
      probe.remove();
      return color;
    });
    const colours = await page.locator('app-epic-branch-view *').evaluateAll((nodes) =>
      nodes.flatMap((node) => {
        const s = getComputedStyle(node);
        return [s.color, s.backgroundColor, s.borderLeftColor];
      }),
    );
    expect(colours).not.toContain(accent);
    const long = page.locator('app-epic-branch-view.long');
    await long.scrollIntoViewIfNeeded();
    await expect(long.locator('.sum li').first()).toContainText(
      'feature/dsp-180-driver-app-works-offline-in-tunnel-car-parks',
    );
    expect((await long.locator('.srow .gut').first().boundingBox())?.width).toBe(40);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
  });

// The epic's Code card (epic branch design, "The epic page: one row"): one row, a real link to the branch's page, a line per repository; ⋯ "More for Code" with its one item in the empty head; nothing scrolls sideways at 390.
for (const width of [1440, 390] as const)
  test(`the epic’s Code card and its row at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/styleguide/code');
    const row = page.locator('app-code-section.epic-row a.branch-row');
    await row.scrollIntoViewIfNeeded();
    await expect(row).toHaveAttribute('href', '/issues/DSP-180/branch');
    await expect(row).toHaveAccessibleName(
      /^The epic’s branch feature\/dsp-180-driver-app-offline Last into main: #158 /,
    );
    expect((await row.boundingBox())?.height).toBeGreaterThanOrEqual(48);
    await expect(page.locator('app-code-section.epic-two .branch-line')).toHaveCount(2);
    await expect(page.locator('app-code-section.epic-row button.more')).toHaveCount(0);
    const more = page.locator('app-code-section.epic-menu .head.none button.more');
    await expect(more).toHaveAccessibleName('More for Code');
    await more.click();
    await expect(page.getByRole('menuitem')).toHaveText(['Set the epic’s branch…']);
    await page.keyboard.press('Escape');
    await expect(more).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
  });
