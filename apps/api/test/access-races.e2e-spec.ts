import { sql } from 'kysely';
import { connect, eventRows, one, rows, TEST_MIGRATION_URL, WRITE_WAITING } from './support/db.js';
import { createIssue, type Fleet, startFleet } from './support/fleet.js';
import { client } from './support/http.js';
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
  afterAll(() => f.app.close());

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
});
