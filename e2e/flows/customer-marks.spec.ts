import { expect, test, type Page } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import {
  companyWithPerson,
  customerSession,
  projectWithService,
  raiseRequest,
} from '../customer-service.js';
import { stampNow } from '../stamp.js';

// The mark, the time and "From customers" (Customer Service plan, Task 8): a request shows its company's mark and how long it has waited on the issue list, the backlog and the board; "From customers" lists only requests and stays in the address; at 390 a 40-character company name scrolls nothing sideways.
const run = stampNow().toString(36);
const KEY = `R${run.toUpperCase().slice(-7)}`;
const COMPANY = `Northwind Logistics and Freight ${run}`.slice(0, 40);
const LENA = { name: `Lena P. ${run}`, email: `lena.${run}@northwind.example` };

async function signIn(page: Page): Promise<void> {
  await page.goto('/sign-in');
  await page.getByLabel('Email', { exact: true }).fill('anna@example.com');
  await page.getByLabel('Name', { exact: true }).fill('Anna K.');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
}

test('customer marks: a request carries its mark and its time on the list, the backlog and the board; From customers lists only requests', async ({
  page,
}) => {
  await signIn(page);
  const headers = { origin: new URL(page.url()).origin };
  const project = await projectWithService(page, KEY, `Dispatch ${run}`);
  await companyWithPerson(page, { name: COMPANY }, LENA, [KEY]);
  expect(
    (
      await page.request.post(`/api/v1/projects/${KEY}/issues`, {
        data: { title: 'Split the export job by depot' },
        headers,
      })
    ).ok(),
  ).toBe(true);
  const customer = await customerSession(page, LENA);
  try {
    await raiseRequest(customer, project, 'Gate 3 scanner offline', 'It shows nothing.');
  } finally {
    await customer.dispose();
  }
  // The issue list: the request's row leads its meta with the mark and the time.
  await page.goto(`/projects/${KEY}/issues`);
  const request = page.locator('li', { hasText: 'Gate 3 scanner offline' });
  await expect(request.locator('.meta app-request-mark')).toHaveText(COMPANY);
  await expect(request.locator('.meta app-request-time')).toContainText('Waiting');
  await expect(
    page.locator('li', { hasText: 'Split the export job' }).locator('app-request-mark'),
  ).toHaveCount(0);
  await expect(request.getByRole('link')).toHaveAccessibleDescription(
    new RegExp(`^Request of ${COMPANY}\\. Waiting \\d+ min\\.`),
  );

  // The backlog's row, while the request is not in a sprint.
  await page.goto(`/projects/${KEY}/backlog`);
  await expect(
    page.locator('li', { hasText: 'Gate 3 scanner offline' }).locator('.meta app-request-mark'),
  ).toHaveText(COMPANY);
  await page.goto(`/projects/${KEY}/issues`);
  // From customers: only requests, in the address, with Notify me beside it.
  await page.getByRole('button', { name: 'From customers' }).click();
  await expect(page).toHaveURL(/customer=1/);
  await expect(page.getByText('Split the export job by depot')).toHaveCount(0);
  await expect(page.getByText('Gate 3 scanner offline')).toBeVisible();
  await expect(page.getByRole('switch', { name: 'Notify me about requests' })).toBeVisible();
  await checkAccessibility(page, 'Issues from customers');
  await page.reload();
  await expect(page.getByRole('button', { name: 'From customers' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByText('Split the export job by depot')).toHaveCount(0);

  // Saved as a view, From customers stays in it.
  await page.locator('body').press('v');
  const field = page.getByRole('textbox', { name: 'A name for this view' });
  await field.fill('Customer requests view');
  await field.press('Enter');
  await expect(page).toHaveURL(/view=/);
  await page.goto(`/projects/${KEY}/issues`);
  await expect(page.getByRole('button', { name: 'From customers' })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  await page
    .getByRole('navigation', { name: 'Views', exact: true })
    .getByRole('link', { name: 'Customer requests view', exact: true })
    .click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Customer requests view' }),
  ).toBeVisible();
  await expect(page).toHaveURL(/customer=1/);
  await expect(page.getByRole('button', { name: 'From customers' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByText('Split the export job by depot')).toHaveCount(0);
  await expect(page.getByText('Gate 3 scanner offline')).toBeVisible();

  // Both in a running sprint, so the board shows them.
  const { today } = (await (await page.request.get(`/api/v1/projects/${KEY}/sprints`)).json()) as {
    today: string;
  };
  await page.request.post(`/api/v1/projects/${KEY}/sprints`, {
    data: { startDate: today },
    headers,
  });
  await page.request.post(`/api/v1/projects/${KEY}/order`, {
    data: { keys: [`${KEY}-1`, `${KEY}-2`], sprint: 1 },
    headers,
  });

  // The board's card.
  await page.goto(`/projects/${KEY}/board`);
  const card = page.locator('app-board-card', { hasText: 'Gate 3 scanner offline' });
  await expect(card.locator('.meta app-request-mark')).toHaveText(COMPANY);
  await expect(card.locator('.chips app-request-time')).toContainText('Waiting');
  await page.getByRole('button', { name: 'From customers' }).click();
  await expect(page.locator('app-board-card', { hasText: 'Split the export job' })).toHaveCount(0);
  await checkAccessibility(page, 'Board from customers');

  // At 390 nothing scrolls sideways with a 40-character company name.
  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of ['issues', 'board']) {
    await page.goto(`/projects/${KEY}/${path}`);
    await expect(page.getByText('Gate 3 scanner offline').first()).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
      `${path} at 390`,
    ).toBeLessThanOrEqual(0);
  }
});
