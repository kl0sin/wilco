import { expect, test, type Page } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import { addCustomer } from '../customers.js';
import { stampNow } from '../stamp.js';

// The portal's sign-in (Customer Service web plan, Task 2). The stack prints mail to its log, so no real link is followed here: the form's answer, and a made-up link that the API refuses.
const run = stampNow().toString(36);

/** The organisation's possessive as the page's own header names it (another flow may rename the organisation meanwhile): "Harbor Systems’", "Northwind’s". */
async function owner(page: Page): Promise<string> {
  const name = (await page.locator('app-auth-frame .org b').textContent())!.trim();
  return /s$/i.test(name) ? `${name}’` : `${name}’s`;
}

test('a customer asks for a link, and a link that does not work says so', async ({ page }) => {
  const hello = await page.request.get('/api/v1/portal/hello');
  const { organisation } = (await hello.json()) as { organisation: string };
  const address = `lena.${run}@northwind.example`;

  await page.goto('/support/sign-in?next=%2Fsupport%2Frequests%2F14');
  await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible();
  await expect(page.getByText(`${organisation} Support`)).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Team members: sign in with Google' }),
  ).toHaveAttribute('href', '/sign-in');
  await checkAccessibility(page, 'the portal’s sign-in');

  await page.getByRole('button', { name: 'Send me a link' }).click();
  await expect(page.getByText('Type an email address.')).toBeVisible();
  await expect(page.getByLabel('Email')).toBeFocused();

  const asked = page.waitForRequest('**/api/auth/sign-in/magic-link');
  await page.getByLabel('Email').fill(address);
  await page.getByRole('button', { name: 'Send me a link' }).click();
  expect((await asked).postDataJSON()).toEqual({
    email: address,
    callbackURL: '/support/requests/14',
  });
  await expect(page.getByRole('heading', { level: 1, name: 'Check your email' })).toBeVisible();
  await expect(
    page.getByText(`If ${address} may use ${await owner(page)} support, a link is on its way.`),
  ).toBeVisible();
  await checkAccessibility(page, 'Check your email');

  // A link the API never made: one button, and only its click asks.
  await page.goto(
    `/support/sign-in/link?token=made-up-${run}&as=${encodeURIComponent(address)}&next=%2Fsupport%2Frequests%2F14`,
  );
  await expect(
    page.getByRole('heading', { level: 1, name: `Sign in to ${await owner(page)} support` }),
  ).toBeVisible();
  await expect(page.getByText(`As ${address}.`)).toBeVisible();
  await checkAccessibility(page, 'the link’s page');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'This link has expired' }),
  ).toBeVisible();
  await expect(page.getByLabel('Email')).toHaveValue(address);
  await checkAccessibility(page, 'an expired link');

  // A blocked address, as the link's page leaves it.
  await page.goto('/support/sign-in?state=blocked');
  await expect(
    page.getByRole('heading', { level: 1, name: 'This address cannot sign in' }),
  ).toBeVisible();
  await expect(
    page.getByText(`Ask your contact at ${organisation} to let you in again.`),
  ).toBeVisible();
});

test('a customer through the team’s development sign-in lands in the portal', async ({
  page,
  browser,
}) => {
  const lena = { name: `Lena P. ${run}`, email: `lena.dev.${run}@northwind.example` };
  await page.goto('/sign-in');
  await page.getByLabel('Email', { exact: true }).fill('anna@example.com');
  await page.getByLabel('Name', { exact: true }).fill('Anna K.');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
  await addCustomer(page, { company: `Northwind Logistics ${run}`, ...lena, projects: [] });

  const context = await browser.newContext();
  try {
    const customer = await context.newPage();
    await customer.goto('/sign-in');
    await customer.getByLabel('Email', { exact: true }).fill(lena.email);
    await customer.getByLabel('Name', { exact: true }).fill(lena.name);
    await customer.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(customer).toHaveURL((url) => url.pathname.startsWith('/support'));
    await expect(customer.getByText('Sign-in failed. Try again.')).toHaveCount(0);
  } finally {
    await context.close();
  }
});
