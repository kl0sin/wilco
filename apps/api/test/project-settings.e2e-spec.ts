import { projectSettingsSchema } from '@wilco/contracts';
import { type KyselyPlugin, sql } from 'kysely';
import { defineAbilityFor, type CallerBinding } from '../src/access/ability.js';
import type { Caller } from '../src/access/caller.js';
import type { AuditLogService } from '../src/audit/audit-log.service.js';
import { createDb } from '../src/db/create-db.js';
import type { DB } from '../src/db/db.types.js';
import { ProjectSettingsService } from '../src/projects/project-settings.service.js';
import { signInAs } from './support/auth.js';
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
import { client, type Person } from './support/http.js';

describe('project settings: read, general, visibility, archive', () => {
  let f: Fleet;
  let tom: Person; // organisation Member, no binding
  const as = (who: Person) => client(f.app, who);

  beforeAll(async () => {
    f = await startFleet();
    tom = await signInAs(f.app, 'tom@example.com', 'Tom R.');
  });
  afterAll(() => f.app.close());

  it('reads the settings for any reader: no fields yet, nothing in use', async () => {
    const read = await f.settings(f.piotr);
    expect(read.project).toMatchObject({
      key: 'FLT',
      configVersion: 1,
      archivedAt: null,
      role: 'Member',
    });
    expect(read.inUse).toEqual({ statuses: [], types: [] });
    expect(read.fields).toEqual([]);
  });
  it('renames and describes the project, bumps the version once and records which fields changed', async () => {
    const before = (await auditRows()).length;
    const answer = projectSettingsSchema.parse(
      (
        await as(f.anna)
          .patch('/projects/FLT', {
            version: 1,
            name: '  Fleet app ',
            description: 'Tablets for drivers',
          })
          .expect(200)
      ).body,
    );
    expect(answer.project).toMatchObject({
      name: 'Fleet app',
      description: 'Tablets for drivers',
      configVersion: 2,
    });
    const entries = (await auditRows()).slice(before);
    expect(
      entries.map((e) => [e.action, e.outcome, e.target_type, e.target_id, e.details]),
    ).toEqual([
      ['project_updated', 'success', 'project', f.fleet.id, { fields: ['name', 'description'] }],
    ]);
  });
  it('writes nothing for the same values again', async () => {
    const before = (await auditRows()).length;
    const answer = projectSettingsSchema.parse(
      (await as(f.anna).patch('/projects/FLT', { version: 2, name: 'Fleet app' }).expect(200)).body,
    );
    expect(answer.project.configVersion).toBe(2);
    expect((await auditRows()).length).toBe(before);
  });
  it('clears the description with an empty one', async () => {
    const answer = projectSettingsSchema.parse(
      (await as(f.anna).patch('/projects/FLT', { version: 2, description: '' }).expect(200)).body,
    );
    expect(answer.project.description).toBeNull();
  });
  it('refuses an edit based on an old version and says which is current', async () => {
    const refused = await as(f.anna)
      .patch('/projects/FLT', { version: 1, name: 'Old' })
      .expect(409);
    expect(refused.body).toEqual({
      statusCode: 409,
      code: 'version_conflict',
      message: 'This configuration has changed since you loaded it.',
      version: 3,
    });
  });
  it('lets only one of two changes from the same version through', async () => {
    const results = await Promise.all([
      as(f.anna).patch('/projects/FLT', { version: 3, name: 'Fleet A' }),
      as(f.anna).patch('/projects/FLT', { version: 3, name: 'Fleet B' }),
    ]);
    expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual([200, 409]);
  });
  it('refuses a reader without administer with 403 and records it', async () => {
    const before = (await auditRows()).length;
    const refused = await as(f.piotr)
      .patch('/projects/FLT', { version: 4, name: 'Mine' })
      .expect(403);
    expect(refused.body.code).toBe('forbidden');
    expect((await auditRows()).slice(before).map((e) => [e.action, e.outcome, e.actor_id])).toEqual(
      [['project_updated', 'denied', f.piotr.userId]],
    );
  });
  it('answers a hidden project like a missing one on every settings route, and records nothing', async () => {
    await as(f.anna)
      .post('/projects', { key: 'SEC', name: 'Secret', template: 'simple', visibility: 'private' })
      .expect(201);
    const before = (await auditRows()).length;
    // Each body valid, so the answer is the project's and not the body check's.
    const id = await uuidv7();
    const name = { version: 1, name: 'Parked' };
    for (const [method, path, body] of [
      ['get', '/projects/SEC/settings', {}],
      ['patch', '/projects/SEC', { version: 1 }],
      ['post', '/projects/SEC/archive', { version: 1 }],
      ['post', '/projects/SEC/unarchive', { version: 1 }],
      ['post', '/projects/SEC/types', { ...name, icon: 'task', level: 'standard' }],
      ['put', '/projects/SEC/types/order', { version: 1, ids: [id] }],
      ['patch', `/projects/SEC/types/${id}`, name],
      ['post', `/projects/SEC/types/${id}/retire`, { version: 1, moveTo: id }],
      ['post', '/projects/SEC/statuses', { ...name, category: 'todo', color: 'st-todo' }],
      ['put', '/projects/SEC/statuses/order', { version: 1, ids: [id] }],
      ['patch', `/projects/SEC/statuses/${id}`, name],
      ['post', `/projects/SEC/statuses/${id}/retire`, { version: 1, moveTo: id }],
      ['put', '/projects/SEC/workflow', { version: 1, targets: [{ toStatusId: id, from: 'any' }] }],
    ] as const) {
      const send = (p: string) => (method === 'get' ? as(tom).get(p) : as(tom)[method](p, body));
      const hidden = await send(path);
      const missing = await send(path.replace('SEC', 'NOPE'));
      expect([hidden.status, hidden.body.code, hidden.body]).toEqual([
        404,
        'project_not_found',
        missing.body,
      ]);
    }
    expect((await auditRows()).length).toBe(before);
  });
  it('makes the project private and back, recording from and to, and Tom stops and starts reading it', async () => {
    await as(tom).get('/projects/FLT').expect(200);
    const version = await f.version();
    await as(f.anna).patch('/projects/FLT', { version, visibility: 'private' }).expect(200);
    await as(tom).get('/projects/FLT').expect(404);
    await as(f.anna)
      .patch('/projects/FLT', { version: version + 1, visibility: 'organisation' })
      .expect(200);
    await as(tom).get('/projects/FLT').expect(200);
    expect((await auditRows('project_visibility_changed')).map((e) => e.details)).toEqual([
      { from: 'organisation', to: 'private' },
      { from: 'private', to: 'organisation' },
    ]);
  });
  it('archives: read-only for settings and issues, readable, then unarchives', async () => {
    let version = await f.version();
    const archived = projectSettingsSchema.parse(
      (await as(f.anna).post('/projects/FLT/archive', { version }).expect(200)).body,
    );
    expect(archived.project.archivedAt).not.toBeNull();
    version = archived.project.configVersion;
    expect(
      (await as(f.anna).patch('/projects/FLT', { version, name: 'X' }).expect(409)).body.code,
    ).toBe('project_archived');
    expect(
      (await as(f.anna).post('/projects/FLT/archive', { version }).expect(409)).body.code,
    ).toBe('project_archived');
    expect(
      (await as(f.anna).post('/projects/FLT/issues', { title: 'Too late' }).expect(409)).body.code,
    ).toBe('project_archived');
    await as(f.piotr).get('/projects/FLT/settings').expect(200);
    const back = projectSettingsSchema.parse(
      (await as(f.anna).post('/projects/FLT/unarchive', { version }).expect(200)).body,
    );
    expect(back.project.archivedAt).toBeNull();
    expect(
      (
        await as(f.anna)
          .post('/projects/FLT/unarchive', { version: back.project.configVersion })
          .expect(409)
      ).body.code,
    ).toBe('project_not_archived');
    expect(
      (await auditRows())
        .filter((e) => e.action.startsWith('project_') && e.action.endsWith('archived'))
        .map((e) => [e.action, e.outcome]),
    ).toEqual([
      ['project_archived', 'success'],
      ['project_unarchived', 'success'],
    ]);
  });
  it('keeps member commands working on an archived project', async () => {
    const configVersion = await f.version();
    await as(f.anna).post('/projects/FLT/archive', { version: configVersion }).expect(200);
    await as(f.anna).put(`/projects/FLT/members/${tom.userId}`, { role: 'Viewer' }).expect(200);
    await as(f.anna)
      .post('/projects/FLT/unarchive', { version: configVersion + 1 })
      .expect(200);
  });
  it('makes a settings command wait for an issue command in flight', async () => {
    const db = connect(TEST_MIGRATION_URL);
    const trx = await db.startTransaction().execute();
    try {
      await sql`select id from project where key = 'FLT' for key share`.execute(trx);
      const configVersion = await f.version();
      const change = as(f.anna)
        .patch('/projects/FLT', { version: configVersion, name: 'Fleet' })
        .then((r) => r.status);
      await untilWaiting(1);
      await trx.commit().execute();
      expect(await change).toBe(200);
    } finally {
      await db.destroy();
    }
  });
  it('refuses a caller disabled while the command waited with 403, as an issue command does, and writes nothing', async () => {
    await as(f.anna).put(`/projects/FLT/members/${tom.userId}`, { role: 'Admin' }).expect(200);
    const configVersion = await f.version();
    const db = connect(TEST_MIGRATION_URL);
    const trx = await db.startTransaction().execute();
    try {
      await sql`select id from project where key = 'FLT' for update`.execute(trx);
      const change = as(tom)
        .patch('/projects/FLT', { version: configVersion, name: 'Tom fleet' })
        .then((r) => r);
      await untilWaiting(1);
      await sql`update "user" set disabled_at = now() where id = ${tom.userId}`.execute(trx);
      await trx.commit().execute();
      expect((await change).body).toMatchObject({ statusCode: 403, code: 'forbidden' });
      expect(await f.version()).toBe(configVersion);
    } finally {
      await db.destroy();
      await rows(sql`update "user" set disabled_at = null where id = ${tom.userId}`);
      await as(f.anna).put(`/projects/FLT/members/${tom.userId}`, { role: 'Viewer' }).expect(200);
    }
  });
  it('lists as in use only the active statuses and types that live issues are in', async () => {
    const issue = await createIssue(f, { title: 'Tablet reboots on dock' });
    const read = await f.settings();
    expect(read.inUse).toEqual({ statuses: [issue.status.id], types: [issue.type.id] });
    // Retired by hand with the issue still in them: a state the product never leaves (a retire moves every live issue), read as not in use.
    await rows(sql`update status set retired_at = now() where id = ${issue.status.id}`);
    await rows(sql`update issue_type set retired_at = now() where id = ${issue.type.id}`);
    try {
      expect((await f.settings()).inUse).toEqual({ statuses: [], types: [] });
    } finally {
      await rows(sql`update status set retired_at = null where id = ${issue.status.id}`);
      await rows(sql`update issue_type set retired_at = null where id = ${issue.type.id}`);
    }
  });
  it('reads a project and its settings in one snapshot, so a visibility change between them is never a 500', async () => {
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
    // Makes Fleet private the moment the first read answers: between the visibility check and the settings reads.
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
      const service = new ProjectSettingsService(db, {} as AuditLogService);
      const read = await service.read(
        { caller, ability: defineAbilityFor(caller, bindings), bindings },
        'FLT',
      );
      expect([flipped, read.project.visibility, read.project.role]).toEqual([
        true,
        'organisation',
        'Member',
      ]);
    } finally {
      await db.destroy();
      await rows(sql`update project set visibility = 'organisation' where key = 'FLT'`);
    }
  });
  it.each([
    ['an empty name', { name: '  ' }, { name: 'too_small' }],
    [
      'a description of 201 characters',
      { description: 'x'.repeat(201) },
      { description: 'too_big' },
    ],
    ['an unknown visibility', { visibility: 'public' }, { visibility: 'invalid_value' }],
    ['a key', { key: 'FLX' }, { key: 'unrecognized_keys' }],
  ])('refuses %s', async (_name, body, fields) => {
    const configVersion = await f.version();
    const refused = await as(f.anna)
      .patch('/projects/FLT', { version: configVersion, ...body })
      .expect(422);
    expect(refused.body.fields).toEqual(fields);
  });
});
