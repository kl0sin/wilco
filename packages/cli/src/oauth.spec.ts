import { createHash } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import { networkInterfaces } from 'node:os';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import {
  CLIENT_NAME,
  PAGES,
  REDIRECT,
  authorizeUrl,
  browserSignIn,
  discover,
  exchange,
  listen,
  pkce,
  register,
} from './oauth.js';
import { AUTH } from './errors.js';

// A stand-in for wilco's authorization server on a free port: its metadata, registration and token endpoint, keeping what each was sent.
type Seen = {
  register?: Record<string, unknown>;
  token?: URLSearchParams;
  authorize?: URLSearchParams;
};
let server: Server | undefined;
async function wilco(
  over: {
    meta?: (url: string) => object | null;
    token?: (form: URLSearchParams) => [number, object];
    // Paths answered with a 307 to themselves plus ?followed: a client that follows it gets the real answer.
    redirect?: string[];
  } = {},
): Promise<{ url: string; seen: Seen }> {
  const seen: Seen = {};
  server = createServer((req, res) => {
    let body = '';
    req.on('data', (chunk: Buffer) => (body += chunk.toString()));
    req.on('end', () => {
      if (over.redirect?.includes(req.url ?? ''))
        return res.writeHead(307, { Location: `${req.url}?followed` }).end();
      req.url = req.url?.replace(/\?followed$/, '');
      const send = (status: number, value: object) =>
        res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(value));
      if (req.url === '/.well-known/oauth-authorization-server/mcp/oauth') {
        const meta = over.meta
          ? over.meta(url)
          : {
              issuer: `${url}/mcp/oauth`,
              authorization_endpoint: `${url}/connect/authorize`,
              token_endpoint: `${url}/api/v1/oauth/token`,
              registration_endpoint: `${url}/api/v1/oauth/register`,
              code_challenge_methods_supported: ['S256'],
            };
        return meta === null ? send(404, { message: 'Not found' }) : send(200, meta);
      }
      if (req.url === '/api/v1/oauth/register') {
        seen.register = JSON.parse(body) as Record<string, unknown>;
        return send(201, { client_id: 'client-1' });
      }
      if (req.url === '/api/v1/oauth/token') {
        seen.token = new URLSearchParams(body);
        const [status, answer] = over.token?.(seen.token) ?? [
          200,
          {
            access_token: 'wilco_secret',
            token_type: 'Bearer',
            expires_in: 3600,
            scope: 'issues:write',
          },
        ];
        return send(status, answer);
      }
      send(404, {});
    });
  });
  await new Promise<void>((done) => server?.listen(0, '127.0.0.1', done));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { url, seen };
}
afterEach(() => {
  server?.close();
  server = undefined;
});

const refused = (message: string | RegExp) =>
  expect.objectContaining({
    exitCode: AUTH,
    message:
      typeof message === 'string'
        ? expect.stringContaining(message)
        : expect.stringMatching(message),
  });

describe('discover', () => {
  it('reads the endpoints under the issuer <url>/mcp/oauth', async () => {
    const { url } = await wilco();
    expect(await discover(url)).toEqual({
      issuer: `${url}/mcp/oauth`,
      authorize: `${url}/connect/authorize`,
      token: `${url}/api/v1/oauth/token`,
      register: `${url}/api/v1/oauth/register`,
    });
  });

  it('says to use a token where wilco offers no browser sign-in', async () => {
    const { url } = await wilco({ meta: () => null });
    await expect(discover(url)).rejects.toEqual(
      refused(/does not offer sign-in through the browser .* wilco login --with-token\.$/),
    );
  });

  it('refuses an issuer or an endpoint that is not the address typed', async () => {
    const other = await wilco({
      meta: (url) => ({
        issuer: `${url}/mcp/oauth`,
        authorization_endpoint: 'https://evil.example.com/authorize',
        token_endpoint: `${url}/api/v1/oauth/token`,
        registration_endpoint: `${url}/api/v1/oauth/register`,
        code_challenge_methods_supported: ['S256'],
      }),
    });
    await expect(discover(other.url)).rejects.toEqual(
      refused('answered a sign-in address that is not its own (authorization_endpoint)'),
    );
    server?.close();
    const wrong = await wilco({
      meta: () => ({ issuer: 'http://localhost:3000/mcp/oauth' }),
    });
    await expect(discover(wrong.url)).rejects.toEqual(
      refused('says it is http://localhost:3000/mcp/oauth'),
    );
  });
});

describe('pkce', () => {
  it('makes a 43-character verifier and its S256 challenge', () => {
    const { verifier, challenge } = pkce();
    expect(verifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(challenge).toBe(createHash('sha256').update(verifier).digest('base64url'));
    expect(pkce().verifier).not.toBe(verifier);
  });
});

describe('listen', () => {
  const issuer = 'http://127.0.0.1:1/mcp/oauth';

  it('answers the code when state and iss match, then closes', async () => {
    const listener = await listen({ state: 's1', issuer });
    expect(listener.redirectUri).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/callback$/);
    const other = await fetch(listener.redirectUri.replace('/callback', '/favicon.ico'));
    expect(other.status).toBe(404);
    const page = await fetch(
      `${listener.redirectUri}?code=c1&state=s1&iss=${encodeURIComponent(issuer)}`,
    );
    expect(page.status).toBe(200);
    expect(await page.text()).toContain(PAGES.signedIn[1]);
    expect(await listener.code).toBe('c1');
    await expect(fetch(listener.redirectUri)).rejects.toThrow();
  });

  it('takes no code from an answer for another sign-in, and nothing reaches the page from the request', async () => {
    const listener = await listen({ state: 's1', issuer, waitMs: 300 });
    const page = await fetch(
      `${listener.redirectUri}?code=c1&state=forged&error_description=%3Cscript%3E`,
    );
    expect(page.status).toBe(400);
    const html = await page.text();
    expect(html).toContain(PAGES.mismatch[1]);
    expect(html).not.toContain('script>');
    await expect(listener.code).rejects.toEqual(refused('No answer came from the browser'));
  });

  it('refuses an answer from another issuer', async () => {
    const listener = await listen({ state: 's1', issuer });
    await fetch(`${listener.redirectUri}?code=c1&state=s1&iss=https%3A%2F%2Fevil.example.com`);
    await expect(listener.code).rejects.toEqual(refused('was not for this sign-in'));
  });

  it('says when the person did not allow it, or wilco refused', async () => {
    const denied = await listen({ state: 's1', issuer });
    const page = await fetch(`${denied.redirectUri}?error=access_denied&state=s1`);
    expect(await page.text()).toContain(PAGES.denied[1]);
    await expect(denied.code).rejects.toEqual(
      refused('You did not allow wilco CLI in the browser. Nothing was saved.'),
    );
    const failed = await listen({ state: 's1', issuer });
    const other = await fetch(
      `${failed.redirectUri}?error=invalid_target&error_description=The+resource+must+be+X.&state=s1`,
    );
    expect(await other.text()).toContain(PAGES.failed[1]);
    await expect(failed.code).rejects.toEqual(
      refused('wilco did not sign you in: The resource must be X.. Run wilco login again.'),
    );
  });

  it('gives up after the wait, closed', async () => {
    const listener = await listen({ state: 's1', issuer, waitMs: 50 });
    await expect(listener.code).rejects.toMatchObject({
      exitCode: AUTH,
      code: 'timeout',
      message:
        'No answer came from the browser in 1 minutes. Nothing was saved. Run wilco login again.',
    });
    await expect(fetch(listener.redirectUri)).rejects.toThrow();
  });
});

describe('exchange', () => {
  it('sends the code with the verifier, the same redirect and the resource, and keeps the expiry', async () => {
    const { url, seen } = await wilco();
    const endpoints = await discover(url);
    const granted = await exchange(
      endpoints,
      {
        code: 'c1',
        verifier: 'v'.repeat(43),
        redirectUri: 'http://127.0.0.1:5000/callback',
        clientId: 'client-1',
      },
      fetch,
      Date.parse('2026-12-10T12:00:00Z'),
    );
    expect(granted).toEqual({
      token: 'wilco_secret',
      scope: 'issues:write',
      expiresAt: '2026-12-10T13:00:00.000Z',
    });
    expect(Object.fromEntries(seen.token ?? [])).toEqual({
      grant_type: 'authorization_code',
      code: 'c1',
      code_verifier: 'v'.repeat(43),
      redirect_uri: 'http://127.0.0.1:5000/callback',
      client_id: 'client-1',
      resource: `${url}/mcp/oauth`,
    });
  });

  it('says wilco’s own words when it refuses the code', async () => {
    const { url } = await wilco({
      token: () => [
        400,
        { error: 'invalid_grant', error_description: 'The sign-in that allowed this has ended.' },
      ],
    });
    await expect(
      exchange(await discover(url), {
        code: 'c',
        verifier: 'v',
        redirectUri: REDIRECT,
        clientId: 'x',
      }),
    ).rejects.toEqual(
      refused(
        'wilco did not sign you in: The sign-in that allowed this has ended. Run wilco login again.',
      ),
    );
  });
});

describe('browserSignIn', () => {
  it('registers wilco CLI, opens the consent page and trades the answer for a token', async () => {
    const { url, seen } = await wilco();
    const said: string[] = [];
    // The browser: the consent page's Allow sends it to the redirect with the code, state and iss.
    const browser = (address: string) => {
      const asked = new URL(address).searchParams;
      const back = new URL(asked.get('redirect_uri') ?? '');
      back.search = new URLSearchParams({
        code: 'c1',
        state: asked.get('state') ?? '',
        iss: `${url}/mcp/oauth`,
      }).toString();
      void fetch(back);
      seen.authorize = asked;
    };
    const signedIn = await browserSignIn({ url, open: browser, say: (text) => said.push(text) });
    expect(signedIn).toMatchObject({
      token: 'wilco_secret',
      clientId: 'client-1',
      scope: 'issues:write',
    });
    expect(seen.register).toEqual({
      client_name: CLIENT_NAME,
      redirect_uris: [REDIRECT],
      grant_types: ['authorization_code'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    });
    const asked = seen.authorize as URLSearchParams;
    expect(asked.get('code_challenge_method')).toBe('S256');
    expect(asked.get('resource')).toBe(`${url}/mcp/oauth`);
    expect(asked.get('state')).toMatch(/^[A-Za-z0-9_-]{22}$/);
    // The verifier sent with the code is the one the challenge was made from.
    expect(
      createHash('sha256')
        .update(seen.token?.get('code_verifier') ?? '')
        .digest('base64url'),
    ).toBe(asked.get('code_challenge'));
    expect(seen.token?.get('redirect_uri')).toBe(asked.get('redirect_uri'));
    expect(said.join('\n')).toContain(`${url}/connect/authorize?`);
  });

  it('keeps a client id it is given, and prints the address when no browser opens', async () => {
    const { url, seen } = await wilco();
    let address = '';
    const signing = browserSignIn({
      url,
      clientId: 'kept-1',
      say: (text) => (address = /\n {2}(\S+)/.exec(text)?.[1] ?? ''),
    });
    await new Promise((done) => setTimeout(done, 50));
    expect(address).toContain('client_id=kept-1');
    const asked = new URL(address).searchParams;
    await fetch(`${asked.get('redirect_uri')}?code=c1&state=${asked.get('state')}`);
    await signing;
    expect(seen.register).toBeUndefined();
    expect(seen.token?.get('client_id')).toBe('kept-1');
  });
});

describe('authorizeUrl', () => {
  it('asks for both scopes on the consent page', () => {
    const url = new URL(
      authorizeUrl(
        {
          issuer: 'https://w.example.com/mcp/oauth',
          authorize: 'https://w.example.com/connect/authorize',
          token: '',
          register: '',
        },
        { clientId: 'c', redirectUri: 'http://127.0.0.1:1/callback', challenge: 'x', state: 's' },
      ),
    );
    expect(url.searchParams.get('scope')).toBe('issues:read issues:write');
    expect(url.searchParams.get('response_type')).toBe('code');
  });
});

describe('redirects', () => {
  const said = refused(
    /answered with a redirect, which the sign-in does not follow\. Nothing was sent\./,
  );

  it('follows none: not on discovery, registration or the token', async () => {
    const meta = await wilco({ redirect: ['/.well-known/oauth-authorization-server/mcp/oauth'] });
    await expect(discover(meta.url)).rejects.toEqual(said);
    server?.close();
    const reg = await wilco({ redirect: ['/api/v1/oauth/register'] });
    await expect(register(await discover(reg.url))).rejects.toEqual(said);
    expect(reg.seen.register).toBeUndefined();
    server?.close();
    const tok = await wilco({ redirect: ['/api/v1/oauth/token'] });
    await expect(
      exchange(await discover(tok.url), {
        code: 'c1',
        verifier: 'v',
        redirectUri: REDIRECT,
        clientId: 'client-1',
      }),
    ).rejects.toEqual(said);
    expect(tok.seen.token).toBeUndefined();
  });
});

describe('the listener', () => {
  const issuer = 'http://127.0.0.1:1/mcp/oauth';

  it('answers a request for another sign-in with the mismatch page, and keeps waiting for its own', async () => {
    const listener = await listen({ state: 's1', issuer });
    const stray = await fetch(`${listener.redirectUri}?code=c0&state=forged`);
    expect(stray.status).toBe(400);
    expect(await stray.text()).toContain(PAGES.mismatch[1]);
    await fetch(`${listener.redirectUri}?code=c1&state=s1`);
    expect(await listener.code).toBe('c1');
  });

  // An address of this computer on the network, if it has one: the listener must not answer there.
  const external = Object.values(networkInterfaces())
    .flat()
    .find((each) => each?.family === 'IPv4' && !each.internal)?.address;
  it.skipIf(external === undefined)('listens on 127.0.0.1 only', async () => {
    const listener = await listen({ state: 's1', issuer });
    const port = new URL(listener.redirectUri).port;
    await expect(fetch(`http://${external}:${port}/callback`)).rejects.toThrow();
    listener.close();
  });
});
