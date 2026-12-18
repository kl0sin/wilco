import { expect, test, type Page } from '@playwright/test';
import { checkAccessibility } from '../../accessibility.js';
import { categoryChecks } from '../checks.js';

// The open list or menu of a control: the styleguide's command menu samples draw listboxes and options of their own on the page, so the popups are found in the overlay container.
const popup = (page: Page) => page.locator('.cdk-overlay-container');

// The styleguide's controls page (/styleguide/controls): the checks every page takes, then its own.
categoryChecks('controls');

test('the shared controls pass axe with the select menu and the confirm dialog open', async ({
  page,
}) => {
  await page.goto('/styleguide/controls');
  await expect(page.getByRole('heading', { level: 2, name: 'Shared controls' })).toBeVisible();
  const expiry = page.getByRole('button', { name: /^Expires/ });
  await expiry.click();
  await expect(popup(page).getByRole('listbox')).toBeVisible();
  await expect(popup(page).getByRole('option', { name: 'In 90 days' })).toBeFocused();
  await checkAccessibility(page, 'the styleguide with the select menu open');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(expiry).toHaveText('In 365 days');
  await expect(expiry).toBeFocused();
  // Tab closes the open list and goes on to the stop after the trigger, not to the end of the page where the list lives.
  await expiry.click();
  await expect(popup(page).getByRole('listbox')).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(popup(page).getByRole('listbox')).toHaveCount(0);
  expect(
    await expiry.evaluate((trigger) => {
      const next = document.activeElement;
      return (
        !!next &&
        next !== trigger &&
        !next.closest('.cdk-overlay-container') &&
        !!(trigger.compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING)
      );
    }),
  ).toBe(true);
  await page.getByRole('button', { name: 'Ask to revoke' }).click();
  await expect(page.getByRole('dialog', { name: 'Revoke “Claude Code on laptop”?' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await checkAccessibility(page, 'the styleguide with the confirm dialog open');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Ask to revoke' })).toBeFocused();
  await expect(page.locator('#styleguide-answer')).toHaveText('Last answer: cancel');
});

test('the property selects pass axe open, with faces and a search, with glyphs and with chips', async ({
  page,
}) => {
  await page.goto('/styleguide/controls');
  await expect(page.getByRole('heading', { level: 2, name: 'Property selects' })).toBeVisible();
  const assignee = page.getByRole('button', { name: 'Assignee: Piotr' }).first();
  await assignee.click();
  const find = page
    .locator('.cdk-overlay-container')
    .getByRole('searchbox', { name: 'Find a person' });
  await expect(find).toBeFocused();
  await expect(popup(page).getByRole('option', { name: 'Piotr' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  // The panel is at least 240 px wide and ends where the trigger ends, inside the rail.
  const [trigger, panel] = await Promise.all([
    assignee.boundingBox(),
    page.locator('.cdk-overlay-container .panel').boundingBox(),
  ]);
  expect(panel && panel.width).toBeGreaterThanOrEqual(240);
  expect(Math.round((panel?.x ?? 0) + (panel?.width ?? 0))).toBe(
    Math.round((trigger?.x ?? 0) + (trigger?.width ?? 0)),
  );
  await checkAccessibility(page, 'the styleguide with a property select of people open');
  // A long name wraps inside its option (issue-c-rail frame 05) instead of ending in an ellipsis.
  const long = popup(page).getByRole('option', { name: /^Jan S\. – test account/ });
  expect((await long.boundingBox())?.height).toBeGreaterThan(40);
  await find.fill('pi');
  await expect(popup(page).getByRole('option')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(popup(page).getByRole('listbox')).toHaveCount(0);
  await expect(assignee).toBeFocused();
  for (const [name, chosen] of [
    ['Priority: Highest', 'Highest'],
    ['Size: Large', 'Large'],
  ] as const) {
    const select = page.getByRole('button', { name, exact: true }).first();
    await select.focus();
    await page.keyboard.press('Enter');
    await expect(popup(page).getByRole('option', { name: chosen, exact: true })).toBeFocused();
    await checkAccessibility(page, `the styleguide with the ${name} select open`);
    await page.keyboard.press('Escape');
    await expect(select).toBeFocused();
  }
  // At 390 px the panel of a select near the viewport's edge flips or pushes inside it: nothing scrolls sideways.
  await page.setViewportSize({ width: 390, height: 844 });
  const narrow = page.getByRole('button', { name: 'Assignee: Piotr' }).last();
  await narrow.scrollIntoViewIfNeeded();
  await narrow.click();
  await expect(popup(page).getByRole('listbox')).toBeVisible();
  const box = await page.locator('.cdk-overlay-container .panel').boundingBox();
  expect(box && box.x).toBeGreaterThanOrEqual(0);
  expect(Math.round((box?.x ?? 0) + (box?.width ?? 0))).toBeLessThanOrEqual(390);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await checkAccessibility(page, 'the styleguide at 390 px with a property select of people open');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
});

test('a property select chooses from its search with Enter, and a long list scrolls inside itself', async ({
  page,
}) => {
  await page.goto('/styleguide/controls');
  await expect(page.getByRole('heading', { level: 2, name: 'Property selects' })).toBeVisible();
  const find = page
    .locator('.cdk-overlay-container')
    .getByRole('searchbox', { name: 'Find a person' });
  // Type a name, see that person alone, press Enter: they are chosen and focus is back on the trigger.
  const reviewer = page.getByRole('button', { name: /^Reviewer: / }).first();
  await reviewer.scrollIntoViewIfNeeded();
  await reviewer.click();
  await find.fill('person 7');
  await expect(popup(page).getByRole('option')).toHaveCount(1);
  await page.keyboard.press('Enter');
  await expect(popup(page).getByRole('listbox')).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Reviewer: Person 7', exact: true }).first(),
  ).toBeFocused();
  for (const [width, height] of [
    [1280, 720],
    [390, 844],
  ] as const) {
    await page.setViewportSize({ width, height });
    await reviewer.scrollIntoViewIfNeeded();
    await reviewer.click();
    await expect(find).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(popup(page).getByRole('option', { name: 'Person 7', exact: true })).toBeFocused();
    await page.keyboard.press('End');
    const last = popup(page).getByRole('option', { name: 'Person 40', exact: true });
    await expect(last).toBeFocused();
    // The last of forty people is reachable in sight, and the search field stays above the list.
    await expect(last).toBeInViewport();
    await expect(find).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
    await page.keyboard.press('Escape');
    await expect(reviewer).toBeFocused();
  }
});

test('a chosen property option draws its glyphs, icons, chips and quiet words in its own colour, in light and dark', async ({
  page,
}) => {
  await page.goto('/styleguide/controls');
  await expect(page.getByRole('heading', { level: 2, name: 'Property selects' })).toBeVisible();
  // Unassigned and None chosen: their quiet words and the empty face take the label's colour too (issue-c-rail frame 06).
  for (const [name, first] of [
    ['Assignee: Piotr', 'Unassigned'],
    ['Size: Large', 'None'],
  ] as const) {
    const select = page.getByRole('button', { name, exact: true }).first();
    await select.focus();
    await page.keyboard.press('Enter');
    // The list has the focus (the search field first, for people) before the keys go on.
    await expect(page.locator('.cdk-overlay-container :focus')).toHaveCount(1);
    if (name.startsWith('Assignee')) await page.keyboard.press('ArrowDown');
    await expect(page.locator('.cdk-overlay-container [role="option"]:focus')).toHaveCount(1);
    await page.keyboard.press('Home');
    await expect(popup(page).getByRole('option', { name: first, exact: true })).toBeFocused();
    await page.keyboard.press('Enter');
  }
  /** What inside the chosen option is not drawn in the option's own colour: shapes (a face keeps its colours) and text. */
  const offColour = () =>
    page
      .locator('.cdk-overlay-container [role="option"][aria-selected="true"]')
      .evaluate((option) => {
        const want = getComputedStyle(option).color;
        const wrong: string[] = [];
        for (const node of option.querySelectorAll('*')) {
          if (node.closest('app-face')) continue;
          const style = getComputedStyle(node);
          if (['circle', 'path', 'rect'].includes(node.tagName)) {
            for (const paint of ['stroke', 'fill'] as const)
              if (style[paint] !== 'none' && style[paint] !== want)
                wrong.push(`${node.tagName} ${paint} ${style[paint]}`);
          } else if (
            [...node.childNodes].some((child) => child.nodeType === 3 && child.textContent?.trim())
          )
            if (style.color !== want) wrong.push(`${node.textContent?.trim()} ${style.color}`);
        }
        return wrong;
      });
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    for (const name of ['Assignee: Unassigned', 'Type: Bug', 'Priority: Highest', 'Size: None']) {
      const select = page.getByRole('button', { name, exact: true }).first();
      await select.focus();
      await page.keyboard.press('Enter');
      await expect(popup(page).getByRole('listbox')).toBeVisible();
      expect(await offColour(), `${name} in ${colorScheme}`).toEqual([]);
      await page.keyboard.press('Escape');
      await expect(select).toBeFocused();
    }
  }
});

test('the people and filter controls pass axe with the searchable select and the row menu open', async ({
  page,
}) => {
  await page.goto('/styleguide/controls');
  await expect(
    page.getByRole('heading', { level: 2, name: 'People and filter controls' }),
  ).toBeVisible();
  const person = page.getByRole('button', { name: /^Person to add/ });
  await expect(person).toHaveAccessibleName('Person to add Choose a person');
  await person.click();
  // The overlay's field, not the sample of the compact search field in the section.
  const find = page
    .locator('.cdk-overlay-container')
    .getByRole('searchbox', { name: 'Find a person' });
  await expect(find).toBeFocused();
  await checkAccessibility(page, 'the styleguide with the searchable select open');
  await find.fill('jan');
  await expect(popup(page).getByRole('option')).toHaveCount(2);
  await page.keyboard.press('ArrowDown');
  await expect(popup(page).getByRole('option', { name: 'Jan S.', exact: true })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(person).toBeFocused();
  await expect(page.getByRole('button', { name: 'Person to add Jan S.' })).toBeVisible();
  await person.click();
  await find.fill('xyz');
  await expect(page.getByRole('status').filter({ hasText: 'No match for “xyz”.' })).toBeVisible();
  await checkAccessibility(page, 'the styleguide with a search that finds nothing');
  await page.keyboard.press('Escape');
  await expect(find).toHaveValue('');
  await page.keyboard.press('Escape');
  await expect(popup(page).getByRole('listbox')).toHaveCount(0);
  const more = page.getByRole('button', { name: 'More for Piotr' });
  await more.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menuitem', { name: 'Enable Tom R.' })).toBeFocused();
  await checkAccessibility(page, 'the styleguide with the row menu open');
  await page.keyboard.press('Escape');
  await expect(more).toBeFocused();
  await page.getByRole('button', { name: 'Ask to promote' }).click();
  await expect(page.getByRole('dialog', { name: 'Make Jan S. an Owner?' })).toBeVisible();
  await checkAccessibility(page, 'the styleguide with the default-tone dialog open');
  await page.keyboard.press('Escape');
  await expect(page.locator('#styleguide-promote-answer')).toHaveText('Last answer: cancel');
});

test('the filter menus pass axe open, keep the search field outside the menu, and stay open on a toggle', async ({
  page,
}) => {
  await page.goto('/styleguide/controls');
  const status = page.getByRole('button', { name: 'Status: In progress, Code review' });
  await status.focus();
  await page.keyboard.press('Enter');
  const menu = page.getByRole('menu', { name: 'Status' });
  await expect(menu).toBeVisible();
  await expect(page.getByRole('menuitemcheckbox', { name: 'To do' })).toBeFocused();
  await checkAccessibility(page, 'the styleguide with a filter menu open');
  await page.keyboard.press('Space');
  await expect(page.getByRole('menuitemcheckbox', { name: 'To do' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menuitemcheckbox', { name: 'To do' })).toHaveAttribute(
    'aria-checked',
    'false',
  );
  await expect(menu).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(status).toBeFocused();
  const label = page.getByRole('button', { name: 'Label: legacy-sync (not found)' });
  await label.click();
  const find = page.getByRole('searchbox', { name: 'Find a label' });
  await expect(find).toBeFocused();
  await expect(page.getByRole('menu', { name: 'Label' }).getByRole('searchbox')).toHaveCount(0);
  await page.keyboard.type('ta');
  await expect(find).toBeFocused();
  await expect(page.getByRole('menuitemcheckbox')).toHaveCount(1);
  await checkAccessibility(page, 'the styleguide with a searchable filter menu open');
  // Nothing found: the menu role leaves with its items, and the sentence stands beside it.
  await find.fill('zzz');
  await expect(page.getByText('No match for “zzz”.')).toBeVisible();
  await expect(page.getByRole('menu', { name: 'Label' })).toHaveCount(0);
  await checkAccessibility(page, 'the styleguide with a searchable filter menu that finds nothing');
  await find.fill('ta');
  await expect(page.getByRole('menuitemcheckbox')).toHaveCount(1);
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('menuitemcheckbox', { name: 'tablet' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(label).toBeFocused();
});

test('the group pill cuts long names with an ellipsis and keeps the faces, "Me" and the chevron whole (flow fixes review B1)', async ({
  page,
}) => {
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/styleguide/controls');
    const pill = page.locator('li.narrow [role="group"]');
    await expect(pill).toBeVisible();
    const look = await pill.evaluate((group) => {
      const box = group.getBoundingClientRect();
      const parts = [...group.children].map((part) => part.getBoundingClientRect());
      const words = [...group.querySelectorAll<HTMLElement>('.word')];
      const chevron = group.querySelector('.chevron')?.getBoundingClientRect();
      return {
        narrow: box.width <= 342,
        fits: group.scrollWidth <= group.clientWidth,
        apart: parts.every(
          (part, at) => at === 0 || part.left >= (parts[at - 1]?.right ?? 0) - 0.5,
        ),
        chevron: !!chevron && chevron.right <= box.right + 0.5 && chevron.width >= 24,
        faces: [...group.querySelectorAll('app-face')].map(
          (face) => face.getBoundingClientRect().width,
        ),
        words: words.map((word) => word.textContent?.trim()),
        cut: words.map((word) => word.scrollWidth > word.clientWidth),
        // Each word stays inside its own toggle: no name runs under the next face.
        inside: words.every(
          (word) =>
            word.getBoundingClientRect().right <=
            (word.parentElement?.getBoundingClientRect().right ?? 0) + 0.5,
        ),
      };
    });
    expect(look).toEqual({
      narrow: true,
      fits: true,
      apart: true,
      chevron: true,
      faces: [24, 24, 24],
      words: [
        'Me',
        'Jan S. – test account for the maintenance crew',
        'Olek Bartłomiejczyk-Wiśniewski',
      ],
      cut: [false, true, true],
      inside: true,
    });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
  }
});

test('the confirm dialog keeps the narrow gutter on both sides at 390 px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/styleguide/controls');
  await page.getByRole('button', { name: 'Ask to revoke' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  const pane = await page.locator('.wl-dialog-pane').boundingBox();
  expect(pane).not.toBeNull();
  expect(Math.round(pane?.x ?? 0)).toBeGreaterThanOrEqual(16);
  expect(Math.round((pane?.x ?? 0) + (pane?.width ?? 0))).toBeLessThanOrEqual(374);
});

// Windows contrast themes drop box-shadow, which is the only edge of the app's overlays: each keeps a 1 px outline there, and none without forced colours.
test('forced colours: the command menu card and the dialog card keep an edge', async ({ page }) => {
  const edge = (locator: ReturnType<Page['locator']>) =>
    locator.evaluate((node) => {
      const style = getComputedStyle(node);
      return `${style.outlineStyle} ${style.outlineWidth}`;
    });
  for (const forced of ['active', 'none'] as const) {
    const expected = forced === 'active' ? 'solid 1px' : /^none /;
    await page.emulateMedia({ forcedColors: forced });
    await page.goto('/styleguide/controls');
    await expect(page.getByRole('heading', { level: 2, name: 'Command menu' })).toBeVisible();
    const card = page.locator('section[aria-labelledby="styleguide-command"] app-command-panel');
    expect(await edge(card.nth(2))).toMatch(expected);
    await page.getByRole('button', { name: 'Ask to revoke' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    expect(await edge(page.locator('app-dialog-card .card'))).toMatch(expected);
    await page.keyboard.press('Escape');
  }
});
