import { expect, test, type Page } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import { addCustomer, finishIssue, serviceOn, signInCustomer, teamReply } from '../customers.js';
import { stampNow } from '../stamp.js';

const PICTURE = new URL('../fixtures/attachments/pad-after-fix.png', import.meta.url);

// The support portal (Customer Service web plan, Tasks 3 and 4): Anna gives a stamped company a project of her own, a customer of it signs in and sees the product by the name customers see, and Anna views the portal as that company.
const run = stampNow().toString(36);
const tail = run.slice(-6).toUpperCase();
const KEY = `P${tail}`;
const PUBLIC = `Route planner ${tail}`;
const COMPANY = `Northwind Logistics ${tail}`;
const LENA = { name: `Lena P. ${run}`, email: `lena.${run}@northwind.example` };

async function signInAnna(page: Page): Promise<void> {
  await page.goto('/sign-in');
  await page.getByLabel('Email', { exact: true }).fill('anna@example.com');
  await page.getByLabel('Name', { exact: true }).fill('Anna K.');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
}

test('a customer sees the company’s products and requests, and the team views it as them', async ({
  page,
  browser,
}) => {
  await signInAnna(page);
  const made = await page.request.post('/api/v1/projects', {
    data: { key: KEY, name: 'Dispatch', template: 'software' },
    headers: { origin: new URL(page.url()).origin },
  });
  expect(made.ok()).toBe(true);
  await serviceOn(page, KEY, {
    publicName: PUBLIC,
    info: 'Route planning and the driver app for your vans.',
    supportHours: 'Mon to Fri, 8:00 to 18:00 CET',
    contact: 'Vans stopped on the road? Call the duty line, 22 555 01 20.',
  });
  const { companyId } = await addCustomer(page, {
    company: COMPANY,
    name: LENA.name,
    email: LENA.email,
    projects: [KEY],
  });

  const customer = await browser.newContext();
  try {
    const lena = await customer.newPage();
    await signInCustomer(lena, LENA.email, LENA.name);
    // One product: its own page, by the name customers see, never its key.
    await expect(lena.getByRole('heading', { level: 1, name: PUBLIC })).toBeVisible();
    await expect(lena.getByText('No requests yet.')).toBeVisible();
    await expect(lena.getByRole('link', { name: 'New request' })).toBeVisible();
    await expect(lena.getByRole('link', { name: '22 555 01 20' })).toHaveAttribute(
      'href',
      'tel:225550120',
    );
    await expect(lena.locator('body')).not.toContainText(KEY);
    await expect(lena.locator('body')).not.toContainText('Dispatch');
    await checkAccessibility(lena, 'the portal’s start');
    await lena.setViewportSize({ width: 390, height: 844 });
    expect(await lena.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await checkAccessibility(lena, 'the portal’s start at 390');

    // A customer who opens the team's app is sent back to the portal.
    await lena.goto('/');
    await expect(lena).toHaveURL(/\/support$/);
    await lena.setViewportSize({ width: 1440, height: 900 });

    // She raises a request with a picture.
    await lena.getByRole('link', { name: 'New request' }).click();
    await expect(lena.getByRole('heading', { level: 1, name: 'New request' })).toBeVisible();
    await expect(lena.getByText(`About ${PUBLIC}`, { exact: true })).toBeVisible();
    await lena.getByRole('button', { name: 'Send request' }).click();
    await expect(lena.getByText('Choose what kind it is.')).toBeVisible();
    await expect(lena.getByText('Give it a title.')).toBeVisible();
    await checkAccessibility(lena, 'New request, refused');
    await lena.getByRole('radio', { name: 'Something is broken' }).check();
    await lena.getByLabel('Title').fill('Route export leaves out the last stop');
    await lena
      .getByLabel('Describe it')
      .fill('Since Friday the export drops the last stop.\nBoth morning routes.');
    await lena.locator('input[type="file"]').setInputFiles(PICTURE.pathname);
    await expect(lena.getByText('pad-after-fix.png')).toBeVisible();
    await lena.getByRole('button', { name: 'Send request' }).click();
    await expect(
      lena.getByRole('heading', { level: 1, name: 'Route export leaves out the last stop' }),
    ).toBeVisible();
    await expect(lena.getByRole('navigation', { name: 'Breadcrumb' })).toContainText('Request 1');
    await expect(lena.getByRole('link', { name: 'pad-after-fix.png' })).toBeVisible();
    await expect(lena.getByText('With the team', { exact: true })).toBeVisible();
    await expect(lena.locator('body')).not.toContainText(`${KEY}-1`);
    await checkAccessibility(lena, 'a request with the team');

    // The team replies; she reads it and answers.
    await teamReply(
      page,
      `${KEY}-1`,
      'Thanks, Lena. We see it too: a stop after **18:00** drops out.',
    );
    await lena.reload();
    await expect(lena.getByText('The team replied', { exact: true })).toBeVisible();
    await expect(lena.getByText('a stop after 18:00 drops out.')).toBeVisible();
    await expect(
      lena.getByText('Anna K. replied. Write here if you need anything else.'),
    ).toBeVisible();
    await lena.getByLabel('Add a message').fill('Thanks, that is it.');
    await lena.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(lena.getByText('Thanks, that is it.')).toBeVisible();
    await expect(lena.getByText('With the team', { exact: true })).toBeVisible();

    // Anna finishes it: no box, and a way to follow it up.
    await finishIssue(page, `${KEY}-1`);
    await lena.reload();
    await expect(lena.getByText('Solved.')).toBeVisible();
    await expect(lena.getByLabel('Add a message')).toHaveCount(0);
    await lena.getByRole('link', { name: 'Raise a new request' }).click();
    await expect(
      lena.getByText('Follows your earlier request 1, “Route export leaves out the last stop”.'),
    ).toBeVisible();
    await lena.setViewportSize({ width: 390, height: 844 });
    expect(await lena.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await checkAccessibility(lena, 'New request following another at 390');
  } finally {
    await customer.close();
  }

  // Anna views the portal as the company, read-only.
  const view = await page.context().newPage();
  await view.goto(`/support?preview=${companyId}`);
  await expect(view.getByRole('region', { name: 'Viewing as a customer' })).toContainText(
    `You are seeing the support of ${COMPANY} as ${LENA.name} sees it. Nothing can be sent from here.`,
  );
  await expect(view.getByRole('heading', { level: 1, name: PUBLIC })).toBeVisible();
  await expect(view.getByRole('link', { name: 'New request' })).toHaveCount(0);
  await checkAccessibility(view, 'the portal viewed as a customer');
  await view.getByRole('button', { name: 'Finished' }).click();
  await view.getByRole('link', { name: /Route export leaves out the last stop/ }).click();
  await view.reload();
  await expect(view.getByText('Solved.')).toBeVisible();
  await expect(view.getByRole('link', { name: 'Raise a new request' })).toHaveCount(0);
  await expect(view.getByLabel('Add a message')).toHaveCount(0);
  await view.goto('/support/new');
  await expect(view).toHaveURL(/\/support$/);
  await view.getByRole('button', { name: 'Back to wilco' }).click();
  await expect(view.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
});
