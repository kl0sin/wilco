import { TestBed } from '@angular/core/testing';
import { SessionClient } from './session.client';
import { ANNA } from './testing';

const answer = (status: number, body?: unknown) =>
  vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValue(new Response(body === undefined ? null : JSON.stringify(body), { status }));
const sent = (fetch: ReturnType<typeof answer>) => {
  const [url, init] = fetch.mock.calls.at(-1) ?? [];
  return {
    url,
    method: init?.method ?? 'GET',
    body: init?.body ? JSON.parse(String(init.body)) : undefined,
  };
};

describe('SessionClient', () => {
  const client = () => TestBed.inject(SessionClient);
  afterEach(() => vi.restoreAllMocks());
  it('reads the current person, nobody on a 401, and an error on any other answer', async () => {
    const fetch = answer(200, ANNA);
    expect(await client().me()).toEqual(ANNA);
    expect(sent(fetch)).toEqual({ url: '/api/v1/me', method: 'GET', body: undefined });
    answer(401, { statusCode: 401, code: 'unauthenticated', message: 'Unauthenticated' });
    expect(await client().me()).toBeNull();
    // A customer's session: the API answers the team's routes 403 portal_only.
    answer(403, { statusCode: 403, code: 'portal_only', message: 'Portal only' });
    expect(await client().me()).toBe('customer');
    for (const [status, body] of [
      [403, { statusCode: 403, code: 'forbidden', message: 'No' }],
      [500, undefined],
      [200, { user: 'nonsense' }],
    ] as const) {
      answer(status, body);
      expect(await client().me()).toBe('error');
    }
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('offline'));
    expect(await client().me()).toBe('error');
    // Not read is not the same as none: the sign-in page offers to try again.
    expect(await client().methods()).toBeNull();
  });
  it.each([
    [200, { userId: ANNA.user.id }, 'ok'],
    [403, { code: 'not_invited' }, 'not_invited'],
    [403, { code: 'domain_not_allowed' }, 'not_invited'],
    [403, { code: 'user_disabled' }, 'user_disabled'],
    [429, undefined, 'failed'],
  ] as const)(
    'reports a development sign-in answered %i %j as %s',
    async (status, body, result) => {
      const fetch = answer(status, body);
      expect(await client().devSignIn('anna@example.com', 'Anna K.')).toBe(result);
      expect(sent(fetch)).toEqual({
        url: '/api/auth/dev/sign-in',
        method: 'POST',
        body: { email: 'anna@example.com', name: 'Anna K.' },
      });
    },
  );
  it('asks for a link with the page to open, or the start when the server refuses that page', async () => {
    const fetch = answer(200, { status: true });
    expect(await client().emailLink('anna@example.com', '/projects/DSP')).toBe(true);
    expect(sent(fetch)).toEqual({
      url: '/api/auth/sign-in/magic-link',
      method: 'POST',
      body: { email: 'anna@example.com', callbackURL: '/projects/DSP' },
    });
    fetch.mockClear();
    fetch.mockResolvedValueOnce(new Response('{}', { status: 403 }));
    expect(await client().emailLink('anna@example.com', '/projects/DSP?q=a,b')).toBe(true);
    expect([fetch.mock.calls.length, sent(fetch).body]).toEqual([
      2,
      { email: 'anna@example.com', callbackURL: '/' },
    ]);
  });
  it('gets the address to continue at Google, or none', async () => {
    const fetch = answer(200, {
      url: 'https://accounts.example.com/start?state=abc',
      redirect: true,
    });
    expect(await client().googleUrl()).toBe('https://accounts.example.com/start?state=abc');
    expect(sent(fetch)).toEqual({
      url: '/api/auth/sign-in/social',
      method: 'POST',
      body: { provider: 'google', callbackURL: '/', errorCallbackURL: '/sign-in' },
    });
    const back = answer(200, { url: 'https://accounts.example.com/start?state=abc' });
    await client().googleUrl('/issues/FLT-2');
    expect(sent(back).body).toEqual({
      provider: 'google',
      callbackURL: '/issues/FLT-2',
      errorCallbackURL: '/sign-in',
    });
    answer(429);
    expect(await client().googleUrl()).toBeNull();
  });
  it('signs out, and says whether the server confirmed it', async () => {
    const fetch = answer(200, { success: true });
    expect(await client().signOut()).toBe(true);
    expect(sent(fetch)).toEqual({ url: '/api/auth/sign-out', method: 'POST', body: {} });
    answer(500);
    expect(await client().signOut()).toBe(false);
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('offline'));
    expect(await client().signOut()).toBe(false);
  });
});
