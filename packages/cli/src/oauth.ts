// Sign-in through the browser: OAuth's authorization code with PKCE (S256) and a loopback redirect (RFC 8252), against the small authorization server wilco already offers assistants (design 2026-12-03-wilco-mcp-oauth). What it hands back is an ordinary wilco personal token.
import { createHash, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { AUTH, CliError } from './errors.js';

// The name wilco shows on its consent page and in "Your connections".
export const CLIENT_NAME = 'wilco CLI';
// Registered without a port: on a loopback address wilco ignores the port (decision 5), so each sign-in listens on a free one.
export const REDIRECT = 'http://127.0.0.1/callback';
export const WAIT_MS = 5 * 60_000;

export type Endpoints = { issuer: string; authorize: string; token: string; register: string };
export type Granted = { token: string; scope: string; expiresAt: string | null };
type Fetch = typeof fetch;

const refused = (message: string) => new CliError(message, AUTH);
const noBrowserSignIn = (url: string) =>
  refused(
    `${url} does not offer sign-in through the browser (it needs https://, or wilco on this computer). Sign in with a token instead: wilco login --with-token.`,
  );

async function request(url: string, what: string, call: () => Promise<Response>) {
  try {
    return await call();
  } catch (error) {
    // redirect: 'error' on every call: a sign-in request goes where discovery said, never on.
    if ((error as { cause?: { message?: string } }).cause?.message === 'unexpected redirect')
      throw refused(
        `wilco at ${url} answered with a redirect, which the sign-in does not follow. Nothing was sent.`,
      );
    const cause = (error as { cause?: { code?: string } }).cause?.code;
    throw refused(
      `Cannot reach wilco at ${url}${cause ? ` (${cause})` : ''} to ${what}. Check the address and your connection.`,
    );
  }
}

// The authorization server's metadata (RFC 8414), path-inserted under the issuer `<url>/mcp/oauth`. The issuer must be exactly that, and every endpoint on the address the person typed: nothing a server answers sends the sign-in elsewhere.
export async function discover(url: string, fetcher: Fetch = fetch): Promise<Endpoints> {
  const issuer = `${url}/mcp/oauth`;
  const at = new URL(`/.well-known/oauth-authorization-server${new URL(issuer).pathname}`, url);
  const response = await request(url, 'start the sign-in', () =>
    fetcher(at, { headers: { Accept: 'application/json' }, redirect: 'error' }),
  );
  if (response.status === 404) throw noBrowserSignIn(url);
  const meta = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  if (!response.ok || meta === null) throw noBrowserSignIn(url);
  const origin = new URL(url).origin;
  const endpoint = (name: string) => {
    const value = meta[name];
    if (typeof value !== 'string' || !URL.canParse(value) || new URL(value).origin !== origin)
      throw refused(
        `${url} answered a sign-in address that is not its own (${name}). Nothing was sent.`,
      );
    return value;
  };
  if (meta['issuer'] !== issuer)
    throw refused(`${url} says it is ${String(meta['issuer'])}, not ${issuer}. Nothing was sent.`);
  const methods = meta['code_challenge_methods_supported'];
  if (!Array.isArray(methods) || !methods.includes('S256')) throw noBrowserSignIn(url);
  return {
    issuer,
    authorize: endpoint('authorization_endpoint'),
    token: endpoint('token_endpoint'),
    register: endpoint('registration_endpoint'),
  };
}

// The words of an OAuth error body, or of wilco's own.
async function saidBy(response: Response): Promise<string | null> {
  const body = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  const said = body?.['error_description'] ?? body?.['message'];
  return typeof said === 'string' && said !== '' ? said.replace(/([^.!?])$/, '$1.') : null;
}

// Dynamic client registration (RFC 7591): a public client, no secret, named "wilco CLI", with the loopback redirect. Answers the client id.
export async function register(endpoints: Endpoints, fetcher: Fetch = fetch): Promise<string> {
  const response = await request(endpoints.register, 'register wilco CLI', () =>
    fetcher(endpoints.register, {
      method: 'POST',
      redirect: 'error',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        client_name: CLIENT_NAME,
        redirect_uris: [REDIRECT],
        grant_types: ['authorization_code'],
        response_types: ['code'],
        token_endpoint_auth_method: 'none',
      }),
    }),
  );
  if (!response.ok)
    throw refused(
      `wilco did not register wilco CLI: ${(await saidBy(response)) ?? `it answered ${response.status}.`}`,
    );
  const body = (await response.json()) as { client_id?: unknown };
  if (typeof body.client_id !== 'string') throw refused('wilco did not register wilco CLI.');
  return body.client_id;
}

// RFC 7636: a verifier of 43 characters and its S256 challenge.
export function pkce(): { verifier: string; challenge: string } {
  const verifier = randomBytes(32).toString('base64url');
  return { verifier, challenge: createHash('sha256').update(verifier).digest('base64url') };
}

export function authorizeUrl(
  endpoints: Endpoints,
  p: { clientId: string; redirectUri: string; challenge: string; state: string },
): string {
  const url = new URL(endpoints.authorize);
  for (const [name, value] of Object.entries({
    response_type: 'code',
    client_id: p.clientId,
    redirect_uri: p.redirectUri,
    code_challenge: p.challenge,
    code_challenge_method: 'S256',
    state: p.state,
    scope: 'issues:read issues:write',
    resource: endpoints.issuer,
  }))
    url.searchParams.set(name, value);
  return url.href;
}

// The pages the browser shows after the answer: fixed words, nothing from the request is written into them.
export const PAGES = {
  signedIn: [
    'Signed in',
    'wilco CLI is signed in. You can close this tab and go back to the terminal.',
  ],
  denied: [
    'Not signed in',
    'You did not allow wilco CLI. Nothing was saved. You can close this tab.',
  ],
  mismatch: [
    'Not signed in',
    'This answer does not belong to the sign-in the terminal started. Nothing was saved. Run wilco login again.',
  ],
  failed: [
    'Not signed in',
    'wilco did not sign you in. The terminal says why. You can close this tab.',
  ],
} as const;
const page = ([title, words]: readonly [string, string]) =>
  `<!doctype html><html lang="en"><meta charset="utf-8"><title>${title} · wilco</title><body style="font:16px/1.5 system-ui,sans-serif;max-width:32rem;margin:4rem auto;padding:0 1rem"><h1 style="font-size:1.25rem">${title}</h1><p>${words}</p></body></html>`;

export type Listener = { redirectUri: string; code: Promise<string>; close(): void };

// One answer on http://127.0.0.1:<free port>/callback: the code when `state` (and `iss`, when sent) match, else a refusal. The server closes after the first answer for this sign-in, or when `waitMs` passes; another path is a 404 and an answer with another state gets the mismatch page, and it keeps waiting.
export async function listen({
  state,
  issuer,
  waitMs = WAIT_MS,
}: {
  state: string;
  issuer: string;
  waitMs?: number;
}): Promise<Listener> {
  let settle!: { resolve(code: string): void; reject(error: CliError): void };
  const code = new Promise<string>((resolve, reject) => (settle = { resolve, reject }));
  // A caller that stops waiting (Ctrl-C, an error before the answer) never leaves an unhandled rejection.
  code.catch(() => undefined);
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    if (req.method !== 'GET' || url.pathname !== '/callback') {
      res.writeHead(404, { 'Content-Type': 'text/plain', Connection: 'close' }).end('Not found');
      return;
    }
    const got = url.searchParams;
    // An answer for another sign-in (a stale tab, a forged link) gets the mismatch page; this one keeps waiting for its own.
    if (got.get('state') !== state) {
      res
        .writeHead(400, { 'Content-Type': 'text/html; charset=utf-8', Connection: 'close' })
        .end(page(PAGES.mismatch));
      return;
    }
    const [answer, outcome] =
      got.has('iss') && got.get('iss') !== issuer
        ? [
            PAGES.mismatch,
            refused(
              "The browser's answer was not for this sign-in. Nothing was saved. Run wilco login again.",
            ),
          ]
        : got.get('error') === 'access_denied'
          ? [
              PAGES.denied,
              refused('You did not allow wilco CLI in the browser. Nothing was saved.'),
            ]
          : got.has('error') || !got.get('code')
            ? [
                PAGES.failed,
                refused(
                  `wilco did not sign you in: ${got.get('error_description') ?? got.get('error') ?? 'no code came back'}. Run wilco login again.`,
                ),
              ]
            : [PAGES.signedIn, got.get('code') ?? ''];
    res
      .writeHead(answer === PAGES.signedIn ? 200 : 400, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        Connection: 'close',
      })
      .end(page(answer), () => close());
    if (typeof outcome === 'string') settle.resolve(outcome);
    else settle.reject(outcome);
  });
  const timer = setTimeout(() => {
    settle.reject(
      new CliError(
        `No answer came from the browser in ${Math.max(1, Math.round(waitMs / 60_000))} minutes. Nothing was saved. Run wilco login again.`,
        AUTH,
        'timeout',
      ),
    );
    close();
  }, waitMs);
  function close() {
    clearTimeout(timer);
    server.close();
    server.closeAllConnections();
  }
  await new Promise<void>((done, fail) =>
    server.once('error', fail).listen(0, '127.0.0.1', () => done()),
  );
  const { port } = server.address() as AddressInfo;
  return { redirectUri: `http://127.0.0.1:${port}/callback`, code, close };
}

// The code for a token (RFC 6749 §4.1.3), with the verifier, the same redirect string and the resource.
export async function exchange(
  endpoints: Endpoints,
  p: { code: string; verifier: string; redirectUri: string; clientId: string },
  fetcher: Fetch = fetch,
  now = Date.now(),
): Promise<Granted> {
  const response = await request(endpoints.token, 'finish the sign-in', () =>
    fetcher(endpoints.token, {
      method: 'POST',
      redirect: 'error',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code: p.code,
        code_verifier: p.verifier,
        redirect_uri: p.redirectUri,
        client_id: p.clientId,
        resource: endpoints.issuer,
      }),
    }),
  );
  if (!response.ok)
    throw refused(
      `wilco did not sign you in: ${(await saidBy(response)) ?? `it answered ${response.status}.`} Run wilco login again.`,
    );
  const body = (await response.json()) as Record<string, unknown>;
  const token = body['access_token'];
  if (typeof token !== 'string' || body['token_type'] !== 'Bearer')
    throw refused('wilco answered no token. Run wilco login again.');
  const seconds = body['expires_in'];
  return {
    token,
    scope: typeof body['scope'] === 'string' ? body['scope'] : 'issues:write',
    expiresAt:
      typeof seconds === 'number' && seconds > 0
        ? new Date(now + seconds * 1000).toISOString()
        : null,
  };
}

// The whole sign-in: discovery, registration (unless `clientId` is the one kept from an earlier sign-in, so wilco replaces that connection, decision 8), the browser, the answer and the exchange. The listener is closed whatever happens.
export async function browserSignIn({
  url,
  clientId,
  open,
  say,
  fetcher = fetch,
  waitMs,
}: {
  url: string;
  clientId?: string;
  open?: (address: string) => void;
  say(text: string): void;
  fetcher?: Fetch;
  waitMs?: number;
}): Promise<Granted & { clientId: string }> {
  const endpoints = await discover(url, fetcher);
  const id = clientId ?? (await register(endpoints, fetcher));
  const { verifier, challenge } = pkce();
  const state = randomBytes(16).toString('base64url');
  const listener = await listen({ state, issuer: endpoints.issuer, ...(waitMs ? { waitMs } : {}) });
  try {
    const address = authorizeUrl(endpoints, {
      clientId: id,
      redirectUri: listener.redirectUri,
      challenge,
      state,
    });
    say(
      `${open ? 'Opening wilco in your browser. If it does not open, go' : 'Go'} to this address and allow ${CLIENT_NAME}:\n  ${address}\nWaiting for the browser (Ctrl-C to stop)…\nIf the page says the link is not valid, stop with Ctrl-C and run wilco login again.`,
    );
    open?.(address);
    const code = await listener.code;
    const granted = await exchange(
      endpoints,
      {
        code,
        verifier,
        redirectUri: listener.redirectUri,
        clientId: id,
      },
      fetcher,
    );
    return { ...granted, clientId: id };
  } finally {
    listener.close();
  }
}
