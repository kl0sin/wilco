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

  describe('renewal', () => {
    const DAY = 24 * 60 * 60 * 1000;
    const DEAD = 'better-auth.session_token=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax';
    const RENEWED = 'better-auth.session_token=t.s; Max-Age=604800; Path=/; HttpOnly; SameSite=Lax';
    /** A guard over a session last renewed `age` ago; `renewed` is what the renewing read answers. */
    function guardOver(age: number, renewed: { session: unknown; cookie: string } | null) {
      const now = Date.now();
      const session = {
        session: {
          id: 's1',
          token: 't',
          createdAt: new Date(now - age),
          expiresAt: new Date(now - age + 7 * DAY),
        },
        user: {
          id: 'u1',
          name: 'Anna K.',
          email: 'anna@example.com',
          disabledAt: null,
          lastSeenAt: new Date(now).toISOString(),
        },
      };
      const reads: boolean[] = [];
      const getSession = ({ query }: { query: { disableRefresh: boolean } }) => {
        reads.push(!query.disableRefresh);
        const answer = query.disableRefresh ? { session, cookie: null } : renewed;
        const headers = new Headers();
        if (answer?.cookie) headers.append('set-cookie', answer.cookie);
        else if (!answer) headers.append('set-cookie', DEAD);
        return Promise.resolve({ response: answer?.session ?? null, headers });
      };
      const auth = {
        api: { getSession },
        options: { session: { expiresIn: 7 * 24 * 60 * 60, updateAge: 24 * 60 * 60 } },
      } as unknown as Auth;
      const membership = {
        bindingsOf: () =>
          Promise.resolve([{ scopeType: 'organisation', scopeId: 'o1', role: 'Owner' }]),
        seen: () => Promise.resolve(),
      } as unknown as MembershipService;
      const guard = new AuthGuard(
        new Reflector(),
        auth,
        { baseUrl: 'http://localhost:3000' } as Config,
        membership,
      );
      const set: string[] = [];
      const context = {
        getHandler: () => () => undefined,
        getClass: () => class {},
        switchToHttp: () => ({
          getRequest: () => ({ method: 'GET', headers: {} }),
          getResponse: () => ({ appendHeader: (_: string, value: string) => set.push(value) }),
        }),
      } as unknown as ExecutionContext;
      return { run: () => guard.canActivate(context), reads, set, session };
    }

    it('reads a session renewed within the day once, and sends no cookie', async () => {
      const { run, reads, set } = guardOver(60 * 60 * 1000, null);
      expect(await run()).toBe(true);
      expect([reads, set]).toEqual([[false], []]);
    });

    it('renews a day-old session once it is let in, and sends its cookie', async () => {
      const fresh = guardOver(0, null).session;
      const { run, reads, set } = guardOver(DAY + 1000, { session: fresh, cookie: RENEWED });
      expect(await run()).toBe(true);
      expect([reads, set]).toEqual([[false, true], [RENEWED]]);
    });

    it('refuses, clearing the cookie, a session that went between the read and its renewal', async () => {
      const { run, set } = guardOver(DAY + 1000, null);
      await expect(run()).rejects.toMatchObject({
        status: 401,
        response: { code: 'unauthenticated' },
      });
      expect(set).toEqual([DEAD]);
    });
  });
});
