import { expect, test, type Page } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import { catchMotion, caught, moving } from '../motion.js';
import { SAMPLES } from './samples.js';

// The open list or menu of a control: the styleguide's command menu samples draw listboxes and options of their own on the page, so the popups are found in the overlay container.
const popup = (page: Page) => page.locator('.cdk-overlay-container');

// The styleguide runs on the development server (the production build has none), with no database and no API behind it.
test('the styleguide passes axe in light and dark', async ({ page }) => {
  await page.goto('/styleguide');
  await expect(page.getByRole('heading', { level: 1, name: 'Styleguide' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Glyphs' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Buttons and links' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Fields' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Page layout' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Project list atoms' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Shared controls' })).toBeVisible();
  await expect(
    page.getByRole('heading', { level: 2, name: 'People and filter controls' }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Settings controls' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Configuration parts' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Issue parts' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Links between issues' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Planning' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Board' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Command menu' })).toBeVisible();
  // The skeleton shows once the wait has lasted: scan it in sight.
  await page.waitForTimeout(500);
  await checkAccessibility(page, 'the styleguide');
  // The states that appear on demand: a busy button past its wait, the enter sample, the toast in both tones.
  await page.getByRole('button', { name: 'Make it busy' }).click();
  await page.getByRole('button', { name: 'Show the sample' }).click();
  await page.getByRole('button', { name: 'Show a failure' }).click();
  await expect(page.locator('app-toasts').getByRole('alert')).toContainText(
    'Your change was not saved.',
  );
  await page.waitForTimeout(500);
  await checkAccessibility(page, 'the styleguide with a failure toast');
  await page.getByRole('button', { name: 'Show a confirmation' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'FLT-449 moved' })).toBeVisible();
  await checkAccessibility(page, 'the styleguide with a confirmation toast');
});

test('the shared controls pass axe with the select menu and the confirm dialog open', async ({
  page,
}) => {
  await page.goto('/styleguide');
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

test('the issue parts pass axe with the status menu, a rail picker and the move panel open', async ({
  page,
}) => {
  await page.goto('/styleguide');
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

test('the planning parts pass axe with a Move to menu, the sprint dialog and the busy end confirm open, and keep a meter of four weeks inside 390 px', async ({
  page,
}) => {
  await page.goto('/styleguide');
  const parts = page.locator('app-planning-parts');
  await expect(page.getByRole('heading', { level: 2, name: 'Planning' })).toBeVisible();
  // A backlog row's handle opens Move to from the keyboard; Escape gives focus back to it.
  const handle = parts.getByRole('button', { name: 'Move FLT-530' });
  await handle.focus();
  await page.keyboard.press('Enter');
  const menu = page.getByRole('menu', { name: 'Move to' });
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('menuitem')).toHaveText([
    'Move up',
    'Move down',
    'To the top',
    'To the bottom',
    'Sprint 14 · active',
    'Sprint 15',
  ]);
  await checkAccessibility(page, 'the planning parts with Move to open');
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(handle).toBeFocused();
  // The active card's More menu offers the edit and the early end, never a start.
  await parts.getByRole('button', { name: 'More for Sprint 14' }).click();
  await expect(page.getByRole('menuitem')).toHaveText(['Edit sprint', 'End sprint now']);
  await page.keyboard.press('Escape');
  // The dialog that plans the first sprint, with its focus in Name.
  await parts.getByRole('button', { name: 'Plan the first sprint' }).click();
  const dialog = page.getByRole('dialog', { name: 'Plan a sprint' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('textbox', { name: /^Name/ })).toBeFocused();
  await checkAccessibility(page, 'the planning parts with the plan dialog open');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await parts.getByRole('button', { name: 'Edit a sprint' }).click();
  await expect(page.getByRole('dialog', { name: 'Edit Sprint 15' })).toBeVisible();
  await checkAccessibility(page, 'the planning parts with the edit dialog open');
  await page.keyboard.press('Escape');
  // The end confirm, busy while its run is on its way: the action keeps its place, Cancel waits, Escape is held.
  await parts.getByRole('button', { name: 'End Sprint 14 now' }).click();
  const confirm = page.getByRole('dialog', { name: 'End Sprint 14 now?' });
  await expect(confirm.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await confirm.getByRole('button', { name: 'End sprint' }).click();
  await expect(confirm.getByRole('button', { name: 'End sprint' })).toHaveAttribute(
    'aria-busy',
    'true',
  );
  // Escape is held at once, before the scans, so the check never races the run (held 10 s, planning-parts END_HOLD_MS).
  await page.keyboard.press('Escape');
  await expect(confirm).toBeVisible();
  await page.waitForTimeout(500);
  await checkAccessibility(page, 'the planning parts with the end confirm busy');
  await expect(confirm.getByRole('button', { name: 'End sprint' })).toHaveAttribute(
    'aria-busy',
    'true',
  );
  await expect(confirm).toHaveCount(0, { timeout: 15_000 });
  await expect(parts.getByText('Last answer: ended')).toBeVisible();
  // At 390 the four-week meter, the cards and the rows fit without sideways scroll.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(parts.locator('app-sprint-meter').nth(5)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('the board parts pass axe with a card’s Move to open, toggle the changed pill, refuse a card on the refused surface, and fit 390 px', async ({
  page,
}) => {
  await page.goto('/styleguide');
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

test('the property selects pass axe open, with faces and a search, with glyphs and with chips', async ({
  page,
}) => {
  await page.goto('/styleguide');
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
  await page.goto('/styleguide');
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
  await page.goto('/styleguide');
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
  await page.goto('/styleguide');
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

test('the settings controls switch, move and choose from the keyboard, drag a row, and pass axe', async ({
  page,
}) => {
  await page.goto('/styleguide');
  await expect(page.getByRole('heading', { level: 2, name: 'Settings controls' })).toBeVisible();
  // The switch asks, waits for the answer busy, then shows what was taken up; its name is the setting.
  const fleet = page.getByRole('switch', { name: 'Show in Fleet' });
  await expect(fleet).toHaveAttribute('aria-checked', 'false');
  await fleet.focus();
  await page.keyboard.press('Space');
  await expect(fleet).toHaveAttribute('aria-busy', 'true');
  await expect(fleet).toHaveAttribute('aria-checked', 'true');
  await expect(fleet).toBeFocused();
  await expect(
    page.getByRole('switch', { name: 'Needs design required' }),
  ).toHaveAccessibleDescription('A checkbox is never required.');
  await expect(page.getByRole('switch', { name: 'Customer required' })).toHaveAccessibleDescription(
    'Asked when someone clears it. Existing issues are not blocked.',
  );
  // A list inside a page's card (no card of its own), with a line under each row across the content and the Move buttons' column.
  const done = page.getByRole('list', { name: 'Done', exact: true });
  await expect(done.getByText('Won’t do', { exact: true })).toBeVisible();
  await expect(done.getByRole('button', { name: 'Move Done up' })).toBeVisible();
  // Move up from the keyboard: the row moves at once, focus stays on the button, and the move is said once the answer agrees.
  const list = page.getByRole('list', { name: 'Issue types', exact: true });
  const up = list.getByRole('button', { name: 'Move Bug up' });
  // With motion on, the row slides inside a view transition: focus never falls to the page on the way.
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await up.focus();
  const lost = page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        let body = 0;
        const timer = setInterval(() => {
          if (document.activeElement === document.body) body++;
        }, 20);
        setTimeout(() => {
          clearInterval(timer);
          resolve(body);
        }, 1200);
      }),
  );
  await page.keyboard.press('Enter');
  expect(await lost).toBe(0);
  await expect(list.getByRole('listitem').nth(1)).toContainText('Bug');
  await expect(up).toBeFocused();
  await expect(page.locator('#wl-announcer')).toHaveText('Bug moved to position 2.');
  // To the top: Move up is gone there, so focus goes to the row's Move down.
  await page.keyboard.press('Enter');
  await expect(page.locator('#wl-announcer')).toHaveText('Bug moved to position 1.');
  await expect(list.getByRole('button', { name: 'Move Bug up' })).toHaveCount(0);
  await expect(list.getByRole('button', { name: 'Move Bug down' })).toBeFocused();
  // The swatches: arrows move and choose, and every colour is named by its look.
  // The group named Colour (the configuration parts' compact swatches further down are named by their option).
  const colours = page.getByRole('group', { name: 'Colour', exact: true });
  await colours.getByRole('radio', { name: 'Grey dashed ring' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(colours.getByRole('radio', { name: 'Red ring' })).toBeChecked();
  // A status offers only its category's colours.
  await expect(page.getByRole('group', { name: 'Colour of In QA' }).getByRole('radio')).toHaveCount(
    4,
  );
  // The save bar: there while the draft differs, Save keeps the focus after the save and "Saved" stands beside it.
  const name = page.getByRole('textbox', { name: 'Settings sample name' });
  await name.fill('Fleet north');
  const bar = page.locator('app-save-bar [role="region"]');
  await expect(bar).toHaveAccessibleName('Unsaved changes');
  await expect(bar.getByRole('button', { name: 'Discard' })).toBeVisible();
  await checkAccessibility(page, 'the styleguide with the save bar');
  const save = bar.getByRole('button', { name: 'Save' });
  await save.focus();
  await page.keyboard.press('Enter');
  await expect(bar).toContainText('Saved');
  await expect(save).toBeFocused();
  await expect(save).toHaveAttribute('aria-disabled', 'true');
  await expect(bar.getByRole('button', { name: 'Discard' })).toHaveCount(0);
  await expect(bar).toHaveAccessibleName('Changes saved');
  // A name that wraps keeps its icon beside its first line, and only the level goes under it.
  await page.setViewportSize({ width: 390, height: 844 });
  const longRow = list.getByRole('listitem').filter({ hasText: 'Service request' });
  const icon = await longRow.locator('app-type-icon').boundingBox();
  const words = await longRow.locator('b').boundingBox();
  const chip = await longRow.locator('app-chip').boundingBox();
  if (!icon || !words || !chip) throw new Error('the long row is not drawn');
  expect(words.height).toBeGreaterThan(icon.height * 2);
  expect(Math.abs(icon.y - words.y)).toBeLessThan(icon.height);
  expect(icon.x).toBeLessThan(words.x);
  expect(chip.y).toBeGreaterThanOrEqual(words.y + words.height - 1);
  await page.setViewportSize({ width: 1280, height: 720 });
  // A drag from the handle (the browser's own drag): the row lands where it is dropped, and the move is said once the answer agrees.
  const rows = list.getByRole('listitem');
  const before = await rows.allInnerTexts();
  const handle = rows.nth(3).locator('.handle');
  await handle.scrollIntoViewIfNeeded();
  await handle.dragTo(rows.nth(1));
  await expect(page.locator('#wl-announcer')).toHaveText(/moved to position 2\.$/);
  const after = await rows.allInnerTexts();
  expect(after[1]).toBe(before[3]);
  await checkAccessibility(page, 'the styleguide after a row was dragged');
});

test('the configuration parts hold a menu, load earlier changes, choose a compact colour from the keyboard, and pass axe', async ({
  page,
}) => {
  await page.goto('/styleguide');
  const section = page.locator('section[aria-labelledby="styleguide-config-parts"]');
  await expect(
    section.getByRole('heading', { level: 2, name: 'Configuration parts' }),
  ).toBeVisible();
  await expect(
    section
      .getByRole('status')
      .filter({ hasText: 'Fleet is archived.' })
      .getByRole('button', { name: 'Unarchive' }),
  ).toBeVisible();
  // A held More stays bound, opens nothing from the keys that open a menu or from a click, and keeps its focus.
  const held = section.getByRole('button', { name: 'More for Epic, held' });
  await held.focus();
  for (const key of ['Enter', ' ', 'ArrowDown']) await page.keyboard.press(key);
  // force: Playwright waits for an aria-disabled control to be enabled; the click must reach it to prove it is swallowed.
  await held.click({ force: true });
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(held).toBeFocused();
  await expect(held).toHaveAttribute('aria-expanded', 'false');
  // A live More opens its menu with focus inside, and Escape gives it back.
  const more = section.getByRole('button', { name: 'More for Bug' });
  await more.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menuitem', { name: 'Rename' })).toBeFocused();
  await checkAccessibility(page, 'the configuration parts with a row menu open');
  await page.keyboard.press('Escape');
  await expect(more).toBeFocused();
  // The archive button is held with its reason heard.
  await expect(
    section.getByRole('button', { name: 'Archive project' }),
  ).toHaveAccessibleDescription('Save or discard your changes first.');
  // Compact swatches: arrows move and choose, each named by its look though only its glyph shows.
  await section.getByRole('radio', { name: 'Blue' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(section.getByRole('radio', { name: 'Pink' })).toBeChecked();
  // The rail's refused value says the refusal as its description.
  await expect(
    section.getByRole('button', { name: 'Customer: None, Required' }),
  ).toHaveAccessibleDescription('Choose a value for Customer; it is required.');
  // The select's Clear stands last, after a hairline.
  await section.getByRole('button', { name: /^Region:/ }).click();
  const clear = popup(page).getByRole('option', { name: 'Clear' });
  await expect(clear).toBeVisible();
  expect(await clear.evaluate((option) => option.classList.contains('divided'))).toBe(true);
  await checkAccessibility(page, 'the configuration parts with the Clear option open');
  await page.keyboard.press('Escape');
  // Show earlier changes: busy while it waits, said once the wait lasted, then the rows arrive and the foot goes.
  const foot = section.getByRole('button', { name: 'Show earlier changes' });
  await foot.focus();
  await page.keyboard.press('Enter');
  await expect(foot).toHaveAttribute('aria-busy', 'true');
  await expect(foot).toBeFocused();
  await expect(page.locator('#wl-announcer')).toHaveText('Loading earlier changes…');
  await expect(
    section.getByRole('list', { name: 'Sample changes' }).getByRole('listitem'),
  ).toHaveCount(4);
  await expect(foot).toHaveCount(0);
  // The foot went: focus is on the first change that arrived, as in the Changes section, not on the body.
  await expect(
    section.getByRole('list', { name: 'Sample changes' }).getByRole('listitem').nth(2),
  ).toBeFocused();
  // The disclosure's words keep the Workflow section's gap between the glyph and the name.
  const toggleWords = section.locator('app-disclosure [toggleText]');
  expect(await toggleWords.evaluate((words) => getComputedStyle(words).columnGap)).toBe('6px');
  // A rail term ends in an ellipsis as on the issue page instead of wrapping.
  expect(
    await section
      .locator('dl dt')
      .first()
      .evaluate((term) => [getComputedStyle(term).whiteSpace, getComputedStyle(term).textOverflow]),
  ).toEqual(['nowrap', 'ellipsis']);
  await checkAccessibility(page, 'the configuration parts');
});

test('the filter menus pass axe open, keep the search field outside the menu, and stay open on a toggle', async ({
  page,
}) => {
  await page.goto('/styleguide');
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

test('the confirm dialog keeps the narrow gutter on both sides at 390 px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/styleguide');
  await page.getByRole('button', { name: 'Ask to revoke' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  const pane = await page.locator('.wl-dialog-pane').boundingBox();
  expect(pane).not.toBeNull();
  expect(Math.round(pane?.x ?? 0)).toBeGreaterThanOrEqual(16);
  expect(Math.round((pane?.x ?? 0) + (pane?.width ?? 0))).toBeLessThanOrEqual(374);
});

test('says the busy label once the wait has lasted, in a live region nobody sees', async ({
  page,
}) => {
  await page.goto('/styleguide');
  await page.getByRole('button', { name: 'Make it busy' }).click();
  const region = page.locator('#wl-announcer');
  await expect(region).toHaveText('Creating the project…');
  await expect(region).toHaveAttribute('aria-live', 'polite');
  const box = await region.boundingBox();
  expect([box?.width, box?.height]).toEqual([1, 1]);
});

/** Shows every motion the styleguide has: the spinner, the enter sample, the toast, and a busy button past its wait. */
async function startEverything(page: Page) {
  await page.goto('/styleguide');
  await expect(page.getByRole('heading', { level: 1, name: 'Styleguide' })).toBeVisible();
  await page.getByRole('button', { name: 'Make it busy' }).click();
  await page.getByRole('button', { name: 'Show the sample' }).click();
  await page.getByRole('button', { name: 'Show a failure' }).click();
}

test('motion runs when it may, so the reduced-motion check below is not vacuous', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await startEverything(page);
  await page.waitForTimeout(400);
  expect(await moving(page)).toContain('wl-spin');
});

test('nothing moves under reduced motion, and the busy spinner still shows, still', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await startEverything(page);
  expect(await moving(page)).toEqual([]);
  // The final state is the same: the sample, the toast, and after the wait the spinner, frozen as a three-quarter ring.
  await expect(page.getByText('A part that enters and leaves')).toBeVisible();
  await expect(page.locator('app-toasts').getByRole('alert')).toBeVisible();
  await page.waitForTimeout(400);
  const spinner = await page.getByRole('button', { name: 'Create project' }).evaluate((button) => {
    const style = getComputedStyle(button, '::after');
    return { opacity: style.opacity, animation: style.animationName };
  });
  expect(spinner).toEqual({ opacity: '1', animation: 'wl-fade-in' });
  expect(await moving(page)).toEqual([]);
});

test('every variant shows its spinner once the wait has lasted, the ghost too', async ({
  page,
}) => {
  await page.goto('/styleguide');
  await expect(page.getByRole('heading', { level: 1, name: 'Styleguide' })).toBeVisible();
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
  expect(busy.map((button) => button.name)).toEqual([
    'Saving',
    'Saving a line',
    'Saving a ghost',
    'Revoking',
    // Settings, Deleted issues: a row busy restoring (deleted issues plan task 2.7).
    'Restore',
    // The composer sending (comments plan Task 3.9): Comment with its key cap, whose keys differ by platform.
    expect.stringMatching(/^Comment/),
    // The Ideas composer posting (ideas plan task 3.1): Post with its ↵ key cap.
    'Post↵',
  ]);
  for (const button of busy) {
    expect(button, button.name).toMatchObject({ shown: '1', label: 'rgba(0, 0, 0, 0)' });
    if (button.name?.startsWith('Comment')) expect(button.cap, button.name).toBe('0');
    expect(button.ring, button.name).not.toBe('rgba(0, 0, 0, 0)');
  }
});

test('Enter in a field of a busy button’s form sends nothing, and sends once it is free', async ({
  page,
}) => {
  await page.goto('/styleguide');
  const field = page.getByRole('textbox', { name: 'Project name' });
  const sent = page.locator('#styleguide-sent');
  await page.getByRole('button', { name: 'Make it busy' }).click();
  await expect(page.getByRole('button', { name: 'Create project' })).toHaveAttribute(
    'aria-busy',
    'true',
  );
  await field.press('Enter');
  await field.press('Enter');
  await expect(sent).toHaveText('Forms sent: 0');
  await expect(field).toBeFocused();
  await page.getByRole('button', { name: 'Make it busy' }).click();
  await expect(page.getByRole('button', { name: 'Create project' })).not.toHaveAttribute(
    'aria-busy',
    'true',
  );
  await field.press('Enter');
  await expect(sent).toHaveText('Forms sent: 1');
});

test('a label longer than its line wraps inside the pill at 390 px, clear of its edges', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/styleguide');
  const box = await page.locator('#styleguide-long-label').evaluate((button) => {
    const range = document.createRange();
    range.selectNodeContents(button);
    const text = range.getBoundingClientRect();
    const pill = button.getBoundingClientRect();
    return {
      lines: Math.round(text.height / Number.parseFloat(getComputedStyle(button).lineHeight)),
      above: text.top - pill.top,
      below: pill.bottom - text.bottom,
      inside: pill.left >= 0 && pill.right <= 390,
    };
  });
  expect(box.lines).toBeGreaterThan(1);
  expect(box.above).toBeGreaterThanOrEqual(6);
  expect(box.below).toBeGreaterThanOrEqual(6);
  expect(box.inside).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('fields and line buttons keep an edge in a forced-colours theme', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await page.goto('/styleguide');
  // The styleguide is a lazy route: read the controls once it has rendered, not the empty shell (0 matched once in a full run).
  await expect(page.getByRole('heading', { level: 1, name: 'Styleguide' })).toBeVisible();
  const edges = await page
    .locator('#styleguide-sizes .wl-btn--line, .wl-input')
    .evaluateAll((controls) => controls.map((control) => getComputedStyle(control).outlineStyle));
  expect(edges.length).toBeGreaterThan(3);
  expect(new Set(edges)).toEqual(new Set(['solid']));
});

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

test('with a long heading at 1280 px the actions keep one row and end at the content edge', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/styleguide/pages/header');
  // The sample renders after the route resolves: measure it once it is there.
  await expect(page.locator('app-page-header [actions]')).toHaveCount(2);
  const row = await page.evaluate(() => {
    const header = document.querySelector('app-page-header')?.getBoundingClientRect();
    const actions = [...document.querySelectorAll('app-page-header [actions]')].map((action) =>
      action.getBoundingClientRect(),
    );
    return {
      count: actions.length,
      tops: new Set(actions.map((action) => Math.round(action.top))).size,
      end: Math.round(Math.max(...actions.map((action) => action.right))),
      edge: Math.round(header?.right ?? 0),
    };
  });
  expect(row).toEqual({ count: 2, tops: 1, end: row.edge, edge: row.edge });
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
  await page.goto('/styleguide');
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
  const arrival = async () => {
    await expect.poll(() => caught(page)).not.toBeNull();
    await expect.poll(() => moving(page)).toEqual([]);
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

test('a template radio is described by its statuses and words, as a screen reader hears it', async ({
  page,
}) => {
  await page.goto('/styleguide');
  await expect(page.getByRole('radio', { name: 'Software team' })).toHaveAccessibleDescription(
    /^To do .*Code review .*Done.*Task, Bug and Epic\./,
  );
});

test('the count chip’s number is bold, whoever renders the chip', async ({ page }) => {
  await page.goto('/styleguide');
  const number = page.locator('app-chip[data-tone="count"] b').first();
  expect(await number.evaluate((node) => getComputedStyle(node).fontWeight)).toBe('700');
});

test('the first and last rows of a list card round with it, so its clip never cuts their ring', async ({
  page,
}) => {
  await page.goto('/styleguide');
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

test('the page card holds a 44 px block button that sets the public button tokens, as sign-in does', async ({
  page,
}) => {
  await page.goto('/styleguide');
  const button = page.locator('.wl-card').getByRole('button', { name: 'Continue with Google' });
  const look = await button.evaluate((node) => {
    const style = getComputedStyle(node);
    const card = node.closest('.wl-card');
    return {
      height: node.getBoundingClientRect().height,
      font: style.fontSize,
      gap: style.columnGap,
      fills:
        Math.round(node.getBoundingClientRect().width) ===
        Math.round(
          card
            ? card.getBoundingClientRect().width -
                2 * parseFloat(getComputedStyle(card).paddingLeft)
            : 0,
        ),
    };
  });
  expect(look).toEqual({ height: 44, font: '15px', gap: '12px', fills: true });
});

test('the description editor in the styleguide: a kept block, the toolbar from the keyboard, the link popover, axe in light and dark', async ({
  page,
}) => {
  await page.goto('/styleguide');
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

test('the labelled board cards: one line of chips inside each card, "+N" equal to what it hides, the filtered label ringed in place or taken from behind "+N", the popover by click, and axe with it open', async ({
  page,
}) => {
  await page.goto('/styleguide');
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

test('the organisation’s time zone picker finds a zone by its city, an old spelling or an offset, and passes axe open', async ({
  page,
}) => {
  await page.goto('/styleguide');
  await expect(page.getByRole('heading', { level: 2, name: 'Settings controls' })).toBeVisible();
  const zone = page.getByRole('button', { name: /^Time zone / });
  await expect(zone).toContainText('UTC');
  await zone.click();
  const search = popup(page).getByRole('searchbox', { name: 'Find a city, a region or an offset' });
  await expect(search).toBeFocused();
  // The browser's zone first, then the saved one, each saying why.
  await expect(popup(page).getByRole('option').nth(0)).toContainText('Your time zone');
  await expect(popup(page).getByRole('option').nth(1)).toContainText('Saved');
  await checkAccessibility(page, 'the styleguide with the time zone picker open');
  for (const [typed, first] of [
    ['tok', 'Tokyo'],
    ['calc', 'Kolkata'],
    ['+5:30', 'Colombo'],
  ] as const) {
    await search.fill(typed);
    await expect(popup(page).getByRole('option').first()).toContainText(first);
  }
  await search.fill('Atlantis');
  await expect(popup(page).getByRole('status')).toHaveText(
    'No time zone matches “Atlantis”. Try a city, such as Lisbon, or an offset, such as +5:30.',
  );
  await search.fill('tokyo');
  await page.keyboard.press('Enter');
  await expect(zone).toBeFocused();
  await expect(zone).toContainText('Tokyo, Asia');
  await expect(zone).toContainText('GMT+9');
});

test('the Activity samples: the filter and a comment’s actions from the keyboard, Show earlier busy, axe with the menu open in light and dark', async ({
  page,
}) => {
  await page.goto('/styleguide');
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

// Windows contrast themes drop box-shadow, which is the only edge of the app's overlays: each keeps a 1 px outline there, and none without forced colours.
test('forced colours: the command menu card, a menu panel and the dialog card keep an edge', async ({
  page,
}) => {
  const edge = (locator: ReturnType<Page['locator']>) =>
    locator.evaluate((node) => {
      const style = getComputedStyle(node);
      return `${style.outlineStyle} ${style.outlineWidth}`;
    });
  for (const forced of ['active', 'none'] as const) {
    const expected = forced === 'active' ? 'solid 1px' : /^none /;
    await page.emulateMedia({ forcedColors: forced });
    await page.goto('/styleguide');
    await expect(page.getByRole('heading', { level: 2, name: 'Command menu' })).toBeVisible();
    const card = page.locator('section[aria-labelledby="styleguide-command"] app-command-panel');
    expect(await edge(card.nth(2))).toMatch(expected);
    const pill = page
      .locator('app-issue-parts')
      .getByRole('button', { name: 'To do', exact: true })
      .first();
    await pill.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('menu')).toBeVisible();
    expect(await edge(popup(page).locator('.wl-menu-panel').first())).toMatch(expected);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Ask to revoke' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    expect(await edge(page.locator('app-dialog-card .card'))).toMatch(expected);
    await page.keyboard.press('Escape');
  }
});
