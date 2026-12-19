import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { APIError } from 'better-auth/api';
import type { Kysely } from 'kysely';
import type { Auth } from '../auth/auth.js';
import type { Config } from '../config/config.js';
import type { DB } from '../db/db.types.js';
import type { MembershipService } from '../people/membership.service.js';
import { AuthGuard, originAllowed } from './auth.guard.js';
import { Portal, type PortalReads, portalCaller, previewOf } from './portal.js';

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
      {} as Kysely<DB>,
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
      {} as Kysely<DB>,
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
        {} as Kysely<DB>,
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

// The separation (Customer Service design, "The separation, in the API"): a customer session passes only a route marked Portal(), and a portal route admits a customer, or a team member's read-only preview of a company, with the allowlist of projects every portal read is scoped by.
describe('AuthGuard and the portal', () => {
  const NORTHWIND = '0190b5a0-0000-7000-8000-00000000c0a1';
  const OAKLINE = '0190b5a0-0000-7000-8000-00000000c0a2';
  const LENA = '0190b5a0-0000-7000-8000-00000000c1e1';
  const DSP = '0190b5a0-0000-7000-8000-00000000d5f1';
  const DPF = '0190b5a0-0000-7000-8000-00000000d9f1';
  const reads: PortalReads = {
    standing: (userId) => Promise.resolve(userId === LENA ? { companyId: NORTHWIND } : 'removed'),
    projectsOf: (companyId) =>
      Promise.resolve(
        companyId === NORTHWIND
          ? [DSP, DPF]
          : companyId === OAKLINE
            ? [DSP]
            : companyId === '0190b5a0-0000-7000-8000-00000000c0a3'
              ? [DPF]
              : null,
      ),
    // Jan S. reads DSP only.
    readable: (access, ids) =>
      Promise.resolve(access.caller.userId === 'jan' ? ids.filter((id) => id === DSP) : ids),
    isPersonOf: (personId, companyId) =>
      Promise.resolve(personId === LENA && companyId === NORTHWIND),
  };
  class Routes {
    @Portal()
    portal(): void {}
    team(): void {}
  }
  function guarded(
    user: { id: string; kind: 'customer' | 'internal' },
    route: 'portal' | 'team',
    headers: Record<string, string> = {},
    method = 'GET',
  ) {
    const session = {
      session: {
        id: 's1',
        token: 't',
        createdAt: new Date(),
        expiresAt: new Date(Date.now() + 7 * 86_400_000),
      },
      user: {
        ...user,
        name: 'Someone',
        email: 'x@example.com',
        disabledAt: null,
        lastSeenAt: new Date().toISOString(),
      },
    };
    const bindingsRead: string[] = [];
    const membership = {
      bindingsOf: (id: string) => {
        bindingsRead.push(id);
        return Promise.resolve([{ scopeType: 'organisation', scopeId: 'o1', role: 'Member' }]);
      },
      seen: () => Promise.resolve(),
    } as unknown as MembershipService;
    const auth = {
      api: { getSession: () => Promise.resolve({ response: session, headers: new Headers() }) },
      options: { session: { expiresIn: 7 * 24 * 60 * 60, updateAge: 24 * 60 * 60 } },
    } as unknown as Auth;
    const guard = new AuthGuard(
      new Reflector(),
      auth,
      { baseUrl: 'http://localhost:3000' } as Config,
      membership,
      {} as Kysely<DB>,
    );
    Object.assign(guard, { reads });
    const request = { method, url: '/api/v1/portal/me', headers };
    const context = {
      getHandler: () => Routes.prototype[route],
      getClass: () => Routes,
      switchToHttp: () => ({
        getRequest: () => request,
        getResponse: () => ({ appendHeader: () => undefined }),
      }),
    } as unknown as ExecutionContext;
    return { run: () => guard.canActivate(context), request, bindingsRead };
  }

  it('admits a customer with their company and its projects, through the portal', async () => {
    const { run, request } = guarded({ id: LENA, kind: 'customer' }, 'portal');
    expect(await run()).toBe(true);
    expect(portalCaller(request as never)).toMatchObject({
      personId: LENA,
      companyId: NORTHWIND,
      projectIds: [DSP, DPF],
      preview: false,
      cut: false,
      caller: { userId: LENA, via: 'portal' },
    });
  });
  it('keeps a customer who sends a preview header a customer of their own company', async () => {
    const { run, request } = guarded({ id: LENA, kind: 'customer' }, 'portal', {
      'x-wilco-preview': OAKLINE,
    });
    expect(await run()).toBe(true);
    expect(portalCaller(request as never)).toMatchObject({ companyId: NORTHWIND, preview: false });
  });
  it('refuses a customer on a team route before reading any binding', async () => {
    const { run, bindingsRead } = guarded({ id: LENA, kind: 'customer' }, 'team');
    await expect(run()).rejects.toMatchObject({ status: 403, response: { code: 'portal_only' } });
    expect(bindingsRead).toEqual([]);
  });
  it('refuses a customer who left their company', async () => {
    const { run } = guarded({ id: 'gone', kind: 'customer' }, 'portal');
    await expect(run()).rejects.toMatchObject({ status: 401 });
  });
  it('refuses a team member on a portal route without a preview', async () => {
    const { run } = guarded({ id: 'anna', kind: 'internal' }, 'portal');
    await expect(run()).rejects.toMatchObject({
      status: 403,
      response: { code: 'portal_only_customers' },
    });
  });
  it('lets a team member preview a company, narrowed to the projects they read', async () => {
    const anna = guarded({ id: 'anna', kind: 'internal' }, 'portal', {
      'x-wilco-preview': `${NORTHWIND}:${LENA}`,
    });
    expect(await anna.run()).toBe(true);
    expect(portalCaller(anna.request as never)).toMatchObject({
      personId: LENA,
      companyId: NORTHWIND,
      projectIds: [DSP, DPF],
      preview: true,
      cut: false,
      caller: { userId: 'anna', via: 'web' },
    });
    const jan = guarded({ id: 'jan', kind: 'internal' }, 'portal', {
      'x-wilco-preview': NORTHWIND,
    });
    expect(await jan.run()).toBe(true);
    expect(portalCaller(jan.request as never)).toMatchObject({
      personId: null,
      projectIds: [DSP],
      preview: true,
      cut: true,
    });
  });
  it('refuses every write in a preview before the route runs, and lets a customer write', async () => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      const { run } = guarded(
        { id: 'anna', kind: 'internal' },
        'portal',
        { 'x-wilco-preview': NORTHWIND, origin: 'http://localhost:3000' },
        method,
      );
      await expect(run(), method).rejects.toMatchObject({
        status: 405,
        response: { code: 'preview_only' },
      });
    }
    const lena = guarded(
      { id: LENA, kind: 'customer' },
      'portal',
      { 'x-wilco-preview': NORTHWIND, origin: 'http://localhost:3000' },
      'POST',
    );
    expect(await lena.run()).toBe(true);
  });
  it('refuses a preview by someone who reads none of the company’s projects', async () => {
    const jan = guarded({ id: 'jan', kind: 'internal' }, 'portal', {
      'x-wilco-preview': '0190b5a0-0000-7000-8000-00000000c0a3',
    });
    await expect(jan.run()).rejects.toMatchObject({ status: 404 });
  });
  it('names no person of another company in a preview, and refuses an unknown company', async () => {
    const other = guarded({ id: 'anna', kind: 'internal' }, 'portal', {
      'x-wilco-preview': `${OAKLINE}:${LENA}`,
    });
    expect(await other.run()).toBe(true);
    expect(portalCaller(other.request as never)).toMatchObject({
      companyId: OAKLINE,
      personId: null,
    });
    const unknown = guarded({ id: 'anna', kind: 'internal' }, 'portal', {
      'x-wilco-preview': '0190b5a0-0000-7000-8000-00000000ffff',
    });
    await expect(unknown.run()).rejects.toMatchObject({ status: 404 });
  });
});

describe('previewOf', () => {
  const C = '0190b5a0-0000-7000-8000-00000000c0a1';
  const P = '0190b5a0-0000-7000-8000-00000000c1e1';
  it.each([
    ['GET', C, '/x', { companyId: C, personId: null }],
    ['POST', `${C}:${P}`, '/x', { companyId: C, personId: P }],
    ['GET', undefined, `/x?preview=${C}`, { companyId: C, personId: null }],
    ['POST', undefined, `/x?preview=${C}`, null],
    ['GET', 'not-a-uuid', '/x', null],
    ['GET', `${C}:${P}:x`, '/x', null],
    ['GET', undefined, '/x', null],
  ] as const)('%s with %s and %s', (method, header, url, expected) => {
    expect(previewOf(method, header, url)).toEqual(expected);
  });
});
