import { issueSchema, projectDetailSchema } from '@wilco/contracts';
import { type Kysely, type KyselyPlugin, sql } from 'kysely';
import { defineAbilityFor, type CallerBinding } from '../src/access/ability.js';
import type { Caller } from '../src/access/caller.js';
import { createDb } from '../src/db/create-db.js';
import type { DB } from '../src/db/db.types.js';
import type { AuditLogService } from '../src/audit/audit-log.service.js';
import { ProjectService } from '../src/projects/project.service.js';
import {
  TEST_APP_URL,
  TEST_MIGRATION_URL,
  auditRows,
  connect,
  one,
  rows,
  untilWaiting,
} from './support/db.js';
import { createIssue, type Fleet, startFleet, uuidv7 } from './support/fleet.js';
import { client } from './support/http.js';

describe('the project lock between settings and issue commands', () => {
  let f: Fleet;
  const as = () => client(f.app, f.anna);
  // A settings command in flight, played by hand: it holds the project row FOR UPDATE, does `during` once the request waits, then commits.
  async function holdingProject(
    during: (trx: Kysely<unknown>) => Promise<unknown>,
    request: () => PromiseLike<{ status: number; body: { code?: string } }>,
  ) {
    const db = connect(TEST_MIGRATION_URL);
    const trx = await db.startTransaction().execute();
    try {
      await sql`select id from project where key = 'FLT' for update`.execute(trx);
      // supertest sends only once something calls then(): Promise.resolve does, now.
      const answer = Promise.resolve(request());
      await untilWaiting(1);
      await during(trx);
      await trx.commit().execute();
      return await answer;
    } finally {
      await db.destroy();
    }
  }

  const viewer = (userId: string) =>
    rows(
      sql`insert into role_binding (org_id, principal_type, principal_id, scope_type, scope_id, role) select o.id, 'user', ${userId}::uuid, 'project', ${f.fleet.id}::uuid, 'Viewer' from organisation o`,
    );
  const unbind = (userId: string) =>
    rows(sql`delete from role_binding where principal_id = ${userId} and scope_type = 'project'`);

  beforeAll(async () => {
    f = await startFleet();
  });
  afterAll(() => f.app.close());

  it('makes an edit wait for a settings command that holds the project, and see what it committed', async () => {
    const issue = await createIssue(f, { title: 'Sync stalls when the clock changes' });
    try {
      const answer = await holdingProject(
        (trx) =>
          sql`update issue_type set retired_at = now() where id = ${f.type('Bug').id}`.execute(trx),
        () => as().patch(`/issues/${issue.key}`, { version: 1, typeId: f.type('Bug').id }),
      );
      // It waited, then read the type as retired: an unknown type, nothing written.
      expect([answer.status, (answer.body as { fields?: unknown }).fields]).toEqual([
        422,
        { typeId: 'unknown' },
      ]);
    } finally {
      await rows(sql`update issue_type set retired_at = null where id = ${f.type('Bug').id}`);
    }
  });
  it('makes a move wait the same way', async () => {
    const issue = await createIssue(f, { title: 'Export drops the last row' });
    try {
      const answer = await holdingProject(
        (trx) =>
          sql`delete from workflow_transition where to_status_id = ${f.status('In QA').id}`.execute(
            trx,
          ),
        () =>
          as().post(`/issues/${issue.key}/transition`, {
            version: 1,
            toStatusId: f.status('In QA').id,
          }),
      );
      expect(answer.status).toBe(422);
      expect(answer.body.code).toBe('transition_not_allowed');
    } finally {
      await rows(
        sql`insert into workflow_transition (project_id, from_status_id, to_status_id, name) values (${f.fleet.id}, null, ${f.status('In QA').id}, 'In QA')`,
      );
    }
  });
  it('refuses an issue write that waited for the archive, and writes nothing', async () => {
    const issue = await createIssue(f, { title: 'Map tiles flicker' });
    try {
      const answer = await holdingProject(
        (trx) => sql`update project set archived_at = now() where key = 'FLT'`.execute(trx),
        () =>
          as().patch(`/issues/${issue.key}`, { version: 1, title: 'Map tiles flicker at night' }),
      );
      expect([answer.status, answer.body.code]).toEqual([409, 'project_archived']);
      await expect(as().post('/projects/FLT/issues', { title: 'One more' })).resolves.toMatchObject(
        { status: 409, body: { code: 'project_archived' } },
      );
      await expect(
        as().post(`/issues/${issue.key}/transition`, {
          version: 1,
          toStatusId: f.status('Done').id,
        }),
      ).resolves.toMatchObject({ status: 409, body: { code: 'project_archived' } });
      expect(
        issueSchema.parse((await as().get(`/issues/${issue.key}`).expect(200)).body).title,
      ).toBe('Map tiles flicker');
    } finally {
      await rows(sql`update project set archived_at = null where key = 'FLT'`);
    }
  });
  it('says archived to a stale version on an archived project, for an edit and a move', async () => {
    const issue = await createIssue(f, { title: 'Route list jumps on reload' });
    await as().patch(`/issues/${issue.key}`, { version: 1, priority: 'high' }).expect(200);
    await rows(sql`update project set archived_at = now() where key = 'FLT'`);
    try {
      // After the ability, before the version: a stale save (version 1 of an issue at 2) on an archived project is refused for the archive, so the web does not reload and save again.
      const edit = await as().patch(`/issues/${issue.key}`, { version: 1, title: 'Stale' });
      const move = await as().post(`/issues/${issue.key}/transition`, {
        version: 1,
        toStatusId: f.status('Done').id,
      });
      expect([edit.status, edit.body.code, move.status, move.body.code]).toEqual([
        409,
        'project_archived',
        409,
        'project_archived',
      ]);
    } finally {
      await rows(sql`update project set archived_at = null where key = 'FLT'`);
    }
  });
  it('refuses a Viewer on an archived project for lack of permission, and records it', async () => {
    const issue = await createIssue(f, { title: 'Driver names cut off' });
    await rows(
      sql`update project set visibility = 'private', archived_at = now() where key = 'FLT'`,
    );
    await viewer(f.piotr.userId);
    try {
      const before = await auditRows();
      const piotr = client(f.app, f.piotr);
      const edit = await piotr.patch(`/issues/${issue.key}`, { version: 1, title: 'Renamed' });
      const move = await piotr.post(`/issues/${issue.key}/transition`, {
        version: 1,
        toStatusId: f.status('Done').id,
      });
      expect([edit.status, edit.body.code, move.status, move.body.code]).toEqual([
        403,
        'forbidden',
        403,
        'forbidden',
      ]);
      const recorded = (await auditRows()).slice(before.length);
      expect(recorded.map((row) => [row.action, row.outcome, row.target_id])).toEqual([
        ['issue_updated', 'denied', issue.id],
        ['issue_transitioned', 'denied', issue.id],
      ]);
    } finally {
      await unbind(f.piotr.userId);
      await rows(
        sql`update project set visibility = 'organisation', archived_at = null where key = 'FLT'`,
      );
    }
  });
  it('refuses a create that waited while the project became private to somebody who can no longer read it', async () => {
    const issues = await rows(sql`select id from issue`);
    try {
      // Piotr is an organisation Member with no binding in Fleet: he read it as organisation-visible before he waited.
      const answer = await holdingProject(
        (trx) => sql`update project set visibility = 'private' where key = 'FLT'`.execute(trx),
        () => client(f.app, f.piotr).post('/projects/FLT/issues', { title: 'Written blind' }),
      );
      expect([answer.status, answer.body.code]).toEqual([404, 'project_not_found']);
      expect(await rows(sql`select id from issue`)).toHaveLength(issues.length);
    } finally {
      await rows(sql`update project set visibility = 'organisation' where key = 'FLT'`);
    }
  });
  it('refuses, and records, a create that waited while the project became private to a Viewer who still reads it', async () => {
    await viewer(f.piotr.userId);
    const before = await auditRows('issue_created');
    try {
      // As an organisation Member he may create in an organisation-visible project; once private, his Viewer binding lets him read it, not write.
      const answer = await holdingProject(
        (trx) => sql`update project set visibility = 'private' where key = 'FLT'`.execute(trx),
        () => client(f.app, f.piotr).post('/projects/FLT/issues', { title: 'Written as a Viewer' }),
      );
      expect([answer.status, answer.body.code]).toEqual([403, 'forbidden']);
      const recorded = (await auditRows('issue_created')).slice(before.length);
      expect(recorded.map((row) => [row.outcome, row.target_type, row.target_id])).toEqual([
        ['denied', 'project', f.fleet.id],
      ]);
    } finally {
      await unbind(f.piotr.userId);
      await rows(sql`update project set visibility = 'organisation' where key = 'FLT'`);
    }
  });
  it('reads a project and its configuration in one snapshot, so a visibility change between them is never a 500', async () => {
    const orgId = (await one(sql<{ id: string }>`select id from organisation`)).id;
    const caller: Caller = {
      userId: f.piotr.userId,
      credential: { kind: 'session', id: await uuidv7() },
      via: 'web',
      ip: null,
      userAgent: null,
      requestId: await uuidv7(),
      clientName: null,
    };
    const bindings: CallerBinding[] = [
      { scopeType: 'organisation', scopeId: orgId, role: 'Member' },
    ];
    // Makes Fleet private the moment the first read answers: between the visibility check and the configuration reads.
    let flipped = false;
    const flipAfterFirstRead: KyselyPlugin = {
      transformQuery: (args) => args.node,
      async transformResult(args) {
        if (!flipped) {
          flipped = true;
          await rows(sql`update project set visibility = 'private' where key = 'FLT'`);
        }
        return args.result;
      },
    };
    const db = createDb<DB>(TEST_APP_URL).withPlugin(flipAfterFirstRead);
    try {
      const projects = new ProjectService(db, {} as AuditLogService);
      const detail = await projects.getSchema(
        { caller, ability: defineAbilityFor(caller, bindings), bindings },
        'FLT',
      );
      expect([flipped, detail.key, detail.visibility, detail.role]).toEqual([
        true,
        'FLT',
        'organisation',
        'Member',
      ]);
    } finally {
      await db.destroy();
      await rows(sql`update project set visibility = 'organisation' where key = 'FLT'`);
    }
  });
  it('answers a retried create with its issue after the project was archived', async () => {
    const body = { id: await uuidv7(), title: 'Created just before the archive' };
    const first = issueSchema.parse(
      (await as().post('/projects/FLT/issues', body).expect(201)).body,
    );
    await rows(sql`update project set archived_at = now() where key = 'FLT'`);
    try {
      // The path MCP's create_issue retry takes too: the same id answers the issue it made, not 409.
      const again = await as().post('/projects/FLT/issues', body).expect(200);
      expect(issueSchema.parse(again.body)).toEqual(first);
    } finally {
      await rows(sql`update project set archived_at = null where key = 'FLT'`);
    }
  });
  it('lets two issue commands of one project run side by side', async () => {
    const [a, b] = [await createIssue(f, { title: 'One' }), await createIssue(f, { title: 'Two' })];
    const db = connect(TEST_MIGRATION_URL);
    const trx = await db.startTransaction().execute();
    try {
      // An issue command in flight holds the project FOR KEY SHARE: another issue command does not wait for it.
      await sql`select id from project where key = 'FLT' for key share`.execute(trx);
      await as().patch(`/issues/${a.key}`, { version: 1, title: 'One, renamed' }).expect(200);
      await as()
        .post(`/issues/${b.key}/transition`, { version: 1, toStatusId: f.status('In progress').id })
        .expect(200);
      await as().post('/projects/FLT/issues', { title: 'Three' }).expect(201);
    } finally {
      await trx.rollback().execute();
      await db.destroy();
    }
  });
  it('answers active types and statuses only, with the configuration version and the archived time', async () => {
    await rows(sql`update status set retired_at = now() where id = ${f.status('Reopened').id}`);
    try {
      const detail = projectDetailSchema.parse((await as().get('/projects/FLT').expect(200)).body);
      expect(detail.statuses.map((s) => s.name)).not.toContain('Reopened');
      expect(detail).toMatchObject({ configVersion: 1, archivedAt: null, fields: [] });
    } finally {
      await rows(sql`update status set retired_at = null where id = ${f.status('Reopened').id}`);
    }
  });
  it('never makes a new issue in a retired status or type', async () => {
    await rows(sql`update status set retired_at = now() where id = ${f.status('To do').id}`);
    await rows(sql`update issue_type set retired_at = now() where id = ${f.type('Task').id}`);
    try {
      const issue = issueSchema.parse(
        (await as().post('/projects/FLT/issues', { title: 'Default check' }).expect(201)).body,
      );
      // The next to-do status (Reopened) and the next standard type (Bug), by position.
      expect([issue.status.name, issue.type.name]).toEqual(['Reopened', 'Bug']);
    } finally {
      await rows(sql`update status set retired_at = null where id = ${f.status('To do').id}`);
      await rows(sql`update issue_type set retired_at = null where id = ${f.type('Task').id}`);
    }
  });
  it('never moves an issue into a retired status, offers none, and takes no retired type', async () => {
    const issue = await createIssue(f, { title: 'Battery drain on the map screen' });
    await rows(sql`update status set retired_at = now() where id = ${f.status('Reopened').id}`);
    await rows(sql`update issue_type set retired_at = now() where id = ${f.type('Bug').id}`);
    try {
      const moved = await as().post(`/issues/${issue.key}/transition`, {
        version: 1,
        toStatusId: f.status('Reopened').id,
      });
      expect([moved.status, moved.body.code]).toEqual([422, 'transition_not_allowed']);
      const read = issueSchema.parse((await as().get(`/issues/${issue.key}`).expect(200)).body);
      expect(read.transitions.map((t) => t.toStatusId)).not.toContain(f.status('Reopened').id);
      const created = await as().post('/projects/FLT/issues', {
        title: 'Typed as a retired type',
        typeId: f.type('Bug').id,
      });
      expect([created.status, created.body.fields]).toEqual([422, { typeId: 'unknown' }]);
    } finally {
      await rows(sql`update status set retired_at = null where id = ${f.status('Reopened').id}`);
      await rows(sql`update issue_type set retired_at = null where id = ${f.type('Bug').id}`);
    }
  });
});
