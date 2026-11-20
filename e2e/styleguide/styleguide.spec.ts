import { expect, test, type Page } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';

// The styleguide runs on the development server (the production build has none), with no database and no API behind it.
test('the styleguide passes axe in light and dark', async ({ page }) => {
  await page.goto('/styleguide');
  await expect(page.getByRole('heading', { level: 1, name: 'Styleguide' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Glyphs' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Buttons and links' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Fields' })).toBeVisible();
  await checkAccessibility(page, 'the styleguide');
  // The states that appear on demand: a busy button past its wait, the enter sample, the toast in both tones.
  await page.getByRole('button', { name: 'Make it busy' }).click();
  await page.getByRole('button', { name: 'Show the sample' }).click();
  await page.getByRole('button', { name: 'Show a failure' }).click();
  await expect(page.getByRole('alert')).toContainText('Your change was not saved.');
  await page.waitForTimeout(500);
  await checkAccessibility(page, 'the styleguide with a failure toast');
  await page.getByRole('button', { name: 'Show a confirmation' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'FLT-449 moved' })).toBeVisible();
  await checkAccessibility(page, 'the styleguide with a confirmation toast');
});

test('says the busy label once the wait has lasted, in a live region nobody sees', async ({
  page,
}) => {
  await page.goto('/styleguide');
  await page.getByRole('button', { name: 'Make it busy' }).click();
  const region = page.locator('.cdk-live-announcer-element');
  await expect(region).toHaveText('Creating the project…');
  await expect(region).toHaveAttribute('aria-live', 'polite');
  const box = await region.boundingBox();
  expect([box?.width, box?.height]).toEqual([1, 1]);
});

/** Animations that are still moving: running and longer than the 0.01 ms the reduced-motion tokens leave. */
const moving = (page: Page) =>
  page.evaluate(() =>
    document
      .getAnimations()
      .filter(
        (animation) =>
          animation.playState === 'running' && Number(animation.effect?.getTiming().duration) > 1,
      )
      .map((animation) => (animation as CSSAnimation).animationName ?? 'transition'),
  );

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
  await expect(page.getByRole('alert')).toBeVisible();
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
  await page.waitForTimeout(500);
  const busy = await page.locator('.wl-btn[aria-busy="true"]').evaluateAll((buttons) =>
    buttons.map((button) => {
      const ring = getComputedStyle(button, '::after');
      return {
        name: button.textContent?.trim(),
        ring: ring.borderTopColor,
        shown: ring.opacity,
        label: getComputedStyle(button).webkitTextFillColor,
      };
    }),
  );
  expect(busy.map((button) => button.name)).toEqual(['Saving', 'Saving a line', 'Saving a ghost']);
  for (const button of busy) {
    expect(button, button.name).toMatchObject({ shown: '1', label: 'rgba(0, 0, 0, 0)' });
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
  const edges = await page
    .locator('#styleguide-sizes .wl-btn--line, .wl-input')
    .evaluateAll((controls) => controls.map((control) => getComputedStyle(control).outlineStyle));
  expect(edges.length).toBeGreaterThan(3);
  expect(new Set(edges)).toEqual(new Set(['solid']));
});
