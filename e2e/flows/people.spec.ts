import { expect, test, type Page } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import { stampNow } from '../stamp.js';

// The flows share one database during a run: Jan and Piotr are new people on every run, and no run changes Anna K.'s role.
const run = stampNow().toString(36);
const JAN = { email: `jan.${run}@example.com`, name: `Jan S. ${run}` };
const PIOTR = { email: `piotr.${run}@example.com`, name: `Piotr ${run}` };
const KEY = `PE${run.slice(-6).toUpperCase()}`;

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
  // A project of this run with an issue of Piotr's, for the filter once he is disabled.
  const created = await page.request.post('/api/v1/projects', {
    data: {
      key: KEY,
      name: `Depot floor ${run}`,
      template: 'software',
      visibility: 'organisation',
    },
    headers: { origin },
  });
  expect(created.ok()).toBe(true);
  const piotrId = (
    (await (await piotr.request.get('/api/v1/me')).json()) as { user: { id: string } }
  ).user.id;
  const held = await page.request.post(`/api/v1/projects/${KEY}/issues`, {
    data: { title: 'Depot handover on the tablet', assigneeId: piotrId },
    headers: { origin },
  });
  expect(held.ok()).toBe(true);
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
    // Minors line 10: stacked under 960 px the headers go and the table's own Sort takes their place, used by keyboard; at 1440 it is not there to tab to.
    const sortBy = page.getByRole('button', { name: /^Sort: / });
    await expect(sortBy).toBeHidden();
    const wide = page.viewportSize();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByRole('columnheader')).toHaveCount(0);
    await expect(sortBy).toHaveText('Sort: Last seen, most recent first');
    const target = await sortBy.boundingBox();
    expect(Math.min(target!.width, target!.height)).toBeGreaterThanOrEqual(24);
    await sortBy.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('menuitemradio', { name: 'Person, A to Z' })).toBeFocused();
    // Twelve items, and the menu still keeps inside the window (review m8).
    const menu = (await page.getByRole('menu', { name: 'Sort' }).boundingBox())!;
    expect([menu.y >= 0, menu.y + menu.height <= 844]).toEqual([true, true]);
    await checkAccessibility(page, 'the stacked people table, its Sort open');
    await page.keyboard.press('Enter');
    await expect(sortBy).toHaveText('Sort: Person, A to Z');
    const people = await page
      .locator('app-people-table tbody tr:not(.invited) .name')
      .allTextContents();
    expect(people).toEqual([...people].sort((a, b) => a.localeCompare(b)));
    // A chosen sort below the menu's fold (10 of its 12 items show at 390 × 844) is in view when the menu opens, by a click or by Enter, and has the focus (minors round 3, R2-2 note).
    await sortBy.click();
    await page.getByRole('menuitemradio', { name: 'Joined, oldest first' }).click();
    await expect(sortBy).toHaveText('Sort: Joined, oldest first');
    for (const open of ['click', 'Enter'] as const) {
      if (open === 'click') await sortBy.click();
      else {
        await sortBy.focus();
        await page.keyboard.press('Enter');
      }
      const chosen = page.getByRole('menuitemradio', { name: 'Joined, oldest first' });
      await expect(chosen).toBeFocused();
      const inView = await chosen.evaluate((item) => {
        const menu = item.closest('[role="menu"]')!.getBoundingClientRect();
        const box = item.getBoundingClientRect();
        return box.top >= menu.top && box.bottom <= menu.bottom;
      });
      expect(inView, `the chosen sort in view on ${open}`).toBe(true);
      await page.keyboard.press('Escape');
    }
    await sortBy.click();
    await page.getByRole('menuitemradio', { name: 'Person, A to Z' }).click();
    await expect(sortBy).toHaveText('Sort: Person, A to Z');
    await checkAccessibility(page, 'the stacked people table');
    if (wide) await page.setViewportSize(wide);
    await expect(sortBy).toBeHidden();
    await expect(page.getByRole('columnheader', { name: 'Person' })).toHaveAttribute(
      'aria-sort',
      'ascending',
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
    // Disabled, Piotr still holds his issue: the issue list's Assignee filter offers him with a plain word and finds it (flow fixes 2026-12-18).
    await page.goto(`/projects/${KEY}/issues`);
    await page.getByRole('button', { name: 'Assignee', exact: true }).click();
    await page.getByRole('menuitemcheckbox', { name: `${PIOTR.name} (disabled)` }).click();
    await page.keyboard.press('Escape');
    await expect(
      page.getByRole('main').getByText(`Showing issues assigned to ${PIOTR.name}.`),
    ).toBeVisible();
    await expect(page.locator('a[data-peek]')).toHaveText([/Depot handover on the tablet/]);
    await page.getByRole('link', { name: 'People', exact: true }).click();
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

test('people: an Owner invites a Gmail address as Admin, the person joins with that role; a cancelled invitation goes; a Member sees none', async ({
  page,
  browser,
}) => {
  const GUEST = { email: `guest.${run}@gmail.com`, name: `Guest ${run}` };
  const OTHER = `other.${run}@gmail.com`;
  const MEMBER = { email: `member.${run}@example.com`, name: `Member ${run}` };
  await signIn(page, 'anna@example.com', 'Anna K.');
  const origin = new URL(page.url()).origin;
  const others = await browser.newContext();
  try {
    await page.getByRole('link', { name: 'People', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'People' })).toBeVisible();
    await expect(page.getByText('join by signing in at')).toBeVisible();

    // Invite opens one line under the header with the caret in the address.
    const invite = page.getByRole('button', { name: 'Invite', exact: true });
    const line = page.getByRole('form', { name: 'Invite someone' });
    const address = line.getByRole('textbox', { name: 'Google address' });
    const send = async (email: string, role: string) => {
      await address.fill(email);
      await line.getByRole('button', { name: /^Role/ }).click();
      await page.getByRole('option', { name: role, exact: true }).click();
      await line.getByRole('button', { name: 'Invite', exact: true }).click();
    };
    await invite.click();
    await expect(address).toBeFocused();
    await checkAccessibility(page, 'the Invite line open');
    await send(GUEST.email, 'Admin');
    await expect(page.getByText(`${GUEST.email} invited as Admin.`)).toBeVisible();
    await expect(line).toHaveCount(0);
    await expect(invite).toBeFocused();
    const guestRow = page.getByRole('row').filter({ hasText: GUEST.email });
    await expect(guestRow).toContainText('Invited today by Anna K.');
    await expect(guestRow.getByRole('cell').nth(1)).toHaveText('Admin');
    await expect(guestRow.getByRole('cell').nth(2)).toHaveText('Never signed in');
    // Invited people stand first, whatever the sort.
    await expect(page.getByRole('row').nth(1)).toContainText(GUEST.email);
    await checkAccessibility(page, 'People with an invited row');

    // A refusal says so under the line, which keeps the address; Escape closes it.
    await invite.click();
    await send(GUEST.email, 'Member');
    await expect(line).toContainText(`${GUEST.email} is already invited.`);
    await expect(address).toHaveValue(GUEST.email);
    await expect(address).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(line).toHaveCount(0);
    await expect(invite).toBeFocused();

    // A second invitation is cancelled from its More.
    await invite.click();
    await send(OTHER, 'Member');
    await expect(page.getByText(`${OTHER} invited as Member.`)).toBeVisible();
    await page.getByRole('button', { name: `More for ${OTHER}` }).click();
    await page.getByRole('menuitem', { name: 'Cancel invitation' }).click();
    await expect(page.getByText(`The invitation of ${OTHER} is cancelled.`)).toBeVisible();
    await expect(page.getByRole('row').filter({ hasText: OTHER })).toHaveCount(0);

    // The Invited chip keeps the invited rows only.
    await page.getByRole('button', { name: 'Invited', exact: true }).click();
    await expect(page.getByRole('row').filter({ hasText: 'anna@example.com' })).toHaveCount(0);
    await expect(guestRow).toBeVisible();
    await page.getByRole('button', { name: 'Everyone', exact: true }).click();

    // The invited address signs in (the development sign-in stands in for Google) and joins as Admin; the invitation leaves the list.
    const guest = await others.newPage();
    await signIn(guest, GUEST.email, GUEST.name);
    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: 'People' })).toBeVisible();
    const joined = page.getByRole('row').filter({ hasText: GUEST.name });
    await expect(joined).toBeVisible();
    await expect(joined).not.toContainText('Invited');
    await expect(
      joined.getByRole('button', { name: new RegExp(`^Role of ${GUEST.name}`) }),
    ).toContainText('Admin');

    // A Member sees no Invite and no invitations.
    await page.request.post('/api/v1/invitations', {
      headers: { origin },
      data: { email: OTHER, role: 'Member' },
    });
    const member = await others.newPage();
    await member.context().clearCookies();
    await signIn(member, MEMBER.email, MEMBER.name);
    await member.getByRole('link', { name: 'People', exact: true }).click();
    await expect(member.getByRole('heading', { level: 1, name: 'People' })).toBeVisible();
    await expect(member.getByText('Anna K.')).toBeVisible();
    await expect(member.getByRole('button', { name: 'Invite', exact: true })).toHaveCount(0);
    await expect(member.getByText(OTHER)).toHaveCount(0);
    await expect(member.getByText('Invited')).toHaveCount(0);
  } finally {
    // Leave no Admin and no open invitation of this run behind, whatever failed above.
    const headers = { origin };
    const list = (await (await page.request.get('/api/v1/invitations', { headers })).json()) as {
      invitations?: { id: string; email: string }[];
    };
    for (const open of list.invitations ?? [])
      if (open.email.includes(run))
        await page.request.delete(`/api/v1/invitations/${open.id}`, { headers });
    const users = (await (await page.request.get('/api/v1/users', { headers })).json()) as {
      id: string;
      email?: string;
    }[];
    const guestId = users.find((user) => user.email === GUEST.email)?.id;
    if (guestId)
      await page.request.patch(`/api/v1/users/${guestId}/role`, {
        data: { role: 'Member' },
        headers,
      });
    await others.close();
  }
});
