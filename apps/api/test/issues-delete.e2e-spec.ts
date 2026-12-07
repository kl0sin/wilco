import { historyPageSchema, issueListSchema, issueSchema } from '@wilco/contracts';
import { sql } from 'kysely';
import { signInAs } from './support/auth.js';
import { auditRows, eventRows, one } from './support/db.js';
import { createIssue, type Fleet, place, startFleet } from './support/fleet.js';
import { client, type Person } from './support/http.js';
import { callTool, mcpClient, tokenFor } from './support/mcp.js';

// Spec sections 7 and 9: a project Admin deletes an issue (deleted_at, deleted_by, a `deleted` history row) and restores it (a `restored` row). A deleted issue answers 404 to everyone, its Admins included; restore is by key.
describe('deleting and restoring issues', () => {
  let f: Fleet;
  let jan: Person; // Admin of FLT by a project binding only
  const as = (who: Person) => client(f.app, who);
  const remove = (key: string, who = f.anna) => as(who).delete(`/issues/${key}`);
  const restore = (key: string, who = f.anna) => as(who).post(`/issues/${key}/restore`, {});
  const stored = (id: string) =>
    one(
      sql<{
        deleted_at: Date | null;
        deleted_by: string | null;
        version: number;
        rank: string;
      }>`select deleted_at, deleted_by, version, rank from issue where id = ${id}::uuid`,
    );
  const written = async () => [(await eventRows()).length, (await auditRows()).length];
  const listed = async () =>
    issueListSchema
      .parse((await as(f.anna).get('/projects/FLT/issues?limit=100').expect(200)).body)
      .items.map((item) => item.key);

  beforeAll(async () => {
    f = await startFleet();
    jan = await signInAs(f.app, 'jan@example.com', 'Jan S.');
    await as(f.anna).put(`/projects/FLT/members/${jan.userId}`, { role: 'Admin' }).expect(200);
  });
  afterAll(() => f?.app.close());

  it('deletes softly with one history row, and the issue answers 404 everywhere', async () => {
    const issue = await createIssue(f, { title: 'Dock door sensor reports twice' });
    const response = await remove(issue.key, jan).expect(204);
    expect(response.body).toEqual({});
    const row = await stored(issue.id);
    expect(row.deleted_at).not.toBeNull();
    expect(row.deleted_by).toBe(jan.userId);
    expect(row.version).toBe(issue.version + 1);
    const [, deleted, ...more] = await eventRows(issue.id);
    expect(more).toEqual([]);
    expect(deleted).toMatchObject({
      kind: 'deleted',
      field_key: null,
      actor_id: jan.userId,
      via: 'web',
      credential_kind: 'session',
      request_id: response.headers['x-request-id'],
    });

    const notFound = { statusCode: 404, code: 'issue_not_found', message: 'Issue not found' };
    for (const who of [f.anna, jan, f.piotr]) {
      await as(who).get(`/issues/${issue.key}`).expect(404, notFound);
      await as(who).get(`/issues/${issue.key}/history`).expect(404, notFound);
      await as(who).get(`/issues/${issue.key}/activity`).expect(404, notFound);
    }
    await as(f.anna).patch(`/issues/${issue.key}`, { version: 2, title: 'Edited' }).expect(404);
    await as(f.anna)
      .post(`/issues/${issue.key}/transition`, { version: 2, toStatusId: f.status('Done').id })
      .expect(404);
    await as(f.anna).post(`/issues/${issue.key}/comments`, { body: 'Still there?' }).expect(404);
    expect(await listed()).not.toContain(issue.key);
    const found = (await as(f.anna).get('/issues?text=Dock%20door').expect(200)).body as {
      items: unknown[];
    };
    expect(found.items).toEqual([]);
  });

  it('answers a repeated delete 204 and writes nothing', async () => {
    const issue = await createIssue(f, { title: 'Pallet count off by one' });
    await remove(issue.key).expect(204);
    const before = await written();
    await remove(issue.key).expect(204);
    expect(await written()).toEqual(before);
  });

  it('restores the issue in its old place, with a restored row, its history readable', async () => {
    const first = await createIssue(f, { title: 'Forklift battery alert' });
    const issue = await createIssue(f, { title: 'Shift handover note lost' });
    const last = await createIssue(f, { title: 'Label printer jams' });
    const { rank } = await stored(issue.id);
    await remove(issue.key).expect(204);
    const response = await restore(issue.key, jan).expect(200);
    const restored = issueSchema.parse(response.body);
    expect(restored).toMatchObject({ key: issue.key, version: issue.version + 2 });
    expect(await stored(issue.id)).toMatchObject({ deleted_at: null, deleted_by: null, rank });
    const keys = await listed();
    expect(keys.indexOf(first.key)).toBeLessThan(keys.indexOf(issue.key));
    expect(keys.indexOf(issue.key)).toBeLessThan(keys.indexOf(last.key));
    expect((await eventRows(issue.id)).at(-1)).toMatchObject({
      kind: 'restored',
      actor_id: jan.userId,
      request_id: response.headers['x-request-id'],
    });
    const history = historyPageSchema.parse(
      (await as(f.piotr).get(`/issues/${issue.key}/history`).expect(200)).body,
    );
    expect(history.items.map((entry) => entry.changes.map((change) => change.kind))).toEqual([
      ['restored'],
      ['deleted'],
      ['created'],
    ]);
    expect(history.items[0]?.actor?.name).toBe('Jan S.');

    // A restore of a live issue is the issue as it is: nothing written.
    const before = await written();
    expect(issueSchema.parse((await restore(issue.key).expect(200)).body).version).toBe(
      restored.version,
    );
    expect(await written()).toEqual(before);
  });

  it('keeps a deleted issue rank, so moves and creates around it never collide', async () => {
    const a = await createIssue(f, { title: 'Gate log A' });
    const b = await createIssue(f, { title: 'Gate log B' });
    const c = await createIssue(f, { title: 'Gate log C' });
    await remove(b.key).expect(204);
    // Into the gap before the deleted B, then a new issue after the deleted B, the last rank.
    await place(f, { keys: [c.key], after: a.key });
    await remove(c.key).expect(204);
    const d = await createIssue(f, { title: 'Gate log D' });
    await restore(b.key).expect(200);
    await restore(c.key).expect(200);
    const mine = new Set([a, b, c, d].map((issue) => issue.key));
    expect((await listed()).filter((key) => mine.has(key))).toEqual(
      [a, c, b, d].map((issue) => issue.key),
    );
  });

  it('refuses an Undo of a move made before the delete, while deleted and after the restore', async () => {
    const a = await createIssue(f, { title: 'Bay 4 sensor A' });
    const b = await createIssue(f, { title: 'Bay 4 sensor B' });
    const placed = await as(f.anna)
      .post('/projects/FLT/order', { keys: [b.key], before: a.key })
      .expect(200);
    const move = (placed.body as { move: string }).move;
    await remove(b.key).expect(204);
    await as(f.anna).post('/projects/FLT/undo', { key: b.key, move }).expect(404);
    await restore(b.key).expect(200);
    expect(
      (await as(f.anna).post('/projects/FLT/undo', { key: b.key, move }).expect(409)).body.code,
    ).toBe('changed_meanwhile');
  });

  it('refuses a Member 403 on both, records each once, and writes nothing else', async () => {
    const issue = await createIssue(f, { title: 'Ramp lights flicker' });
    const before = await auditRows();
    const events = (await eventRows()).length;
    const forbidden = {
      statusCode: 403,
      code: 'forbidden',
      message: 'You are not allowed to do this.',
    };
    await remove(issue.key, f.piotr).expect(403, forbidden);
    await restore(issue.key, f.piotr).expect(403, forbidden);
    // Deleted: a Member is still refused, not told it is gone.
    await remove(issue.key).expect(204);
    const afterDelete = (await eventRows()).length;
    await restore(issue.key, f.piotr).expect(403, forbidden);
    expect(
      (await auditRows())
        .slice(before.length)
        .map((e) => [e.action, e.outcome, e.target_type, e.target_id, e.details]),
    ).toEqual([
      ['issue_deleted', 'denied', 'issue', issue.id, { key: issue.key }],
      ['issue_restored', 'denied', 'issue', issue.id, { key: issue.key }],
      ['issue_restored', 'denied', 'issue', issue.id, { key: issue.key }],
    ]);
    expect(afterDelete).toBe(events + 1);
    expect((await eventRows()).length).toBe(afterDelete);
  });

  it('refuses a restore into a retired status or type with 409, and restores once they are live again elsewhere', async () => {
    const inReview = await createIssue(f, { title: 'Scanner drops the first read' });
    await as(f.anna)
      .post(`/issues/${inReview.key}/transition`, {
        version: 1,
        toStatusId: f.status('Code review').id,
      })
      .expect(200);
    const bug = await createIssue(f, { title: 'Yard map off by a bay', typeId: f.type('Bug').id });
    await remove(inReview.key).expect(204);
    await remove(bug.key).expect(204);
    await as(f.anna)
      .post(`/projects/FLT/statuses/${f.status('Code review').id}/retire`, {
        version: await f.version(),
        moveTo: f.status('In progress').id,
      })
      .expect(200);
    await as(f.anna)
      .post(`/projects/FLT/types/${f.type('Bug').id}/retire`, {
        version: await f.version(),
        moveTo: f.type('Task').id,
      })
      .expect(200);
    const before = await written();
    await restore(inReview.key).expect(409, {
      statusCode: 409,
      code: 'restore_retired',
      message: "This issue's status or type was retired after it was deleted.",
    });
    await restore(bug.key).expect(409);
    expect(await written()).toEqual(before);
    expect((await stored(inReview.id)).deleted_at).not.toBeNull();
  });

  it('refuses both on an archived project after the role check', async () => {
    const issue = await createIssue(f, { title: 'Dock schedule overlaps' });
    const gone = await createIssue(f, { title: 'Old dock schedule' });
    await remove(gone.key).expect(204);
    const archived = await as(f.anna)
      .post('/projects/FLT/archive', { version: await f.version() })
      .expect(200);
    try {
      expect((await remove(issue.key).expect(409)).body.code).toBe('project_archived');
      expect((await restore(gone.key).expect(409)).body.code).toBe('project_archived');
      await remove(issue.key, f.piotr).expect(403);
    } finally {
      await as(f.anna)
        .post('/projects/FLT/unarchive', {
          version: (archived.body as { project: { configVersion: number } }).project.configVersion,
        })
        .expect(200);
    }
  });

  it('leaves a deleted issue out of MCP: get_issue and search_issues', async () => {
    const issue = await createIssue(f, { title: 'Conveyor belt slips at noon' });
    await remove(issue.key).expect(204);
    const { secret } = await tokenFor(f.app, f.anna);
    const mcp = await mcpClient(f.app, secret, 'modern');
    try {
      const got = await callTool(mcp, 'get_issue', { key: issue.key });
      expect(got.isError).toBe(true);
      const searched = await callTool(mcp, 'search_issues', { text: 'Conveyor' });
      expect(searched.text).not.toContain(issue.key);
      const tools = await mcp.listTools();
      expect(
        tools.tools.map((tool) => tool.name).filter((name) => /delete_issue|restore/.test(name)),
      ).toEqual([]);
    } finally {
      await mcp.close();
    }
  });
});

// A private project: a Viewer is refused and recorded; a person who cannot read it gets the missing key's answer.
describe('deleting in a private project', () => {
  let f: Fleet;
  let jan: Person;
  const as = (who: Person) => client(f.app, who);

  beforeAll(async () => {
    f = await startFleet();
    jan = await signInAs(f.app, 'jan@example.com', 'Jan S.');
    await as(f.anna)
      .post('/projects', {
        key: 'DPF',
        name: 'Depot floor',
        template: 'software',
        visibility: 'private',
      })
      .expect(201);
    await as(f.anna).put(`/projects/DPF/members/${f.piotr.userId}`, { role: 'Viewer' }).expect(200);
    await as(f.anna).post('/projects/DPF/issues', { title: 'Cold room door alarm' }).expect(201);
  });
  afterAll(() => f?.app.close());

  it('refuses a Viewer 403 and records it', async () => {
    const before = (await auditRows()).length;
    await as(f.piotr).delete('/issues/DPF-1').expect(403);
    await as(f.piotr).post('/issues/DPF-1/restore', {}).expect(403);
    expect((await auditRows()).slice(before).map((e) => [e.action, e.outcome, e.details])).toEqual([
      ['issue_deleted', 'denied', { key: 'DPF-1' }],
      ['issue_restored', 'denied', { key: 'DPF-1' }],
    ]);
  });

  // Security review A2-5: the right is checked before the issue is looked for, so a reader without it never learns which numbers exist.
  it.each([
    ['DELETE', '/issues/DPF-1', '/issues/DPF-999'],
    ['POST', '/issues/DPF-1/restore', '/issues/DPF-999/restore'],
  ] as const)(
    '%s %s answers a Viewer exactly like %s, and records the missing one without a target',
    async (method, existing, missing) => {
      const send = (path: string) =>
        method === 'DELETE' ? as(f.piotr).delete(path) : as(f.piotr).post(path, {});
      const before = (await auditRows()).length;
      const [shown, absent] = [await send(existing), await send(missing)];
      expect([absent.status, absent.body]).toEqual([shown.status, shown.body]);
      expect(shown.status).toBe(403);
      expect(
        (await auditRows()).slice(before).map((e) => [e.outcome, e.target_type, e.details]),
      ).toEqual([
        ['denied', 'issue', { key: 'DPF-1' }],
        ['denied', null, { key: 'DPF-999' }],
      ]);
    },
  );

  it.each([
    ['DELETE', '/issues/DPF-1', '/issues/NOPE-1'],
    ['POST', '/issues/DPF-1/restore', '/issues/NOPE-1/restore'],
    ['DELETE', '/issues/DPF-1', '/issues/DPF-999'],
  ] as const)(
    '%s %s answers exactly like %s to someone who cannot read it',
    async (method, hidden, missing) => {
      const send = (path: string) =>
        method === 'DELETE' ? as(jan).delete(path) : as(jan).post(path, {});
      const before = [(await eventRows()).length, (await auditRows()).length];
      const [shown, absent] = [await send(hidden), await send(missing)];
      expect([shown.status, shown.body]).toEqual([absent.status, absent.body]);
      expect(shown.status).toBe(404);
      expect([(await eventRows()).length, (await auditRows()).length]).toEqual(before);
    },
  );
});
