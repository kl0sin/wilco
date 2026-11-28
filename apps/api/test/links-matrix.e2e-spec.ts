import type { HttpException, INestApplication } from '@nestjs/common';
import { sql } from 'kysely';
import { type CallerBinding, defineAbilityFor } from '../src/access/ability.js';
import type { Access } from '../src/access/access.js';
import type { Caller } from '../src/access/caller.js';
import { LinkService } from '../src/issues/link.service.js';
import {
  accessOf,
  type Bound,
  type Credential,
  MATRIX,
  type OrgRole,
  type Row,
  rowName,
  type Visibility,
} from './support/access-matrix.js';
import { signInAs } from './support/auth.js';
import { freshDatabase, one, rows } from './support/db.js';
import { startApp } from './support/env.js';
import { uuidv7 } from './support/fleet.js';
import { client, type Person } from './support/http.js';
import { seedIssue, seedLink } from './support/links.js';

// Who may read, link and remove links, on both ends: every row of the ability matrix against five places for the other end, at the service level, where a token's Access is valid (links plan, task 1.7, decisions 7 to 9). The expected answers come from the matrix's hand-written `allowed`, never from CASL or SQL.
type Place = 'same' | 'member' | 'viewer' | 'private' | 'archived';
const PLACES: readonly Place[] = ['same', 'member', 'viewer', 'private', 'archived'];
// The viewer place is private (plan decision 8 makes it an organisation project): there an organisation Member's own Member role outranks a Viewer binding, so the place would hold a Viewer only for nobody who reads it, and the other end's 403 would go untested.
// The other end's project for each place but `same`, and the binding every matrix person holds there.
const PLACE_PROJECT = { member: 'MEM', viewer: 'VWR', private: 'PRV', archived: 'ARC' } as const;
const PLACE_BINDING = { MEM: 'Member', VWR: 'Viewer', ARC: 'Member' } as const;

// The matrix row that says what the row's caller may do at the other end (decision 8): the same organisation role, the place's visibility and binding, and the credential as the token's limit reads that place.
function placeRow(r: Row, place: Place): Row {
  const [visibility, bound]: [Visibility, Bound] =
    place === 'same'
      ? [r.visibility, r.bound]
      : place === 'viewer'
        ? ['private', 'Viewer']
        : place === 'private'
          ? ['private', 'none']
          : ['organisation', 'Member'];
  let credential: Credential = r.credential;
  if (credential !== 'session') {
    const [scope, limit] = credential.split(' ') as ['issues:read' | 'issues:write', string];
    // A token limited to this end's project (`this`) sees the other end only in that project; one limited to the member place (`other`) sees only it.
    if (limit === 'this') credential = place === 'same' ? `${scope} this` : `${scope} other`;
    if (limit === 'other') credential = place === 'member' ? `${scope} this` : `${scope} other`;
  }
  const found = MATRIX.find(
    (m) =>
      m.org === r.org &&
      m.visibility === visibility &&
      m.bound === bound &&
      m.credential === credential,
  );
  if (!found) throw new Error(`No matrix row for ${rowName(r)} at ${place}.`);
  return found;
}

type Outcome =
  'ok' | '404 issue_not_found' | '404 link_not_found' | '403 forbidden' | '409 project_archived';
type Got = {
  link: Outcome;
  linkBack: Outcome;
  list: Outcome;
  listBack: Outcome;
  listed: boolean;
  listedBack: boolean;
  remove: Outcome;
  removeBack: Outcome;
};

// The order of checks over the two answers: read here, read there, update on both, the archive (decision 9).
function expected(here: Row, there: Row, place: Place): Got {
  const write = (near: Row, far: Row, farMissing: Outcome): Outcome =>
    !near.allowed['issue read']
      ? '404 issue_not_found'
      : !far.allowed['issue read']
        ? farMissing
        : !(near.allowed['issue update'] && far.allowed['issue update'])
          ? '403 forbidden'
          : place === 'archived'
            ? '409 project_archived'
            : 'ok';
  const list = (near: Row): Outcome => (near.allowed['issue read'] ? 'ok' : '404 issue_not_found');
  return {
    link: write(here, there, '404 issue_not_found'),
    linkBack: write(there, here, '404 issue_not_found'),
    list: list(here),
    listBack: list(there),
    listed: here.allowed['issue read'] && there.allowed['issue read'],
    listedBack: here.allowed['issue read'] && there.allowed['issue read'],
    remove: write(here, there, '404 link_not_found'),
    removeBack: write(there, here, '404 link_not_found'),
  };
}

describe('the link permissions matrix, on both ends', () => {
  let app: INestApplication;
  let anna: Person;
  let org: string;
  const projects: Record<string, string> = {};
  const people = new Map<string, string>();
  const personOf = (o: OrgRole, b: Bound) => people.get(`${o}/${b}`)!;
  let calls = 0;
  let started = 0;

  // The row's Access, made live as the comments matrix makes it, with the places' bindings appended.
  async function accessFor(r: Row, here: string): Promise<Access> {
    const shaped = accessOf(r, projects[here], projects.MEM);
    const bindings: CallerBinding[] = [
      ...shaped.bindings.map((b) => (b.scopeType === 'organisation' ? { ...b, scopeId: org } : b)),
      ...Object.entries(PLACE_BINDING).map(([key, role]) => ({
        scopeType: 'project' as const,
        scopeId: projects[key]!,
        role,
      })),
    ];
    const person = personOf(r.org, r.bound);
    let credential = shaped.caller.credential;
    if (credential.kind === 'token') {
      // The table refuses an empty limit; the Access keeps its own (none), which is what the service reads.
      const limit = credential.projectIds?.length === 0 ? [projects.PRV!] : credential.projectIds;
      const token = await one(sql<{ id: string }>`
        insert into api_token (org_id, user_id, name, secret_hash, prefix, scope, project_ids, expires_at)
        values (${org}::uuid, ${person}::uuid, 'Link helper', sha256(uuidv7()::text::bytea), 'wilco_0a1b2c3d', ${credential.scope}, ${limit === null ? null : [...limit]}::uuid[], now() + interval '30 days')
        returning id`);
      credential = { ...credential, id: token.id };
    }
    const caller: Caller = {
      ...shaped.caller,
      userId: person,
      requestId: await uuidv7(),
      credential,
    };
    return { caller, bindings, ability: defineAbilityFor(caller, bindings) };
  }
  // The same caller on a request of its own.
  const fresh = async (access: Access): Promise<Access> => ({
    ...access,
    caller: { ...access.caller, requestId: await uuidv7() },
  });

  const outcome = async (work: () => Promise<unknown>): Promise<Outcome> => {
    calls++;
    try {
      await work();
      return 'ok';
    } catch (error) {
      const status = (error as HttpException).getStatus?.();
      const body = (error as HttpException).getResponse?.() as { code?: string } | undefined;
      if (status === 404 || status === 403 || status === 409)
        return `${status} ${body?.code}` as Outcome;
      throw error;
    }
  };

  const written = (access: Access) =>
    Promise.all([
      rows(sql<{ kind: string; issue_id: string; link_id: string }>`
        select kind, issue_id, link_id from issue_event where request_id = ${access.caller.requestId}::uuid order by issue_id`),
      rows(sql<{
        action: string;
        target_type: string;
        target_id: string;
        details: Record<string, unknown>;
        outcome: string;
      }>`
        select action, target_type, target_id, details, outcome from audit_log where request_id = ${access.caller.requestId}::uuid`),
    ]);

  // A write's trace: two events on the two issues when it went through, one audit entry when the role refused it, nothing else.
  async function trace(
    access: Access,
    got: Outcome,
    kind: 'link_added' | 'link_removed',
    request: { id: string; key: string },
    other: { id: string },
    details: Record<string, unknown>,
  ) {
    const [events, audit] = await written(access);
    expect(events.map((e) => `${e.kind} ${e.issue_id}`).sort()).toEqual(
      got === 'ok' ? [`${kind} ${request.id}`, `${kind} ${other.id}`].sort() : [],
    );
    if (got === 'ok') expect(events[0]?.link_id).toBe(events[1]?.link_id);
    expect(audit).toEqual(
      got === '403 forbidden'
        ? [
            {
              action: kind === 'link_added' ? 'issue_linked' : 'issue_unlinked',
              target_type: 'issue',
              target_id: request.id,
              details,
              outcome: 'denied',
            },
          ]
        : [],
    );
  }

  beforeAll(async () => {
    await freshDatabase();
    app = await startApp();
    anna = await signInAs(app, 'anna@example.com', 'Anna K.');
    org = (await one(sql<{ id: string }>`select id from organisation`)).id;
    // ORG, RDO and SEC hold this end (one per visibility); MEM, VWR, PRV and ARC are the other end's places.
    for (const [key, name, visibility] of [
      ['ORG', 'Dispatch', 'organisation'],
      ['SEC', 'Depot floor', 'private'],
      ['RDO', 'Ideas', 'organisation_read'],
      ['MEM', 'Operations', 'organisation'],
      ['VWR', 'Workshop', 'private'],
      ['PRV', 'Harbour', 'private'],
      ['ARC', 'Dispatch archive', 'organisation'],
    ] as const) {
      const project = await client(app, anna)
        .post('/projects', { key, name, template: 'simple', visibility })
        .expect(201);
      projects[key] = project.body.id as string;
    }
    for (const o of ['Owner', 'Admin', 'Member', 'none'] as const)
      for (const b of ['none', 'Viewer', 'Member', 'Admin'] as const) {
        const { id } = await one(sql<{ id: string }>`
          insert into "user" (name, email) values (${`${o} ${b}`}, ${`${o}.${b}@example.com`.toLowerCase()}) returning id`);
        people.set(`${o}/${b}`, id);
        if (o !== 'none')
          await rows(sql`insert into role_binding (org_id, principal_type, principal_id, scope_type, scope_id, role)
            values (${org}::uuid, 'user', ${id}::uuid, 'organisation', ${org}::uuid, ${o})`);
        if (b !== 'none')
          for (const key of ['ORG', 'SEC', 'RDO'])
            await rows(sql`insert into role_binding (org_id, principal_type, principal_id, scope_type, scope_id, role)
              values (${org}::uuid, 'user', ${id}::uuid, 'project', ${projects[key]}::uuid, ${b})`);
        for (const [key, role] of Object.entries(PLACE_BINDING))
          await rows(sql`insert into role_binding (org_id, principal_type, principal_id, scope_type, scope_id, role)
            values (${org}::uuid, 'user', ${id}::uuid, 'project', ${projects[key]}::uuid, ${role})`);
      }
    const version = (await client(app, anna).get('/projects/ARC/settings').expect(200)).body.project
      .configVersion as number;
    await client(app, anna).post('/projects/ARC/archive', { version }).expect(200);
    // A matrix wrong across the board cannot pass on its refusals: an organisation Member's session links two issues of ORG.
    const member = MATRIX.find(
      (r) =>
        r.org === 'Member' &&
        r.visibility === 'organisation' &&
        r.bound === 'none' &&
        r.credential === 'session',
    )!;
    const [a, b] = [
      await seedIssue('ORG', 'Sanity one', anna.userId),
      await seedIssue('ORG', 'Sanity two', anna.userId),
    ];
    const sane = await app
      .get(LinkService)
      .add(await accessFor(member, 'ORG'), a.key, { as: 'relates', other: b.key });
    expect(sane.created).toBe(true);
    started = performance.now();
  }, 120_000);
  afterAll(async () => {
    const seconds = ((performance.now() - started) / 1000).toFixed(1);
    if (process.env.LINKS_COST === '1')
      process.stdout.write(`\nlinks matrix: ${calls} service calls in ${seconds} s\n`);
    await app?.close();
  });

  describe('placeRow, the other end’s row', () => {
    const find = (org: OrgRole, visibility: Visibility, bound: Bound, credential: Credential) =>
      MATRIX.find(
        (m) =>
          m.org === org &&
          m.visibility === visibility &&
          m.bound === bound &&
          m.credential === credential,
      )!;
    it.each([
      [find('Member', 'private', 'Admin', 'session'), 'same', ['private', 'Admin', 'session']],
      [find('Member', 'private', 'Admin', 'session'), 'viewer', ['private', 'Viewer', 'session']],
      [
        find('Member', 'organisation', 'none', 'issues:write this'),
        'same',
        ['organisation', 'none', 'issues:write this'],
      ],
      [
        find('Member', 'organisation', 'none', 'issues:write this'),
        'member',
        ['organisation', 'Member', 'issues:write other'],
      ],
      [
        find('Owner', 'organisation', 'none', 'issues:read other'),
        'member',
        ['organisation', 'Member', 'issues:read this'],
      ],
      [
        find('Owner', 'organisation', 'none', 'issues:read other'),
        'same',
        ['organisation', 'none', 'issues:read other'],
      ],
      [
        find('Admin', 'private', 'Viewer', 'issues:write other'),
        'private',
        ['private', 'none', 'issues:write other'],
      ],
      [
        find('none', 'organisation', 'Admin', 'issues:write unlimited'),
        'archived',
        ['organisation', 'Member', 'issues:write unlimited'],
      ],
      [
        find('Member', 'organisation', 'Viewer', 'issues:read empty'),
        'member',
        ['organisation', 'Member', 'issues:read empty'],
      ],
    ] as const)('%#: %s at %s', (r, place, [visibility, bound, credential]) => {
      expect(placeRow(r, place)).toMatchObject({ org: r.org, visibility, bound, credential });
    });
  });

  const cases = MATRIX.flatMap((r) =>
    PLACES.map((place) => [`${rowName(r)}, other end ${place}`, r, place] as const),
  );

  it.each(cases)('%s', { timeout: 30_000 }, async (_name, r, place) => {
    const here = ({ organisation: 'ORG', organisation_read: 'RDO', private: 'SEC' } as const)[
      r.visibility
    ];
    const there = place === 'same' ? here : PLACE_PROJECT[place];
    const want = expected(r, placeRow(r, place), place);
    const service = app.get(LinkService);
    const access = await accessFor(r, here);
    const pair = async () =>
      [
        await seedIssue(here, 'Route sheet prints twice', anna.userId),
        await seedIssue(there, 'Depot printer drops the second page', anna.userId),
      ] as const;

    // Link from this end, then from the other, each on fresh issues.
    const [a1, b1] = await pair();
    const linking = await fresh(access);
    const link = await outcome(() => service.add(linking, a1.key, { as: 'blocks', other: b1.key }));
    await trace(linking, link, 'link_added', a1, b1, { key: a1.key, otherId: b1.id, as: 'blocks' });
    const [a2, b2] = await pair();
    const back = await fresh(access);
    const linkBack = await outcome(() =>
      service.add(back, b2.key, { as: 'blocked_by', other: a2.key }),
    );
    await trace(back, linkBack, 'link_added', b2, a2, {
      key: b2.key,
      otherId: a2.id,
      as: 'blocked_by',
    });

    // List and remove a seeded link, from this end and from the other.
    const [a3, b3] = await pair();
    const seeded = await seedLink(a3.id, b3.id, 'relates', anna.userId);
    let listed = false;
    const list = await outcome(async () => {
      listed = (await service.list(await fresh(access), a3.key)).some((l) => l.id === seeded);
    });
    const removing = await fresh(access);
    const remove = await outcome(() => service.remove(removing, a3.key, seeded));
    await trace(removing, remove, 'link_removed', a3, b3, { key: a3.key, linkId: seeded });

    const [a4, b4] = await pair();
    const seededBack = await seedLink(a4.id, b4.id, 'relates', anna.userId);
    let listedBack = false;
    const listBack = await outcome(async () => {
      listedBack = (await service.list(await fresh(access), b4.key)).some(
        (l) => l.id === seededBack,
      );
    });
    const removingBack = await fresh(access);
    const removeBack = await outcome(() => service.remove(removingBack, b4.key, seededBack));
    await trace(removingBack, removeBack, 'link_removed', b4, a4, {
      key: b4.key,
      linkId: seededBack,
    });

    expect({ link, linkBack, list, listBack, listed, listedBack, remove, removeBack }).toEqual(
      want,
    );
  });
});
