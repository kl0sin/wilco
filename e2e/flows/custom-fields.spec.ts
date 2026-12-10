import { expect, test, type Page } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import { createIssue } from '../issues.js';
import { stampNow } from '../stamp.js';

// Field definitions belong to the whole organisation and are never deleted, and the flows share one database during a run: each run names its fields after itself and retires them at the end (in the finally too), so no other flow and no later run meets them.
const run = stampNow().toString(36).toUpperCase();
const KEY = `C${run.slice(-7)}`;
const CUSTOMER = `Customer ${run.slice(-5)}`;
const DUE = `Due ${run.slice(-5)}`;

/** Waits for the answer to the next write a click sends to `path` (registered before the click). */
const written = (page: Page, path: string) =>
  page.waitForResponse(
    (response) => response.request().method() !== 'GET' && response.url().includes(path),
  );

async function createField(
  page: Page,
  name: string,
  type: string,
  options: readonly string[],
): Promise<void> {
  await page.getByRole('button', { name: 'Create field' }).first().click();
  const form = page.getByRole('form', { name: 'Create field' });
  await expect(form.getByLabel('Name', { exact: true })).toBeFocused();
  await form.getByLabel('Name', { exact: true }).fill(name);
  await form.getByRole('button', { name: /^Type/ }).click();
  await page.getByRole('option', { name: type, exact: true }).click();
  for (const [index, label] of options.entries()) {
    await form.getByRole('button', { name: 'Add option' }).click();
    await form.getByRole('textbox', { name: `Option ${index + 1}` }).fill(label);
  }
  const created = written(page, '/api/v1/fields');
  await form.getByRole('button', { name: 'Create field' }).click();
  expect((await created).ok()).toBe(true);
  await expect(page.getByRole('button', { name: `More for ${name}` })).toBeFocused();
}

/** Retires every active field whose name `matches`, through the API (definitions are never deleted). */
async function retireFields(
  page: Page,
  origin: string,
  matches: (name: string) => boolean,
): Promise<void> {
  const listed = await page.request.get('/api/v1/fields');
  if (!listed.ok()) return;
  const fields = (await listed.json()) as {
    id: string;
    name: string;
    version: number;
    retiredAt: string | null;
  }[];
  for (const field of fields.filter((item) => matches(item.name) && item.retiredAt === null))
    await page.request.post(`/api/v1/fields/${field.id}/retire`, {
      data: { version: field.version },
      headers: { origin },
    });
}

/** The names this flow gives its fields, of any run: one that timed out before its finally could retire them leaves them active. */
const LEFT_BY_A_RUN = /^(Customer|Due) [0-9A-Z]{5}$/;

async function fieldSwitch(page: Page, name: string): Promise<void> {
  const saved = written(page, `/api/v1/projects/${KEY}/fields/`);
  await page.getByRole('switch', { name }).click();
  expect((await saved).ok()).toBe(true);
}

test('a field from its definition to the issue page: required for Bug, refused when cleared, a retired option kept, switched off and on with its value', async ({
  page,
}) => {
  await page.goto('/sign-in');
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  await page.getByLabel('Email', { exact: true }).fill('anna@example.com');
  await page.getByLabel('Name', { exact: true }).fill('Anna K.');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
  const origin = new URL(page.url()).origin;
  // A run that timed out ran out of test time in its finally too: whatever it left active goes first, so fields never pile up run after run.
  await retireFields(page, origin, (name) => LEFT_BY_A_RUN.test(name));

  try {
    const project = await page.request.post('/api/v1/projects', {
      data: { key: KEY, name: 'Harbour', template: 'software', visibility: 'organisation' },
      headers: { origin },
    });
    expect(project.ok()).toBe(true);

    // The organisation's fields, a section of the organisation's settings in the sidebar's Workspace group.
    await page
      .getByRole('navigation', { name: 'Workspace' })
      .getByRole('link', { name: 'Organisation' })
      .click();
    await page
      .getByRole('navigation', { name: 'Organisation settings' })
      .getByRole('link', { name: 'Custom fields' })
      .click();
    await expect(page.getByRole('heading', { level: 2, name: 'Custom fields' })).toBeVisible();
    await createField(page, CUSTOMER, 'Select', ['Northwind', 'Contoso']);
    await createField(page, DUE, 'Date', []);
    await checkAccessibility(page, 'the organisation’s fields');

    // The project shows both; Customer for Bug alone, and required.
    await page.goto(`/projects/${KEY}/settings/fields`);
    await expect(page.getByRole('heading', { level: 2, name: 'Fields' })).toBeVisible();
    await fieldSwitch(page, `Show in Harbour: ${CUSTOMER}`);
    await page
      .getByRole('group', { name: `Show ${CUSTOMER} for` })
      .getByRole('radio', { name: 'Chosen types' })
      .click();
    // Nothing is sent until a type is chosen. The line under the field, not the screen reader's copy of it in the announcer, which the sentence also reaches.
    await expect(
      page.getByRole('list', { name: 'Fields' }).getByText('Choose at least one type.'),
    ).toBeVisible();
    const forBug = written(page, `/api/v1/projects/${KEY}/fields/`);
    // Never optimistic: the box is put back at once and checked by the answer.
    await page.getByRole('checkbox', { name: `Show ${CUSTOMER} for Bug` }).click();
    expect((await forBug).ok()).toBe(true);
    await expect(page.getByRole('checkbox', { name: `Show ${CUSTOMER} for Bug` })).toBeChecked();
    await fieldSwitch(page, `${CUSTOMER} required`);
    await fieldSwitch(page, `Show in Harbour: ${DUE}`);
    await checkAccessibility(page, 'the project’s fields');

    // A Bug: Customer and Due in its rail.
    await page.goto(`/projects/${KEY}/issues`);
    await createIssue(page, 'Crane permit missing for berth 4');
    // Enter on the row's link goes to the issue's page (a plain click only previews it beside the list).
    await page.getByRole('link', { name: new RegExp(`${KEY}-1 `) }).focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp(`/issues/${KEY}-1$`));
    const issue = `/api/v1/issues/${KEY}-1`;
    await expect(page.getByRole('button', { name: new RegExp(`^${DUE}:`) })).toBeVisible();
    await expect(page.getByRole('button', { name: new RegExp(`^${CUSTOMER}:`) })).toHaveCount(0);
    await page.getByRole('button', { name: /^Type: / }).click();
    let saved = written(page, issue);
    await page.getByRole('option', { name: 'Bug', exact: true }).click();
    expect((await saved).ok()).toBe(true);
    const customer = page.getByRole('button', { name: `${CUSTOMER}: None, Required` });
    await expect(customer).toBeVisible();
    await customer.click();
    await expect(page.getByRole('option', { name: 'Contoso' })).toBeVisible();
    await checkAccessibility(page, 'the rail with the Customer picker open');
    saved = written(page, issue);
    await page.getByRole('option', { name: 'Northwind' }).click();
    expect((await saved).ok()).toBe(true);
    await expect(page.getByRole('button', { name: `${CUSTOMER}: Northwind` })).toBeFocused();

    const due = page.getByRole('button', { name: `${DUE}: None` });
    await due.focus();
    await page.keyboard.press('Enter');
    const date = page.getByLabel(DUE, { exact: true });
    await expect(date).toBeFocused();
    await date.fill('2026-12-12');
    saved = written(page, issue);
    await page.keyboard.press('Enter');
    expect((await saved).ok()).toBe(true);
    await expect(page.getByRole('button', { name: `${DUE}: 12 Dec 2026` })).toBeVisible();

    // Clearing a required field is refused, and the value stays.
    await page.getByRole('button', { name: `${CUSTOMER}: Northwind` }).click();
    saved = written(page, issue);
    await page.getByRole('option', { name: 'Clear' }).click();
    expect((await saved).status()).toBe(422);
    await expect(page.getByText(`Choose a value for ${CUSTOMER}; it is required.`)).toBeVisible();
    await expect(
      page.getByRole('button', { name: `${CUSTOMER}: Northwind` }),
    ).toHaveAccessibleDescription(`Choose a value for ${CUSTOMER}; it is required.`);
    await checkAccessibility(page, 'the rail with a refused save');

    // Northwind retired on the organisation's page: kept on the issue, no longer offered.
    await page.goto('/settings/fields');
    await page.getByRole('button', { name: `More for ${CUSTOMER}` }).click();
    await page.getByRole('menuitem', { name: 'Edit' }).click();
    const form = page.getByRole('form', { name: `Edit ${CUSTOMER}` });
    await checkAccessibility(page, 'the field form with its options');
    await form.getByRole('button', { name: 'Retire Northwind' }).click();
    const changed = written(page, '/api/v1/fields/');
    await form.getByRole('button', { name: 'Save' }).click();
    expect((await changed).ok()).toBe(true);
    await page.goto(`/issues/${KEY}-1`);
    const retired = page.getByRole('button', { name: `${CUSTOMER}: Northwind (retired)` });
    await expect(retired).toBeVisible();
    await retired.click();
    await expect(page.getByRole('option', { name: 'Contoso' })).toBeVisible();
    await expect(page.getByRole('option', { name: /Northwind/ })).toHaveCount(0);
    await page.keyboard.press('Escape');

    // Due switched off: gone from the rail; on again: back with its value.
    await page.goto(`/projects/${KEY}/settings/fields`);
    await fieldSwitch(page, `Show in Harbour: ${DUE}`);
    await expect(
      page
        .getByRole('listitem')
        .filter({ hasText: DUE })
        .getByText('Off. Values on issues are kept.'),
    ).toBeVisible();
    await page.goto(`/issues/${KEY}-1`);
    await expect(
      page.getByRole('button', { name: `${CUSTOMER}: Northwind (retired)` }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: new RegExp(`^${DUE}:`) })).toHaveCount(0);
    await page.goto(`/projects/${KEY}/settings/fields`);
    await fieldSwitch(page, `Show in Harbour: ${DUE}`);
    await page.goto(`/issues/${KEY}-1`);
    await expect(page.getByRole('button', { name: `${DUE}: 12 Dec 2026` })).toBeVisible();

    // At 390 px the rail is a closed disclosure; opened, its fields fit without sideways scroll.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('heading', { level: 2, name: 'Details' }).getByRole('button').click();
    await expect(page.getByRole('button', { name: `${DUE}: 12 Dec 2026` })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      390,
    );
    await checkAccessibility(page, 'the issue with its fields at 390 px');
    await page.goto('/settings/fields');
    await expect(page.getByRole('heading', { level: 2, name: 'Custom fields' })).toBeVisible();
    await expect(page.getByRole('button', { name: `More for ${CUSTOMER}` })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      390,
    );
    await checkAccessibility(page, 'the organisation’s fields at 390 px');
  } finally {
    // The fast path: every field this run made is retired at once.
    await retireFields(page, origin, (name) => [CUSTOMER, DUE].includes(name));
  }
});
