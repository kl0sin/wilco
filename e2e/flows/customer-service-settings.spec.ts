import { expect, test, type Page } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import { stampNow } from '../stamp.js';

// Project › Settings › Customer Service (Customer Service plan, Task 6): an Admin turns it on with the three kinds offered, sets response targets in one save, chooses to tell the customer it is solved when it is Done, gives a stamped company access, turns on "Notify me" and opens View as customer in a new tab; a Member reads the page and switches only themself.
const run = stampNow().toString(36);
const KEY = `C${run.toUpperCase().slice(-7)}`;
const NAME = `Courier ${run}`;
const COMPANY = `Northwind ${run}`;
const PIOTR = { email: `piotr.cs.${run}@example.com`, name: `Piotr ${run}` };

async function signIn(page: Page, email: string, name: string): Promise<void> {
  await page.goto('/sign-in');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
}

test('customer service settings: an Admin turns it on, sets targets, gives a company access and listens; a Member switches only themself', async ({
  page,
  browser,
}) => {
  await signIn(page, 'anna@example.com', 'Anna K.');
  const headers = { origin: new URL(page.url()).origin };
  expect(
    (
      await page.request.post('/api/v1/projects', {
        data: { key: KEY, name: NAME, template: 'software', visibility: 'organisation' },
        headers,
      })
    ).ok(),
  ).toBe(true);
  const company = (await (
    await page.request.post('/api/v1/customers', { data: { name: COMPANY }, headers })
  ).json()) as { id: string };

  await page.goto(`/projects/${KEY}/settings`);
  await page
    .getByRole('navigation', { name: 'Project settings' })
    .getByRole('link', { name: 'Customer Service' })
    .click();
  await expect(page.getByRole('heading', { level: 2, name: 'Customer Service' })).toBeVisible();
  const service = page.getByRole('switch', { name: `Customer Service for ${NAME}` });
  await expect(service).toHaveAttribute('aria-checked', 'false');
  await checkAccessibility(page, 'Customer Service, off');

  // Turning on offers the three kinds.
  await service.click();
  const on = page.getByRole('dialog', { name: `Turn on Customer Service for ${NAME}?` });
  await expect(on).toContainText('Something is broken: becomes a Bug.');
  await expect(on).toContainText('I have a question: becomes a Task.');
  await on.getByRole('button', { name: 'Turn on' }).click();
  await expect(service).toHaveAttribute('aria-checked', 'true');
  // The sidebar's row comes at once, with no reload (review I6).
  await expect(page.getByRole('link', { name: 'Customer requests', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Kinds of request' })).toBeVisible();
  await expect(page.getByLabel('Label', { exact: true })).toHaveValue('Something is broken');

  // Targets in one save: 4 hours to the first reply, 2 days to solve.
  await page.getByRole('textbox', { name: /^First reply within/ }).fill('4');
  await page.getByRole('textbox', { name: /^Solved within/ }).fill('2');
  await page.getByRole('button', { name: /^Solved within/ }).click();
  await page.getByRole('option', { name: 'days' }).click();
  const bar = page.getByRole('region', { name: 'Unsaved changes' });
  await expect(bar).toBeVisible();
  await checkAccessibility(page, 'Customer Service, on, with a draft');
  const saved = page.waitForResponse(
    (response) =>
      response.request().method() === 'PATCH' &&
      response.url().endsWith(`/projects/${KEY}/service`),
  );
  await bar.getByRole('button', { name: 'Save' }).click();
  expect((await saved).request().postDataJSON()).toMatchObject({
    targets: { firstReplyMinutes: 240, solveMinutes: 960 },
  });
  await expect(page.getByRole('region', { name: 'Changes saved' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('textbox', { name: /^Solved within/ })).toHaveValue('2');
  await expect(page.getByRole('button', { name: /^Solved within/ })).toContainText('days');

  // Tell the customer it is solved (solved-when-shipped design): When its fix ships by default; When it is Done says the 10 minutes line until it is saved.
  const solved = page.getByRole('group', { name: 'Tell the customer it is solved' });
  const ships = solved.getByRole('radio', { name: /^When its fix ships/ });
  const done = solved.getByRole('radio', { name: /^When it is Done/ });
  await expect(ships).toBeChecked();
  const tenMinutes = page.getByText(
    'Requests fixed and not out yet hear it is solved within 10 minutes of saving.',
  );
  await expect(tenMinutes).toHaveCount(0);
  // The arrows move within the one group.
  await ships.focus();
  await page.keyboard.press('ArrowDown');
  await expect(done).toBeChecked();
  await expect(done).toBeFocused();
  await expect(tenMinutes).toBeVisible();
  const switched = page.waitForResponse(
    (response) =>
      response.request().method() === 'PATCH' &&
      response.url().endsWith(`/projects/${KEY}/service`),
  );
  await bar.getByRole('button', { name: 'Save' }).click();
  expect((await switched).request().postDataJSON()).toMatchObject({ solvedWhen: 'done' });
  await expect(page.getByRole('region', { name: 'Changes saved' })).toBeVisible();
  await expect(tenMinutes).toHaveCount(0);
  await page.reload();
  await expect(done).toBeChecked();

  // A company gets access at once.
  await page.getByRole('button', { name: /^Give a company access/ }).click();
  await page.getByRole('option', { name: COMPANY }).click();
  await page.getByRole('button', { name: 'Give access' }).click();
  await expect(page.getByText(`${COMPANY} sees ${NAME} now.`)).toBeVisible();
  await expect(page.getByRole('button', { name: `Remove ${COMPANY}` })).toBeVisible();

  // Notify me, then View as customer in a new tab.
  const me = page.getByRole('switch', { name: 'Notify me about requests' });
  await me.click();
  await expect(me).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByText('On. You follow each new request.')).toBeVisible();
  await page.getByRole('button', { name: 'View as customer' }).click();
  const [preview] = await Promise.all([
    page.waitForEvent('popup'),
    page.getByRole('menuitem', { name: COMPANY }).click(),
  ]);
  expect(new URL(preview.url()).pathname + new URL(preview.url()).search).toBe(
    `/support?preview=${company.id}`,
  );
  await preview.close();

  // A Member reads it all and switches only themself.
  const context = await browser.newContext();
  const member = await context.newPage();
  try {
    await signIn(member, PIOTR.email, PIOTR.name);
    await member.goto(`/projects/${KEY}/settings/service`);
    const theirs = member.getByRole('switch', { name: 'Notify me about requests' });
    await expect(theirs).toHaveAttribute('aria-checked', 'false');
    await expect(
      member.getByRole('switch', { name: `Customer Service for ${NAME}` }),
    ).toHaveAttribute('aria-disabled', 'true');
    await expect(member.getByRole('button', { name: 'Add a kind' })).toHaveCount(0);
    await expect(member.getByRole('button', { name: 'Give access' })).toHaveCount(0);
    await theirs.click();
    await expect(theirs).toHaveAttribute('aria-checked', 'true');
    await checkAccessibility(member, 'Customer Service as a Member');
  } finally {
    await context.close();
  }
});
