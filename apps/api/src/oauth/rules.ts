import { createHash, timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';
import { type AuthorizeParams, isLoopbackHost, type TokenScope } from '@wilco/contracts';

// The pure rules of MCP sign-in (design 2026-12-03-wilco-mcp-oauth): where it is on, how a redirect matches, PKCE, and how an authorization request is read.

// `<base>/mcp/oauth`, the MCP endpoint, the protected resource and the issuer in one; null where OAuth is off: clients refuse OAuth over plain http except on loopback ("Where it works").
export function oauthBase(baseUrl: string): string | null {
  const base = new URL(baseUrl);
  const on =
    base.protocol === 'https:' || (base.protocol === 'http:' && isLoopbackHost(base.hostname));
  return on ? new URL('/mcp/oauth', base).href : null;
}

// Decision 5: http on a loopback host ignores the port (clients pick a free one each login, RFC 8252 §7.3); everything else matches exactly.
export function redirectMatches(registered: string, asked: string): boolean {
  if (registered === asked) return true;
  if (!URL.canParse(registered) || !URL.canParse(asked)) return false;
  const a = new URL(registered);
  const b = new URL(asked);
  if (a.protocol !== 'http:' || !isLoopbackHost(a.hostname)) return false;
  const bare = (url: URL) => {
    url.port = '';
    return url.href;
  };
  return !asked.includes('#') && bare(a) === bare(b);
}

// The key an address is limited by: an IPv6 address by its /64, the block one subscriber usually holds, so rotating within it buys nothing. IPv4, IPv4-mapped (`::ffff:a.b.c.d`, whose first 64 bits are zero for every IPv4 client) and anything that is not an address stay as they are.
export function addressKey(ip: string): string {
  const address = ip.split('%')[0] ?? '';
  if (isIP(address) !== 6 || address.includes('.')) return ip;
  const [head = '', tail] = address.split('::');
  const left = head === '' ? [] : head.split(':');
  const right = tail ? tail.split(':') : [];
  const groups =
    tail === undefined
      ? left
      : [...left, ...Array<string>(8 - left.length - right.length).fill('0'), ...right];
  return `${groups
    .slice(0, 4)
    .map((group) => parseInt(group, 16).toString(16))
    .join(':')}::/64`;
}

// RFC 7636: 43 to 128 unreserved characters, for the verifier and the S256 challenge alike.
export const PKCE_SHAPE = /^[A-Za-z0-9._~-]{43,128}$/;

// BASE64URL(SHA256(verifier)) against the challenge, in constant time.
export function pkceMatches(verifier: string, challenge: string): boolean {
  if (!PKCE_SHAPE.test(verifier)) return false;
  const computed = Buffer.from(createHash('sha256').update(verifier).digest('base64url'));
  const expected = Buffer.from(challenge);
  return computed.length === expected.length && timingSafeEqual(computed, expected);
}

// The redirect with these parameters added, the ones it already has kept.
export function withParams(redirect: string, params: Record<string, string | undefined>): string {
  const url = new URL(redirect);
  for (const [name, value] of Object.entries(params))
    if (value !== undefined) url.searchParams.set(name, value);
  return url.href;
}

export type ReadRequest =
  // Nothing may be sent to the redirect: the page shows that the link is not valid.
  | { kind: 'invalid' }
  // The error goes back to the client, with `state` and `iss`.
  | { kind: 'error'; redirect: string }
  | {
      kind: 'ok';
      clientId: string;
      redirectUri: string;
      codeChallenge: string;
      resource: string | null;
      state: string | undefined;
      access: TokenScope;
    };

// Decision 5, read the same way by the preview, the decision and nothing else: first whether the redirect can be trusted, then the request's own errors, sent there with `state` and `iss`.
export function readAuthorizationRequest(
  params: AuthorizeParams,
  client: { id: string; redirect_uris: readonly string[] } | undefined,
  issuer: string,
): ReadRequest {
  const redirectUri = params.redirect_uri;
  if (
    !client ||
    redirectUri === undefined ||
    !client.redirect_uris.some((registered) => redirectMatches(registered, redirectUri))
  )
    return { kind: 'invalid' };
  const state = params.state;
  const fail = (error: string, description: string, echoState = true): ReadRequest => ({
    kind: 'error',
    redirect: withParams(redirectUri, {
      error,
      error_description: description,
      state: echoState ? state : undefined,
      iss: issuer,
    }),
  });
  if (state !== undefined && state.length > 1000)
    return fail('invalid_request', 'state is longer than 1000 characters.', false);
  if (params.response_type !== 'code')
    return fail('unsupported_response_type', 'Only response_type=code is supported.');
  if (params.code_challenge === undefined || !PKCE_SHAPE.test(params.code_challenge))
    return fail('invalid_request', 'A PKCE code_challenge is required.');
  if (params.code_challenge_method !== 'S256')
    return fail('invalid_request', 'code_challenge_method must be S256.');
  if (params.resource !== undefined && params.resource !== issuer)
    return fail('invalid_target', `The resource must be ${issuer}.`);
  // Unknown scopes are ignored; the scope only preselects the access on the page (decision 7).
  const scopes = (params.scope ?? '').split(' ');
  const access: TokenScope =
    scopes.includes('issues:read') && !scopes.includes('issues:write')
      ? 'issues:read'
      : 'issues:write';
  return {
    kind: 'ok',
    clientId: client.id,
    redirectUri,
    codeChallenge: params.code_challenge,
    resource: params.resource ?? null,
    state,
    access,
  };
}
