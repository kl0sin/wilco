import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { expect, test, type APIResponse } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import { stampNow } from '../stamp.js';
import { reduceMotion } from '../motion.js';

/** The JSON-RPC answer of a /mcp POST, whether the server sent it as JSON or as one server-sent event. */
async function rpc(response: APIResponse): Promise<{ result?: { tools?: { name: string }[] } }> {
  const text = await response.text();
  if (!(response.headers()['content-type'] ?? '').includes('text/event-stream'))
    return JSON.parse(text) as { result?: { tools?: { name: string }[] } };
  const event = text.split('\n').find((line) => line.startsWith('data: '));
  return JSON.parse(event?.slice('data: '.length) ?? '{}') as {
    result?: { tools?: { name: string }[] };
  };
}

test('a person makes a token in two clicks, an assistant calls with it and is named, and a revoke stops it', async ({
  page,
  context,
  request,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/sign-in');
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  await page.getByLabel('Email', { exact: true }).fill('anna@example.com');
  await page.getByLabel('Name', { exact: true }).fill('Anna K.');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();

  // The flows share one database during a run and the cap is 20 active tokens: the token is found by the id the create answered and revoked, in the finally too. Its name is the default one, which other runs may share.
  let tokenId: string | null = null;
  // The secret panel's steps: the sign-in line above has tabs of the same names.
  const secretPanel = page.locator('app-secret-panel');
  try {
    // A row in Workspace once Anna has connected before, the ink button under Search until then: one link either way.
    await page.locator('#wl-sidebar').getByRole('link', { name: 'Connect your assistant' }).click();
    await expect(page).toHaveURL(/\/connect$/);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Connect your assistant' }),
    ).toBeFocused();
    await expect(page.getByText('Loading your connections…')).toHaveCount(0);
    // The e2e stack's base is loopback http, so sign-in is on: "What do you use?" leads, nothing chosen in a fresh browser, and the token way is last.
    await expect(page.getByRole('group', { name: 'What do you use?' })).toBeVisible();
    await expect(page.getByRole('radio')).toHaveCount(6);
    await expect(page.getByText('Pick what you use and the steps show here.')).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 2, name: 'Connect with a token instead' }),
    ).toBeVisible();
    await checkAccessibility(page, 'the connect page');

    // Two clicks: one opener shows at a time (the page header's with active tokens, the empty state's without), and the form's defaults are what most people want.
    await page.getByRole('button', { name: 'Create token' }).click();
    const form = page.getByRole('form', { name: 'Create a token' });
    await expect(form.getByLabel('Name', { exact: true })).toBeFocused();
    await expect(form.getByRole('radio', { name: /Read and change issues/ })).toBeChecked();
    await expect(form.getByRole('button', { name: /^Expires/ })).toContainText('In 90 days');
    const defaultName = await form.getByLabel('Name', { exact: true }).getAttribute('placeholder');
    expect(defaultName).toMatch(/^Claude Code on \d{1,2} [A-Z][a-z]{2}$/);
    // The expiry list by keyboard, and axe with it open; picking the default again keeps the two clicks.
    const expiry = form.getByRole('button', { name: /^Expires/ });
    await expiry.press('Enter');
    await expect(page.getByRole('option', { name: 'In 90 days' })).toBeFocused();
    await checkAccessibility(page, 'the create form with the expiry list open');
    await page.getByRole('option', { name: 'In 90 days' }).click();
    await expect(expiry).toContainText('In 90 days');
    await expect(expiry).toBeFocused();
    await checkAccessibility(page, 'the create form');
    // The panel comes with the answer: wait for it, not for a 5 s expect that also counts the server's time (one full run timed out on "Creating token…").
    const created = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' && response.url().endsWith('/api/v1/tokens'),
    );
    await form.getByRole('button', { name: 'Create token' }).click();
    const answer = await created;
    expect(answer.status()).toBe(201);
    const made = (await answer.json()) as { token: { id: string; name: string; scope: string } };
    tokenId = made.token.id;
    expect([made.token.name, made.token.scope]).toEqual([defaultName, 'issues:write']);

    await expect(
      page.getByRole('heading', {
        level: 2,
        name: 'Copy your token now. It will not be shown again.',
      }),
    ).toBeFocused();
    const secret = await page.getByRole('textbox', { name: 'Token' }).inputValue();
    expect(secret).toMatch(/^wilco_[0-9a-f]{64}$/);
    await page.getByRole('button', { name: 'Copy token' }).click();
    // Inside the field: the polite announcer says "Copied" too, in its own hidden region.
    await expect(
      page.locator('app-secret-field').getByText('Copied', { exact: true }),
    ).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(secret);
    await expect(page.getByText('Waiting for the first call…')).toBeVisible();
    await checkAccessibility(page, 'the secret panel');
    await expect(secretPanel.getByRole('tabpanel', { name: 'Claude Code' })).toContainText(
      `--header "Authorization: Bearer ${secret}"`,
    );
    await secretPanel.getByRole('tab', { name: 'Claude Code' }).press('ArrowRight');
    await expect(secretPanel.getByRole('tab', { name: 'Codex' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(secretPanel.getByRole('tabpanel', { name: 'Codex' })).toContainText(
      `export WILCO_TOKEN="${secret}"`,
    );
    await secretPanel.getByRole('tab', { name: 'Claude Desktop' }).click();
    await expect(secretPanel.getByRole('tabpanel', { name: 'Claude Desktop' })).toContainText(
      `"WILCO_AUTH": "Bearer ${secret}"`,
    );
    await checkAccessibility(page, 'the Claude Desktop step');
    await secretPanel.getByRole('tab', { name: 'Other' }).click();
    await expect(secretPanel.getByRole('tabpanel', { name: 'Other' })).toContainText(
      `Authorization: Bearer ${secret}`,
    );

    const mcp = (body: object) =>
      request.post('/mcp', {
        headers: {
          Authorization: `Bearer ${secret}`,
          Accept: 'application/json, text/event-stream',
          'MCP-Protocol-Version': '2025-11-25',
        },
        data: body,
      });
    // The assistant names itself as Claude Code does in its handshake.
    const hello = await mcp({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-11-25',
        capabilities: {},
        clientInfo: { name: 'claude-code', version: '2.1.335' },
      },
    });
    expect(hello.status()).toBe(200);
    const listed = await mcp({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    expect(listed.status()).toBe(200);
    const tools = ((await rpc(listed)).result?.tools ?? []).map((tool) => tool.name);
    expect(tools).toHaveLength(39);
    expect(tools).toEqual(
      expect.arrayContaining(['list_projects', 'create_issue', 'start_issue', 'delete_issue']),
    );

    // The page looks again by itself every few seconds while it waits: no click.
    await expect(page.getByText('Connected as Claude Code, just now.')).toBeVisible({
      timeout: 15_000,
    });
    await page.getByRole('button', { name: 'Done' }).click();
    await expect(page.getByRole('textbox', { name: 'Token' })).toHaveCount(0);
    expect(await page.content()).not.toContain(secret);

    const row = page.locator(`[data-token="${tokenId}"]`);
    await expect(row).toContainText(`Token ${secret.slice(0, 14)}`);
    await expect(row).toContainText('Last used');
    const revoke = row.getByRole('button', { name: /^Revoke/ });
    await expect(revoke).toBeFocused();
    await revoke.press('Enter');
    await expect(page.getByRole('dialog', { name: `Revoke “${defaultName}”?` })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Cancel' })).toBeFocused();
    await checkAccessibility(page, 'the revoke dialog');
    const revoked = page.waitForResponse(
      (response) => response.request().method() === 'POST' && response.url().endsWith('/revoke'),
    );
    await page.getByRole('dialog').getByRole('button', { name: 'Revoke', exact: true }).click();
    expect((await revoked).ok()).toBe(true);
    await expect(
      page.getByRole('status').filter({ hasText: `Revoked “${defaultName}”` }),
    ).toBeVisible();

    const refused = await mcp({ jsonrpc: '2.0', id: 3, method: 'tools/list' });
    expect(refused.status()).toBe(401);
    expect(((await refused.json()) as { code: string }).code).toBe('invalid_token');
  } finally {
    // A run that failed half way must not leave an active token: twenty of them would put Anna at the cap for every later run.
    if (tokenId)
      await page.request.post(`/api/v1/tokens/${tokenId}/revoke`, {
        headers: { Origin: new URL(page.url()).origin },
      });
  }
});

// Connect and people design, round 3, option B: until a person's first assistant connects, Connect is the ink button under Search, its beacon sending, and the plain row is away; it goes as soon as the page sees the connection, without a reload.
test('Connect is the ink button for a person who never connected, and goes when their first assistant calls', async ({
  page,
  request,
}) => {
  const run = stampNow().toString(36);
  await page.goto('/sign-in');
  await page.getByLabel('Email', { exact: true }).fill(`ewa.${run}@example.com`);
  await page.getByLabel('Name', { exact: true }).fill(`Ewa N. ${run}`);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
  const sidebar = page.locator('#wl-sidebar');
  const button = sidebar.locator('.wl-jump + a.wl-connect');
  const row = page.getByRole('navigation', { name: 'Workspace' }).locator('a[href="/connect"]');
  await expect(button).toHaveClass(/\bwl-btn--ink\b/);
  await expect(button).toHaveAccessibleName('Connect your assistant');
  await expect(row).toHaveCount(0);
  const waves = button.locator('.wl-box path');
  await expect(waves.nth(1)).toHaveCSS('animation-name', 'wl-send');
  await expect(waves.nth(2)).toHaveCSS('animation-delay', '0.3s');
  await checkAccessibility(page, 'the sidebar with the Connect button');
  await reduceMotion(page);
  await expect(waves.nth(1)).toHaveCSS('animation-name', 'none');
  await page.emulateMedia({ reducedMotion: 'no-preference' });

  let tokenId: string | null = null;
  try {
    await button.click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Connect your assistant' }),
    ).toBeFocused();
    // Its own page: the button is current and rests.
    await expect(button).toHaveAttribute('aria-current', 'page');
    await expect(waves.nth(1)).toHaveCSS('animation-name', 'none');
    await expect(page.getByText('Loading your connections…')).toHaveCount(0);
    const created = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' && response.url().endsWith('/api/v1/tokens'),
    );
    await page.getByRole('button', { name: 'Create token' }).click();
    await page
      .getByRole('form', { name: 'Create a token' })
      .getByRole('button', { name: 'Create token' })
      .click();
    tokenId = ((await (await created).json()) as { token: { id: string } }).token.id;
    const secret = await page.getByRole('textbox', { name: 'Token' }).inputValue();
    // Made but not used: still not connected.
    await expect(button).toBeVisible();
    const hello = await request.post('/mcp', {
      headers: {
        Authorization: `Bearer ${secret}`,
        Accept: 'application/json, text/event-stream',
        'MCP-Protocol-Version': '2025-11-25',
      },
      data: {
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-11-25',
          capabilities: {},
          clientInfo: { name: 'claude-code', version: '2.1.335' },
        },
      },
    });
    expect(hello.status()).toBe(200);
    await expect(page.getByText('Connected as Claude Code, just now.')).toBeVisible({
      timeout: 15_000,
    });
    await expect(sidebar.locator('.wl-connect')).toHaveCount(0);
    await expect(row).toHaveAttribute('aria-current', 'page');
  } finally {
    if (tokenId)
      await page.request.post(`/api/v1/tokens/${tokenId}/revoke`, {
        headers: { Origin: new URL(page.url()).origin },
      });
  }
});

test('a person picks Claude Desktop, downloads the add-on made for this wilco, and the page notices the sign-in', async ({
  page,
  context,
  request,
  baseURL,
}, testInfo) => {
  const stamp = stampNow().toString(36).toUpperCase().slice(-7);
  const name = `Claude Desktop ${stamp}`;
  const oauth = `${baseURL}/mcp/oauth`;
  await page.goto('/sign-in');
  await page.getByLabel('Email', { exact: true }).fill('anna@example.com');
  await page.getByLabel('Name', { exact: true }).fill('Anna K.');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
  let tokenId: string | null = null;
  try {
    await page.goto('/connect');
    // On this computer claude.ai says at once that it cannot connect.
    await expect(page.getByRole('radio', { name: /claude\.ai/ })).toHaveAccessibleName(
      /Not with this wilco/,
    );
    const desktop = page.getByRole('radio', { name: /^Claude Desktop/ });
    await desktop.check();
    await expect(
      page.getByRole('heading', { level: 2, name: 'Connect Claude Desktop' }),
    ).toBeVisible();
    // The arrow keys move between the tiles, and the steps follow.
    await desktop.press('ArrowRight');
    await expect(page.getByRole('radio', { name: /^Claude Code/ })).toBeFocused();
    await expect(
      page.getByRole('heading', { level: 2, name: 'Connect Claude Code' }),
    ).toBeVisible();
    await page.keyboard.press('ArrowLeft');
    await expect(desktop).toBeChecked();
    await expect(
      page.getByRole('heading', { level: 2, name: 'Connect Claude Desktop' }),
    ).toBeVisible();
    await expect(page.getByText(`wilco.mcpb, set up for ${baseURL}`)).toBeVisible();
    await checkAccessibility(page, 'Claude Desktop’s steps');

    // The add-on: a zip whose manifest names this stack's sign-in address.
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('link', { name: 'Download for Claude Desktop' }).click(),
    ]);
    expect(download.suggestedFilename()).toBe('wilco.mcpb');
    const file = testInfo.outputPath('wilco.mcpb');
    await download.saveAs(file);
    const unzip = (entry: string) =>
      JSON.parse(execFileSync('unzip', ['-p', file, entry]).toString()) as unknown;
    expect(unzip('client.json')).toEqual({ client_name: 'Claude Desktop' });
    expect(unzip('manifest.json')).toMatchObject({
      manifest_version: '0.3',
      server: {
        type: 'node',
        entry_point: 'bridge.mjs',
        mcp_config: {
          command: 'node',
          args: expect.arrayContaining([oauth, '--auth-success-url', `${baseURL}/connect/done`]),
        },
      },
    });
    expect(execFileSync('unzip', ['-Z1', file]).toString()).toContain('bridge.mjs\n');
    const status = page.locator('app-connect-steps').getByRole('status');
    await expect(status).toHaveText(
      'Waiting for Claude Desktop. This page notices by itself when it connects.',
    );

    // The add-on signs in, played here as connect-authorize.spec.ts plays an assistant: registered, Allow in a second tab, and its bridge's callback played by a route, as bridge.mjs answers: the code exchanged first, then on to /connect/done; after Deny on to /connect/done?result=denied.
    const callback = 'http://127.0.0.1:53173/callback';
    const registered = await request.post('/api/v1/oauth/register', {
      data: { client_name: name, redirect_uris: ['http://127.0.0.1/callback'] },
    });
    const clientId = ((await registered.json()) as { client_id: string }).client_id;
    const verifier = randomBytes(32).toString('base64url');
    let exchanged = 0;
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await context.route('http://127.0.0.1:53173/**', async (route) => {
      const back = new URL(route.request().url()).searchParams;
      if (back.has('error'))
        return route.fulfill({
          status: 303,
          headers: { location: `${baseURL}/connect/done?result=denied` },
        });
      const answer = await request.post('/api/v1/oauth/token', {
        form: {
          grant_type: 'authorization_code',
          code: back.get('code') ?? '',
          code_verifier: verifier,
          redirect_uri: callback,
          client_id: clientId,
          resource: oauth,
        },
      });
      exchanged = answer.status();
      return route.fulfill({ status: 303, headers: { location: `${baseURL}/connect/done` } });
    });
    const consentFor = async (state: string) => {
      const consent = await context.newPage();
      await consent.goto(
        `/connect/authorize?${new URLSearchParams({
          response_type: 'code',
          client_id: clientId,
          redirect_uri: callback,
          code_challenge: createHash('sha256').update(verifier).digest('base64url'),
          code_challenge_method: 'S256',
          state,
          resource: oauth,
        })}`,
      );
      return consent;
    };

    // Deny first: nothing is made, and the browser hears it on wilco's own page, without the shell.
    const denied = await consentFor('desktop-deny');
    await denied.getByRole('button', { name: 'Deny', exact: true }).click();
    await expect(denied.getByRole('heading', { level: 1, name: 'Not connected' })).toBeVisible();
    await expect(denied).toHaveURL(/\/connect\/done\?result=denied$/);
    await expect(denied).toHaveTitle('Not connected – wilco');
    await expect(denied.getByText('Nothing was shared. You can close this tab.')).toBeVisible();
    await expect(denied.getByRole('link', { name: 'Connect your assistant' })).toHaveAttribute(
      'href',
      '/connect',
    );
    // The signal did not go out: no pulses, no assistant on the orbit; and no sidebar.
    await expect(denied.locator('app-beacon-backdrop .orbit')).toHaveCount(5);
    await expect(denied.locator('app-beacon-backdrop circle.pulse')).toHaveCount(0);
    await expect(denied.getByRole('navigation', { name: 'Workspace' })).toHaveCount(0);
    await checkAccessibility(denied, 'Not connected');
    await denied.close();
    expect(exchanged).toBe(0);

    // Allow: the page finds the connection the exchange just made and says who, as whom, with what access.
    const consent = await consentFor('desktop');
    await consent.getByRole('button', { name: 'Allow', exact: true }).click();
    const card = consent.locator('app-connected-card');
    await expect(consent.getByRole('heading', { level: 1, name: 'Connected' })).toBeVisible();
    expect(exchanged).toBe(200);
    await expect(consent).toHaveURL(/\/connect\/done$/);
    // Other flows sign Anna in too, so which of her newest sign-ins it names is not asserted; that it names one is.
    await expect(card.locator('.who')).toHaveText(/can now work in wilco as\s*Anna K\./);
    await expect(card.getByRole('list', { name: 'What it may do' })).toContainText(/Until \d/);
    await expect(consent.getByRole('navigation', { name: 'Workspace' })).toHaveCount(0);
    await expect(consent.locator('app-beacon-backdrop [data-orbit="bot"]')).toHaveCount(1);
    // A prompt copies from its row, which says Copied in place and keeps focus.
    const first = card.getByRole('button', { name: /What needs me today/ });
    await first.click();
    await expect(first).toContainText('Copied');
    await expect(first).toBeFocused();
    expect(await consent.evaluate(() => navigator.clipboard.readText())).toBe(
      'What needs me today?',
    );
    await checkAccessibility(consent, 'Connected');
    // Manage connections is the one door into the app: the shell is back there.
    await card.getByRole('link', { name: 'Manage connections' }).click();
    await expect(
      consent.getByRole('heading', { level: 1, name: 'Connect your assistant' }),
    ).toBeFocused();
    await expect(consent.getByRole('navigation', { name: 'Workspace' })).toBeVisible();
    await consent.close();

    // The page looks again by itself and says so on the line, the tile and the rail.
    await expect(status).toContainText(`Connected as ${name}, just now.`, { timeout: 15_000 });
    await expect(desktop).toHaveAccessibleName(new RegExp(`Connected as ${name}, just now`));
    const list = (await (await page.request.get('/api/v1/tokens')).json()) as {
      items: { id: string; kind: string; clientName: string | null }[];
    };
    tokenId = list.items.find((item) => item.clientName === name)?.id ?? null;
    const row = page.locator(`[data-token="${tokenId}"]`);
    await expect(row).toContainText('Signed in with your browser');
    await expect(row).toContainText('Connected just now');
    await checkAccessibility(page, 'Claude Desktop connected');

    // The tile is remembered in this browser.
    await page.reload();
    await expect(page.getByRole('radio', { name: /^Claude Desktop/ })).toBeChecked();

    await row.getByRole('button', { name: `Revoke ${name}` }).click();
    await expect(page.getByRole('dialog', { name: `Revoke “${name}”?` })).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: 'Revoke', exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: `Revoked “${name}”` })).toBeVisible();
    tokenId = null;
  } finally {
    if (tokenId)
      await page.request.post(`/api/v1/tokens/${tokenId}/revoke`, {
        headers: { Origin: new URL(baseURL ?? '').origin },
      });
  }
});

test('a person picks the wilco CLI, has its three lines for this wilco, and its sign-in reads wilco CLI', async ({
  page,
  context,
  request,
  baseURL,
}) => {
  const oauth = `${baseURL}/mcp/oauth`;
  await page.goto('/sign-in');
  await page.getByLabel('Email', { exact: true }).fill('anna@example.com');
  await page.getByLabel('Name', { exact: true }).fill('Anna K.');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
  let tokenId: string | null = null;
  try {
    await page.goto('/connect');
    await page.getByRole('radio', { name: /^wilco CLI/ }).check();
    const steps = page.locator('app-connect-steps');
    await expect(
      steps.getByRole('heading', { level: 2, name: 'Use wilco from the terminal' }),
    ).toBeVisible();
    // Install, sign in to this stack's own address, and a first command.
    await expect(steps.locator('pre')).toContainText([
      /npm install -g \S+/,
      `wilco login --url ${baseURL}`,
      'wilco issues',
    ]);
    await expect(
      steps.getByRole('link', { name: 'Everyday commands in the terminal' }),
    ).toHaveAttribute('href', '/help/assistants/terminal-everyday-commands');
    await checkAccessibility(page, 'the wilco CLI’s steps');
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await steps.getByRole('button', { name: 'Copy the line' }).nth(1).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      `wilco login --url ${baseURL}`,
    );
    const status = steps.getByRole('status');
    await expect(status).toHaveText(
      'Waiting for wilco CLI. This page notices by itself when it connects.',
    );

    // The CLI's sign-in, played as connect-authorize.spec.ts plays an assistant: registered as "wilco CLI", Allow in a second tab, its loopback callback answered by a route, and the code exchanged.
    const callback = 'http://127.0.0.1:53174/callback';
    const registered = await request.post('/api/v1/oauth/register', {
      data: { client_name: 'wilco CLI', redirect_uris: ['http://127.0.0.1/callback'] },
    });
    const clientId = ((await registered.json()) as { client_id: string }).client_id;
    const verifier = randomBytes(32).toString('base64url');
    let code = '';
    await context.route('http://127.0.0.1:53174/**', (route) => {
      code = new URL(route.request().url()).searchParams.get('code') ?? '';
      return route.fulfill({ contentType: 'text/html', body: '<p>Signed in.</p>' });
    });
    const consent = await context.newPage();
    await consent.goto(
      `/connect/authorize?${new URLSearchParams({
        response_type: 'code',
        client_id: clientId,
        redirect_uri: callback,
        code_challenge: createHash('sha256').update(verifier).digest('base64url'),
        code_challenge_method: 'S256',
        state: 'cli',
        resource: oauth,
      })}`,
    );
    await expect(
      consent.getByRole('heading', { level: 1, name: 'Connect wilco CLI to wilco' }),
    ).toBeVisible();
    await consent.getByRole('button', { name: 'Allow', exact: true }).click();
    await expect.poll(() => code).not.toBe('');
    await consent.close();
    const exchanged = await request.post('/api/v1/oauth/token', {
      form: {
        grant_type: 'authorization_code',
        code,
        code_verifier: verifier,
        redirect_uri: callback,
        client_id: clientId,
        resource: oauth,
      },
    });
    expect(exchanged.status()).toBe(200);
    const secret = ((await exchanged.json()) as { access_token: string }).access_token;
    const list = (await (await page.request.get('/api/v1/tokens')).json()) as {
      items: { id: string; prefix: string }[];
    };
    tokenId = list.items.find((item) => secret.startsWith(item.prefix))?.id ?? null;

    // The page notices by itself, and the CLI reads "wilco CLI" on the line and in the rail.
    await expect(status).toHaveText('Connected as wilco CLI, just now.', { timeout: 15_000 });
    const row = page.locator(`[data-token="${tokenId}"]`);
    await expect(row).toContainText('wilco CLI');
    await expect(row).toContainText('Signed in with your browser');
    await checkAccessibility(page, 'the wilco CLI connected');
  } finally {
    if (tokenId)
      await page.request.post(`/api/v1/tokens/${tokenId}/revoke`, {
        headers: { Origin: new URL(baseURL ?? '').origin },
      });
  }
});
