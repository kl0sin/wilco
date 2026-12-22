// Admin: projects, roles, settings, people and the organisation. Saved changes are made only in a project of the guide's own, Yard checks (YRD, private, made by Anna K. with Ewa N. as a Member and Olek B. as a Viewer, each only if missing), one invitation of an invented address (only if missing) and Dispatch's Customer Service (requests.mjs, only if missing); Dispatch, Depot floor and the Ideas board are otherwise only read, and dialogs are shot and closed unsaved. The stack has no GitHub: the connected screens (Rules, the connection's health) are GitHub's answers routed in the browser, as e2e/flows/org-settings.spec.ts does, so nothing is connected and Organisation › GitHub stays unconnected for the next run.
import { requests, routePace } from './requests.mjs';

const INVITED = 'kasia.m@example.org';
const ago = (minutes) => new Date(Date.now() - minutes * 60_000).toISOString();
/** One webhook delivery as GitHub reports it (invented ids; the GitHub organisation dispatch-team and its App wilco-dispatch). */
const delivery = (n, minutes, more = {}) => ({
  id: String(93847560000 + n),
  guid: `0b6d2c10-d1a5-11ee-8000-${String(n).padStart(12, '0')}`,
  deliveredAt: ago(minutes),
  event: n % 3 ? 'push' : 'pull_request',
  action: n % 3 ? null : 'ready_for_review',
  statusCode: 200,
  status: 'OK',
  redelivery: false,
  ok: true,
  ...more,
});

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
  // An open invitation, so People shows an Invited row. example.org is reserved: no real mailbox.
  const { invitations } = await anna('GET', '/api/v1/invitations');
  if (!invitations.some((each) => each.email === INVITED))
    await anna('POST', '/api/v1/invitations', { email: INVITED, role: 'Member' });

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

  // Rules of Yard checks: the suggested set with two ticked, not turned on. The project's code answer says GitHub is connected and one repository ticked (routed: the suggested set waits for a ticked repository, and a project with none shows its two steps instead, code settings setup design); the suggestions are the server's own.
  await page.route('**/api/v1/projects/YRD/code', async (route) => {
    if (route.request().method() !== 'GET') return route.continue();
    const answer = await route.fetch();
    const body = await answer.json();
    await route.fulfill({
      response: answer,
      json: {
        ...body,
        connection: { ...body.connection, state: 'installed' },
        repositories: [
          {
            id: '5a1e0c0d-0000-4000-8000-0000000000a1',
            fullName: 'dispatch-team/yard-checks',
            url: 'https://github.com/dispatch-team/yard-checks',
            used: true,
            usedBy: [],
          },
        ],
      },
    });
  });
  await page.goto('/projects/YRD/settings/code');
  await settle(page);
  const turnOn = page.getByRole('button', { name: 'Turn on the ticked rules' });
  await turnOn.waitFor();
  const ticks = page.locator('app-code-rules .suggested input[type=checkbox]');
  await ticks.nth(0).check();
  await ticks.nth(1).check();
  await page.evaluate(() => document.activeElement?.blur());
  await page.getByRole('heading', { name: 'Rules', level: 3 }).scrollIntoViewIfNeeded();
  await area(page, 'rules-suggested', [
    page.getByRole('heading', { name: 'Rules', level: 3 }),
    page.locator('app-code-rules .suggested'),
  ]);
  await page.unroute('**/api/v1/projects/YRD/code');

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
      // The fields stand in two columns whose rows do not line up: the whole list, so no row is cut through.
      page.locator('li.field').first().locator('xpath=..'),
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
  // The Invite line open, filled, not sent.
  const invite = page.getByRole('button', { name: 'Invite', exact: true });
  await invite.click();
  const line = page.getByRole('form', { name: 'Invite someone' });
  await line.getByRole('textbox', { name: 'Google address' }).fill('zofia.l@example.org');
  await page.evaluate(() => document.activeElement?.blur());
  await area(page, 'people-invite', [page.getByRole('heading', { level: 1 }), line]);
  await line.getByRole('button', { name: 'Cancel' }).click();

  // The organisation's name and time zone.
  // The stack's image is a development build: wilco version shows a release's answer instead (routed), as the guide's text describes it.
  await page.route('**/api/v1/organisation/version', (route) =>
    route.fulfill({ json: { current: '0.1.1', checkedAt: ago(30), newest: null } }),
  );
  await page.goto('/settings');
  await settle(page);
  await page.getByText('This is wilco 0.1.1, the newest.').waitFor();
  await area(page, 'org-general', [
    page.getByRole('region', { name: 'General' }),
    page.getByRole('region', { name: 'wilco version' }),
  ]);
  await page.unroute('**/api/v1/organisation/version');

  // GitHub: Organisation › GitHub before anything is connected.
  await page.goto('/settings/github');
  await settle(page);
  await area(page, 'github-connect', [page.getByRole('region', { name: 'GitHub' })]);

  // GitHub connected, its health: one delivery failed (routed GitHub answers, as the org-settings flow has them).
  const deliveries = Array.from({ length: 14 }, (_, i) =>
    i === 3
      ? delivery(14 - i, 2 + i * 3, {
          event: 'pull_request',
          action: 'closed',
          statusCode: 502,
          status: 'Invalid HTTP Response: 502',
          ok: false,
        })
      : delivery(14 - i, 2 + i * 3),
  );
  await page.route('**/api/v1/code/github', (route) =>
    route.fulfill({
      json: {
        connection: {
          state: 'installed',
          app: { slug: 'wilco-dispatch', installUrl: `${BASE}/api/v1/code/github/install` },
          account: 'dispatch-team',
          accountType: 'Organization',
          startedBy: { id: '019aa0c0-0000-7000-8000-000000000001', name: 'Anna K.', image: null },
          since: ago(60 * 24 * 3),
          lastHeardAt: ago(2),
          manageUrl: 'https://github.com/organizations/dispatch-team/settings/installations/1',
        },
        repositories: [
          {
            id: '019aa0c0-0000-7000-8000-000000000001',
            fullName: 'dispatch-team/dispatch-api',
            url: 'https://github.com/dispatch-team/dispatch-api',
            usedBy: ['Dispatch'],
          },
          {
            id: '019aa0c0-0000-7000-8000-000000000002',
            fullName: 'dispatch-team/dispatch-web',
            url: 'https://github.com/dispatch-team/dispatch-web',
            usedBy: ['Dispatch', 'Depot floor'],
          },
        ],
      },
    }),
  );
  await page.route('**/api/v1/code/github/health', (route) =>
    route.fulfill({
      json: {
        state: 'ok',
        lastHeardAt: ago(2),
        lastFailed: deliveries[3],
        deliveries,
        redeliverUrl:
          'https://github.com/organizations/dispatch-team/settings/apps/wilco-dispatch/advanced',
      },
    }),
  );
  await page.goto('/settings/github');
  await settle(page);
  const recent = page.getByRole('heading', { level: 3, name: 'Recent deliveries' });
  await recent.waitFor();
  await area(page, 'github-health', [
    page.getByRole('region', { name: 'GitHub' }),
    page.getByRole('table', { name: 'Recent deliveries' }),
  ]);
  await page.unroute('**/api/v1/code/github');
  await page.unroute('**/api/v1/code/github/health');

  // Archive: the question, answered with Cancel.
  await page.goto('/projects/YRD/settings');
  await settle(page);
  await page.getByRole('button', { name: 'Archive project' }).click();
  const ask = page.getByRole('alertdialog').or(page.getByRole('dialog'));
  await ask.waitFor();
  await page.waitForTimeout(300);
  await area(page, 'archive-ask', [ask], 12, { alone: true });
  await page.keyboard.press('Escape');

  // Run Customer Service: Dispatch's settings, then the portal as Northwind Logistics' people see it (View as customer), read only.
  const companies = await requests({ BASE, as });
  // A window tall enough for both of the tab's columns.
  const service = await open('anna', { width: 1440, height: 2400 });
  await routePace(service);
  await service.goto('/projects/DSP/settings/service');
  await settle(service);
  await service.getByRole('heading', { name: 'Companies with access' }).waitFor();
  // The portal's address as the guide writes it, not the test stack's.
  await service
    .locator('app-service-section .portal .mono')
    .evaluate((address) => (address.textContent = 'https://wilco.example.com/support'));
  await area(service, 'service-settings', [
    service.getByRole('heading', { level: 1 }),
    service.locator('app-service-section'),
  ]);
  await service.goto(`/support?preview=${companies['Northwind Logistics'].id}`);
  await settle(service);
  const viewing = service.getByRole('region', { name: 'Viewing as a customer' });
  await viewing.waitFor();
  await service.getByText('Route export leaves out the last stop').first().waitFor();
  await area(
    service,
    'service-preview',
    [viewing, service.locator('app-portal-dashboard-page')],
    0,
    {
      bottom: 16,
    },
  );
  await service.context().close();

  await page.context().close();
}
