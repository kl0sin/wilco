import { expect, test, type APIResponse } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import { stampNow } from '../stamp.js';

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
    await page
      .getByRole('navigation', { name: 'Workspace' })
      .getByRole('link', { name: 'Connect your assistant' })
      .click();
    await expect(page).toHaveURL(/\/connect$/);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Connect your assistant' }),
    ).toBeFocused();
    await expect(page.getByText('Loading your tokens…')).toHaveCount(0);
    // The e2e stack's base is loopback http, so sign-in is on: the one line leads, without the claude.ai button (MCP sign-in, decision 14).
    const line = page.locator('app-sign-in-line');
    await expect(line.getByRole('tabpanel', { name: 'Claude Code' })).toContainText(
      `claude mcp add --transport http wilco ${new URL('/mcp/oauth', page.url()).href}`,
    );
    await expect(line.getByRole('link', { name: 'Add to Claude' })).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 2, name: 'Or create a token' })).toBeVisible();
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
    expect(tools).toHaveLength(32);
    expect(tools).toEqual(expect.arrayContaining(['list_projects', 'create_issue', 'start_issue']));

    // The page looks again by itself every few seconds while it waits: no click.
    await expect(page.getByText('Connected as Claude Code, just now.')).toBeVisible({
      timeout: 15_000,
    });
    await page.getByRole('button', { name: 'Done' }).click();
    await expect(page.getByRole('textbox', { name: 'Token' })).toHaveCount(0);
    expect(await page.content()).not.toContain(secret);

    const row = page.locator(`[data-token="${tokenId}"]`);
    await expect(row).toContainText('by Claude Code');
    const revoke = row.getByRole('button', { name: /^Revoke/ });
    await expect(revoke).toBeFocused();
    await revoke.press('Enter');
    await expect(page.getByRole('dialog', { name: `Revoke “${defaultName}”?` })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Cancel' })).toBeFocused();
    await checkAccessibility(page, 'the revoke dialog');
    const revoked = page.waitForResponse(
      (response) => response.request().method() === 'POST' && response.url().endsWith('/revoke'),
    );
    await page.getByRole('button', { name: 'Revoke token' }).click();
    expect((await revoked).ok()).toBe(true);
    await expect(page.getByRole('status').filter({ hasText: 'Token revoked' })).toBeVisible();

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
