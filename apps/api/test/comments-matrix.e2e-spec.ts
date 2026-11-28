import type { HttpException, INestApplication } from '@nestjs/common';
import { sql } from 'kysely';
import { type CallerBinding, defineAbilityFor } from '../src/access/ability.js';
import type { Access } from '../src/access/access.js';
import type { Caller } from '../src/access/caller.js';
import { CommentService } from '../src/issues/comment.service.js';
import { IssueService } from '../src/issues/issue.service.js';
import {
  accessOf,
  type Bound,
  MATRIX,
  type OrgRole,
  type Row,
  rowName,
} from './support/access-matrix.js';
import { signInAs } from './support/auth.js';
import { seedComment } from './support/comments.js';
import { freshDatabase, one, rows } from './support/db.js';
import { startApp } from './support/env.js';
import { uuidv7 } from './support/fleet.js';
import { client, type Person } from './support/http.js';

// Who may read, add, edit and delete comments: every row of the ability matrix, at the service level, where a token's Access is valid (comments plan, task 1.7, decision 22).
// Read follows `issue read`; add, edit own and delete own follow `issue update`; edit another's is never allowed; delete another's follows `project administer`. Refused without read: 404, nothing written, nothing recorded. Refused with read: 403, nothing written, one audit entry.
type Outcome = 'ok' | 404 | 403 | 409;
type Op = 'read' | 'add' | 'edit own' | "edit another's" | 'delete own' | "delete another's";
const AUDITED: Record<Exclude<Op, 'read'>, string> = {
  add: 'comment_added',
  'edit own': 'comment_edited',
  "edit another's": 'comment_edited',
  'delete own': 'comment_deleted',
  "delete another's": 'comment_deleted',
};
const EVENT: Record<Exclude<Op, 'read'>, string> = {
  add: 'commented',
  'edit own': 'comment_edited',
  "edit another's": 'comment_edited',
  'delete own': 'comment_deleted',
  "delete another's": 'comment_deleted',
};

function expected(r: Row): Record<Op, Outcome> {
  const may = r.allowed;
  if (!may['issue read'])
    return {
      read: 404,
      add: 404,
      'edit own': 404,
      "edit another's": 404,
      'delete own': 404,
      "delete another's": 404,
    };
  const update = may['issue update'] ? 'ok' : 403;
  return {
    read: 'ok',
    add: update,
    'edit own': update,
    "edit another's": 403,
    'delete own': update,
    "delete another's": may['project administer'] ? 'ok' : 403,
  };
}

// In an archived project, whoever has the right meets the archive (409); whoever lacks it is refused first (403, decision 3).
function expectedArchived(r: Row): Record<Op, Outcome> {
  const update = r.allowed['issue update'] ? 409 : 403;
  return {
    read: 'ok',
    add: update,
    'edit own': update,
    "edit another's": 403,
    'delete own': update,
    "delete another's": r.allowed['project administer'] ? 409 : 403,
  };
}

describe('the comment permissions matrix', () => {
  let app: INestApplication;
  let anna: Person;
  let org: string;
  const projects: Record<string, string> = {};
  const issues: Record<string, string> = {};
  // One person per organisation role and binding, bound the same way in every project below but OPS.
  const people = new Map<string, string>();
  const personOf = (o: OrgRole, b: Bound) => people.get(`${o}/${b}`)!;

  // The row's Access, rewritten to be live (see the plan): the real organisation, the row's person, a fresh request, and for a token a live api_token row of that person.
  async function accessFor(
    r: Row,
    projectKey: string,
    person = personOf(r.org, r.bound),
  ): Promise<Access> {
    const shaped = accessOf(r, projects[projectKey], projects.OPS);
    const bindings: CallerBinding[] = shaped.bindings.map((b) =>
      b.scopeType === 'organisation' ? { ...b, scopeId: org } : b,
    );
    let credential = shaped.caller.credential;
    if (credential.kind === 'token') {
      // The table refuses an empty limit; a token limited to nothing reads nothing either way, and its row is never reached.
      const limit = credential.projectIds?.length === 0 ? [projects.OPS!] : credential.projectIds;
      const token = await one(sql<{ id: string }>`
        insert into api_token (org_id, user_id, name, secret_hash, prefix, scope, project_ids, expires_at)
        values (${org}::uuid, ${person}::uuid, 'Shift helper', sha256(uuidv7()::text::bytea), 'wilco_0a1b2c3d', ${credential.scope}, ${limit === null ? null : [...limit]}::uuid[], now() + interval '30 days')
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

  const outcome = async (work: () => Promise<unknown>): Promise<Outcome> => {
    try {
      await work();
      return 'ok';
    } catch (error) {
      const status = (error as HttpException).getStatus?.();
      if (status === 404 || status === 403 || status === 409) return status;
      throw error;
    }
  };

  // Every command of the matrix by the row's caller, on fresh comments: what each answered, and what it wrote.
  async function run(r: Row, projectKey: string) {
    const access = await accessFor(r, projectKey);
    const person = access.caller.userId;
    const issue = issues[projectKey]!;
    const key = `${projectKey}-1`;
    const seeded = {
      read: await seedComment(issue, anna.userId, 'Seen by the reader'),
      'edit own': await seedComment(issue, person, 'Mine to edit'),
      "edit another's": await seedComment(issue, anna.userId, "Anna's to edit"),
      'delete own': await seedComment(issue, person, 'Mine to delete'),
      "delete another's": await seedComment(issue, anna.userId, "Anna's to delete"),
    };
    const comments = app.get(CommentService);
    const stream = app.get(IssueService);
    const readOutcomes = [
      await outcome(() => stream.activity(access, key, { pageSize: 50 })),
      await outcome(() => comments.get(access, seeded.read)),
      await outcome(() => stream.activity(access, key, { through: seeded.read, pageSize: 50 })),
    ];
    // The three reads agree, or the row fails on `read`.
    const got: Record<Op, Outcome> = {
      read: readOutcomes.every((o) => o === readOutcomes[0]) ? readOutcomes[0]! : 409,
      add: await outcome(() => comments.add(access, key, { body: 'Added by the row' })),
      'edit own': await outcome(() =>
        comments.edit(access, seeded['edit own'], { body: 'Edited', version: 1 }),
      ),
      "edit another's": await outcome(() =>
        comments.edit(access, seeded["edit another's"], { body: 'Edited', version: 1 }),
      ),
      'delete own': await outcome(() => comments.remove(access, seeded['delete own'])),
      "delete another's": await outcome(() => comments.remove(access, seeded["delete another's"])),
    };
    const events = await rows(
      sql<{
        kind: string;
        comment_id: string;
        actor_id: string;
      }>`select kind, comment_id, actor_id from issue_event where request_id = ${access.caller.requestId}::uuid order by id`,
    );
    const audit = await rows(
      sql<{
        action: string;
        target_type: string;
        target_id: string;
        details: Record<string, unknown>;
        outcome: string;
      }>`
        select action, target_type, target_id, details, outcome from audit_log where request_id = ${access.caller.requestId}::uuid order by id`,
    );
    const deletedRows = await rows(
      sql<{
        id: string;
        body: string;
        deleted_by: string | null;
      }>`select id, body, deleted_by from issue_comment where id = any(${[seeded['delete own'], seeded["delete another's"]]}::uuid[])`,
    );
    return { got, events, audit, seeded, person, issue, key, deletedRows };
  }

  function check(result: Awaited<ReturnType<typeof run>>, want: Record<Op, Outcome>) {
    const { got, events, audit, seeded, person, issue, key, deletedRows } = result;
    expect(got).toEqual(want);
    const writes = (Object.keys(EVENT) as Exclude<Op, 'read'>[]).filter((op) => want[op] === 'ok');
    expect(events.map((e) => e.kind).sort()).toEqual(writes.map((op) => EVENT[op]).sort());
    for (const event of events) expect(event.actor_id).toBe(person);
    for (const op of writes)
      if (op !== 'add') expect(events.some((e) => e.comment_id === seeded[op])).toBe(true);
    for (const op of ['delete own', "delete another's"] as const) {
      const row = deletedRows.find((r) => r.id === seeded[op]);
      expect(row, op).toEqual(
        want[op] === 'ok'
          ? { id: seeded[op], body: '', deleted_by: person }
          : { id: seeded[op], body: expect.any(String), deleted_by: null },
      );
      if (want[op] !== 'ok') expect(row?.body).not.toBe('');
    }
    const refused = (Object.keys(AUDITED) as Exclude<Op, 'read'>[]).filter(
      (op) => want[op] === 403,
    );
    expect(audit.map((a) => a.action).sort()).toEqual(refused.map((op) => AUDITED[op]).sort());
    for (const entry of audit) {
      expect(entry).toMatchObject({ target_type: 'issue', target_id: issue, outcome: 'denied' });
      expect(entry.details).toEqual(
        entry.action === 'comment_added'
          ? { key }
          : { key, commentId: expect.stringMatching(/^[0-9a-f-]{36}$/) },
      );
    }
  }

  beforeAll(async () => {
    await freshDatabase();
    app = await startApp();
    anna = await signInAs(app, 'anna@example.com', 'Anna K.');
    org = (await one(sql<{ id: string }>`select id from organisation`)).id;
    // ORG, RDO and SEC for the matrix (one per visibility), OPS the other project of a token limited elsewhere, ARO, ARR and ARS to archive.
    for (const [key, name, visibility] of [
      ['ORG', 'Dispatch', 'organisation'],
      ['SEC', 'Depot floor', 'private'],
      ['RDO', 'Ideas', 'organisation_read'],
      ['OPS', 'Operations', 'organisation'],
      ['ARO', 'Dispatch archive', 'organisation'],
      ['ARS', 'Depot floor archive', 'private'],
      ['ARR', 'Ideas archive', 'organisation_read'],
    ] as const) {
      const project = await client(app, anna)
        .post('/projects', { key, name, template: 'simple', visibility })
        .expect(201);
      projects[key] = project.body.id as string;
      issues[key] = (
        await client(app, anna)
          .post(`/projects/${key}/issues`, { title: 'Route sheet prints twice' })
          .expect(201)
      ).body.id as string;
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
          for (const key of ['ORG', 'SEC', 'RDO', 'ARO', 'ARS', 'ARR'])
            await rows(sql`insert into role_binding (org_id, principal_type, principal_id, scope_type, scope_id, role)
              values (${org}::uuid, 'user', ${id}::uuid, 'project', ${projects[key]}::uuid, ${b})`);
      }
    for (const key of ['ARO', 'ARS', 'ARR']) {
      const version = (await client(app, anna).get(`/projects/${key}/settings`).expect(200)).body
        .project.configVersion as number;
      await client(app, anna).post(`/projects/${key}/archive`, { version }).expect(200);
    }
    // A matrix wrong across the board cannot pass on its refusals: an organisation Member's session adds in ORG.
    const member = MATRIX.find(
      (r) =>
        r.org === 'Member' &&
        r.visibility === 'organisation' &&
        r.bound === 'none' &&
        r.credential === 'session',
    )!;
    const sane = await app
      .get(CommentService)
      .add(await accessFor(member, 'ORG'), 'ORG-1', { body: 'Sanity' });
    expect(sane.created).toBe(true);
  }, 60_000);
  afterAll(() => app?.close());
  // The project of each visibility, live and archived.
  const LIVE = { organisation: 'ORG', organisation_read: 'RDO', private: 'SEC' } as const;
  const ARCHIVED = { organisation: 'ARO', organisation_read: 'ARR', private: 'ARS' } as const;

  it.each(MATRIX.map((r) => [rowName(r), r] as const))('%s', async (_name, r) => {
    check(await run(r, LIVE[r.visibility]), expected(r));
  });

  it.each(
    MATRIX.filter(
      (r) =>
        (r.credential === 'session' || r.credential === 'issues:write unlimited') &&
        r.allowed['project read'],
    ).map((r) => [rowName(r), r] as const),
  )('archived: %s', async (_name, r) => {
    check(await run(r, ARCHIVED[r.visibility]), expectedArchived(r));
  });

  it('refuses an author made a Viewer the edit and the delete of their own comment, and lets an Admin delete it', async () => {
    const member = MATRIX.find(
      (r) =>
        r.org === 'Member' &&
        r.visibility === 'private' &&
        r.bound === 'Member' &&
        r.credential === 'session',
    )!;
    const { id } = await one(
      sql<{
        id: string;
      }>`insert into "user" (name, email) values ('Jan S.', 'jan@example.com') returning id`,
    );
    await rows(sql`insert into role_binding (org_id, principal_type, principal_id, scope_type, scope_id, role)
      values (${org}::uuid, 'user', ${id}::uuid, 'organisation', ${org}::uuid, 'Member'),
             (${org}::uuid, 'user', ${id}::uuid, 'project', ${projects.SEC}::uuid, 'Member')`);
    const comments = app.get(CommentService);
    const written = await comments.add(await accessFor(member, 'SEC', id), 'SEC-1', {
      body: 'Written as a Member',
    });
    await rows(
      sql`update role_binding set role = 'Viewer' where principal_id = ${id}::uuid and scope_type = 'project'`,
    );
    const viewer = MATRIX.find(
      (r) =>
        r.org === 'Member' &&
        r.visibility === 'private' &&
        r.bound === 'Viewer' &&
        r.credential === 'session',
    )!;
    const demoted = await accessFor(viewer, 'SEC', id);
    expect(
      await outcome(() =>
        comments.edit(demoted, written.comment.id, { body: 'Still mine?', version: 1 }),
      ),
    ).toBe(403);
    expect(await outcome(() => comments.remove(demoted, written.comment.id))).toBe(403);
    const admin = MATRIX.find(
      (r) =>
        r.org === 'Member' &&
        r.visibility === 'private' &&
        r.bound === 'Admin' &&
        r.credential === 'session',
    )!;
    const moderator = await accessFor(admin, 'SEC');
    expect(await outcome(() => comments.remove(moderator, written.comment.id))).toBe('ok');
    expect(
      await one(
        sql<{
          body: string;
          deleted_by: string;
        }>`select body, deleted_by from issue_comment where id = ${written.comment.id}::uuid`,
      ),
    ).toEqual({ body: '', deleted_by: moderator.caller.userId });
  });
});
