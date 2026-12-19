import { expect, test, type Locator, type Page } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import { moving, reduceMotion } from '../motion.js';
import { stampNow } from '../stamp.js';

// The flows share one database during a run and nothing deletes a project, so every flow makes a project of its own.
const KEY = `E${stampNow().toString(36).toUpperCase().slice(-7)}`;
const origin = (page: Page) => ({ origin: new URL(page.url()).origin });

/** What an assistant might have written: a list, a table, raw HTML and a paragraph, in a style the editor would not write itself. */
const WRITTEN = [
  'The crew app loses the route after a call.',
  '',
  '* Start a route with two legs',
  '* Answer a call and hang up',
  '',
  '| Device   | Route kept |',
  '|:---------|-----------:|',
  '| Tablet A |         no |',
  '| Tablet B |        yes |',
  '',
  '<details>',
  '<summary>Log</summary>',
  '',
  'state lost after resume',
  '',
  '</details>',
  '',
  '__Expected:__ the map with the route.',
  '',
].join('\n');

const stored = async (page: Page, key: string) =>
  ((await (await page.request.get(`/api/v1/issues/${key}`)).json()) as { description: string })
    .description;
const saved = (page: Page, key: string) =>
  page.waitForResponse(
    (response) =>
      response.request().method() === 'PATCH' && response.url().endsWith(`/issues/${key}`),
  );
/** Puts the caret at the end of a piece of the text, as a click there and End would on every platform (End does not move the caret on a Mac). */
async function caretAfter(page: Page, target: Locator): Promise<void> {
  await target.click();
  await target.evaluate((node) => {
    const range = document.createRange();
    range.selectNodeContents(node);
    range.collapse(false);
    getSelection()?.removeAllRanges();
    getSelection()?.addRange(range);
  });
}
const editor = (page: Page) => page.getByRole('textbox', { name: 'Description', exact: true });
const toolbar = (page: Page) => page.getByRole('toolbar', { name: 'Formatting' });

test.beforeEach(async ({ page }) => {
  await page.goto('/sign-in');
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  await page.getByLabel('Email', { exact: true }).fill('anna@example.com');
  await page.getByLabel('Name', { exact: true }).fill('Anna K.');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
});

test('the description editor on the issue page keeps every line it was not asked to change, formats, links and keeps a draft across a reload', async ({
  page,
}) => {
  const created = await page.request.post('/api/v1/projects', {
    data: { key: KEY, name: 'Ferry', template: 'software', visibility: 'organisation' },
    headers: origin(page),
  });
  expect(created.ok()).toBe(true);
  const issue = await page.request.post(`/api/v1/projects/${KEY}/issues`, {
    data: { title: 'Route lost after a call', description: WRITTEN },
    headers: origin(page),
  });
  expect(issue.ok()).toBe(true);
  const ISSUE = `${KEY}-1`;
  await page.goto(`/issues/${ISSUE}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Route lost after a call');

  // E opens the editor in place; the kept HTML block shows as its source, named. The click that hands the keys to the page lands on the section's heading, not on the title, which is a button that opens its own field.
  await page.getByRole('heading', { level: 2, name: 'Description' }).click();
  await page.keyboard.press('e');
  await expect(toolbar(page)).toBeVisible();
  await expect(editor(page)).toBeFocused();
  await expect(page.getByRole('group', { name: 'Kept as Markdown' }).first()).toContainText(
    '<details>',
  );
  await checkAccessibility(page, 'the issue page with the description editor');

  // One word in one table cell: every other line of the stored Markdown stays as the author wrote it.
  await caretAfter(page, editor(page).getByRole('cell', { name: 'Tablet A' }).locator('p'));
  await page.keyboard.type(' (old)');
  let save = saved(page, ISSUE);
  await page.keyboard.press('ControlOrMeta+Enter');
  expect((await save).ok()).toBe(true);
  await expect(toolbar(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Edit description' })).toBeFocused();
  expect(await stored(page, ISSUE)).toBe(
    WRITTEN.replace('| Tablet A |         no |', '| Tablet A (old) |         no |'),
  );

  // E, then typing with no pause: every key lands in the description, none is left to the page while the field opens; Cancel stores nothing.
  await page.getByRole('heading', { level: 2, name: 'Description' }).click();
  await page.keyboard.press('e');
  await page.keyboard.type('Typed at once');
  await expect(editor(page)).toContainText('Typed at once');
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(toolbar(page)).toHaveCount(0);

  // Format with the toolbar and with the shortcuts, add a link from the popover, and a task list.
  await page.getByRole('button', { name: 'Edit description' }).click();
  await expect(toolbar(page)).toBeVisible();
  await caretAfter(page, editor(page).getByText('The crew app loses the route after a call.'));
  await page.keyboard.press('Enter');
  await page.keyboard.press('ControlOrMeta+b');
  await page.keyboard.type('Seen');
  await page.keyboard.press('ControlOrMeta+b');
  await page.keyboard.type(' on ');
  await toolbar(page).getByRole('button', { name: 'Italic' }).click();
  await expect(toolbar(page).getByRole('button', { name: 'Italic' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.keyboard.type('two');
  await toolbar(page).getByRole('button', { name: 'Italic' }).click();
  await page.keyboard.type(' tablets, see ');
  await page.keyboard.press('ControlOrMeta+k');
  const link = page.getByRole('dialog', { name: 'Link' });
  await expect(link.getByRole('textbox', { name: 'Address' })).toBeFocused();
  await checkAccessibility(page, 'the issue page with the link popover');
  await page.keyboard.type('javascript:alert(1)');
  await page.keyboard.press('Enter');
  await expect(link).toContainText('Only web, mail and same-site addresses can be links.');
  await link.getByRole('textbox', { name: 'Address' }).fill('example.com/crash/18244');
  await page.keyboard.press('Enter');
  await expect(link).toHaveCount(0);
  await expect(editor(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await toolbar(page).getByRole('button', { name: 'Task list' }).click();
  await page.keyboard.type('ask QA');
  save = saved(page, ISSUE);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  expect((await save).ok()).toBe(true);
  const formatted = await stored(page, ISSUE);
  expect(formatted).toContain(
    'The crew app loses the route after a call.\n\n**Seen** on *two* tablets, see [https://example.com/crash/18244](https://example.com/crash/18244)\n\n- [ ] ask QA\n\n* Start a route with two legs\n',
  );
  expect(formatted.endsWith('__Expected:__ the map with the route.\n')).toBe(true);
  await expect(page.locator('app-markdown strong').first()).toHaveText('Seen');

  // A draft survives a reload and comes back with its words.
  await page.getByRole('button', { name: 'Edit description' }).click();
  await caretAfter(page, editor(page).getByText('ask QA', { exact: true }));
  await page.keyboard.type(' on Android 15');
  await expect
    .poll(() =>
      page.evaluate(() => Object.keys(sessionStorage).some((k) => k.startsWith('wilco.draft:'))),
    )
    .toBe(true);
  await expect
    .poll(() =>
      page.evaluate(
        () => Object.entries(sessionStorage).find(([k]) => k.startsWith('wilco.draft:'))?.[1] ?? '',
      ),
    )
    .toContain('ask QA on Android 15');
  await page.reload();
  // The editor's foot, in the main region: the announcer outside it may already have said the same sentence.
  await expect(page.getByRole('main').getByText('Restored what you were writing.')).toBeVisible();
  await expect(editor(page)).toContainText('ask QA on Android 15');
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(toolbar(page)).toHaveCount(0);

  // Undo and Redo, and the Markdown source shows what is stored.
  await page.getByRole('button', { name: 'Edit description' }).click();
  await toolbar(page).getByRole('button', { name: 'Markdown source' }).click();
  await expect(page.getByRole('textbox', { name: 'Description, Markdown source' })).toHaveValue(
    formatted,
  );
  await page.keyboard.press('Escape');
  await expect(toolbar(page)).toHaveCount(0);

  // Somebody else changes the description while it is being edited: the save meets the conflict, what was typed stays, and the next Save is the person's choice.
  await page.getByRole('button', { name: 'Edit description' }).click();
  await caretAfter(page, editor(page).getByText('ask QA', { exact: true }));
  await page.keyboard.type(' twice');
  const { version } = (await (await page.request.get(`/api/v1/issues/${ISSUE}`)).json()) as {
    version: number;
  };
  const other = await page.request.patch(`/api/v1/issues/${ISSUE}`, {
    data: { version, description: 'Changed by Piotr.\n' },
    headers: origin(page),
  });
  expect(other.ok()).toBe(true);
  save = saved(page, ISSUE);
  await page.keyboard.press('ControlOrMeta+Enter');
  expect((await save).status()).toBe(409);
  await expect(page.getByRole('alert')).toContainText('This issue changed while you were editing.');
  await expect(editor(page)).toContainText('ask QA twice');
  save = saved(page, ISSUE);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  expect((await save).ok()).toBe(true);
  expect(await stored(page, ISSUE)).toContain('- [ ] ask QA twice\n');

  // At 390 px the toolbar scrolls inside itself and nothing scrolls sideways.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Edit description' }).click();
  await expect(toolbar(page)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  expect(await toolbar(page).evaluate((bar) => bar.scrollWidth > bar.clientWidth)).toBe(true);
  // Opening the editor scrolls the page by however tall the header is, and a control left half under the sticky top line counts for axe as a target too small. That is a reading of the scroll position, not of the row (the status pill and Send to are both 32 px tall with 12 px between them): read the page from its top, the header and the open editor both in sight.
  await page.evaluate(() => scrollTo(0, 0));
  await checkAccessibility(page, 'the description editor at 390 px');
  // The link popover stays on the screen, and Tab goes round inside it, Add included (KEYBOARD-3, KEYBOARD-5).
  await caretAfter(page, editor(page).getByText('ask QA twice', { exact: true }));
  await page.keyboard.press('ControlOrMeta+k');
  const popover = page.getByRole('dialog', { name: 'Link' });
  await expect(popover.getByRole('textbox', { name: 'Address' })).toBeFocused();
  const box = await popover.boundingBox();
  expect(box && box.x >= 0 && box.x + box.width <= 390).toBe(true);
  await page.keyboard.press('Tab');
  await expect(popover.getByRole('button', { name: 'Add' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(popover.getByRole('textbox', { name: 'Address' })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(popover.getByRole('button', { name: 'Add' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(popover).toHaveCount(0);
});

/** What the page said last, politely. */
const said = (page: Page) =>
  page.evaluate(() => document.getElementById('wl-announcer')?.textContent ?? '');
/** The kept description draft of this issue in this tab, as stored (null when none). */
const keptDraft = (page: Page, issue: string) =>
  page.evaluate(
    (key) =>
      Object.entries(sessionStorage)
        .filter(([name]) => name.endsWith(`:${key}`))
        .map(([, value]) => JSON.parse(value) as { markdown: string; closed?: true })[0] ?? null,
    issue,
  );
const draftKept = (page: Page) => page.locator('app-description-card .head .kept');
/** Edit's box from the card's own corner, and the head's height: what would show a jump in the head. */
const editInCard = (page: Page) =>
  page.locator('app-description-card').evaluate((card) => {
    const corner = card.getBoundingClientRect();
    const edit = card.querySelector('#description-edit')!.getBoundingClientRect();
    const head = card.querySelector('.head')!.getBoundingClientRect();
    const round = (value: number) => Math.round(value * 10) / 10;
    return {
      x: round(edit.x - corner.x),
      y: round(edit.y - corner.y),
      width: round(edit.width),
      head: round(head.height),
    };
  });
const editButton = (page: Page) => page.getByRole('button', { name: 'Edit description' });

test('Escape keeps the description’s draft with “Draft kept” beside Edit: a reload keeps it closed, Edit brings it back, Cancel throws it away', async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  const key = `K${KEY.slice(1)}`;
  const created = await page.request.post('/api/v1/projects', {
    data: { key, name: `Dispatch ${key}`, template: 'software', visibility: 'organisation' },
    headers: origin(page),
  });
  expect(created.ok()).toBe(true);
  const ORIGINAL = 'After about 200 queued photos the retry queue stops.\n';
  const issue = await page.request.post(`/api/v1/projects/${key}/issues`, {
    data: { title: `Retry queue stalls ${key}`, description: ORIGINAL },
    headers: origin(page),
  });
  expect(issue.ok()).toBe(true);
  const ISSUE = `${key}-1`;
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/issues/${ISSUE}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Retry queue stalls ${key}`);
  const editBefore = await editInCard(page);

  // E, typing, Escape: the read view, "Draft kept" beside Edit, said once, focus on Edit; nothing saved.
  await page.getByRole('heading', { level: 2, name: 'Description' }).click();
  await page.keyboard.press('e');
  await expect(editor(page)).toBeFocused();
  await page.keyboard.type(' Seen on the night shift.');
  await page.keyboard.press('Escape');
  await expect(toolbar(page)).toHaveCount(0);
  await expect(editButton(page)).toBeFocused();
  await expect(draftKept(page)).toHaveText('Draft kept');
  await expect.poll(() => said(page)).toBe('The draft is kept. Edit brings it back.');
  // Nothing moves when the line appears: Edit stands where it stood before the editor opened.
  expect(await editInCard(page)).toEqual(editBefore);
  expect(await keptDraft(page, ISSUE)).toMatchObject({ closed: true });
  expect(await stored(page, ISSUE)).toBe(ORIGINAL);
  await checkAccessibility(page, 'the description card with Draft kept');

  // A reload: no editor, the line still there.
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Retry queue stalls ${key}`);
  await expect(draftKept(page)).toHaveText('Draft kept');
  await expect(toolbar(page)).toHaveCount(0);

  // Edit: the text back, said restored; Ctrl/⌘+Enter saves it and the line goes.
  await editButton(page).click();
  await expect(editor(page)).toContainText('Seen on the night shift.');
  await expect(page.locator('app-editor-foot .restored')).toHaveText(
    'Restored what you were writing.',
  );
  await expect(draftKept(page)).toHaveCount(0);
  let save = saved(page, ISSUE);
  await page.keyboard.press('ControlOrMeta+Enter');
  expect((await save).ok()).toBe(true);
  await expect(toolbar(page)).toHaveCount(0);
  await expect(editButton(page)).toBeFocused();
  await expect(draftKept(page)).toHaveCount(0);
  expect(await stored(page, ISSUE)).toContain('Seen on the night shift.');

  // By the pointer: Escape again, then Edit and Cancel throw the draft away, also after a reload.
  await editButton(page).click();
  await expect(editor(page)).toBeFocused();
  await page.keyboard.type(' Thrown away.');
  await page.keyboard.press('Escape');
  await expect(draftKept(page)).toBeVisible();
  await editButton(page).click();
  await expect(editor(page)).toContainText('Thrown away.');
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(editButton(page)).toBeFocused();
  await expect(draftKept(page)).toHaveCount(0);
  expect(await keptDraft(page, ISSUE)).toBeNull();
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Retry queue stalls ${key}`);
  await expect(draftKept(page)).toHaveCount(0);
  await expect(toolbar(page)).toHaveCount(0);

  // A reload in the middle of typing, with no Escape, reopens the editor as before.
  await editButton(page).click();
  await page.keyboard.type(' Left open.');
  await expect
    .poll(async () => (await keptDraft(page, ISSUE))?.markdown ?? '')
    .toContain('Left open.');
  await page.reload();
  await expect(toolbar(page)).toBeVisible();
  await expect(editor(page)).toContainText('Left open.');
  await expect(draftKept(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(toolbar(page)).toHaveCount(0);

  // Reduced motion: Escape and the line move nothing.
  await reduceMotion(page);
  await editButton(page).click();
  await expect(editor(page)).toBeFocused();
  await page.keyboard.type(' Quiet.');
  await page.keyboard.press('Escape');
  await expect(draftKept(page)).toBeVisible();
  expect(await moving(page)).toEqual([]);
  await page.emulateMedia({ reducedMotion: 'no-preference' });

  // 390 × 844 with touch, in the dark: the line beside Edit, nothing sideways, axe in both schemes.
  const narrowContext = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    colorScheme: 'dark',
    storageState: await page.context().storageState(),
  });
  try {
    const narrow = await narrowContext.newPage();
    await narrow.goto(`/issues/${ISSUE}`);
    await expect(narrow.getByRole('heading', { level: 1 })).toHaveText(`Retry queue stalls ${key}`);
    await editButton(narrow).tap();
    await expect(toolbar(narrow)).toBeVisible();
    await editor(narrow).focus();
    await narrow.keyboard.type(' Typed on a phone.');
    await narrow.keyboard.press('Escape');
    await expect(editButton(narrow)).toBeFocused();
    await expect(draftKept(narrow)).toHaveText('Draft kept');
    expect(
      await narrow.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    // Read from the page's top, as the 390 check above does: a control half under the sticky top line counts for axe as a target too small.
    await narrow.evaluate(() => scrollTo(0, 0));
    await checkAccessibility(narrow, 'the description card with Draft kept at 390 px');
    await editButton(narrow).tap();
    await expect(editor(narrow)).toContainText('Typed on a phone.');
    await narrow.getByRole('button', { name: 'Cancel', exact: true }).tap();
    await expect(draftKept(narrow)).toHaveCount(0);
  } finally {
    await narrowContext.close();
  }
});

test('the New issue dialog writes its description in the same editor, toolbar on top, and creates it formatted', async ({
  page,
}) => {
  const key = `W${KEY.slice(1)}`;
  const created = await page.request.post('/api/v1/projects', {
    data: { key, name: 'Harbour', template: 'software', visibility: 'organisation' },
    headers: origin(page),
  });
  expect(created.ok()).toBe(true);
  await page.goto(`/projects/${key}/issues`);
  await expect(page.getByRole('heading', { level: 1, name: 'Issues' })).toBeVisible();
  await page.locator('app-page-header').getByRole('button', { name: 'New issue' }).click();
  const dialog = page.getByRole('dialog', { name: 'New issue' });
  await expect(dialog.getByRole('textbox', { name: 'Title' })).toBeFocused();
  await expect(dialog.getByRole('toolbar', { name: 'Formatting' })).toBeVisible();
  // The toolbar sits on top of the description, always shown, as on the issue page.
  const [bar, text] = await Promise.all([
    dialog.getByRole('toolbar', { name: 'Formatting' }).boundingBox(),
    dialog.getByRole('textbox', { name: 'Description', exact: true }).boundingBox(),
  ]);
  expect(bar && text && bar.y + bar.height <= text.y + 1).toBe(true);
  await dialog.getByRole('textbox', { name: 'Title' }).fill('Depot gate scanner');
  // Tab from the title goes on into the description's text, so what is typed next lands there (flow scan 2026-12-18); the toolbar is a Shift+Tab back.
  await page.keyboard.press('Tab');
  await expect(dialog.getByRole('textbox', { name: 'Description', exact: true })).toBeFocused();
  // The editor settles its caret on the next frame (Tiptap's focus command); a person's next key comes later than that, so the flow waits for it too.
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
  await page.keyboard.press('Shift+Tab');
  await expect(
    dialog.getByRole('toolbar', { name: 'Formatting' }).getByRole('button', { name: 'Bold' }),
  ).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(dialog.getByRole('textbox', { name: 'Description', exact: true })).toBeFocused();
  await page.keyboard.type('## Steps');
  await page.keyboard.press('Enter');
  await page.keyboard.type('1. Scan a badge');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Wait for the ');
  await page.keyboard.press('ControlOrMeta+b');
  await page.keyboard.type('green');
  await page.keyboard.press('ControlOrMeta+b');
  await page.keyboard.type(' light');
  await checkAccessibility(page, 'the New issue dialog with the description editor');
  // Escape in the link popover closes only the popover.
  await page.keyboard.press('ControlOrMeta+k');
  await expect(page.getByRole('dialog', { name: 'Link' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Link' })).toHaveCount(0);
  await expect(dialog).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Discard this issue?' })).toHaveCount(0);
  const posted = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      response.url().endsWith(`/api/v1/projects/${key}/issues`),
  );
  await page.keyboard.press('ControlOrMeta+Enter');
  const answer = await posted;
  expect(answer.ok()).toBe(true);
  await expect(dialog).toHaveCount(0);
  const { key: issueKey } = (await answer.json()) as { key: string };
  expect(await stored(page, issueKey)).toBe(
    '## Steps\n\n1. Scan a badge\n2. Wait for the **green** light',
  );
});

test('the keyboard reaches a task box and the toolbar without changing the list, and Ctrl/⌘+Enter works from the toolbar in both places', async ({
  page,
}) => {
  const key = `T${KEY.slice(1)}`;
  const created = await page.request.post('/api/v1/projects', {
    data: { key, name: 'Dispatch', template: 'software', visibility: 'organisation' },
    headers: origin(page),
  });
  expect(created.ok()).toBe(true);
  const written = 'Tasks for the gate,\nwrapped by hand:\n\n- [ ] task a\n- [ ] task b\n';
  const issue = await page.request.post(`/api/v1/projects/${key}/issues`, {
    data: { title: 'Gate scanner checks', description: written },
    headers: origin(page),
  });
  expect(issue.ok()).toBe(true);
  const ISSUE = `${key}-1`;
  await page.goto(`/issues/${ISSUE}`);
  await page.getByRole('button', { name: 'Edit description' }).click();
  await caretAfter(page, editor(page).getByText('task a', { exact: true }));
  // Tab to the box, Space ticks it and focus stays there, Shift+Tab goes back: the task stays in its list.
  await page.keyboard.press('Tab');
  await expect(page.getByRole('checkbox', { name: 'Not done: task a' })).toBeFocused();
  await page.keyboard.press('Space');
  await expect(page.getByRole('checkbox', { name: 'Done: task a' })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(page.getByRole('checkbox', { name: 'Done: task a' })).not.toBeFocused();
  // The editor's own keys work on the box as in the text (KEYBOARD-4).
  await page.getByRole('checkbox', { name: 'Done: task a' }).focus();
  await page.keyboard.press('Alt+F10');
  await expect(toolbar(page).getByRole('button', { name: 'Bold' })).toBeFocused();
  // Alt+F10 from the text goes to the toolbar (Shift+Tab indents in a list); Ctrl/⌘+Enter there saves.
  await caretAfter(page, editor(page).getByText('task b', { exact: true }));
  await page.keyboard.press('Alt+F10');
  await expect(toolbar(page).getByRole('button', { name: 'Bold' })).toBeFocused();
  const save = saved(page, ISSUE);
  await page.keyboard.press('ControlOrMeta+Enter');
  expect((await save).ok()).toBe(true);
  // The soft line break of the first paragraph is still one, and only the box changed.
  expect(await stored(page, ISSUE)).toBe(written.replace('- [ ] task a', '- [x] task a'));

  // The dialog creates from its toolbar too.
  await page.goto(`/projects/${key}/issues`);
  await page.locator('app-page-header').getByRole('button', { name: 'New issue' }).click();
  const dialog = page.getByRole('dialog', { name: 'New issue' });
  await dialog.getByRole('textbox', { name: 'Title' }).fill('From the toolbar');
  await dialog.getByRole('textbox', { name: 'Description', exact: true }).click();
  await page.keyboard.type('- [ ] typed as Markdown');
  await page.keyboard.press('Alt+F10');
  await expect(dialog.getByRole('button', { name: 'Bold' })).toBeFocused();
  const posted = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      response.url().endsWith(`/api/v1/projects/${key}/issues`),
  );
  await page.keyboard.press('ControlOrMeta+Enter');
  const answer = await posted;
  expect(answer.ok()).toBe(true);
  await expect(dialog).toHaveCount(0);
  const { key: made } = (await answer.json()) as { key: string };
  expect(await stored(page, made)).toBe('- [ ] typed as Markdown');
});
