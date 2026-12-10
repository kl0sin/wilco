// Admin: projects, roles, settings, people and the organisation. Saved changes are made only in a project of the guide's own, Yard checks (YRD, private, made by Anna K. with Ewa N. as a Member and Olek B. as a Viewer, each only if missing); Dispatch, Depot floor and the Ideas board are only read, and dialogs are shot and closed unsaved.
export default async function ({ BASE, as, open, area, mark, unmark, settle }) {
  const anna = await as('anna');
  const projects = await anna('GET', '/api/v1/projects');
  const list = Array.isArray(projects) ? projects : (projects.items ?? projects.projects ?? []);
  if (!list.some((project) => project.key === 'YRD'))
    await anna('POST', '/api/v1/projects', {
      key: 'YRD',
      name: 'Yard checks',
      template: 'software',
      visibility: 'private',
      description: 'Daily checks of the yard, the gates and the loading bays.',
    });
  const users = await anna('GET', '/api/v1/users');
  const members = await anna('GET', '/api/v1/projects/YRD/members');
  for (const [name, role] of [
    ['Ewa N.', 'Member'],
    ['Olek B.', 'Viewer'],
  ]) {
    const user = users.find((each) => each.name === name);
    const listed = (Array.isArray(members) ? members : (members.items ?? [])).some(
      (member) => (member.user?.id ?? member.userId ?? member.id) === user.id,
    );
    if (!listed) await anna('PUT', `/api/v1/projects/YRD/members/${user.id}`, { role });
  }

  const page = await open('anna', { width: 1440, height: 1500 });

  // Create a project: the form filled in, not sent.
  await page.goto('/projects/new');
  await settle(page);
  await page.getByRole('textbox', { name: 'Name' }).fill('Returns desk');
  await page
    .getByRole('textbox', { name: /^Description/ })
    .fill('Parcels coming back from customers.');
  const form = page.locator('form').first();
  await page.evaluate(() => document.activeElement?.blur());
  await area(page, 'project-new-form', [
    page.getByRole('heading', { level: 1 }),
    form,
    page.locator('main aside'),
  ]);

  // Give people a role: the members of Yard checks.
  await page.goto('/projects/YRD/members');
  await settle(page);
  const add = page.getByRole('form', { name: 'Add person' });
  await mark(page, [page.getByRole('button', { name: /^Role of Ewa N\./ }), add]);
  await area(page, 'roles-members', [
    page.getByRole('heading', { level: 1 }),
    page.getByRole('list', { name: 'Members' }),
    add,
  ]);
  await unmark(page);

  // Statuses and the workflow of Yard checks, read only.
  await page.goto('/projects/YRD/settings/statuses');
  await settle(page);
  await area(page, 'workflow-statuses', [page.getByRole('region', { name: 'Statuses' })]);
  await page.goto('/projects/YRD/settings/workflow');
  await settle(page);
  await page.getByRole('button', { name: 'Can reach Done from' }).click();
  await page.getByRole('checkbox', { name: 'Any status' }).first().waitFor();
  await area(page, 'workflow-reach', [page.getByRole('region', { name: 'Workflow' })]);

  // Custom fields: the organisation's list, and a project's switches (Dispatch's, read only).
  await page.goto('/settings/fields');
  await settle(page);
  await page.getByRole('button', { name: 'Create field' }).first().click();
  const field = page.locator('app-field-form form');
  await field.waitFor();
  await page.waitForTimeout(300);
  await page.evaluate(() => document.activeElement?.blur());
  await area(page, 'fields-create', [
    page.getByRole('heading', { name: 'Custom fields', level: 2 }),
    field,
  ]);
  await page.getByRole('button', { name: 'Cancel' }).click();
  await page.goto('/projects/DSP/settings/fields');
  await settle(page);
  await area(
    page,
    'fields-project',
    [
      page.getByRole('heading', { name: 'Fields', level: 2 }),
      page.getByText('Customer', { exact: true }).first(),
      // The first field that is off, whole: the shot ends on its row's edge, before the next row.
      page.locator('li.field').filter({ hasText: 'Off. Values on issues are kept.' }).first(),
    ],
    16,
    { bottom: 0 },
  );

  // People: the table, and the menu of one person. Anna and Jan have an assistant, connected as an assistant does it (a token, then the MCP handshake that names the client), each only if they have none yet.
  for (const [who, name, client] of [
    ['anna', 'Anna K.', 'claude-code'],
    ['jan', 'Jan S.', 'codex'],
  ]) {
    if (users.find((each) => each.name === name)?.assistant) continue;
    const { secret } = await (
      await as(who)
    )('POST', '/api/v1/tokens', {
      name: 'Laptop',
      scope: 'issues:read',
      expiresInDays: 90,
    });
    const hello = await fetch(`${BASE}/mcp`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${secret}`,
        accept: 'application/json, text/event-stream',
        'content-type': 'application/json',
        'mcp-protocol-version': '2025-11-25',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-11-25',
          capabilities: {},
          clientInfo: { name: client, version: '1.0.0' },
        },
      }),
    });
    if (!hello.ok) throw new Error(`The MCP handshake of ${who}: ${hello.status}`);
  }
  await page.goto('/people');
  await settle(page);
  await page.getByRole('button', { name: 'More for Piotr' }).click();
  const menu = page.getByRole('menu');
  await menu.waitFor();
  await area(page, 'people-list', [
    page.getByRole('heading', { level: 1 }),
    page.getByRole('table', { name: 'Everyone in the organisation' }),
    menu,
  ]);
  await page.keyboard.press('Escape');

  // The organisation's name and time zone.
  await page.goto('/settings');
  await settle(page);
  await area(page, 'org-general', [
    page.getByRole('region', { name: 'General' }),
    page.getByRole('complementary').filter({ hasText: 'What settings change' }),
  ]);

  // GitHub: Yard checks' Code and environments before anything is connected.
  await page.goto('/projects/YRD/settings/code');
  await settle(page);
  await area(page, 'github-connect', [page.getByRole('region', { name: 'GitHub' })]);

  // Archive: the question, answered with Cancel.
  await page.goto('/projects/YRD/settings');
  await settle(page);
  await page.getByRole('button', { name: 'Archive project' }).click();
  const ask = page.getByRole('alertdialog').or(page.getByRole('dialog'));
  await ask.waitFor();
  await page.waitForTimeout(300);
  await area(page, 'archive-ask', [ask], 12, { alone: true });
  await page.keyboard.press('Escape');

  await page.context().close();
}
