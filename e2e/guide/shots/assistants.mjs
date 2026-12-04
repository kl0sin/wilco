import { createHash, randomBytes } from 'node:crypto';

// Assistants: the connect page, and an assistant's sign-in played as the e2e flow connect-authorize does.
export default async function ({ BASE, open, area, mark, settle }) {
  const page = await open();
  await page.goto('/connect');
  await settle(page);
  await page.getByRole('radio', { name: /Claude Desktop/ }).check();
  await page.getByRole('heading', { name: 'Connect Claude Desktop' }).waitFor();
  await area(page, 'connect-claude-desktop', [page.locator('app-connect-steps')]);
  await page.getByRole('radio', { name: /Claude Code/ }).check();
  await page.getByRole('heading', { name: 'Connect Claude Code' }).waitFor();
  await area(page, 'connect-claude-code', [
    page.locator('app-connect-tiles'),
    page.locator('app-connect-steps'),
  ]);

  // The assistant's side of a sign-in, played as the e2e flow connect-authorize does: a registered client, its loopback callback routed here.
  const callback = 'http://127.0.0.1:53172/callback';
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const registered = await page.request.post('/api/v1/oauth/register', {
    data: { client_name: 'Claude Code', redirect_uris: ['http://127.0.0.1/callback'] },
  });
  const clientId = (await registered.json()).client_id;
  let code = null;
  await page.route('http://127.0.0.1:53172/**', (route) => {
    code = new URL(route.request().url()).searchParams.get('code');
    return route.fulfill({ contentType: 'text/html', body: '<p>Signed in.</p>' });
  });
  await page.goto(
    `/connect/authorize?${new URLSearchParams({
      response_type: 'code',
      client_id: clientId,
      redirect_uri: callback,
      code_challenge: challenge,
      code_challenge_method: 'S256',
      state: 'guide',
      scope: 'issues:read issues:write',
      resource: `${BASE}/mcp/oauth`,
    })}`,
  );
  await settle(page);
  const allow = page.getByRole('button', { name: 'Allow', exact: true });
  // The Name field has focus when the page opens; writing fields show focus with the caret only, so the shot is taken without it.
  await page.evaluate(() => document.activeElement?.blur());
  await area(page, 'connect-consent', [
    page.getByRole('heading', { level: 1 }),
    page.locator('app-token-form'),
  ]);
  await allow.click();
  for (let i = 0; code === null && i < 100; i++) await page.waitForTimeout(100);
  const token = await page.request.post('/api/v1/oauth/token', {
    form: {
      grant_type: 'authorization_code',
      code,
      code_verifier: verifier,
      redirect_uri: callback,
      client_id: clientId,
      resource: `${BASE}/mcp/oauth`,
    },
  });
  if (!token.ok())
    throw new Error(`The code exchange: ${token.status()} ${await token.text()} (code ${code})`);
  const secret = (await token.json()).access_token;
  // A first call, so the connection says which assistant used it and when.
  await page.request.post('/mcp/oauth', {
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
        clientInfo: { name: 'claude-code', version: '2.0.0' },
      },
    },
  });
  await page.goto('/connect');
  await settle(page);
  await area(page, 'connect-connections', [
    page.getByRole('heading', { name: 'Your connections' }),
    page.getByText('Revoke stops an assistant at once.'),
  ]);
  // What to ask: the Connected page right after the sign-in, and the issue's copy line.
  await page.goto('/connect/done');
  await settle(page);
  await area(page, 'ask-connected', [
    page.getByRole('heading', { name: 'Connected', exact: true }),
    page.getByRole('heading', { name: /^Try asking/ }).locator('..'),
  ]);
  await page.goto('/issues/DSP-14');
  await settle(page);
  await area(page, 'ask-copy-line', [page.locator('app-issue-header')]);
  await page.context().close();
}
