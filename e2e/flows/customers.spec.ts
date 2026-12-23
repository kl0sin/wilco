import { expect, test, type Page } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import { stampNow } from '../stamp.js';

// Organisation › Customers (Customer Service plan, Task 5): an Owner adds a stamped company and a person, copies the portal's address and emails it, removes the person after the question that says what they lose, and archives the company. Its own company and people, so it runs beside any other flow.
const run = stampNow().toString(36);
const COMPANY = `Northwind ${run}`;
const DOMAIN = `nw${run}.example`;
const LENA = { name: `Lena P. ${run}`, email: `lena.${run}@${DOMAIN}` };

async function signIn(page: Page, email: string, name: string): Promise<void> {
  await page.goto('/sign-in');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
}

test('customers: an Owner adds a company and a person, tells them where to ask, removes the person and archives the company', async ({
  page,
}) => {
  await signIn(page, 'anna@example.com', 'Anna K.');
  await page.goto('/settings');
  await page
    .getByRole('navigation', { name: 'Organisation settings' })
    .getByRole('link', { name: 'Customers' })
    .click();
  await expect(page.getByRole('heading', { level: 2, name: 'Customers' })).toBeVisible();
  await expect(
    page.getByText('Companies that ask for help in the customer portal.', { exact: false }),
  ).toBeVisible();
  await checkAccessibility(page, 'Organisation › Customers');

  // Add a company: its name and domain; its page opens to add its people.
  await page.getByRole('button', { name: 'Add a company' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add a company' });
  await dialog.getByLabel('Name', { exact: true }).fill(COMPANY);
  await dialog.getByLabel(/^Email domain/).fill(DOMAIN);
  await checkAccessibility(page, 'the Add a company dialog');
  await dialog.getByRole('button', { name: 'Add the company' }).click();
  await expect(page.getByRole('heading', { level: 1, name: COMPANY })).toBeVisible();
  await expect(page.getByText(`Everyone here sees every request of ${COMPANY}`)).toBeVisible();

  // An address outside the domain warns and still adds; this one is at the domain.
  const email = page.getByLabel('Email', { exact: true });
  await email.fill(`lena.${run}@mail.example`);
  await expect(
    page.getByText(`This address is not at ${DOMAIN}. Check it is theirs before you add it.`),
  ).toBeVisible();
  await email.fill(LENA.email);
  await page.getByLabel('Name', { exact: true }).fill(LENA.name);
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  const added = page.getByRole('status').filter({ hasText: 'is added and can sign in' });
  await expect(added).toContainText(`${LENA.name} is added and can sign in.`);
  await expect(page.getByText(LENA.email, { exact: true })).toBeVisible();
  await expect(page.getByText('Never signed in')).toBeVisible();
  await checkAccessibility(page, 'a customer company with a person just added');

  await added.getByRole('button', { name: 'Copy the portal address' }).click();
  await expect(added.getByText('Copied')).toBeVisible();
  await added.getByRole('button', { name: 'Email them the portal address' }).click();
  await expect(
    page.getByText(`Sent to ${LENA.email}, with the portal’s address and a link to sign in.`),
  ).toBeVisible();

  // Removing asks first and says what they lose.
  await page.getByRole('button', { name: `More for ${LENA.name}` }).click();
  await page.getByRole('menuitem', { name: `Remove from ${COMPANY}…` }).click();
  const remove = page.getByRole('dialog', { name: `Remove ${LENA.name} from ${COMPANY}?` });
  await expect(remove).toContainText(
    `${LENA.name} can no longer sign in or see the company’s requests. What they wrote keeps their name.`,
  );
  await remove.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(page.getByText(`${LENA.name} is removed.`)).toBeVisible();
  await expect(page.getByText(LENA.email, { exact: true })).toHaveCount(0);

  // Archiving asks first too, then the list has it last, marked.
  await page.getByRole('button', { name: 'Archive', exact: true }).click();
  const archive = page.getByRole('dialog', { name: `Archive ${COMPANY}?` });
  await expect(archive).toContainText('Nobody of it can sign in');
  await archive.getByRole('button', { name: 'Archive the company' }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Customers' })).toBeVisible();
  await page.getByRole('searchbox', { name: 'Find a company or a person' }).fill(run);
  const row = page.getByRole('row').filter({ hasText: COMPANY });
  await expect(row).toContainText('Archived');
  await expect(page.locator('tbody tr')).toHaveCount(1);
});

test('customers: a Member at its address is told who manages customers, not that they could not be loaded', async ({
  page,
}) => {
  await signIn(page, `member.${run}@example.com`, `Member ${run}`);
  await page.goto('/settings/customers');
  await expect(page.getByRole('heading', { level: 2, name: 'Customers' })).toBeVisible();
  await expect(page.getByText('An organisation Owner or Admin manages customers.')).toBeVisible();
  await expect(page.getByText('The customers could not be loaded.')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
  await checkAccessibility(page, 'Organisation › Customers for a Member');
});
