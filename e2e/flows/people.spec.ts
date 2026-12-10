import { expect, test, type Page } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import { stampNow } from '../stamp.js';

// The flows share one database during a run: Jan and Piotr are new people on every run, and no run changes Anna K.'s role.
const run = stampNow().toString(36);
const JAN = { email: `jan.${run}@example.com`, name: `Jan S. ${run}` };
const PIOTR = { email: `piotr.${run}@example.com`, name: `Piotr ${run}` };

async function signIn(page: Page, email: string, name: string): Promise<void> {
  await page.goto('/sign-in');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
}

test('people: an Owner changes a role, disables and enables; a Member reads the list without emails', async ({
  page,
  browser,
}) => {
  const others = await browser.newContext();
  const jan = await others.newPage();
  await signIn(jan, JAN.email, JAN.name);
  await jan.context().clearCookies();
  const piotr = await others.newPage();
  await signIn(piotr, PIOTR.email, PIOTR.name);

  await signIn(page, 'anna@example.com', 'Anna K.');
  const origin = new URL(page.url()).origin;
  try {
    await page.getByRole('link', { name: 'People', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'People' })).toBeVisible();
    await expect(page.getByText(JAN.email)).toBeVisible();
    await checkAccessibility(page, 'the people list');

    // Anna's own select is disabled exactly when she is the last active Owner, and then it says why.
    const own = page.getByRole('button', { name: /^Role of Anna K\./ });
    const everyone = (await (
      await page.request.get('/api/v1/users', { headers: { origin } })
    ).json()) as { email?: string; organisationRole: string; disabledAt: string | null }[];
    const anotherOwner = everyone.some(
      (user) =>
        user.email !== 'anna@example.com' &&
        user.organisationRole === 'Owner' &&
        user.disabledAt === null,
    );
    if (anotherOwner) {
      await expect(own).not.toHaveAttribute('aria-disabled', 'true');
    } else {
      await expect(own).toHaveAttribute('aria-disabled', 'true');
      await expect(own).toHaveAttribute('aria-describedby', /.+/);
    }

    await page.getByRole('searchbox', { name: 'Find by name or email' }).fill(run);
    await expect(page).toHaveURL(new RegExp(`q=${run}`));
    // Connect and people design, option A: an Owner sees when each person was last here and their assistant, as columns at this width. Jan signed in a moment ago and has none.
    const janRow = page.locator('app-person-row').filter({ hasText: JAN.email });
    await expect(janRow.locator('.seen')).toHaveText('Seen today');
    await expect(janRow.locator('.ai')).toHaveText('No assistant yet');
    await expect(janRow.locator('.facts')).toBeHidden();

    // Jan becomes an Admin: no question for an Admin change of someone else.
    await page.getByRole('button', { name: new RegExp(`^Role of ${JAN.name}`) }).click();
    await page.getByRole('option', { name: 'Admin', exact: true }).click();
    await expect(page.getByText(`${JAN.name} is now an Admin.`)).toBeVisible();

    // Piotr is disabled after the question, then enabled again.
    await page.getByRole('button', { name: `More for ${PIOTR.name}` }).click();
    await page.getByRole('menuitem', { name: `Disable ${PIOTR.name}…` }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: `Disable ${PIOTR.name}?` })).toBeVisible();
    await checkAccessibility(page, 'the disable dialog');
    await dialog.getByRole('button', { name: `Disable ${PIOTR.name}` }).click();
    await expect(page.getByText(`${PIOTR.name} can no longer sign in.`)).toBeVisible();
    await expect(page.getByRole('listitem').filter({ hasText: PIOTR.name })).toContainText(
      'Disabled',
    );
    await page.getByRole('button', { name: `More for ${PIOTR.name}` }).click();
    await page.getByRole('menuitem', { name: `Enable ${PIOTR.name}` }).click();
    await expect(
      page.getByText(`${PIOTR.name} can sign in again.`, { exact: false }),
    ).toBeVisible();

    // The disable ended Piotr's sessions: he signs in again and reads the list, without emails or controls.
    await signIn(piotr, PIOTR.email, PIOTR.name);
    await piotr.getByRole('link', { name: 'People', exact: true }).click();
    await expect(piotr.getByRole('heading', { level: 1, name: 'People' })).toBeVisible();
    await expect(piotr.getByText(JAN.name)).toBeVisible();
    await expect(piotr.getByText('anna@example.com')).toHaveCount(0);
    await expect(piotr.getByRole('button', { name: /^Role of / })).toHaveCount(0);
    await expect(piotr.getByText(/^(Seen |Never signed in|No assistant yet)/)).toHaveCount(0);
    await checkAccessibility(piotr, 'the people list for a Member');
  } finally {
    // Leave no Admin and no disabled person behind, whatever failed above.
    const headers = { origin };
    const users = (await (await page.request.get('/api/v1/users', { headers })).json()) as {
      id: string;
      email?: string;
    }[];
    const id = (email: string) => users.find((user) => user.email === email)?.id;
    await page.request.patch(`/api/v1/users/${id(JAN.email)}/role`, {
      data: { role: 'Member' },
      headers,
    });
    await page.request.post(`/api/v1/users/${id(PIOTR.email)}/enable`, { data: {}, headers });
    await others.close();
  }
});
