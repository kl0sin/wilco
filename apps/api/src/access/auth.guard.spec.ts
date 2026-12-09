import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { APIError } from 'better-auth/api';
import type { Auth } from '../auth/auth.js';
import type { Config } from '../config/config.js';
import type { MembershipService } from '../people/membership.service.js';
import { AuthGuard, originAllowed } from './auth.guard.js';

describe('originAllowed', () => {
  it.each([
    ['GET', undefined, true],
    ['HEAD', undefined, true],
    ['OPTIONS', 'https://example.net', true],
    ['POST', 'http://localhost:3000', true],
    ['PATCH', 'http://localhost:3000', true],
    ['POST', undefined, false],
    ['POST', 'null', false],
    ['POST', 'https://example.net', false],
    ['POST', 'http://localhost:4200', false],
    ['POST', 'https://localhost:3000', false],
    ['PUT', 'http://localhost:3000.example.net', false],
    ['DELETE', 'http://localhost:3000/', false],
  ])('%s from %s → %s', (method, origin, expected) => {
    expect(originAllowed(method, origin, 'http://localhost:3000')).toBe(expected);
  });
});

describe('AuthGuard', () => {
  it('fails closed when the session cannot be read', async () => {
    const failure = new Error('session store unavailable');
    const guard = new AuthGuard(
      new Reflector(),
      { api: { getSession: () => Promise.reject(failure) } } as unknown as Auth,
      { baseUrl: 'http://localhost:3000' } as Config,
      {} as MembershipService,
    );
    const context = {
      getHandler: () => () => undefined,
      getClass: () => class {},
      switchToHttp: () => ({ getRequest: () => ({ method: 'GET', headers: {} }) }),
    } as unknown as ExecutionContext;
    await expect(guard.canActivate(context)).rejects.toBe(failure);
  });
  it('answers 401 when the session went while Better Auth renewed it', async () => {
    const gone = new APIError('UNAUTHORIZED', { message: 'Failed to get session' });
    const guard = new AuthGuard(
      new Reflector(),
      { api: { getSession: () => Promise.reject(gone) } } as unknown as Auth,
      { baseUrl: 'http://localhost:3000' } as Config,
      {} as MembershipService,
    );
    const context = {
      getHandler: () => () => undefined,
      getClass: () => class {},
      switchToHttp: () => ({ getRequest: () => ({ method: 'GET', headers: {} }) }),
    } as unknown as ExecutionContext;
    await expect(guard.canActivate(context)).rejects.toMatchObject({
      status: 401,
      response: { code: 'unauthenticated' },
    });
  });
});
