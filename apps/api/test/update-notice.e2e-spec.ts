import type { INestApplication } from '@nestjs/common';
import { wilcoVersionSchema } from '@wilco/contracts';
import { sql } from 'kysely';
import request from 'supertest';
import { UpdateCheck } from '../src/organisation/update-check.js';
import { signInAs } from './support/auth.js';
import { rows } from './support/db.js';
import { startApp } from './support/env.js';
import { type Fleet, startFleet } from './support/fleet.js';
import { client, type Person } from './support/http.js';

// The update notice's endpoint (update notice design): GitHub is never asked here, the check's fetch is replaced.
describe('the running version and the newest release', () => {
  let f: Fleet;
  let jan: Person; // organisation Admin
  let off: INestApplication | undefined;
  const asked: string[] = [];
  const releases = [
    { tag_name: 'v0.2.0', draft: false, prerelease: false, published_at: '2026-12-20T09:00:00Z' },
    { tag_name: 'v0.1.0', draft: false, prerelease: false, published_at: '2026-12-09T09:00:00Z' },
    {
      tag_name: 'v0.3.0-rc.1',
      draft: false,
      prerelease: true,
      published_at: '2026-12-21T09:00:00Z',
    },
  ];
  const replaceFetch = (app: INestApplication) => {
    const check = app.get(UpdateCheck);
    check.fetch = async (url) => {
      asked.push(url instanceof Request ? url.url : url.toString());
      return new Response(JSON.stringify(releases));
    };
    check.now = () => new Date('2026-12-21T06:00:00Z');
    return check;
  };

  beforeAll(async () => {
    f = await startFleet({ WILCO_VERSION: '0.1.0', WILCO_UPDATE_CHECK: 'true' });
    jan = await signInAs(f.app, 'jan@example.com', 'Jan S.');
    await rows(
      sql`update role_binding set role = 'Admin' where principal_id = ${jan.userId} and scope_type = 'organisation'`,
    );
  });
  afterAll(async () => {
    await off?.close();
    await f?.app.close();
  });

  it('asks GitHub only when the check runs, never at request time', async () => {
    const check = replaceFetch(f.app);
    const answer = await client(f.app, f.anna).get('/organisation/version').expect(200);
    expect(wilcoVersionSchema.parse(answer.body)).toEqual({
      current: '0.1.0',
      checkedAt: null,
      newest: null,
      pinned: false,
    });
    expect(asked).toEqual([]);
    await check.run();
    expect(asked).toEqual(['https://api.github.com/repos/kl0sin/wilco/releases?per_page=30']);
  });

  it('gives Owners and Admins the newest release and its kind, never cached', async () => {
    for (const who of [f.anna, jan]) {
      const answer = await client(f.app, who).get('/organisation/version').expect(200);
      expect(answer.headers['cache-control']).toBe('no-store');
      expect(wilcoVersionSchema.parse(answer.body)).toEqual({
        current: '0.1.0',
        checkedAt: '2026-12-21T06:00:00.000Z',
        newest: {
          version: '0.2.0',
          url: 'https://github.com/kl0sin/wilco/releases/tag/v0.2.0',
          publishedAt: '2026-12-20T09:00:00Z',
          kind: 'minor',
        },
        pinned: false,
      });
    }
    expect(asked).toHaveLength(1);
  });

  it('refuses a Member with 403 and a caller without a session with 401', async () => {
    const member = await client(f.app, f.piotr).get('/organisation/version').expect(403);
    expect(member.body.code).toBe('forbidden');
    const nobody = await request(f.app.getHttpServer()).get('/api/v1/organisation/version');
    expect([nobody.status, nobody.body.code]).toEqual([401, 'unauthenticated']);
  });

  it('with the check off, never asks and says nothing newer; says a pinned image is pinned', async () => {
    // An image pinned to a full version, as Compose hands WILCO_IMAGE on.
    off = await startApp({
      WILCO_VERSION: '0.1.0',
      WILCO_UPDATE_CHECK: 'false',
      WILCO_IMAGE: 'ghcr.io/kl0sin/wilco:0.1.0',
    });
    const before = asked.length;
    await replaceFetch(off).run();
    expect(asked).toHaveLength(before);
    const answer = await client(off, f.anna).get('/organisation/version').expect(200);
    expect(wilcoVersionSchema.parse(answer.body)).toEqual({
      current: '0.1.0',
      checkedAt: null,
      newest: null,
      pinned: true,
    });
  });
});
