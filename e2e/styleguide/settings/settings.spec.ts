import { expect, test, type Page } from '@playwright/test';
import { checkAccessibility } from '../../accessibility.js';
import { categoryChecks } from '../checks.js';

// The open list or menu of a control: the styleguide's command menu samples draw listboxes and options of their own on the page, so the popups are found in the overlay container.
const popup = (page: Page) => page.locator('.cdk-overlay-container');

// The styleguide's settings page (/styleguide/settings): the checks every page takes, then its own.
categoryChecks('settings');

test('the settings controls switch, move and choose from the keyboard, drag a row, and pass axe', async ({
  page,
}) => {
  await page.goto('/styleguide/settings');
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
  // With words for what now happens (Settings › Code's first Save): they stand in the label's place, take the focus, and no "Saved" stands beside Save.
  await page.getByRole('checkbox', { name: 'After a save, say what now happens' }).check();
  await name.fill('Fleet south');
  await bar.getByRole('button', { name: 'Save' }).click();
  const told = bar.getByText(/^Saved\. From now on/);
  await expect(told).toBeFocused();
  await expect(bar.getByText('Saved', { exact: true })).toHaveCount(0);
  await checkAccessibility(page, 'the styleguide with the save bar’s words');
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
  await page.goto('/styleguide/settings');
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
  // A list in two fixed columns is one list of all its rows, in reading order, the rest standing beside the first half once its sheet is 844 px wide.
  const columns = section.getByRole('list', { name: 'Sample columns' }).getByRole('listitem');
  await expect(columns).toHaveText([
    'To do',
    'Reopened',
    'In progress',
    'Code review',
    'Ready for QA',
  ]);
  const left = (index: number) =>
    columns.nth(index).evaluate((row) => Math.round(row.getBoundingClientRect().left));
  const wide =
    (await section
      .locator('.sheet:has(.wl-pair)')
      .evaluate((sheet) => sheet.getBoundingClientRect().width)) >= 844;
  if (wide) expect(await left(3)).toBeGreaterThan(await left(0));
  else expect(await left(3)).toBe(await left(0));
  // A rail term ends in an ellipsis as on the issue page instead of wrapping.
  expect(
    await section
      .locator('dl dt')
      .first()
      .evaluate((term) => [getComputedStyle(term).whiteSpace, getComputedStyle(term).textOverflow]),
  ).toEqual(['nowrap', 'ellipsis']);
  await checkAccessibility(page, 'the configuration parts');
});

test('the organisation’s time zone picker finds a zone by its city, an old spelling or an offset, and passes axe open', async ({
  page,
}) => {
  await page.goto('/styleguide/settings');
  await expect(page.getByRole('heading', { level: 2, name: 'Settings controls' })).toBeVisible();
  // The organisation's picker, the first: Customer Service's targets have their own further down.
  const zone = page.getByRole('button', { name: /^Time zone / }).first();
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
