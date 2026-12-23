import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import {
  companyWithPerson,
  customerSession,
  keyOf,
  projectWithService,
  raiseRequest,
} from '../customer-service.js';
import { stampNow } from '../stamp.js';

// The issue page of a request (Customer Service plan, Task 7): the request line under the title, an internal note the customer never sees, then a reply sent on purpose that the customer reads in the portal.
const run = stampNow().toString(36);
const KEY = `Q${run.toUpperCase().slice(-7)}`;
const COMPANY = `Northwind ${run}`;
const LENA = { name: `Lena P. ${run}`, email: `lena.${run}@northwind.example` };
const TITLE = 'Gate 3 scanner offline';
const FILE = 'gate-3-log.csv';

async function signIn(page: Page): Promise<void> {
  await page.goto('/sign-in');
  await page.getByLabel('Email', { exact: true }).fill('anna@example.com');
  await page.getByLabel('Name', { exact: true }).fill('Anna K.');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
}

/** What the customer reads of their request in the portal. */
async function portalTexts(customer: APIRequestContext, number: number): Promise<string[]> {
  const answer = await customer.get(`/api/v1/portal/requests/${number}`);
  expect(answer.ok()).toBe(true);
  return ((await answer.json()) as { messages: { text: string }[] }).messages.map((m) => m.text);
}

test('request reply: a note stays with the team, a reply reaches the customer', async ({
  page,
}) => {
  await signIn(page);
  const project = await projectWithService(page, KEY, `Dispatch ${run}`);
  await companyWithPerson(page, { name: COMPANY }, LENA, [KEY]);
  const customer = await customerSession(page, LENA);
  try {
    const number = await raiseRequest(customer, project, TITLE, 'It shows nothing since 9:00.');
    // The customer's file with the request itself.
    const uploaded = await customer.post(
      `/api/v1/portal/requests/${number}/files?name=${encodeURIComponent(FILE)}`,
      {
        headers: { 'content-type': 'application/octet-stream' },
        data: Buffer.from('stop,time\n1,06:00\n'),
      },
    );
    expect(uploaded.ok(), `upload: ${uploaded.status()} ${await uploaded.text()}`).toBe(true);
    const key = await keyOf(page, KEY, TITLE);
    await page.goto(`/issues/${key}`);

    // The request line; the customer's words are the issue's title and description, which the team reads but cannot edit; the file they sent is one of the issue's, in a group of the customer's own under the description (owner, 2026-12-17: one source).
    await expect(page.getByText(`Request ${number} of ${COMPANY}`)).toBeVisible();
    await expect(page.locator('app-request-line .raised')).toContainText(
      `Raised by ${LENA.name}, ${COMPANY}, through support`,
    );
    const card = page.locator('app-description-card');
    await expect(card.locator('.prose')).toContainText('It shows nothing since 9:00.');
    await expect(card).toContainText(
      'The customer wrote this. Link a new issue for the team’s own work.',
    );
    await expect(card.getByRole('button', { name: 'Edit description' })).toHaveCount(0);
    await expect(card.getByRole('button', { name: 'Attach a file' })).toBeVisible();
    await expect(page.locator('app-issue-title .title-button')).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 1, name: TITLE })).toBeVisible();
    const theirs = card.locator('app-file-strip .group').filter({ hasText: FILE });
    await expect(theirs.locator('.from')).toHaveText(`From the customer: ${LENA.name}, ${COMPANY}`);
    // E opens no editor on a request.
    await page.locator('body').press('e');
    await expect(card.getByRole('textbox')).toHaveCount(0);
    // The team's own work one click away (team review I5): "Link a new issue" opens New issue, and the issue it creates blocks the request.
    await card.getByRole('button', { name: 'Link a new issue' }).click();
    const dialog = page.getByRole('dialog', { name: 'New issue' });
    await expect(dialog).toContainText(`It will block ${key}, the customer’s request.`);
    await checkAccessibility(page, 'A request, New issue linked to it');
    await dialog.getByRole('textbox', { name: 'Title' }).fill('Gate scanner firmware');
    await dialog.getByRole('button', { name: /^Create issue/ }).click();
    await expect(dialog).toHaveCount(0);
    const links = page.locator('app-links-section');
    await expect(links).toContainText('Blocked by');
    await expect(links).toContainText('Gate scanner firmware');
    // Activity keeps one line of the customer raising it, and no copy of their words.
    await expect(page.locator('app-activity-section')).not.toContainText('As sent');
    await expect(
      page.locator('app-activity-section li').filter({ hasText: 'It shows nothing since 9:00.' }),
    ).toHaveCount(0);
    // Their file is said by the strip, not again in the stream; under Changes its row stands.
    const rows = page.locator('app-activity-section li');
    await expect(rows.filter({ hasText: 'created this issue' })).toHaveCount(1);
    await expect(rows.filter({ hasText: FILE })).toHaveCount(0);
    const show = page.getByRole('group', { name: 'Show' });
    await show.getByRole('button', { name: 'Changes', exact: true }).click();
    await expect(rows.filter({ hasText: FILE })).not.toHaveCount(0);
    await show.getByRole('button', { name: 'Everything', exact: true }).click();
    await checkAccessibility(page, 'A request, the customer’s words and files');

    // A customer's message, written in the same editor, reads as Markdown on the team's side too.
    const replied = await customer.post(`/api/v1/portal/requests/${number}/replies`, {
      data: { text: 'Gate 3 is **still** dark.' },
    });
    expect(replied.ok()).toBe(true);
    await page.reload();
    await expect(
      page.locator('app-activity-section li').filter({ hasText: 'Gate 3 is' }).locator('strong'),
    ).toHaveText('still');

    // An internal note by default: the customer sees nothing new.
    await page.getByRole('button', { name: 'Write an internal note' }).click();
    await page.getByRole('textbox', { name: 'Internal note' }).fill('Release is Thursday 18:00.');
    await checkAccessibility(page, 'A request, writing a note');
    await page.getByRole('button', { name: 'Comment', exact: true }).click();
    await expect(page.getByText('Release is Thursday 18:00.')).toBeVisible();
    expect(await portalTexts(customer, number)).not.toContain('Release is Thursday 18:00.');

    // A reply on purpose: its own mode, its own line, the orange button; Ctrl/⌘+Enter sends nothing.
    // Choosing the mode puts the caret in its editor: the letters typed next are text, never the page's shortcuts (L links, F follows, X answers; team review I4).
    await page.getByRole('button', { name: 'Reply to customer' }).click();
    const reply = page.getByRole('textbox', { name: 'Reply to customer' });
    await expect(reply).toBeFocused();
    await page.keyboard.type('l f x');
    await expect(reply).toHaveText('l f x');
    await expect(page.locator('app-link-picker')).toHaveCount(0);
    await expect(page.locator('app-comment-composer .to')).toContainText(
      `${LENA.name} gets it by email`,
    );
    await reply.fill('It goes out in Thursday’s release.');
    await reply.press('ControlOrMeta+Enter');
    await checkAccessibility(page, 'A request, writing a reply');
    await page.getByRole('button', { name: `Send to ${LENA.name}` }).click();
    const sent = page.locator('li', { hasText: 'It goes out in Thursday’s release.' });
    await expect(sent).toContainText('replied to the customer');
    await expect(sent).toContainText('Customer sees this');
    expect(await portalTexts(customer, number)).toContain('It goes out in Thursday’s release.');
    // Back on the internal note after the send.
    const noteMode = page.getByRole('button', { name: 'Internal note', exact: true });
    const replyMode = page.getByRole('button', { name: 'Reply to customer', exact: true });
    await expect(noteMode).toHaveAttribute('aria-pressed', 'true');

    // A note typed in the real editor and Reply pressed at once, inside the editor's rest: the note's text stays the note's, the reply starts empty under its own name, and only the reply is sent to the customer.
    await page.getByRole('button', { name: 'Write an internal note' }).click();
    const editor = page.locator('app-comment-composer [contenteditable="true"]');
    await expect(editor).toBeVisible();
    await page.keyboard.type('A note for the team only');
    await replyMode.click();
    const replyBox = page.getByRole('textbox', { name: 'Reply to customer' });
    await expect(replyBox).toBeVisible();
    await expect(replyBox).toHaveText('');
    await page.keyboard.type('Thanks, it is fixed.');
    const posted = page.waitForRequest(
      (asked) => asked.method() === 'POST' && asked.url().endsWith(`/issues/${key}/comments`),
    );
    await page.getByRole('button', { name: `Send to ${LENA.name}` }).click();
    expect((await posted).postDataJSON()).toMatchObject({
      body: 'Thanks, it is fixed.',
      visibility: 'public',
    });
    await expect(page.locator('li', { hasText: 'Thanks, it is fixed.' })).toContainText(
      'Customer sees this',
    );
    const told = await portalTexts(customer, number);
    expect(told).toContain('Thanks, it is fixed.');
    expect(told.join(' ')).not.toContain('A note for the team only');
    // The note waits as the note's own draft.
    await expect(noteMode).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: /Write an internal note/ }).click();
    await expect(page.getByRole('textbox', { name: 'Internal note' })).toHaveText(
      'A note for the team only',
    );

    // Escape in Reply closes the composer back on the internal note.
    await replyMode.click();
    await expect(page.getByRole('textbox', { name: 'Reply to customer' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(noteMode).toHaveAttribute('aria-pressed', 'true');

    // "View as customer" opens the portal in a new tab and leaves the composer on the internal note.
    await replyMode.click();
    const tab = page.context().waitForEvent('page');
    await page.getByRole('link', { name: 'View as customer' }).click();
    // From a request it opens that request (team review I3, as the prototype does).
    const view = await tab;
    await expect(view).toHaveURL(new RegExp(`/support/requests/${number}\\?preview=`));
    await view.close();
    await expect(noteMode).toHaveAttribute('aria-pressed', 'true');

    // The customer writes again and raises a follow-up (solved-when-shipped design, delivery 1): the request says since whose message it waits, and what follows it; the follow-up says what it follows, its key a link back.
    const again = await customer.post(`/api/v1/portal/requests/${number}/replies`, {
      data: { text: 'Gate 4 is dark too.' },
    });
    expect(again.ok()).toBe(true);
    const followed = await customer.post('/api/v1/portal/requests', {
      data: {
        project: project.id,
        kind: project.kinds[0]!.id,
        title: 'Gate 3 scanner dark again',
        message: 'Since 6:00.',
        follows: number,
      },
    });
    expect(followed.ok(), `follow-up: ${followed.status()}`).toBe(true);
    const later = ((await followed.json()) as { number: number }).number;
    const laterKey = await keyOf(page, KEY, 'Gate 3 scanner dark again');
    await page.reload();
    const line = page.locator('app-request-line');
    await expect(line.locator('.targets')).toContainText(`since ${LENA.name}’s message at`);
    await expect(line.locator('.targets b')).toHaveText(/^Waiting \d+ min$/);
    await expect(line.locator('.follow')).toHaveText(
      `Followed by request ${later}, ${laterKey} “Gate 3 scanner dark again”.`,
    );
    await checkAccessibility(page, 'A request, waiting again, with a follow-up');
    await line.getByRole('link', { name: laterKey }).click();
    await expect(page).toHaveURL(new RegExp(`/issues/${laterKey}$`));
    await expect(page.locator('app-request-line .follow')).toHaveText(
      `Follows request ${number}, ${key} “${TITLE}”.`,
    );
    await page.locator('app-request-line').getByRole('link', { name: key }).click();
    await expect(page).toHaveURL(new RegExp(`/issues/${key}$`));
  } finally {
    await customer.dispose();
  }
});
