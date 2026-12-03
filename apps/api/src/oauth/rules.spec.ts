import { describe, expect, it } from 'vitest';
import {
  addressKey,
  oauthBase,
  pkceMatches,
  readAuthorizationRequest,
  redirectMatches,
  withParams,
} from './rules.js';

describe('oauthBase', () => {
  it('is on for https and for http on a loopback host only', () => {
    expect(oauthBase('https://wilco.example.com')).toBe('https://wilco.example.com/mcp/oauth');
    expect(oauthBase('http://localhost:3000')).toBe('http://localhost:3000/mcp/oauth');
    expect(oauthBase('http://127.0.0.1:3170')).toBe('http://127.0.0.1:3170/mcp/oauth');
    expect(oauthBase('http://[::1]:3000')).toBe('http://[::1]:3000/mcp/oauth');
    expect(oauthBase('http://wilco.lan')).toBeNull();
  });
});

describe('redirectMatches', () => {
  it('ignores the port of loopback http only', () => {
    expect(redirectMatches('http://localhost/callback', 'http://localhost:53172/callback')).toBe(
      true,
    );
    expect(redirectMatches('http://127.0.0.1:8/cb', 'http://127.0.0.1:9/cb')).toBe(true);
    expect(redirectMatches('https://a.example.com/cb', 'https://a.example.com:444/cb')).toBe(false);
  });

  it('refuses a different path, query, host or scheme', () => {
    expect(redirectMatches('http://localhost/cb', 'http://localhost:1/cb2')).toBe(false);
    expect(redirectMatches('http://localhost/cb', 'http://localhost:1/cb?x=1')).toBe(false);
    expect(redirectMatches('http://localhost/cb', 'http://127.0.0.1:1/cb')).toBe(false);
    expect(redirectMatches('http://localhost/cb', 'https://localhost:1/cb')).toBe(false);
    expect(redirectMatches('http://localhost/cb', 'http://localhost:1/cb#x')).toBe(false);
    expect(redirectMatches('https://a.example.com/cb', 'https://a.example.com/cb/')).toBe(false);
  });
});

describe('pkceMatches', () => {
  it("takes RFC 7636 appendix B's vector and refuses anything else", () => {
    const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
    const challenge = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';
    expect(pkceMatches(verifier, challenge)).toBe(true);
    expect(pkceMatches(`${verifier}x`, challenge)).toBe(false);
    expect(pkceMatches(verifier, challenge.slice(1))).toBe(false);
    expect(pkceMatches('short', challenge)).toBe(false);
  });
});

describe('withParams', () => {
  it('adds parameters and keeps the query it had', () => {
    expect(withParams('http://localhost:1/cb?a=1', { code: 'x', state: undefined })).toBe(
      'http://localhost:1/cb?a=1&code=x',
    );
  });
});

describe('readAuthorizationRequest', () => {
  const ISS = 'http://localhost:3000/mcp/oauth';
  const client = { id: 'c1', redirect_uris: ['http://localhost/cb'] };
  const good = {
    response_type: 'code',
    client_id: 'c1',
    redirect_uri: 'http://localhost:5000/cb',
    code_challenge: 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
    code_challenge_method: 'S256',
    state: 'st',
    resource: ISS,
  };
  const errorOf = (params: object) => {
    const read = readAuthorizationRequest({ ...good, ...params }, client, ISS);
    if (read.kind !== 'error') throw new Error(`expected an error, got ${read.kind}`);
    return Object.fromEntries(new URL(read.redirect).searchParams);
  };

  it('reads a good request, write access unless only read is asked', () => {
    expect(readAuthorizationRequest(good, client, ISS)).toEqual({
      kind: 'ok',
      clientId: 'c1',
      redirectUri: 'http://localhost:5000/cb',
      codeChallenge: good.code_challenge,
      resource: ISS,
      state: 'st',
      access: 'issues:write',
    });
    const read = (scope: string) =>
      readAuthorizationRequest({ ...good, scope }, client, ISS) as { access: string };
    expect(read('issues:read').access).toBe('issues:read');
    expect(read('issues:read issues:write').access).toBe('issues:write');
    expect(read('openid profile').access).toBe('issues:write');
  });

  it('never redirects for an unknown client or an unregistered or missing redirect', () => {
    expect(readAuthorizationRequest(good, undefined, ISS)).toEqual({ kind: 'invalid' });
    expect(
      readAuthorizationRequest(
        { ...good, redirect_uri: 'http://localhost:5000/other' },
        client,
        ISS,
      ),
    ).toEqual({ kind: 'invalid' });
    const { redirect_uri: _, ...missing } = good;
    expect(readAuthorizationRequest(missing, client, ISS)).toEqual({ kind: 'invalid' });
  });

  it('sends each of its own errors to the redirect, with state and iss', () => {
    expect(errorOf({ response_type: 'token' })).toMatchObject({
      error: 'unsupported_response_type',
      state: 'st',
      iss: ISS,
    });
    expect(errorOf({ code_challenge: undefined })).toMatchObject({
      error: 'invalid_request',
      state: 'st',
      iss: ISS,
    });
    expect(errorOf({ code_challenge: 'short' }).error).toBe('invalid_request');
    expect(errorOf({ code_challenge_method: 'plain' }).error).toBe('invalid_request');
    expect(errorOf({ code_challenge_method: undefined }).error).toBe('invalid_request');
    expect(errorOf({ resource: 'http://localhost:3000/mcp' })).toMatchObject({
      error: 'invalid_target',
      state: 'st',
      iss: ISS,
    });
  });

  it('does not echo a state over 1000 characters', () => {
    const answer = errorOf({ state: 'x'.repeat(1001) });
    expect(answer).toMatchObject({ error: 'invalid_request', iss: ISS });
    expect(answer.state).toBeUndefined();
  });

  it('takes a request without resource', () => {
    const { resource: _, ...without } = good;
    expect(readAuthorizationRequest(without, client, ISS)).toMatchObject({
      kind: 'ok',
      resource: null,
    });
  });
});

describe('addressKey', () => {
  it('keys an IPv6 address by its /64, however it is written', () => {
    expect(addressKey('2001:db8:1:2::1')).toBe('2001:db8:1:2::/64');
    expect(addressKey('2001:db8:1:2:ffff:ffff:ffff:ffff')).toBe('2001:db8:1:2::/64');
    expect(addressKey('2001:db8::1')).toBe(addressKey('2001:db8:0:0:1::'));
    expect(addressKey('2001:DB8:0001:0002::9')).toBe('2001:db8:1:2::/64');
    expect(addressKey('2001:db8:1:3::1')).not.toBe(addressKey('2001:db8:1:2::1'));
    expect(addressKey('::1')).toBe('0:0:0:0::/64');
    expect(addressKey('fe80::1%en0')).toBe('fe80:0:0:0::/64');
  });

  it('keeps IPv4, IPv4-mapped and anything that is not an address as they are', () => {
    expect(addressKey('203.0.113.7')).toBe('203.0.113.7');
    expect(addressKey('::ffff:203.0.113.7')).toBe('::ffff:203.0.113.7');
    expect(addressKey('::ffff:198.51.100.1')).not.toBe(addressKey('::ffff:203.0.113.7'));
    expect(addressKey('')).toBe('');
    expect(addressKey('unknown')).toBe('unknown');
  });
});
