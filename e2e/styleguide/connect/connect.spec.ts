import { expect, test } from '@playwright/test';
import { categoryChecks } from '../checks.js';
import { moving } from '../../motion.js';

// The styleguide's connect page (/styleguide/connect): the checks every page takes, then its own.
categoryChecks('connect');

// What jsdom cannot measure (connect-simple prototype): the five tiles stand in one row on a wide sheet and become rows below 620 px of room; the waiting dot moves by opacity and transform only.
for (const width of [1280, 390] as const)
  test(`the tiles stand in one row when there is room, and in rows at ${width} px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/styleguide/connect');
    const labels = page.locator('app-connect-tiles.first label');
    await expect(labels).toHaveCount(5);
    const tops = await labels.evaluateAll((labels) =>
      labels.map((label) => Math.round(label.getBoundingClientRect().top)),
    );
    expect(tops).toHaveLength(5);
    expect(new Set(tops).size).toBe(width === 1280 ? 1 : 5);
  });

test('a tile keeps its height when it says it connected', async ({ page }) => {
  await page.goto('/styleguide/connect');
  const height = (which: string) =>
    page
      .locator(`app-connect-tiles.${which} label`)
      .first()
      .evaluate((label) => Math.round(label.getBoundingClientRect().height));
  await expect(page.locator('app-connect-tiles.connected .sub.ok')).toBeVisible();
  expect(await height('connected')).toBe(await height('first'));
  expect(await height('first')).toBe(138);
});

test('the waiting dot moves by opacity and transform only', async ({ page }) => {
  await page.goto('/styleguide/connect');
  const dot = page.locator('app-connect-steps.waiting .dot');
  await expect(dot).toBeVisible();
  const keyframes = await dot.evaluate((node) =>
    node.getAnimations().flatMap((animation) =>
      (animation.effect as KeyframeEffect)
        .getKeyframes()
        .flatMap((frame) => Object.keys(frame))
        .filter((key) => !['offset', 'computedOffset', 'easing', 'composite'].includes(key)),
    ),
  );
  expect([...new Set(keyframes)].sort()).toEqual(['opacity', 'transform']);
});

// The Connected card (connect-done prototype, take A): the check draws itself, the card rises and the prompts come in by opacity and transform only, and a finished run is the reduced-motion picture.
test('the Connected card moves by opacity and transform only, and ends where reduced motion starts', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/styleguide/connect');
  const card = page.locator('app-connected-card.known');
  await expect(card.getByRole('heading', { level: 2, name: 'Connected' })).toBeVisible();
  const keyframes = await card.evaluate((node) =>
    node.getAnimations({ subtree: true }).flatMap((animation) =>
      (animation.effect as KeyframeEffect)
        .getKeyframes()
        .flatMap((frame) => Object.keys(frame))
        .filter((key) => !['offset', 'computedOffset', 'easing', 'composite'].includes(key)),
    ),
  );
  expect([...new Set(keyframes)].sort()).toEqual(['opacity', 'transform']);
  const picture = () =>
    card.evaluate(async (node) => {
      await Promise.all(
        node.getAnimations({ subtree: true }).map((animation) => animation.finished),
      );
      const box = node.querySelector('section')!.getBoundingClientRect();
      const rows = [...node.querySelectorAll('li')].map((li) => getComputedStyle(li).opacity);
      return { top: Math.round(box.top), height: Math.round(box.height), rows };
    });
  const ran = await picture();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await expect(card.getByRole('heading', { level: 2, name: 'Connected' })).toBeVisible();
  expect(await moving(page)).toEqual([]);
  expect(await picture()).toEqual(ran);
});
