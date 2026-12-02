import { expect, test } from '@playwright/test';
import { checkAccessibility } from '../../accessibility.js';
import { moving } from '../../motion.js';
import { categoryChecks, open, startEverything, tabTo } from '../checks.js';

// The styleguide's buttons-and-fields page (/styleguide/buttons-and-fields): the checks every page takes, then its own.
categoryChecks('buttons-and-fields');

// A busy button past its wait, which appears on demand.
test('a busy button past its wait passes axe', async ({ page }) => {
  await page.goto('/styleguide/buttons-and-fields');
  await page.getByRole('button', { name: 'Make it busy' }).click();
  await page.waitForTimeout(500);
  await checkAccessibility(page, 'buttons and fields with a busy button');
});

test('says the busy label once the wait has lasted, in a live region nobody sees', async ({
  page,
}) => {
  await page.goto('/styleguide/buttons-and-fields');
  await page.getByRole('button', { name: 'Make it busy' }).click();
  const region = page.locator('#wl-announcer');
  await expect(region).toHaveText('Creating the project…');
  await expect(region).toHaveAttribute('aria-live', 'polite');
  const box = await region.boundingBox();
  expect([box?.width, box?.height]).toEqual([1, 1]);
});

test('motion runs when it may, so the reduced-motion check below is not vacuous', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await startEverything(page, 'buttons-and-fields');
  await page.waitForTimeout(400);
  expect(await moving(page)).toContain('wl-spin');
});

test('Enter in a field of a busy button’s form sends nothing, and sends once it is free', async ({
  page,
}) => {
  await page.goto('/styleguide/buttons-and-fields');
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
  await page.goto('/styleguide/buttons-and-fields');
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

test('a template radio is described by its statuses and words, as a screen reader hears it', async ({
  page,
}) => {
  await page.goto('/styleguide/buttons-and-fields');
  await expect(page.getByRole('radio', { name: 'Software team' })).toHaveAccessibleDescription(
    /^To do .*Code review .*Done.*Task, Bug and Epic\./,
  );
});

test('the page card holds a 44 px block button that sets the public button tokens, as sign-in does', async ({
  page,
}) => {
  await page.goto('/styleguide/buttons-and-fields');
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

test.describe('keys', () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
  });

  test('Space and Enter press a toggle button, and the busy submit keeps its place in the walk and sends nothing', async ({
    page,
  }) => {
    await open(page, '/styleguide/buttons-and-fields');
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
    await open(page, '/styleguide/buttons-and-fields');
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
});
