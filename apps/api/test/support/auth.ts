import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { CONFIG, type Config } from '../../src/config/config.js';

// The `name=value` pairs of every Set-Cookie, ready to send back as a Cookie header.
export function cookieOf(response: request.Response): string {
  return ([] as string[])
    .concat(response.headers['set-cookie'] ?? [])
    .map((cookie) => cookie.split(';')[0])
    .join('; ');
}

// Signs in through the development route, which sets the same session cookie as Google.
export async function signInAs(
  app: INestApplication,
  email: string,
  name: string,
): Promise<{ cookie: string; userId: string }> {
  const response = await request(app.getHttpServer())
    .post('/api/auth/dev/sign-in')
    .send({ email, name });
  // Says who answered when it is not 200: the status, the body and the request id.
  expect(
    response.status,
    `development sign-in answered ${response.status}, request ${String(response.headers['x-request-id'])}: ${response.text}`,
  ).toBe(200);
  return { cookie: cookieOf(response), userId: response.body.userId };
}

const base64url = (value: object): string =>
  Buffer.from(JSON.stringify(value)).toString('base64url');

// Runs the whole Google code flow against a stubbed token endpoint and returns the callback's response. Better Auth decodes the id token of the code flow without checking its signature, so an unsigned one does.
export async function googleSignIn(
  app: INestApplication,
  claims: { sub: string; email: string; name?: string; hd?: string; email_verified?: boolean },
  headers: Record<string, string> = {},
  callbackURL = '/',
): Promise<request.Response> {
  const config = app.get<Config>(CONFIG);
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    if (!url.startsWith('https://oauth2.googleapis.com/token')) return realFetch(input, init);
    const now = Math.floor(Date.now() / 1000);
    const idToken = [
      base64url({ alg: 'RS256', kid: 'test' }),
      base64url({
        iss: 'https://accounts.google.com',
        aud: config.google?.clientId,
        email_verified: true,
        iat: now,
        exp: now + 3600,
        ...claims,
      }),
      'sig',
    ].join('.');
    return Response.json({
      access_token: 'plain-access-token',
      refresh_token: 'plain-refresh-token',
      id_token: idToken,
      expires_in: 3600,
      token_type: 'Bearer',
      scope: 'openid email profile',
    });
  }) as typeof fetch;
  try {
    const server = app.getHttpServer();
    const start = await request(server)
      .post('/api/auth/sign-in/social')
      .set({ Origin: config.baseUrl, ...headers })
      .send({ provider: 'google', callbackURL, errorCallbackURL: '/sign-in' })
      .expect(200);
    const state = new URL(start.body.url).searchParams.get('state') ?? '';
    return await request(server)
      .get(`/api/auth/callback/google?code=abc&state=${encodeURIComponent(state)}`)
      .set({ Origin: config.baseUrl, Cookie: cookieOf(start), ...headers });
  } finally {
    globalThis.fetch = realFetch;
  }
}
