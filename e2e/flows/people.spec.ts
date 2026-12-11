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
    await checkAccessibility(page, 'the people table');

    // Connect and people design, round 3: an Owner sees a table, by Last seen, most recent first. Jan signed in a moment ago and has no assistant and no project.
    await expect(page.getByRole('columnheader', { name: 'Last seen' })).toHaveAttribute(
      'aria-sort',
      'descending',
    );
    const janRow = page.getByRole('row').filter({ hasText: JAN.email });
    const cell = (n: number) => janRow.getByRole('cell').nth(n);
    await expect(cell(2)).toHaveText('Today');
    await expect(cell(3)).toHaveText('No assistant yet');
    await expect(cell(4)).toHaveText('No projects');
    // Round 4, option A: an Owner is Admin in every project by that role, which her Projects popover says; Escape closes it and the focus goes back.
    const every = page.getByRole('button', { name: 'Projects of Anna K.: Every project' });
    await every.click();
    const pop = page.getByRole('dialog', { name: 'Projects of Anna K.' });
    await expect(pop).toContainText('An Owner of the organisation is Admin in every project.');
    await checkAccessibility(page, 'a person’s projects, open');
    await page.keyboard.press('Escape');
    await expect(pop).toBeHidden();
    await expect(every).toBeFocused();
    // The note has nothing to tab to: Tab closes it and goes on from the button.
    await every.click();
    await expect(pop).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(pop).toBeHidden();

    // Anna's own role menu opens; when she is the last active Owner the other roles are quiet and the menu says why.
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
    await own.click();
    const admin = page.getByRole('option', { name: 'Admin', exact: true });
    if (anotherOwner) {
      await expect(admin).toHaveAttribute('aria-disabled', 'false');
    } else {
      await expect(admin).toHaveAttribute('aria-disabled', 'true');
      await expect(page.getByRole('listbox')).toHaveAccessibleDescription(
        'You are the only active Owner. Make someone else an Owner before you change your role.',
      );
    }
    await page.keyboard.press('Escape');

    await page.getByRole('searchbox', { name: 'Find by name or email' }).fill(run);
    await expect(page).toHaveURL(new RegExp(`q=${run}`));
    // The chips narrow the table: both new people have no assistant, and nobody of this run is disabled yet.
    await page.getByRole('button', { name: 'No assistant yet' }).click();
    await expect(page.getByRole('row').filter({ hasText: run })).toHaveCount(2);
    await page.getByRole('button', { name: 'Disabled', exact: true }).click();
    await expect(page.getByText('Nobody is disabled.')).toBeVisible();
    await page.getByRole('button', { name: 'Show everyone' }).click();
    await expect(page.getByRole('button', { name: 'Everyone', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    // Jan is added to nine projects: his cell shows three tiles and "and more", and his list has every one with his role, and Find a project.
    const users = (await (
      await page.request.get('/api/v1/users', { headers: { origin } })
    ).json()) as {
      id: string;
      email?: string;
    }[];
    const janId = users.find((user) => user.email === JAN.email)?.id;
    const keys = Array.from(
      { length: 9 },
      (_, i) => `J${'ABCDEFGHI'[i]}${run.slice(-3).toUpperCase()}`,
    );
    for (const [i, key] of keys.entries()) {
      const made = await page.request.post('/api/v1/projects', {
        headers: { origin },
        data: { key, name: `Depot ${i + 1} ${run}`, template: 'simple', visibility: 'private' },
      });
      expect(made.status()).toBe(201);
      const added = await page.request.put(`/api/v1/projects/${key}/members/${janId}`, {
        headers: { origin },
        data: { role: i === 0 ? 'Member' : 'Viewer' },
      });
      expect(added.status()).toBe(200);
    }
    await page.reload();
    const janProjects = page.getByRole('button', {
      name: `Projects of ${JAN.name}: ${keys[8]}, ${keys[7]}, ${keys[6]} and more`,
    });
    const janList = page.getByRole('dialog', { name: `Projects of ${JAN.name}` });
    await janProjects.click();
    await expect(janList.getByRole('link')).toHaveCount(9);
    await expect(janList.getByRole('link').first()).toContainText(`Depot 9 ${run}`);
    await expect(janList.getByRole('link').last()).toContainText(`Depot 1 ${run}`);
    await expect(janList.getByRole('link').last()).toContainText('Member');
    const find = janList.getByLabel('Find a project');
    await expect(find).toBeFocused();
    // Tab stays in the list (Find, then the projects), Shift+Tab from Find goes round to the last project.
    await page.keyboard.press('Tab');
    await expect(janList.getByRole('link').first()).toBeFocused();
    await find.focus();
    await page.keyboard.press('Shift+Tab');
    await expect(janList.getByRole('link').last()).toBeFocused();
    await find.fill(keys[3]!);
    await expect(janList.getByRole('link')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(janList).toBeHidden();
    await expect(janProjects).toBeFocused();
    // With little room on either side the list shrinks to the larger one and never covers its button: wide, and on a phone.
    const size = page.viewportSize();
    for (const [width, height] of [
      [1440, 600],
      [390, 640],
    ] as const) {
      await page.setViewportSize({ width, height });
      await janProjects.evaluate((el) => el.scrollIntoView({ block: 'center' }));
      await janProjects.click();
      await expect(janList.getByRole('link')).toHaveCount(9);
      const [button, list] = await Promise.all([janProjects.boundingBox(), janList.boundingBox()]);
      const apart = list!.y >= button!.y + button!.height || list!.y + list!.height <= button!.y;
      expect(
        apart,
        `the list clear of its button at ${width}: ${JSON.stringify({ button, list, style: await janList.getAttribute('style') })}`,
      ).toBe(true);
      expect(list!.y).toBeGreaterThanOrEqual(0);
      expect(list!.y + list!.height).toBeLessThanOrEqual(height);
      expect(list!.x).toBeGreaterThanOrEqual(0);
      expect(list!.x + list!.width).toBeLessThanOrEqual(width);
      await page.keyboard.press('Escape');
    }
    if (size) await page.setViewportSize(size);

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
    await expect(page.getByRole('row').filter({ hasText: PIOTR.name })).toContainText('Disabled');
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
    await expect(piotr.getByRole('table')).toHaveCount(0);
    await expect(piotr.getByRole('button', { name: 'No assistant yet' })).toHaveCount(0);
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
