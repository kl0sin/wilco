import { issueSchema } from '@wilco/contracts';
import { sql } from 'kysely';
import {
  auditRows,
  connect,
  eventRows,
  holdingProject,
  one,
  rows,
  TEST_MIGRATION_URL,
  untilWaiting,
  WRITE_WAITING,
} from './support/db.js';
import { createIssue, type Fleet, startFleet } from './support/fleet.js';
import { signInAs } from './support/auth.js';
import { client, type Person } from './support/http.js';
import { mcpPost, tokenFor } from './support/mcp.js';

// Decision 21: a binding lost while a write waits stops the write; decision 30: in an MCP batch, every write after the loss is refused too.
describe('bindings change under a write', () => {
  let f: Fleet;
  let sec: string;
  const version = async (n: number) =>
    (
      await one(
        sql<{
          version: number;
        }>`select version from issue where project_id = ${sec}::uuid and number = ${n}`,
      )
    ).version;

  beforeAll(async () => {
    f = await startFleet();
    sec = (
      await client(f.app, f.anna)
        .post('/projects', {
          key: 'SEC',
          name: 'Secret',
          template: 'software',
          visibility: 'private',
        })
        .expect(201)
    ).body.id;
    await client(f.app, f.anna)
      .put(`/projects/SEC/members/${f.piotr.userId}`, { role: 'Member' })
      .expect(200);
    for (const title of ['One', 'Two'])
      await client(f.app, f.anna).post('/projects/SEC/issues', { title }).expect(201);
    await createIssue(f, { title: 'In Fleet' });
  });
  afterAll(() => f?.app.close());

  // Holds `change` uncommitted, starts `write`, waits until the write is blocked on it, commits, and answers what the write answered.
  async function underChange<T>(
    change: ReturnType<typeof sql>,
    write: () => Promise<T>,
  ): Promise<T> {
    const db = connect(TEST_MIGRATION_URL);
    try {
      const trx = await db.startTransaction().execute();
      let settled = false;
      let seen = false;
      let answer: Promise<T> | undefined;
      try {
        await change.execute(trx);
        answer = write().finally(() => (settled = true));
        for (let tries = 0; tries < 500 && !settled && !seen; tries++) {
          seen = (await rows(WRITE_WAITING)).length > 0;
          if (!seen) await new Promise((resolve) => setTimeout(resolve, 10));
        }
      } finally {
        // Seen waiting on the lock and still pending: proven, not inferred from running out of tries.
        const waited = seen && !settled;
        await trx.commit().execute();
        expect(waited).toBe(true);
      }
      return await answer!;
    } finally {
      await db.destroy();
    }
  }

  it('refuses a web write whose project binding is lowered while it waits, writing nothing', async () => {
    const before = (await eventRows()).length;
    const v = await version(1);
    const response = await underChange(
      sql`update role_binding set role = 'Viewer' where principal_id = ${f.piotr.userId} and scope_id = ${sec}::uuid`,
      () =>
        client(f.app, f.piotr)
          .patch('/issues/SEC-1', { version: v, title: 'Raced' })
          .then((r) => r),
    );
    expect([response.status, response.body.code]).toEqual([403, 'forbidden']);
    expect((await eventRows()).length).toBe(before);
    await rows(
      sql`update role_binding set role = 'Member' where principal_id = ${f.piotr.userId} and scope_id = ${sec}::uuid`,
    );
  });
  it('lets a write through when the change raised the binding', async () => {
    const v = await version(1);
    const raised = await underChange(
      sql`update role_binding set role = 'Admin' where principal_id = ${f.piotr.userId} and scope_id = ${sec}::uuid`,
      () =>
        client(f.app, f.piotr)
          .patch('/issues/SEC-1', { version: v, title: 'Raised meanwhile' })
          .then((r) => r),
    );
    expect(raised.status).toBe(200);
  });
  it('refuses every write of an MCP batch after the owner lost the project', async () => {
    const token = await tokenFor(f.app, f.piotr, { scope: 'issues:write' });
    const before = (await eventRows()).length;
    const [v1, v2] = [await version(1), await version(2)];
    const call = (id: number, key: string, v: number) => ({
      jsonrpc: '2.0',
      id,
      method: 'tools/call',
      params: { name: 'update_issue', arguments: { key, version: v, title: `Batch ${id}` } },
    });
    const response = await underChange(
      sql`delete from role_binding where principal_id = ${f.piotr.userId} and scope_id = ${sec}::uuid`,
      () =>
        mcpPost(f.app)
          .set('Authorization', `Bearer ${token.secret}`)
          .send([call(1, 'SEC-1', v1), call(2, 'SEC-2', v2)])
          .then((r) => r),
    );
    const codes = response.text
      .split('\n')
      .filter((line) => line.startsWith('data: '))
      .map(
        (line) =>
          (
            JSON.parse(line.slice(6)) as {
              result: { structuredContent?: { error?: { code: string } } };
            }
          ).result.structuredContent?.error?.code,
      );
    // The batch's access is the request's snapshot, so both calls still find the issue; each one's stillActive reads the binding as it is now and refuses.
    expect(codes).toEqual(['forbidden', 'forbidden']);
    expect((await eventRows()).length).toBe(before);
  });
  it('refuses a delete whose Admin binding is lowered while it waits on the project, deleting nothing', async () => {
    // The batch above removed Piotr from SEC.
    await client(f.app, f.anna)
      .put(`/projects/SEC/members/${f.piotr.userId}`, { role: 'Admin' })
      .expect(200);
    const before = [(await eventRows()).length, (await auditRows()).length];
    const response = await holdingProject(
      (trx) =>
        sql`update role_binding set role = 'Member' where principal_id = ${f.piotr.userId} and scope_id = ${sec}::uuid`.execute(
          trx,
        ),
      () => client(f.app, f.piotr).delete('/issues/SEC-2'),
      'SEC',
    );
    expect([response.status, response.body.code]).toEqual([403, 'forbidden']);
    expect([(await eventRows()).length, (await auditRows()).length]).toEqual(before);
    const { deleted } = await one(
      sql<{
        deleted: boolean;
      }>`select deleted_at is not null as deleted from issue where project_id = ${sec}::uuid and number = 2`,
    );
    expect(deleted).toBe(false);
  });
});

// Milestone 7: a settings command and an issue command of one project never interleave (Review Focus 1), and two field creates of one name race to a 422, never a 500.
describe('configuration changes under an issue command', () => {
  let f: Fleet;
  const as = () => client(f.app, f.anna);
  beforeAll(async () => {
    f = await startFleet();
  });
  afterAll(() => f?.app.close());

  it('retires a status while a move into it waits, and the move is refused', async () => {
    const issue = await createIssue(f, { title: 'Late move' });
    const inQa = f.status('In QA').id;
    const before = (await eventRows(issue.id)).length;
    const response = await holdingProject(
      async (trx) => {
        await sql`update status set retired_at = now() where id = ${inQa}`.execute(trx);
        await sql`delete from workflow_transition where to_status_id = ${inQa} or from_status_id = ${inQa}`.execute(
          trx,
        );
      },
      () => as().post(`/issues/${issue.key}/transition`, { version: 1, toStatusId: inQa }),
    );
    expect([response.status, response.body.code]).toEqual([422, 'transition_not_allowed']);
    expect((await eventRows(issue.id)).length).toBe(before);
  });

  it('runs a status retire and an issue create of the same project one after the other, and the issue lands in an active status', async () => {
    const version = await f.version();
    const [retired, created] = await Promise.all([
      as()
        .post(`/projects/FLT/statuses/${f.status('To do').id}/retire`, {
          version,
          moveTo: f.status('Reopened').id,
        })
        .then((r) => r),
      as()
        .post('/projects/FLT/issues', { title: 'Raced create' })
        .then((r) => r),
    ]);
    expect([retired.status, created.status]).toEqual([200, 201]);
    const issue = issueSchema.parse(
      (
        await as()
          .get(`/issues/${issueSchema.parse(created.body).key}`)
          .expect(200)
      ).body,
    );
    expect(issue.status.name).toBe('Reopened');
    const stranded = await rows(
      sql`select i.id from issue i join status s on s.id = i.status_id where i.project_id = ${f.fleet.id} and s.retired_at is not null`,
    );
    expect(stranded).toEqual([]);
  });

  it('archives the project while a delete waits on it, and the delete is refused', async () => {
    const issue = await createIssue(f, { title: 'Forklift charger trips' });
    const before = (await eventRows(issue.id)).length;
    try {
      const response = await holdingProject(
        (trx) => sql`update project set archived_at = now() where key = 'FLT'`.execute(trx),
        () => as().delete(`/issues/${issue.key}`),
      );
      expect([response.status, response.body.code]).toEqual([409, 'project_archived']);
      expect((await eventRows(issue.id)).length).toBe(before);
    } finally {
      await rows(sql`update project set archived_at = null where key = 'FLT'`);
    }
  });

  it('answers 422 taken, never 500, to two creates of one field name at once', async () => {
    // Five times: the race is not forced.
    for (let n = 1; n <= 5; n++) {
      const body = { name: `Customer ${n}`, type: 'text' };
      const answers = await Promise.all([
        as()
          .post('/fields', body)
          .then((r) => r),
        as()
          .post('/fields', { ...body, name: body.name.toUpperCase() })
          .then((r) => r),
      ]);
      expect(answers.map((r) => r.status).toSorted((a, b) => a - b)).toEqual([201, 422]);
      expect(answers.find((r) => r.status === 422)?.body.fields).toEqual({ name: 'taken' });
    }
  });
});

// Ideas per project, leak 2: the project's visibility, name and archive commands hold its own Ideas FOR UPDATE before their update, so a comment, an update or a link on the Ideas in flight (KEY SHARE on it) commits before the project goes private, never after; and one that waits is refused once it can read the project no more.
describe('a project’s own Ideas under its project’s settings', () => {
  let f: Fleet;
  let ewa: Person;
  let ideaKey: string;
  const versionOf = async () =>
    (await one(sql<{ v: number }>`select config_version as v from project where key = 'DSP'`)).v;

  beforeAll(async () => {
    f = await startFleet();
    ewa = await signInAs(f.app, 'ewa@example.com', 'Ewa N.');
    await client(f.app, f.anna)
      .post('/projects', { key: 'DSP', name: 'Dispatch', template: 'software' })
      .expect(201);
    await client(f.app, f.anna).post('/projects/DSP/ideas').expect(201);
    ideaKey = (
      await client(f.app, ewa)
        .post('/projects/DSPI/issues', { title: 'Drivers swap rounds in the app' })
        .expect(201)
    ).body.key as string;
  });
  afterAll(() => f?.app.close());

  it('waits for a write in flight on the Ideas before making the project private', async () => {
    const db = connect(TEST_MIGRATION_URL);
    const trx = await db.startTransaction().execute();
    try {
      // A comment on DSPI-1 in flight holds its project KEY SHARE.
      await sql`select id from project where key = 'DSPI' for key share`.execute(trx);
      const change = Promise.resolve(
        client(f.app, f.anna).patch('/projects/DSP', {
          version: await versionOf(),
          visibility: 'private',
        }),
      );
      await untilWaiting(1);
      await trx.commit().execute();
      expect((await change).status).toBe(200);
    } finally {
      await db.destroy();
    }
    await client(f.app, ewa)
      .post(`/issues/${ideaKey}/comments`, { body: 'Can the depot see it too?' })
      .expect(404);
  });

  it('waits for a write in flight on the Ideas before archiving the project, and before bringing it back', async () => {
    for (const act of ['archive', 'unarchive'] as const) {
      const db = connect(TEST_MIGRATION_URL);
      const trx = await db.startTransaction().execute();
      try {
        await sql`select id from project where key = 'DSPI' for key share`.execute(trx);
        const change = Promise.resolve(
          client(f.app, f.anna).post(`/projects/DSP/${act}`, { version: await versionOf() }),
        );
        await untilWaiting(1);
        await trx.commit().execute();
        expect((await change).status).toBe(200);
      } finally {
        await db.destroy();
      }
    }
  });

  it('refuses a comment that waited while the project went private', async () => {
    await client(f.app, f.anna)
      .patch('/projects/DSP', { version: await versionOf(), visibility: 'organisation' })
      .expect(200);
    const answer = await holdingProject(
      (trx) => sql`update project set visibility = 'private' where key = 'DSP'`.execute(trx),
      () => client(f.app, ewa).post(`/issues/${ideaKey}/comments`, { body: 'Seen at the gate.' }),
      'DSPI',
    );
    expect(answer.status).toBe(404);
  });
});
