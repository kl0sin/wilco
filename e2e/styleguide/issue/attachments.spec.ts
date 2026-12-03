import { expect, test, type Page } from '@playwright/test';
import { checkAccessibility } from '../../accessibility.js';
import { serveFiles } from '../files.js';

// The issue's files in the styleguide (attachments plan, delivery B, task 9): what jsdom cannot measure. Take B's strip under the description (128 × 96 tiles that wrap, three across at 390), the rows, an upload at its final size, the still drag words, the composer's rows, the viewer on an image, a PDF and a video, with Escape giving focus back; no count anywhere and no sideways scroll; axe. The files' bytes are the prototype's invented media, served for the styleguide's ids.
const sample = (page: Page, name: string) =>
  page.locator(`app-attachment-parts app-files-sample.${name}`);

for (const width of [1440, 390] as const)
  for (const colorScheme of ['light', 'dark'] as const)
    test(`the files draw as take B does, ${colorScheme} at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme });
      await serveFiles(page);
      await page.goto('/styleguide/issue');
      const card = sample(page, 'with');
      await card.scrollIntoViewIfNeeded();
      const tiles = card.locator('.tiles .tile');
      await expect(tiles).toHaveCount(4);
      const box = await tiles.first().boundingBox();
      if (width === 1440) expect([box?.width, box?.height]).toEqual([128, 96]);
      else {
        // Three across, 4:3, filling the width.
        const row = await card.locator('.tiles').boundingBox();
        const third = await tiles.nth(2).boundingBox();
        expect(Math.round((third?.x ?? 0) + (third?.width ?? 0))).toBeLessThanOrEqual(
          Math.round((row?.x ?? 0) + (row?.width ?? 0)),
        );
        expect(Math.round(((box?.width ?? 0) * 3) / 4)).toBe(Math.round(box?.height ?? 0));
      }
      await expect(card.locator('li.row')).toHaveCount(2);
      // The description's own picture is drawn in the text, once.
      await expect(card.locator('.prose img.wl-file')).toHaveAttribute(
        'aria-label',
        'Open pad-off-centre.png',
      );
      // No count anywhere.
      expect(await page.locator('app-attachment-parts').textContent()).not.toMatch(
        /\+\d|\d+ files|\d+ of \d+/,
      );
      // An upload stands at its final size: the tile as big as the others.
      const up = sample(page, 'uploading').locator('.tiles li').first();
      expect((await up.boundingBox())?.height).toBe(box?.height);
      await expect(sample(page, 'veil').locator('.words p')).toHaveText([
        'Drop to attach to DSP-221',
        '25 MB at most',
      ]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      );
      if (colorScheme === 'light') await checkAccessibility(page, `the files at ${width} px`);
    });

test('the viewer opens on an image, a PDF and a video, walks with the arrows and gives focus back on Escape', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await serveFiles(page);
  await page.goto('/styleguide/issue');
  const opens = sample(page, 'viewer');
  const viewer = opens.locator('dialog.viewer');
  const image = opens.getByRole('button', { name: 'pad-after-fix.png' });
  await image.scrollIntoViewIfNeeded();
  await image.click();
  await expect(viewer).toBeVisible();
  await expect(viewer.locator('img.one')).toBeVisible();
  await expect(viewer.getByRole('button', { name: 'Previous', exact: true })).toBeDisabled();
  await page.keyboard.press('ArrowRight');
  await expect(viewer.locator('video.one')).toBeVisible();
  await expect(viewer.locator('.name')).toHaveText('rotation-riverside.mp4');
  await page.keyboard.press('Escape');
  await expect(viewer).toBeHidden();
  await expect(image).toBeFocused();
  await opens.getByRole('button', { name: 'handover-sheet-riverside.pdf' }).click();
  await expect(
    viewer.getByRole('img', { name: 'handover-sheet-riverside.pdf, page 1' }),
  ).toBeVisible();
  await checkAccessibility(page, 'the viewer on a PDF');
  await page.keyboard.press('Escape');
  await expect(viewer).toBeHidden();
});
