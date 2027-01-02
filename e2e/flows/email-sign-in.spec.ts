import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { expect, test as base, type Page } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import { stampNow } from '../stamp.js';

// The team signs in with a link by email (email sign-in design). The other flows sign in on the stack's app, where it is off; this one drives `app-e2e-mail`, the same app over the same database with EMAIL_SIGN_IN on, one port up (docker-compose.yml).
const test = base.extend({
  baseURL: async ({ baseURL }, use) => {
    const url = new URL(baseURL!);
    url.port = String(Number(url.port) + 1);
    await use(url.origin);
  },
});

const run = stampNow().toString(36);
// Not in the allowed domain (example.com), so the invitation is what lets Ewa in.
const EWA = { name: `Ewa N. ${run}`, email: `ewa.${run}@depot.example` };
const root = fileURLToPath(new URL('../..', import.meta.url));
const slot = process.env['WILCO_E2E_SLOT'];

/** The links mailed to `email` so far, oldest first. SMTP_URL is log: here, so a mail is a line of the log of whichever app's outbox took it. */
function linksTo(email: string): string[] {
  const log = execFileSync(
    'docker',
    [
      'compose',
      '-p',
      slot ? `wilco-e2e-${slot}` : 'wilco',
      '--profile',
      'e2e',
      'logs',
      '--no-color',
      '--no-log-prefix',
      'app-e2e',
      'app-e2e-mail',
    ],
    { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 },
  );
  const as = new URLSearchParams({ as: email }).toString();
  return [
    ...new Set(log.match(/https?:\/\/[^\s"\\<>]+\/sign-in\/link\?[^\s"\\<>]+/g) ?? []),
  ].filter((link) => `${link}&`.includes(`&${as}&`));
}
async function newLink(email: string, before: number): Promise<string> {
  await expect.poll(() => linksTo(email).length, { timeout: 20_000 }).toBe(before + 1);
  return linksTo(email).at(-1)!;
}
const ask = async (page: Page, email: string) => {
  const form = page.locator('app-link-form');
  await form.getByLabel('Email', { exact: true }).fill(email);
  await form.getByRole('button', { name: 'Email me a link' }).click();
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeFocused();
  await expect(page.getByText(`If ${email} may use this wilco`)).toBeVisible();
};
const fits = (page: Page) =>
  expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth))
    .toBeLessThanOrEqual(0);

test('an invited person joins by the emailed link, and signs in again with a new one', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(120_000);
  // The Owner comes by the development sign-in, as in every flow.
  const signedIn = await page.request.post('/api/auth/dev/sign-in', {
    headers: { origin: baseURL! },
    data: { email: 'anna@example.com', name: 'Anna K.' },
  });
  expect(signedIn.ok()).toBe(true);
  await page.goto('/people');
  await page.getByRole('button', { name: 'Invite', exact: true }).click();
  const line = page.getByRole('form', { name: 'Invite someone' });
  await expect(line).toContainText('wilco emails them an invitation. They join with this role.');
  await checkAccessibility(page, 'People with the Invite line');
  await line.getByLabel('Email', { exact: true }).fill(EWA.email);
  await line.getByRole('button', { name: 'Invite', exact: true }).click();
  await expect(page.getByText(`${EWA.email} invited as Member.`)).toBeVisible();

  const context = await browser.newContext({ baseURL: baseURL! });
  const ewa = await context.newPage();
  const invitation = await newLink(EWA.email, 0);
  await test.step('joins with a name', async () => {
    await ewa.goto(invitation);
    await expect(ewa.getByRole('heading', { level: 1, name: /^Join / })).toBeVisible();
    await expect(ewa.getByText(`You sign in as ${EWA.email}`)).toBeVisible();
    await checkAccessibility(ewa, 'the page an invitation opens');
    await ewa.getByRole('button', { name: 'Join' }).click();
    await expect(ewa.getByText('Type your name.')).toBeVisible();
    await ewa.getByLabel('Your name').fill(EWA.name);
    await ewa.getByRole('button', { name: 'Join' }).click();
    await expect(ewa.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
    await expect(ewa.getByRole('button', { name: EWA.name })).toBeVisible();
  });

  await test.step('signs in again with a link, back to the page asked for', async () => {
    await context.clearCookies();
    await ewa.goto('/people');
    await expect(ewa).toHaveURL(/\/sign-in\?/);
    await expect(ewa.getByText('We email you a link. No password.')).toBeVisible();
    await checkAccessibility(ewa, 'the sign-in page with links by email');
    await ewa.setViewportSize({ width: 390, height: 844 });
    await fits(ewa);
    await ask(ewa, EWA.email);
    await checkAccessibility(ewa, 'Check your email');
    await fits(ewa);
    await ewa.goto(await newLink(EWA.email, 1));
    await expect(ewa.getByRole('heading', { level: 1, name: /^Sign in to / })).toBeVisible();
    await expect(ewa.getByLabel('Your name')).toHaveCount(0);
    await checkAccessibility(ewa, 'the page a sign-in link opens');
    await fits(ewa);
    await ewa.getByRole('button', { name: 'Sign in' }).click();
    await expect(ewa).toHaveURL(`${baseURL}/people`);
    await expect(ewa.getByRole('heading', { level: 1, name: 'People' })).toBeVisible();
  });

  await test.step('a used link offers a new one', async () => {
    await context.clearCookies();
    await ewa.goto(linksTo(EWA.email).at(-1)!);
    await ewa.getByRole('button', { name: 'Sign in' }).click();
    await expect(ewa.getByRole('heading', { name: 'This link has expired' })).toBeVisible();
    await expect(ewa.getByLabel('Email', { exact: true })).toHaveValue(EWA.email);
    await checkAccessibility(ewa, 'an expired link');
    await fits(ewa);
  });
  await context.close();
});

test('an address that may not sign in reads the same page and gets no mail', async ({ page }) => {
  const stranger = `olek.${run}@elsewhere.example`;
  await page.goto('/sign-in');
  await ask(page, stranger);
  // A mail asked for after it has arrived, so the stranger's would have too.
  const jan = `jan.${run}@example.com`;
  await page.getByRole('button', { name: 'Use another address' }).click();
  await ask(page, jan);
  await newLink(jan, 0);
  expect(linksTo(stranger)).toEqual([]);
});
