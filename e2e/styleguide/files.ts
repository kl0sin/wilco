import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';

/** The styleguide's files (apps/web/src/app/attachments/testing.ts) have ids the dev server cannot answer: their bytes are the prototype's invented media, served for those ids, so a picture, a thumbnail and the viewer draw as on the real page. */
const FIXTURES = new URL('../fixtures/attachments/', import.meta.url);
const id = (n: number) => `019ad2c0-0000-7000-8000-${String(n).padStart(12, '0')}`;
const FILES: Record<string, [string, string]> = {
  [id(1)]: ['pad-after-fix.png', 'image/png'],
  [id(2)]: ['rotation-riverside.mp4', 'video/mp4'],
  [id(5)]: ['tablet-8in-depot.jpg', 'image/jpeg'],
  [id(6)]: ['handover-sheet-riverside.pdf', 'application/pdf'],
  [id(7)]: ['pad-off-centre.png', 'image/png'],
};

export async function serveFiles(page: Page): Promise<void> {
  await page.route(/\/api\/v1\/attachments\/[0-9a-f-]{36}(\/thumb|\/download)?$/, (route) => {
    const [, found, thumb] = /([0-9a-f-]{36})(\/thumb)?/.exec(route.request().url()) ?? [];
    const file = FILES[found ?? ''];
    if (!file) return route.fulfill({ status: 404 });
    // A video's and a PDF's poster: the picture of the strip stands in for it here.
    const [name, type] =
      thumb && !file[1].startsWith('image/') ? ['pad-after-fix.png', 'image/png'] : file;
    return route.fulfill({
      status: 200,
      body: readFileSync(new URL(name, FIXTURES)),
      contentType: type,
    });
  });
}
