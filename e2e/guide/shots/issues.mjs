// Issues: the issue page and its parts, as Piotr (an Admin of Dispatch). Nothing is created or saved but one link (DSP-12 is blocked by DSP-13, added once) and Dispatch's Customer Service (requests.mjs, only if missing); a dialog or editor is shot open and closed with Cancel, and the follow toast's Undo puts the follow back.
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { requests, routePace } from './requests.mjs';

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), '../../fixtures/attachments');

export default async function ({ BASE, as, open, area, mark, unmark, settle }) {
  await requests({ BASE, as });
  const piotr = await as('piotr');
  const { items } = await piotr('GET', '/api/v1/issues/DSP-12/links');
  if (!items.some((link) => link.issue.key === 'DSP-13'))
    await piotr('POST', '/api/v1/issues/DSP-12/links', { as: 'blocked_by', other: 'DSP-13' });

  // A tall window, so what is shot is in view without scrolling: the shots' crops are taken from the top of the page.
  const page = await open('piotr', { width: 1440, height: 1600 });
  const pause = () => page.evaluate(() => scrollTo(0, 0)).then(() => page.waitForTimeout(300));

  // Create an issue: the New issue dialog, filled in and never sent.
  await page.goto('/projects/DSP/issues');
  await settle(page);
  await page.getByRole('button', { name: /^New issue/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.waitFor();
  await page
    .getByPlaceholder('What needs doing?')
    .fill('Stop list loses its place on a slow tablet');
  await dialog.getByRole('button', { name: /^Type/ }).click();
  await page.getByRole('option', { name: 'Bug' }).click();
  await dialog.locator('[contenteditable="true"]').click();
  await page.keyboard.type('After a delivery is marked, the list scrolls back to the first stop.');
  // A file that is not a picture stands as a row under the description, kept till Create (Cancel drops it).
  await dialog
    .locator('app-description-editor input[type=file]')
    .setInputFiles(join(FIXTURES, 'handover-sheet-riverside.pdf'));
  await dialog.locator('app-composer-files li').waitFor();
  await pause();
  await area(page, 'create-new-issue', [dialog], 12, { alone: true });
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  const discard = page.getByRole('button', { name: 'Discard', exact: true });
  if (await discard.isVisible().catch(() => false)) await discard.click();

  // The issue page, with marks on its parts.
  await page.goto('/issues/DSP-12');
  await settle(page);
  await pause();
  await mark(page, [
    page.locator('[id$="status-button"]').first(),
    page.locator('app-details-rail'),
    page.locator('app-description-card'),
    page.getByRole('button', { name: /^Link an issue/ }),
    page.getByRole('group', { name: 'Show' }),
  ]);
  await area(page, 'details-issue-page', [
    page.getByRole('link', { name: 'Dispatch' }).first(),
    page.locator('app-details-rail'),
    page.getByText('Every change is kept with who made it, when and how.'),
  ]);
  await unmark(page);
  const header = page.getByRole('heading', { level: 1 });
  const status = page.locator('[id$="status-button"]').first();
  const details = page.locator('app-details-rail');
  const activity = page.getByRole('heading', { name: 'Activity', exact: true });

  // The description open for editing, closed with Cancel.
  await page.locator('app-description-card').getByRole('button', { name: /^Edit/ }).click();
  const save = page.getByRole('button', { name: /^Save/ });
  await save.waitFor();
  await page.mouse.move(0, 0);
  await pause();
  await area(page, 'description-editor', [page.locator('app-description-card')], 8);
  await page
    .locator('app-description-card')
    .getByRole('button', { name: 'Cancel', exact: true })
    .click();

  // A Details row opened.
  await page.getByRole('button', { name: /^Priority/ }).click();
  const priorities = page.getByRole('listbox');
  await priorities.waitFor();
  await pause();
  await area(page, 'details-priority', [details, priorities], 8);
  await page.keyboard.press('Escape');

  // Move: the status menu, then the move panel of a status that asks for a resolution.
  await status.click();
  const moves = page.getByRole('menu');
  await moves.waitFor();
  await pause();
  await area(page, 'move-status-menu', [header, status, moves], 12, { alone: true });
  await moves.getByRole('menuitem', { name: /Closed/ }).click();
  const move = page.getByRole('button', { name: 'Move', exact: true });
  await move.waitFor();
  await page.evaluate(() => document.activeElement?.blur());
  // The pointer that chose Closed would rest on a choice and mark it as hovered.
  await page.mouse.move(0, 0);
  await pause();
  await area(page, 'move-panel', [page.locator('app-move-panel')], 8);
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();

  // Files: the description card's strip and rows, then the viewer.
  await settle(page);
  // Off the file rows, so none shows as hovered.
  await page.mouse.move(0, 0);
  await pause();
  await area(page, 'files-description-card', [page.locator('app-description-card')], 8);
  // The viewer in a window of the usual height, where it fills the screen.
  const short = await open();
  await short.goto('/issues/DSP-12');
  await settle(short);
  await short
    .getByRole('button', { name: /^Open rotation-riverside/ })
    .first()
    .click();
  const viewer = short.getByRole('dialog');
  await viewer.waitFor();
  // The video's first frame, not its loading arc: the whole video is in (HAVE_ENOUGH_DATA).
  await short.waitForFunction(() => document.querySelector('video.one')?.readyState === 4);
  // Off the video: hovered, Chrome's own controls draw over the frame.
  await short.mouse.move(0, 0);
  await short.waitForTimeout(1500);
  await area(short, 'files-viewer', [viewer], 0);
  await short.context().close();

  // Linked issues, then the picker open with a few words typed.
  await pause();
  const links = page.locator('app-links-section');
  await area(page, 'links-section', [links], 8);
  await page.getByRole('button', { name: /^Link an issue/ }).click();
  await page.getByPlaceholder('Find an issue by key or title').fill('push');
  await page.getByRole('option').first().waitFor();
  await pause();
  await area(page, 'links-picker', [links], 8);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');

  // See who changed what: Activity under Changes.
  const show = page.getByRole('group', { name: 'Show' });
  await show.getByRole('button', { name: 'Changes' }).click();
  await pause();
  await area(
    page,
    'history-changes',
    [activity, show, page.getByText('Still fails on a weak signal at the depot gate.')],
    16,
  );
  await show.getByRole('button', { name: 'Everything' }).click();

  // Comments: a mention being written on DSP-13, whose seeded comments carry a file and a picture.
  await page.goto('/issues/DSP-13');
  await settle(page);
  await page.getByRole('group', { name: 'Show' }).getByRole('button', { name: 'Comments' }).click();
  await page.getByText('Write a comment').first().click();
  await page.keyboard.type('The tablets at Riverside are back. @ma');
  const people = page.getByText(/^People who can read Dispatch/);
  await people.waitFor();
  await pause();
  const thread = page.getByRole('heading', { name: 'Activity', exact: true });
  await page.mouse.move(0, 0);
  await page.waitForTimeout(300);
  await area(
    page,
    'comment-mention',
    [
      thread,
      page.getByRole('group', { name: 'Show' }),
      people,
      page.getByRole('button', { name: 'Cancel', exact: true }),
    ],
    12,
  );
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();

  // Undo: the follow toast on DSP-14, then its Undo.
  await page.goto('/issues/DSP-14');
  await settle(page);
  await page.getByRole('button', { name: 'Follow', exact: true }).click();
  const toast = page.getByRole('status').filter({ hasText: 'Dismiss' });
  await toast.waitFor();
  await pause();
  await area(page, 'undo-toast', [toast], 12);
  await toast.getByRole('button', { name: 'Undo' }).click();
  await page.getByText('You do not follow it.').waitFor();

  // Delete: the confirm, cancelled; then Settings › Deleted issues.
  await page.getByRole('button', { name: 'More for DSP-14' }).click();
  await page.getByRole('menuitem', { name: /^Delete issue/ }).click();
  const confirm = page.locator('app-confirm-dialog app-dialog-card');
  await confirm.waitFor();
  await pause();
  await area(page, 'delete-confirm', [confirm], 12);
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.goto('/projects/DSP/settings/deleted');
  await settle(page);
  await pause();
  await area(page, 'delete-deleted-issues', [
    page.getByRole('heading', { level: 1 }),
    page.getByRole('list', { name: 'Deleted issues' }),
    // The note on what settings change, whole: it stands under the list.
    page.getByRole('complementary').filter({ hasText: 'What settings change' }),
  ]);

  // Preview: the issue list with DSP-26 in the docked pane.
  await page.goto('/projects/DSP/issues?peek=DSP-26');
  await settle(page);
  const close = page.getByRole('button', { name: 'Close the preview' });
  await close.waitFor();
  await pause();
  await area(
    page,
    'preview-pane',
    [
      page.getByRole('heading', { level: 1 }),
      close,
      page
        .getByRole('region', { name: 'Preview of DSP-26' })
        .getByRole('button', { name: /Large/ }),
    ],
    16,
  );
  await page.context().close();

  // Answer a customer: Reply to customer chosen on Lena P.'s request, written and not sent; then the Customer requests queue.
  const { items: asked } = await piotr('GET', '/api/v1/projects/DSP/issues?customer=1');
  const lena = asked.find((each) => each.title === 'Route export leaves out the last stop');
  const desk = await open('piotr', { width: 1440, height: 1600 });
  await desk.goto(`/issues/${lena.key}`);
  await settle(desk);
  await desk.getByRole('button', { name: 'Reply to customer' }).click();
  const sendTo = desk.getByRole('button', { name: /^Send to Lena P\./ });
  await sendTo.waitFor();
  await desk.keyboard.type('Yes: export Tuesday’s routes again and the last stop is there.');
  await desk.mouse.move(0, 0);
  await desk.waitForTimeout(300);
  await area(desk, 'request-reply', [
    desk.getByRole('heading', { name: 'Activity', exact: true }),
    desk.locator('app-comment-composer'),
    desk.getByText('Great, thank you. Will the old exports be corrected too?'),
  ]);
  await desk.getByRole('button', { name: 'Cancel', exact: true }).click();
  const dropReply = desk.getByRole('button', { name: 'Discard', exact: true });
  if (await dropReply.isVisible().catch(() => false)) await dropReply.click();
  await routePace(desk);
  await desk.goto('/projects/DSP/requests');
  await settle(desk);
  await desk.getByRole('heading', { name: 'The team replied' }).waitFor();
  await area(
    desk,
    'request-queue',
    [
      desk.getByRole('heading', { level: 1 }),
      desk.locator('section[aria-labelledby="requests-replied"]'),
      // The hint under both groups, which ends the page.
      desk.getByRole('main').getByRole('link', { name: 'From customers' }),
    ],
    16,
  );
  await desk.context().close();
}
