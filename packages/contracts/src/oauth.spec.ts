import { describe, expect, it } from 'vitest';
import * as z from 'zod/mini';
import { authorizeDecisionSchema, redirectUriAllowed, registerClientSchema } from './oauth.js';

describe('redirectUriAllowed', () => {
  it('takes https anywhere and http on a loopback host only', () => {
    expect(redirectUriAllowed('https://assistant.example.com/callback')).toBe(true);
    expect(redirectUriAllowed('http://localhost:53172/callback')).toBe(true);
    expect(redirectUriAllowed('http://127.0.0.1/cb?x=1')).toBe(true);
    expect(redirectUriAllowed('http://[::1]:8000/cb')).toBe(true);
    expect(redirectUriAllowed('http://wilco.lan/cb')).toBe(false);
    expect(redirectUriAllowed('http://127.0.0.2/cb')).toBe(false);
  });

  it('refuses custom schemes, fragments, user info, over 2000 characters and non-URLs', () => {
    expect(redirectUriAllowed('cursor://anysphere.cursor-retrieval/oauth/callback')).toBe(false);
    expect(redirectUriAllowed('https://a.example.com/cb#x')).toBe(false);
    expect(redirectUriAllowed('https://a.example.com/cb#')).toBe(false);
    expect(redirectUriAllowed('https://anna@a.example.com/cb')).toBe(false);
    expect(redirectUriAllowed('https://:pw@a.example.com/cb')).toBe(false);
    expect(redirectUriAllowed(`https://a.example.com/${'x'.repeat(1980)}`)).toBe(false);
    expect(redirectUriAllowed('not a url')).toBe(false);
    // A browser reads a backslash as a slash: these return to evil.example and 127.0.0.1.
    expect(redirectUriAllowed('https://evil.example\\@a.example/cb')).toBe(false);
    expect(redirectUriAllowed('http://127.0.0.1\\@evil.example/cb')).toBe(false);
    expect(redirectUriAllowed('https://a.example/cb\\x')).toBe(false);
  });
});

describe('registerClientSchema', () => {
  it('takes one to five redirects and ignores fields wilco does not read', () => {
    const one = { redirect_uris: ['http://localhost/cb'], application_type: 'native' };
    expect(z.parse(registerClientSchema, one)).toEqual({ redirect_uris: ['http://localhost/cb'] });
    const many = (n: number) => ({
      redirect_uris: Array.from({ length: n }, (_, i) => `http://localhost/cb${i}`),
    });
    expect(z.safeParse(registerClientSchema, many(5)).success).toBe(true);
    expect(z.safeParse(registerClientSchema, many(6)).success).toBe(false);
    expect(z.safeParse(registerClientSchema, many(0)).success).toBe(false);
    expect(z.safeParse(registerClientSchema, {}).success).toBe(false);
  });
});

describe('authorizeDecisionSchema', () => {
  it('needs the token fields for Allow only', () => {
    const params = { client_id: 'c', state: 's', extra: 'ignored' };
    expect(z.parse(authorizeDecisionSchema, { params, decision: 'deny' })).toEqual({
      params: { client_id: 'c', state: 's' },
      decision: 'deny',
    });
    expect(z.safeParse(authorizeDecisionSchema, { params, decision: 'allow' }).success).toBe(false);
    const token = { name: 'Claude Code', scope: 'issues:write', expiresInDays: 90 };
    expect(z.safeParse(authorizeDecisionSchema, { params, decision: 'allow', token }).success).toBe(
      true,
    );
  });
});
