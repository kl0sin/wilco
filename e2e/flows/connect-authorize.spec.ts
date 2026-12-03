import { createHash, randomBytes } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import { stampNow } from '../stamp.js';

// MCP sign-in's consent page (design 2026-12-03-wilco-mcp-oauth, decision 7). The assistant's side is played here: a client registered through the API with a loopback redirect, whose callback Playwright routes and records, and the code exchanged through the API.
const CALLBACK = 'http://127.0.0.1:53172/callback';

const pkce = () => {
  const verifier = randomBytes(32).toString('base64url');
  return { verifier, challenge: createHash('sha256').update(verifier).digest('base64url') };
};

/** Records where the browser was sent back to, and answers it as an assistant's callback page would. */
async function recordCallback(page: Page): Promise<() => Promise<URL>> {
  const seen: URL[] = [];
  await page.route('http://127.0.0.1:53172/**', (route) => {
    seen.push(new URL(route.request().url()));
    return route.fulfill({
      contentType: 'text/html',
      body: '<p>Signed in. You can close this tab.</p>',
    });
  });
  return async () => {
    await expect.poll(() => seen.length).toBeGreaterThan(0);
    const last = seen.at(-1);
    if (!last) throw new Error('No callback.');
    return last;
  };
}

test('an assistant signs in through the consent page: sign-in first, Allow limited to one project, Deny', async ({
  page,
  request,
  baseURL,
}) => {
  const stamp = stampNow().toString(36).toUpperCase().slice(-7);
  const clientName = `Assistant ${stamp}`;
  const oauth = `${baseURL}/mcp/oauth`;
  const registered = await request.post('/api/v1/oauth/register', {
    data: { client_name: clientName, redirect_uris: ['http://127.0.0.1/callback'] },
  });
  expect(registered.status()).toBe(201);
  const clientId = ((await registered.json()) as { client_id: string }).client_id;
  const authorizeUrl = (challenge: string, state: string) =>
    `/connect/authorize?${new URLSearchParams({
      response_type: 'code',
      client_id: clientId,
      redirect_uri: CALLBACK,
      code_challenge: challenge,
      code_challenge_method: 'S256',
      state,
      scope: 'issues:read issues:write',
      resource: oauth,
    })}`;
  const callback = await recordCallback(page);
  let tokenId: string | null = null;
  try {
    // Signed out: the sign-in page first, then back on the consent page.
    const { verifier, challenge } = pkce();
    await page.goto(authorizeUrl(challenge, 'first'));
    await expect(page).toHaveURL(/\/sign-in\?next=/);
    await page.getByLabel('Email', { exact: true }).fill('anna@example.com');
    await page.getByLabel('Name', { exact: true }).fill('Anna K.');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(
      page.getByRole('heading', { level: 1, name: `Connect ${clientName} to wilco` }),
    ).toBeVisible();
    await expect(page).toHaveURL(/\/connect\/authorize\?/);

    // A project of its own to limit the token to; the page is read again to offer it.
    const key = `A${stamp}`;
    const project = await page.request.post('/api/v1/projects', {
      data: { key, name: 'Depot floor', template: 'software' },
      headers: { origin: new URL(page.url()).origin },
    });
    expect(project.ok()).toBe(true);
    await page.reload();
    await expect(page.getByText('It returns to 127.0.0.1.')).toBeVisible();
    await expect(page.getByText('wilco cannot confirm this name.')).toBeVisible();
    await expect(page.getByRole('radio', { name: /Read and change issues/ })).toBeChecked();
    await checkAccessibility(page, 'the consent page');

    await page.getByRole('radio', { name: 'Only these' }).check();
    await page.locator('label.tile', { hasText: key }).getByRole('checkbox').check();
    await page.getByRole('button', { name: 'Allow', exact: true }).click();
    const back = await callback();
    expect(back.origin + back.pathname).toBe(CALLBACK);
    const code = back.searchParams.get('code') ?? '';
    expect([back.searchParams.get('state'), back.searchParams.get('iss')]).toEqual([
      'first',
      oauth,
    ]);

    // The assistant exchanges the code; the token shows on the connect page under the client's name.
    const exchanged = await request.post('/api/v1/oauth/token', {
      form: {
        grant_type: 'authorization_code',
        code,
        code_verifier: verifier,
        redirect_uri: CALLBACK,
        client_id: clientId,
        resource: oauth,
      },
    });
    expect(exchanged.status()).toBe(200);
    const secret = ((await exchanged.json()) as { access_token: string }).access_token;
    // The built stack publishes both documents and serves the token on /mcp/oauth.
    for (const path of [
      '/.well-known/oauth-protected-resource/mcp/oauth',
      '/.well-known/oauth-authorization-server/mcp/oauth',
    ])
      expect(
        (await (await request.get(path)).json()) as { resource?: string; issuer?: string },
      ).toMatchObject(path.includes('resource') ? { resource: oauth } : { issuer: oauth });
    const tools = await request.post('/mcp/oauth', {
      headers: {
        Authorization: `Bearer ${secret}`,
        Accept: 'application/json, text/event-stream',
        'MCP-Protocol-Version': '2025-11-25',
      },
      data: { jsonrpc: '2.0', id: 1, method: 'tools/list' },
    });
    expect(tools.status()).toBe(200);
    expect(await tools.text()).toContain('create_issue');
    await page.goto('/connect');
    await expect(
      page.getByRole('heading', { level: 2, name: 'Connect in one line' }),
    ).toBeVisible();
    const list = (await (await page.request.get('/api/v1/tokens')).json()) as {
      items: { id: string; prefix: string; projects: { key: string }[] | null }[];
    };
    const made = list.items.find((item) => secret.startsWith(item.prefix));
    tokenId = made?.id ?? null;
    expect(made?.projects?.map((p) => p.key)).toEqual([key]);
    await expect(page.locator(`[data-token="${tokenId}"]`)).toContainText(clientName);

    // Deny sends access_denied back, with the state.
    await page.goto(authorizeUrl(pkce().challenge, 'second'));
    await page.getByRole('button', { name: 'Deny', exact: true }).click();
    await expect.poll(async () => (await callback()).searchParams.get('state')).toBe('second');
    expect((await callback()).searchParams.get('error')).toBe('access_denied');
  } finally {
    // Anna's cap is shared by every flow: the token goes again whatever happened.
    if (tokenId)
      await page.request.post(`/api/v1/tokens/${tokenId}/revoke`, {
        headers: { Origin: new URL(baseURL ?? '').origin },
      });
  }
});
