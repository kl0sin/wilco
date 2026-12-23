import { readFileSync } from 'node:fs';
import { expect, test, type Page, type Response } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import { stampNow } from '../stamp.js';

// Attachments, delivery B (attachments plan, "Delivery B"; take B of the prototype): files on an issue through the page. Attach a file through the picker, a drop, a paste into the description and into a comment, Save while a paste uploads (the stored text holds the /api address, never a blob:), a name with "]", both refusals before any request, an upload's end that moves nothing, the viewer's walk and Escape with focus back, a video's Range, Delete and Undo with Activity where it stood, the board card unchanged, 390 with no sideways scroll, axe. Each test makes its own project (a key new on every run), so a retry on the same database starts clean. Invented files from e2e/fixtures/attachments/ (the prototype's media); invented people: Anna K.
//
// The API's shape, as the design writes it, lives in API below and nowhere else: when delivery A's e2e/attachments.ts helpers are on main, these few lines move to them.

const FIXTURES = new URL('../fixtures/attachments/', import.meta.url);
const bytes = (name: string) => readFileSync(new URL(name, FIXTURES));

const API = {
  /** The upload's answer, as the web sends it (POST …/attachments?id=…&name=…). */
  isUpload: (response: Response, name: string) =>
    response.request().method() === 'POST' &&
    /\/api\/v1\/issues\/[^/]+\/attachments\?/.test(response.url()) &&
    new URL(response.url()).searchParams.get('name') === name,
  /** Any request that would store a file. */
  isAnyUpload: (url: string, method: string) =>
    method === 'POST' && /\/api\/v1\/issues\/[^/]+\/attachments\?/.test(url),
  /** The id the web chose for an upload (it sends it in the address, so its text can name the file before the answer): read from the request, since Chrome may already have let go of a response's body. */
  idOf: (response: Response) => {
    expect(response.status()).toBe(201);
    return new URL(response.url()).searchParams.get('id')!;
  },
  file: (id: string) => `/api/v1/attachments/${id}`,
  issue: (key: string) => `/api/v1/issues/${key}`,
};

async function signIn(page: Page): Promise<void> {
  await page.goto('/sign-in');
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  await page.getByLabel('Email', { exact: true }).fill('anna@example.com');
  await page.getByLabel('Name', { exact: true }).fill('Anna K.');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
}

const origin = (page: Page) => ({ origin: new URL(page.url()).origin });

/** A project of its own with one issue, its description given; answers the issue's key. */
async function seed(page: Page, description: string): Promise<string> {
  const key = `F${stampNow().toString(36).toUpperCase().slice(-7)}`;
  const project = await page.request.post('/api/v1/projects', {
    data: { key, name: 'Dispatch', template: 'software' },
    headers: origin(page),
  });
  expect(project.ok()).toBe(true);
  const issue = await page.request.post(`/api/v1/projects/${key}/issues`, {
    data: { title: 'The signature line sits left of the pen', description },
    headers: origin(page),
  });
  expect(issue.ok()).toBe(true);
  return ((await issue.json()) as { key: string }).key;
}

async function openIssue(page: Page, key: string): Promise<void> {
  await page.goto(`/issues/${key}`);
  await expect(page.getByRole('list', { name: 'Activity' })).toBeVisible();
}

/** Every request that would store a file, from now on. */
function uploadsSeen(page: Page): string[] {
  const seen: string[] = [];
  page.on('request', (request) => {
    if (API.isAnyUpload(request.url(), request.method())) seen.push(request.url());
  });
  return seen;
}

/** Drops files on `selector` as a browser does: a DataTransfer through dragenter, dragover and drop at its middle. */
async function drop(
  page: Page,
  selector: string,
  files: { name: string; type: string; data: Buffer }[],
  release = true,
) {
  await page.evaluate(
    ({ selector, files, release }) => {
      const target = document.querySelector(selector)!;
      const box = target.getBoundingClientRect();
      const transfer = new DataTransfer();
      for (const file of files)
        transfer.items.add(
          new File([Uint8Array.from(atob(file.data), (c) => c.charCodeAt(0))], file.name, {
            type: file.type,
          }),
        );
      const at = {
        clientX: box.left + box.width / 2,
        clientY: box.top + Math.min(box.height / 2, 80),
      };
      const fire = (type: string) =>
        target.dispatchEvent(
          new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: transfer, ...at }),
        );
      fire('dragenter');
      fire('dragover');
      if (release) fire('drop');
    },
    {
      selector,
      release,
      files: files.map((file) => ({ ...file, data: file.data.toString('base64') })),
    },
  );
}

/** Pastes a file into `selector` as the clipboard would. */
async function paste(page: Page, selector: string, name: string, type: string) {
  await page.evaluate(
    ({ selector, name, type, data }) => {
      const transfer = new DataTransfer();
      transfer.items.add(
        new File([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], name, { type }),
      );
      document
        .querySelector(selector)!
        .dispatchEvent(
          new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: transfer }),
        );
    },
    { selector, name, type, data: bytes('pad-after-fix.png').toString('base64') },
  );
}

const noSideScroll = async (page: Page, width: number) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    width,
  );

test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

test('a new issue takes a pasted picture into its description and a PDF and a CSV as rows under it: nothing is sent till Create, then all are the issue’s, the picture in the text and the others in the strip', async ({
  page,
}) => {
  await signIn(page);
  const project = `N${stampNow().toString(36).toUpperCase().slice(-7)}`;
  expect(
    (
      await page.request.post('/api/v1/projects', {
        data: { key: project, name: 'Dispatch', template: 'software' },
        headers: origin(page),
      })
    ).ok(),
  ).toBe(true);
  await page.goto(`/projects/${project}/backlog`);
  const seen = uploadsSeen(page);
  await page.locator('app-page-header').getByRole('button', { name: 'New issue' }).click();
  const dialog = page.getByRole('dialog', { name: 'New issue' });
  await dialog.getByRole('textbox', { name: 'Title' }).fill('The pad sits left of the pen');
  const text = dialog.locator('.ProseMirror');
  await expect(text).toBeVisible();
  await text.click();
  await paste(page, 'app-new-issue-dialog .ProseMirror', 'pad-after-fix.png', 'image/png');
  // Drawn at once from the local file, at full strength: nothing is on its way yet.
  const picture = text.locator('.wl-file-image img');
  await expect(picture).toBeVisible();
  await expect
    .poll(() => picture.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth))
    .toBeGreaterThan(0);
  await expect(text.locator('.wl-file-image')).not.toHaveClass(/\bup\b/);
  await expect(dialog.getByRole('button', { name: 'Attach a file' })).toBeVisible();
  await dialog
    .locator('app-description-editor input[type=file]')
    .setInputFiles(new URL('handover-sheet-riverside.pdf', FIXTURES).pathname);
  // Any file but a picture stands as a row under the text, with its size and "×", never a link in it.
  const rows = dialog.locator('app-composer-files li');
  await expect(rows).toHaveText([/^handover-sheet-riverside\.pdf\s*\d+ KB\s*$/]);
  await expect(text.getByText('handover-sheet-riverside.pdf')).toHaveCount(0);
  await expect(
    dialog.getByRole('button', { name: 'Remove handover-sheet-riverside.pdf' }),
  ).toBeVisible();
  // A file dragged over the dialog: it dims and the words say where the file goes.
  await drop(
    page,
    'app-new-issue-dialog .pills',
    [{ name: 'pad-sizes.csv', type: 'text/csv', data: bytes('pad-sizes.csv') }],
    false,
  );
  await expect(dialog.getByText('Drop to add to the description')).toBeVisible();
  // Its description rises when the words still fit under it inside the dialog; with a tall one the words stand in the middle. Either way they are inside the dialog.
  const [words, box] = await Promise.all([
    dialog.locator('app-drop-veil .words').boundingBox(),
    dialog.locator('form.dialog').boundingBox(),
  ]);
  expect(words!.y + words!.height).toBeLessThanOrEqual(box!.y + box!.height);
  // Released there, it stands as a row too.
  await drop(page, 'app-new-issue-dialog .pills', [
    { name: 'pad-sizes.csv', type: 'text/csv', data: bytes('pad-sizes.csv') },
  ]);
  await expect(dialog.getByText('Drop to add to the description')).toHaveCount(0);
  await expect(rows).toHaveText([/^handover-sheet-riverside\.pdf/, /^pad-sizes\.csv/]);
  await expect(text.getByText('pad-sizes.csv')).toHaveCount(0);
  // A long name wraps whole, never cut (a comment's rows are the same part); "×" leaves it out again.
  const long = `pad-sizes-${'riverside-depot-floor-bay-7-'.repeat(4)}night-shift.csv`;
  await dialog
    .locator('app-description-editor input[type=file]')
    .setInputFiles({ name: long, mimeType: 'text/csv', buffer: bytes('pad-sizes.csv') });
  const longName = rows.nth(2).locator('.name');
  await expect(longName).toHaveText(long);
  expect(await longName.evaluate((name) => name.scrollWidth <= name.clientWidth)).toBe(true);
  await dialog.getByRole('button', { name: `Remove ${long}` }).click();
  await expect(rows).toHaveCount(2);
  // A screenshot pasted with the caret in Title goes into the description too.
  await dialog.getByRole('textbox', { name: 'Title' }).focus();
  await paste(page, 'app-new-issue-dialog textarea.title', 'tablet-8in-depot.png', 'image/png');
  await expect(text.locator('.wl-file-image img')).toHaveCount(2);
  await expect(dialog.getByRole('textbox', { name: 'Title' })).toHaveValue(
    'The pad sits left of the pen',
  );
  await checkAccessibility(page, 'the New issue dialog with a pasted picture and two rows');
  expect(seen).toEqual([]);

  const created = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      response.url().endsWith(`/api/v1/projects/${project}/issues`),
  );
  const pictureSent = page.waitForResponse((response) =>
    API.isUpload(response, 'pad-after-fix.png'),
  );
  const pdfSent = page.waitForResponse((response) =>
    API.isUpload(response, 'handover-sheet-riverside.pdf'),
  );
  const others = ['pad-sizes.csv', 'tablet-8in-depot.png'].map((name) =>
    page.waitForResponse((response) => API.isUpload(response, name)),
  );
  // The PDF's upload is held, so its row is seen while it goes up: "Uploading" and its bar.
  let letPdfGo!: () => void;
  const pdfHeld = new Promise<void>((done) => (letPdfGo = done));
  await page.route(
    (url) => url.searchParams.get('name') === 'handover-sheet-riverside.pdf',
    async (route) => {
      await pdfHeld;
      await route.continue();
    },
  );
  await dialog.getByRole('button', { name: /^Create issue/ }).click();
  await expect(rows.first()).toHaveText(/^handover-sheet-riverside\.pdf\s*Uploading\s*$/);
  await expect(rows.first().locator('.bar')).toHaveCount(1);
  letPdfGo();
  const key = ((await (await created).json()) as { key: string }).key;
  const [pictureId, pdfId] = [API.idOf(await pictureSent), API.idOf(await pdfSent)];
  const [csvId, titleId] = (await Promise.all(others)).map(API.idOf);
  await expect(dialog).toHaveCount(0);
  // All went to the new issue, after it existed: the pictures as its description's own files, the rows' files as Attach a file sends them. None is held, so none is swept.
  expect(seen.every((url) => url.includes(`/api/v1/issues/${key}/attachments?`))).toBe(true);
  const listed = (await (await page.request.get(`${API.issue(key)}/attachments`)).json()) as {
    items: { id: string; inDescription: boolean; held: boolean }[];
  };
  expect(listed.items.map((item) => [item.id, item.inDescription, item.held]).sort()).toEqual(
    [
      [pictureId, true, false],
      [pdfId, false, false],
      [csvId, false, false],
      [titleId, true, false],
    ].sort(),
  );

  await openIssue(page, key);
  const description = page.locator('app-description-card .prose');
  const shown = description.locator('img.wl-file').first();
  await expect(shown).toHaveAttribute('aria-label', 'Open pad-after-fix.png');
  await expect
    .poll(() => shown.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth))
    .toBeGreaterThan(0);
  await expect(description.locator('img.wl-file')).toHaveCount(2);
  await expect(description.getByText('handover-sheet-riverside.pdf')).toHaveCount(0);
  await expect(description.getByText('pad-sizes.csv')).toHaveCount(0);
  const card = page.locator('app-description-card');
  await expect(
    card.getByRole('button', { name: /^Open handover-sheet-riverside\.pdf, PDF/ }),
  ).toBeVisible();
  await expect(card.getByRole('link', { name: /^Download pad-sizes\.csv, file/ })).toBeVisible();
});

test('a file that is not a picture dropped on the open description goes to the issue’s strip, not the text; a picture still lands in the text', async ({
  page,
}) => {
  await signIn(page);
  const key = await seed(page, 'The handover sheet is below.');
  await openIssue(page, key);
  const card = page.locator('app-description-card');
  await card.getByRole('button', { name: 'Edit description' }).click();
  const text = card.locator('.ProseMirror');
  await expect(text).toBeFocused();
  const pdfSent = page.waitForResponse((response) =>
    API.isUpload(response, 'handover-sheet-riverside.pdf'),
  );
  await drop(page, 'app-description-card .ProseMirror', [
    {
      name: 'handover-sheet-riverside.pdf',
      type: 'application/pdf',
      data: bytes('handover-sheet-riverside.pdf'),
    },
  ]);
  const pdfId = API.idOf(await pdfSent);
  // In the strip at once, not held: everyone reading the issue sees it, as a file from Attach a file.
  await expect(
    card.getByRole('button', { name: /^Open handover-sheet-riverside\.pdf, PDF/ }),
  ).toBeVisible();
  await expect(text.getByText('handover-sheet-riverside.pdf')).toHaveCount(0);
  const picture = page.waitForResponse((response) => API.isUpload(response, 'pad-after-fix.png'));
  await drop(page, 'app-description-card .ProseMirror', [
    { name: 'pad-after-fix.png', type: 'image/png', data: bytes('pad-after-fix.png') },
  ]);
  API.idOf(await picture);
  await expect(text.locator('.wl-file-image img')).toHaveCount(1);
  // Cancel keeps the PDF: it is the issue's, not the draft's.
  await card.getByRole('button', { name: 'Cancel' }).click();
  await expect(card.locator('app-description-field')).toHaveCount(0);
  const listed = (await (await page.request.get(`${API.issue(key)}/attachments`)).json()) as {
    items: { id: string; inDescription: boolean; held: boolean }[];
  };
  expect(
    listed.items.filter((item) => item.id === pdfId).map((item) => [item.inDescription, item.held]),
  ).toEqual([[false, false]]);
  await expect(
    card.getByRole('button', { name: /^Open handover-sheet-riverside\.pdf, PDF/ }),
  ).toBeVisible();
});

// Files D review minor 13: over a tall open description the card rose and its words stood under it, out of the window. As over New issue, a card that leaves them no room in sight stays down and the words stand in the middle of the sheet.
for (const width of [1440, 1920, 390])
  test(`the veil's words stand in view over a tall open description, at ${width}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: width < 640 ? 844 : 900 });
    await signIn(page);
    const lines = Array.from(
      { length: 40 },
      (_, at) =>
        `Step ${at + 1}: the night shift checks the pad at bay ${at + 1} before the gate opens.`,
    );
    const key = await seed(page, lines.join('\n\n'));
    await openIssue(page, key);
    const card = page.locator('app-description-card');
    await card.getByRole('button', { name: 'Edit description' }).click();
    await expect(card.locator('.ProseMirror')).toBeFocused();
    await drop(
      page,
      'app-description-card .ProseMirror',
      [
        {
          name: 'handover.pdf',
          type: 'application/pdf',
          data: bytes('handover-sheet-riverside.pdf'),
        },
      ],
      false,
    );
    const words = page.locator('app-drop-veil .words');
    await expect(words.locator('p')).toHaveText([
      'Drop to add to the description',
      '25 MB at most',
    ]);
    await expect(words.locator('.lead')).toBeInViewport({ ratio: 1 });
    await expect(words.locator('.limit')).toBeInViewport({ ratio: 1 });
  });

test('refuses a file of a kind not allowed and one too large before any request; a dragged file dims the issue with the words, and nothing counts', async ({
  page,
}) => {
  await signIn(page);
  const key = await seed(page, 'On the 8-inch tablets the line appears left of the pen.');
  await openIssue(page, key);
  const seen = uploadsSeen(page);
  const card = page.locator('app-description-card');
  await expect(card.getByRole('button', { name: 'Attach a file', exact: true })).toBeVisible();
  // No key cap beside it (no single-letter key in v1).
  await expect(card.locator('.attach + input + app-key-cap')).toHaveCount(0);

  // Both refusals, from the picker, in one toast, each after its names in bold.
  const big = Buffer.alloc(26 * 1024 * 1024);
  await card.locator('input[type=file]').setInputFiles([
    { name: 'run.exe', mimeType: 'application/octet-stream', buffer: Buffer.from('MZ') },
    { name: 'walkthrough.mp4', mimeType: 'video/mp4', buffer: big },
  ]);
  const toast = page.getByRole('alert');
  await expect(toast).toContainText(
    'run.exe This kind is not allowed. walkthrough.mp4 Too large: 25 MB at most.',
  );
  await expect(toast.locator('b')).toHaveText(['run.exe', 'walkthrough.mp4']);
  await toast.getByRole('button', { name: 'Dismiss' }).click();
  expect(seen).toEqual([]);

  // A dragged file: the sheet dims, the signal mark and the words in its middle; no dashed box, no ring.
  await drop(
    page,
    'main',
    [{ name: 'pad-after-fix.png', type: 'image/png', data: bytes('pad-after-fix.png') }],
    false,
  );
  const veil = page.locator('app-drop-veil .veil');
  await expect(veil).toBeVisible();
  await expect(veil.locator('.words p')).toHaveText([`Drop to attach to ${key}`, '25 MB at most']);
  expect(
    await veil.evaluate((el) => [
      getComputedStyle(el).borderTopWidth,
      getComputedStyle(el).outlineStyle,
    ]),
  ).toEqual(['0px', 'none']);
  await page.evaluate(() => {
    const transfer = new DataTransfer();
    transfer.items.add(new File(['x'], 'x.png'));
    document
      .querySelector('main')!
      .dispatchEvent(new DragEvent('dragleave', { bubbles: true, dataTransfer: transfer }));
  });
  await expect(veil).toHaveCount(0);
  expect(seen).toEqual([]);
  // The board card is unchanged: no clip, no count, no thumbnail (the prototype's notes, "The board").
  await page.goto(`/projects/${key}/board`);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(
    page.locator('app-board-card :is(app-file-glyph, img, [class*=attach])'),
  ).toHaveCount(0);
});

test('files through the picker, a drop and pastes; the viewer; Delete and Undo; a comment with files; 390 and axe', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await signIn(page);
  const key = await seed(page, 'On the 8-inch tablets the line appears left of the pen.');
  await page.setViewportSize({ width: 1440, height: 1000 });
  await openIssue(page, key);
  const card = page.locator('app-description-card');
  const activity = page.locator('app-activity-section');

  // Attach a file through the picker: a tile at once, named for what it opens; the server's answer, then its thumbnail.
  const picked = page.waitForResponse((response) => API.isUpload(response, 'pad-after-fix.png'));
  await card
    .locator('input[type=file]')
    .setInputFiles(new URL('pad-after-fix.png', FIXTURES).pathname);
  const tile = card.getByRole('button', { name: /^Open pad-after-fix\.png, image, \d+ KB$/ });
  expect((await picked).status()).toBe(201);
  await expect(tile).toBeVisible();

  // A row's upload ends and nothing moves: Activity stands where it stood. The upload is held until its row is drawn and still, so "during" is measured while it uploads.
  // Every motion that ends has ended (a loading shimmer runs forever and is left out).
  const settled = () =>
    page.evaluate(() =>
      Promise.all(
        document
          .getAnimations()
          .filter((each) => each.effect?.getComputedTiming().endTime !== Infinity)
          .map((each) => each.finished.catch(() => undefined)),
      ),
    );
  const before = await activity.boundingBox();
  let letGo!: () => void;
  const holding = new Promise<void>((done) => (letGo = done));
  await page.route(
    (url) => url.searchParams.get('name') === 'signature-trace.zip',
    async (route) => {
      await holding;
      await route.continue();
    },
  );
  const zipped = page.waitForResponse((response) => API.isUpload(response, 'signature-trace.zip'));
  await card
    .locator('input[type=file]')
    .setInputFiles(new URL('signature-trace.zip', FIXTURES).pathname);
  await expect(card.locator('li.row.up', { hasText: 'signature-trace.zip' })).toBeVisible();
  await settled();
  const during = await activity.boundingBox();
  letGo();
  expect((await zipped).status()).toBe(201);
  await expect(
    card.getByRole('link', { name: /^Download signature-trace\.zip, file/ }),
  ).toBeVisible();
  expect((await activity.boundingBox())?.y).toBe(during?.y);
  await settled();
  expect((await activity.boundingBox())?.y).toBe(during?.y);
  expect(during?.y).toBeGreaterThan(before?.y ?? 0);

  // A drop anywhere on the issue attaches the file to it.
  const dropped = page.waitForResponse((response) =>
    API.isUpload(response, 'tablet-8in-depot.jpg'),
  );
  await drop(page, 'app-activity-section', [
    { name: 'tablet-8in-depot.jpg', type: 'image/jpeg', data: bytes('tablet-8in-depot.jpg') },
  ]);
  expect((await dropped).status()).toBe(201);
  await expect(
    card.getByRole('button', { name: /^Open tablet-8in-depot\.jpg, image/ }),
  ).toBeVisible();

  // A video and a PDF; the video seeks with Range (206).
  const video = page.waitForResponse((response) =>
    API.isUpload(response, 'rotation-riverside.mp4'),
  );
  await card
    .locator('input[type=file]')
    .setInputFiles([
      new URL('rotation-riverside.mp4', FIXTURES).pathname,
      new URL('handover-sheet-riverside.pdf', FIXTURES).pathname,
    ]);
  const videoId = API.idOf(await video);
  const ranged = await page.request.get(API.file(videoId), { headers: { Range: 'bytes=0-99' } });
  expect([ranged.status(), ranged.headers()['content-range']?.startsWith('bytes 0-99/')]).toEqual([
    206,
    true,
  ]);
  await expect(
    card.getByRole('button', { name: /^Open handover-sheet-riverside\.pdf, PDF/ }),
  ).toBeVisible();

  // A paste into the description, Save while it uploads: the stored text holds the /api address, never a blob:; a name with "]" saves escaped.
  await card.getByRole('button', { name: 'Edit description' }).click();
  const text = card.locator('.ProseMirror');
  await expect(text).toBeFocused();
  await page.keyboard.press('End');
  // The upload is held until Save is pressed, so the save really goes while it uploads.
  let letPasteGo!: () => void;
  const pasteHeld = new Promise<void>((done) => (letPasteGo = done));
  await page.route(
    (url) => url.searchParams.get('name') === 'bay]7.png',
    async (route) => {
      await pasteHeld;
      await route.continue();
    },
  );
  const pasted = page.waitForResponse((response) => API.isUpload(response, 'bay]7.png'));
  await paste(page, 'app-description-card .ProseMirror', 'bay]7.png', 'image/png');
  // The picture's own img (ProseMirror adds an img.ProseMirror-separator after an inline node that ends its line), drawn from its local preview while it uploads.
  await expect(text.locator('.wl-file-image.up img')).toHaveCount(1);
  await card.getByRole('button', { name: /^Save/ }).click();
  letPasteGo();
  const pastedId = API.idOf(await pasted);
  await expect(card.locator('app-description-field')).toHaveCount(0);
  const stored = (await (await page.request.get(API.issue(key))).json()) as { description: string };
  expect(stored.description).toContain(`![bay\\]7.png](${API.file(pastedId)})`);
  expect(stored.description).not.toContain('blob:');
  await expect(card.locator('.prose img.wl-file')).toHaveAttribute('aria-label', 'Open bay]7.png');

  // The picture keeps its box before its bytes come (the list gives its size): with them held, Activity already stands where it stays.
  let showPicture!: () => void;
  const picture = new Promise<void>((done) => (showPicture = done));
  const isPicture = (url: URL) => url.pathname === API.file(pastedId);
  await page.route(isPicture, async (route) => {
    await picture;
    await route.continue();
  });
  await page.reload();
  await expect(page.getByRole('list', { name: 'Activity' })).toBeVisible();
  const inText = card.locator('.prose img.wl-file');
  const loaded = () => inText.evaluate((img: HTMLImageElement) => img.naturalWidth);
  await expect(inText).toHaveCount(1);
  await settled();
  expect(await loaded()).toBe(0);
  const unloaded = await activity.boundingBox();
  showPicture();
  await expect.poll(loaded).toBeGreaterThan(0);
  await settled();
  expect((await activity.boundingBox())?.y).toBe(unloaded?.y);
  await page.unroute(isPicture);

  // The viewer: from a tile, ← → walk newest first (the first file added is the last, its Next disabled), no "3 of 7", Escape gives focus back and the page unlocks.
  await tile.click();
  const viewer = page.locator('dialog.viewer');
  await expect(viewer).toBeVisible();
  await expect(viewer.locator('.name')).toHaveText('pad-after-fix.png');
  await expect(viewer.getByRole('button', { name: 'Next', exact: true })).toBeDisabled();
  await page.keyboard.press('ArrowLeft');
  await expect(viewer.locator('.name')).toHaveText('tablet-8in-depot.jpg');
  await page.keyboard.press('ArrowRight');
  await expect(viewer.locator('.name')).toHaveText('pad-after-fix.png');
  expect(await viewer.textContent()).not.toMatch(/\d+ of \d+/);
  await page.keyboard.press('Escape');
  await expect(viewer).toBeHidden();
  await expect(tile).toBeFocused();

  // Delete and Undo: the row leaves, the toast offers Undo, the row comes back and Activity stands where it stood.
  const row = card.locator('li.row', { hasText: 'signature-trace.zip' });
  const stood = await activity.boundingBox();
  await row.hover();
  await row.getByRole('button', { name: 'More for signature-trace.zip' }).click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await expect(row).toHaveCount(0);
  const deleted = page.getByRole('status').filter({ hasText: 'Deleted signature-trace.zip' });
  await expect(deleted).toBeVisible();
  await deleted.getByRole('button', { name: 'Undo' }).click();
  await expect(card.locator('li.row', { hasText: 'signature-trace.zip' })).toBeVisible();
  await expect.poll(async () => (await activity.boundingBox())?.y).toBe(stood?.y);

  // A comment with files: a pasted picture in its text, a file as a row under it; Comment needs text.
  await page.getByRole('button', { name: /^Write (a|the first) comment/ }).click();
  const composer = page.locator('app-comment-composer');
  await expect(composer.locator('.ProseMirror')).toBeFocused();
  await page.keyboard.type('Same at Mill Lane. The photo, and the pad sizes from there:');
  const inComment = page.waitForResponse((response) => API.isUpload(response, 'mill-lane.png'));
  await paste(page, 'app-comment-composer .ProseMirror', 'mill-lane.png', 'image/png');
  expect((await inComment).status()).toBe(201);
  const csv = page.waitForResponse((response) => API.isUpload(response, 'pad-sizes.csv'));
  await composer
    .locator('input[type=file]')
    .setInputFiles(new URL('pad-sizes.csv', FIXTURES).pathname);
  expect((await csv).status()).toBe(201);
  await expect(composer.locator('app-composer-files li')).toHaveText(/pad-sizes\.csv/);
  const sent = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' && response.url().endsWith(`/issues/${key}/comments`),
  );
  await composer.getByRole('button', { name: /^Comment/ }).click();
  const body = (await sent).request().postDataJSON() as { attachments?: string[] };
  expect(body.attachments).toHaveLength(1);
  const entry = page.locator('ol.wl-entries > li[appcommententry]').first();
  // The fixture is 123 bytes: the line names it and rounds its size up to 1 KB.
  const line = entry.locator('app-comment-files .line');
  await expect(line.locator('.name')).toHaveText('pad-sizes.csv');
  await expect(line.locator('.size')).toHaveText('1 KB');
  await expect(card.locator('li.row', { hasText: 'pad-sizes.csv' })).toContainText(
    "in Anna K.'s comment",
  );

  // 390: three tiles across, rows on two lines, no sideways scroll; axe in both themes.
  await page.setViewportSize({ width: 390, height: 900 });
  await noSideScroll(page, 390);
  await checkAccessibility(page, 'the issue with its files at 390');
  await page.setViewportSize({ width: 1440, height: 1000 });
  await checkAccessibility(page, 'the issue with its files at 1440');
});
