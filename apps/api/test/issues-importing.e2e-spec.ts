import { sql } from 'kysely';
import { auditRows, eventRows, one, rows, TEST_APP_URL } from './support/db.js';
import { createIssue, type Fleet, startFleet, uuidv7 } from './support/fleet.js';
import { client } from './support/http.js';
import { callTool, mcpClient, tokenFor } from './support/mcp.js';

const importing = (on: boolean) =>
  rows(
    sql`update project set importing_since = ${on ? sql`now()` : null} where key = 'FLT'`,
    TEST_APP_URL,
  );

describe('a project being imported', () => {
  let f: Fleet;
  beforeAll(async () => {
    f = await startFleet();
    await createIssue(f, { title: 'Berth list' }); // FLT-1, made before the import started
  });
  afterAll(() => f.app.close());

  it('lets the application role set the lock by a column grant of its own', async () => {
    expect(
      await rows(
        sql<{ ok: boolean }>`
      select has_column_privilege(current_user, 'project', 'importing_since', 'UPDATE') as ok,
             -- information_schema shows table-level grants per column too; only the column's own ACL proves the named grant.
             (select array_to_string(attacl, ',') like '%' || current_user || '=w/%' from pg_attribute
              where attrelid = 'project'::regclass and attname = 'importing_since') as named`,
        TEST_APP_URL,
      ),
    ).toEqual([{ ok: true, named: true }]);
  });

  it('refuses a new issue while the project is being imported, and writes nothing', async () => {
    await importing(true);
    const before = await eventRows();
    const answer = await client(f.app, f.anna)
      .post('/projects/FLT/issues', { title: 'Harbour sync' })
      .expect(409);
    expect(answer.body).toEqual({
      statusCode: 409,
      code: 'project_importing',
      message: 'This project is being imported and takes no new issues until the import ends.',
    });
    expect(await eventRows()).toEqual(before);
    expect(
      await one(sql<{ n: number }>`select next_issue_number as n from project where key = 'FLT'`),
    ).toEqual({ n: 2 });
    expect(await auditRows('issue_created')).toEqual([]);
  });

  it('still lets an existing issue be edited and moved', async () => {
    const issue = await client(f.app, f.anna).get('/issues/FLT-1').expect(200);
    await client(f.app, f.anna)
      .patch('/issues/FLT-1', { version: issue.body.version, title: 'Berth list for Harbour' })
      .expect(200);
    await client(f.app, f.anna)
      .post('/issues/FLT-1/transition', {
        version: issue.body.version + 1,
        toStatusId: f.status('In progress').id,
      })
      .expect(200);
  });

  it('tells an assistant to try again later', async () => {
    const token = await tokenFor(f.app, f.anna, { scope: 'issues:write' });
    const mcp = await mcpClient(f.app, token.secret, 'modern', 'Claude Code');
    try {
      const result = await callTool(mcp, 'create_issue', { project: 'FLT', title: 'Harbour sync' });
      expect(result.isError).toBe(true);
      expect(result.text).toContain('Try again once the import has finished.');
    } finally {
      await mcp.close();
    }
  });

  it('takes new issues again once the import has ended, after the numbers it holds', async () => {
    await importing(false);
    expect((await createIssue(f, { title: 'Harbour sync' })).key).toBe('FLT-2');
  });

  it('still answers a create repeated with the same id with the issue it made, and writes nothing', async () => {
    const body = { id: await uuidv7(), title: 'Answer lost before the import' };
    const first = await client(f.app, f.anna).post('/projects/FLT/issues', body).expect(201);
    await importing(true);
    try {
      const before = await eventRows();
      const again = await client(f.app, f.anna).post('/projects/FLT/issues', body).expect(200);
      expect(again.body).toEqual(first.body);
      expect(await eventRows()).toEqual(before);
    } finally {
      await importing(false);
    }
  });
});
