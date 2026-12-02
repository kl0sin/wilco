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

test('a person creates a read-only token, an assistant lists eleven tools with it, and a revoke stops it', async ({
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

  // The flows share one database during a run and the cap is 20 active tokens: every run names its own token and revokes it, in the finally too.
  const name = `Flow ${stampNow().toString(36)}`;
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
    await checkAccessibility(page, 'the connect page');

    // One opener shows at a time: the page header's with active tokens, the empty state's without.
    await page.getByRole('button', { name: 'Create token' }).click();
    const form = page.getByRole('form', { name: 'Create a token' });
    await expect(form.getByLabel('Name', { exact: true })).toBeFocused();
    await form.getByLabel('Name', { exact: true }).fill(name);
    await expect(form.getByRole('radio', { name: /Read issues/ })).toBeChecked();
    const expiry = form.getByRole('button', { name: /^Expires/ });
    await expiry.press('Enter');
    await expect(page.getByRole('option', { name: 'In 90 days' })).toBeFocused();
    await checkAccessibility(page, 'the create form with the expiry list open');
    await page.getByRole('option', { name: 'In 7 days' }).click();
    await expect(expiry).toContainText('In 7 days');
    await expect(expiry).toBeFocused();
    await checkAccessibility(page, 'the create form');
    // The panel comes with the answer: wait for it, not for a 5 s expect that also counts the server's time (one full run timed out on "Creating token…").
    const created = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' && response.url().endsWith('/api/v1/tokens'),
    );
    await form.getByRole('button', { name: 'Create token' }).click();
    expect((await created).status()).toBe(201);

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
    await checkAccessibility(page, 'the secret panel');
    await page.getByRole('tab', { name: 'Claude Code' }).press('ArrowRight');
    await expect(page.getByRole('tab', { name: 'Codex' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('tabpanel', { name: 'Codex' })).toContainText(
      `export WILCO_TOKEN="${secret}"`,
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
    const listed = await mcp({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
    expect(listed.status()).toBe(200);
    const tools = ((await rpc(listed)).result?.tools ?? []).map((tool) => tool.name);
    expect(tools.sort()).toEqual([
      'find_users',
      'get_board',
      'get_comment',
      'get_for_you',
      'get_issue',
      'get_issue_history',
      'get_project_schema',
      'list_comments',
      'list_ideas',
      'list_projects',
      'search_issues',
    ]);

    // The middleware stamps last_used_at without awaiting it, so the first look may come before the stamp.
    await expect(async () => {
      await page.getByRole('button', { name: 'Check again' }).click();
      await expect(page.getByText(/Your assistant connected/)).toBeVisible({ timeout: 1_000 });
    }).toPass({ timeout: 10_000 });
    await page.getByRole('button', { name: 'Done' }).click();
    await expect(page.getByRole('textbox', { name: 'Token' })).toHaveCount(0);
    expect(await page.content()).not.toContain(secret);

    const row = page.getByRole('listitem').filter({ hasText: name });
    const revoke = row.getByRole('button', { name: /^Revoke/ });
    await expect(revoke).toBeFocused();
    await revoke.press('Enter');
    await expect(page.getByRole('dialog', { name: `Revoke “${name}”?` })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Cancel' })).toBeFocused();
    await checkAccessibility(page, 'the revoke dialog');
    const revoked = page.waitForResponse(
      (response) => response.request().method() === 'POST' && response.url().endsWith('/revoke'),
    );
    await page.getByRole('button', { name: 'Revoke token' }).click();
    expect((await revoked).ok()).toBe(true);
    await expect(page.getByRole('status').filter({ hasText: 'Token revoked' })).toBeVisible();

    const refused = await mcp({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    expect(refused.status()).toBe(401);
    expect(((await refused.json()) as { code: string }).code).toBe('invalid_token');
  } finally {
    // A run that failed half way must not leave an active token: twenty of them would put Anna at the cap for every later run.
    const listed = await page.request.get('/api/v1/tokens');
    if (listed.ok()) {
      const { items } = (await listed.json()) as {
        items: { id: string; name: string; revokedAt: string | null }[];
      };
      for (const token of items.filter((item) => item.name === name && item.revokedAt === null))
        await page.request.post(`/api/v1/tokens/${token.id}/revoke`, {
          headers: { Origin: new URL(page.url()).origin },
        });
    }
  }
});
