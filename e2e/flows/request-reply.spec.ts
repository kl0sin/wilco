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
    const key = await keyOf(page, KEY, TITLE);
    await page.goto(`/issues/${key}`);

    // The request line and the customer's message as the first entry.
    await expect(page.getByText(`Request ${number} of ${COMPANY}`)).toBeVisible();
    await expect(page.locator('app-request-line .raised')).toContainText(
      `Raised by ${LENA.name}, ${COMPANY}, through support`,
    );
    await expect(page.locator('.first-entry')).toContainText('It shows nothing since 9:00.');

    // An internal note by default: the customer sees nothing new.
    await page.getByRole('button', { name: 'Write an internal note' }).click();
    await page.getByRole('textbox', { name: 'Internal note' }).fill('Release is Thursday 18:00.');
    await checkAccessibility(page, 'A request, writing a note');
    await page.getByRole('button', { name: 'Comment', exact: true }).click();
    await expect(page.getByText('Release is Thursday 18:00.')).toBeVisible();
    expect(await portalTexts(customer, number)).not.toContain('Release is Thursday 18:00.');

    // A reply on purpose: its own mode, its own line, the orange button; Ctrl/⌘+Enter sends nothing.
    await page.getByRole('button', { name: 'Reply to customer' }).click();
    await page.getByRole('button', { name: 'Write a reply to the customer' }).click();
    await expect(page.locator('app-comment-composer .to')).toContainText(
      `${LENA.name} get it by email`,
    );
    const reply = page.getByRole('textbox', { name: 'Reply to customer' });
    await reply.fill('It goes out in Thursday’s release.');
    await reply.press('ControlOrMeta+Enter');
    await checkAccessibility(page, 'A request, writing a reply');
    await page.getByRole('button', { name: `Send to ${LENA.name}` }).click();
    const sent = page.locator('li', { hasText: 'It goes out in Thursday’s release.' });
    await expect(sent).toContainText('replied to the customer');
    await expect(sent).toContainText('The customer sees this');
    expect(await portalTexts(customer, number)).toContain('It goes out in Thursday’s release.');
    // Back on the internal note after the send.
    await expect(page.getByRole('button', { name: 'Internal note', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  } finally {
    await customer.dispose();
  }
});
