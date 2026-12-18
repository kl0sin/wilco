import {
  type ConfigChangePage,
  configChangePageSchema,
  customFieldSchema,
  projectSettingsSchema,
  type ProjectSettings,
} from '@wilco/contracts';
import { sql } from 'kysely';
import { signInAs } from './support/auth.js';
import { auditRows, one } from './support/db.js';
import { type Fleet, startFleet } from './support/fleet.js';
import { client, type Person } from './support/http.js';

describe("the changes list of a project's settings", () => {
  let f: Fleet;
  let current: ProjectSettings;
  const as = (who: Person) => client(f.app, who);
  const parsed = (body: unknown) => (current = projectSettingsSchema.parse(body));
  const version = () => current.project.configVersion;
  const typeId = (name: string) => current.project.types.find((t) => t.name === name)?.id ?? '';
  const statusId = (name: string) =>
    current.project.statuses.find((s) => s.name === name)?.id ?? '';
  const page = async (cursor?: string, who: Person = f.piotr): Promise<ConfigChangePage> =>
    configChangePageSchema.parse(
      (
        await as(who)
          .get(`/projects/FLT/changes${cursor === undefined ? '' : `?cursor=${cursor}`}`)
          .expect(200)
      ).body,
    );
  const cursorOf = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

  beforeAll(async () => {
    f = await startFleet();
    current = await f.settings();
  });
  afterAll(() => f?.app.close());

  it("lists the project's configuration changes newest first, with names looked up now", async () => {
    // Anna renames Bug to Defect, retires In QA into Done, switches Customer on; Piotr's refused rename is not listed.
    parsed(
      (
        await as(f.anna)
          .patch(`/projects/FLT/types/${typeId('Bug')}`, { version: version(), name: 'Defect' })
          .expect(200)
      ).body,
    );
    await as(f.piotr)
      .patch(`/projects/FLT/types/${typeId('Task')}`, { version: version(), name: 'Chore' })
      .expect(403);
    parsed(
      (
        await as(f.anna)
          .post(`/projects/FLT/statuses/${statusId('In QA')}/retire`, {
            version: version(),
            moveTo: statusId('Done'),
          })
          .expect(200)
      ).body,
    );
    const customer = customFieldSchema.parse(
      (await as(f.anna).post('/fields', { name: 'Customer', type: 'text' }).expect(201)).body,
    );
    parsed(
      (
        await as(f.anna)
          .put(`/projects/FLT/fields/${customer.id}`, {
            version: version(),
            enabled: true,
            required: false,
            typeIds: null,
          })
          .expect(200)
      ).body,
    );
    const changes = await page();
    expect(
      changes.items.map((c) => [
        c.action,
        c.actor?.name,
        c.subject,
        c.movedTo,
        c.fields,
        c.enabled,
      ]),
    ).toEqual([
      ['project_field_changed', 'Anna K.', 'Customer', null, ['enabled'], true],
      ['status_retired', 'Anna K.', 'In QA', 'Done', [], null],
      ['issue_type_changed', 'Anna K.', 'Defect', null, ['name'], null],
      ['project_created', 'Anna K.', null, null, [], null],
    ]);
    expect(changes.items[0]).toMatchObject({
      actor: { id: f.anna.userId, name: 'Anna K.', image: null },
      from: null,
      to: null,
    });
    expect(changes.nextCursor).toBeNull();
  });

  it('reads a subject that does not exist any more, or belongs elsewhere, as null', async () => {
    await as(f.anna)
      .post('/projects', { key: 'SIM', name: 'Simple', template: 'simple' })
      .expect(201);
    const sim = projectSettingsSchema.parse(
      (await as(f.anna).get('/projects/SIM/settings').expect(200)).body,
    );
    // Entries naming a status of another project and one of no project, as an entry for a row long gone would read.
    for (const statusId of [sim.project.statuses[0]?.id, '019aa0c0-0000-7000-8000-0000000000ff'])
      await one(
        sql`insert into audit_log (org_id, actor_id, actor_kind, via, action, target_type, target_id, outcome, request_id, details)
          select o.id, ${f.anna.userId}, 'user', 'web', 'status_changed', 'project', ${f.fleet.id}, 'success', uuidv7(), ${JSON.stringify({ statusId, fields: ['name'] })}::jsonb
          from organisation o returning id`,
      );
    expect((await page()).items.slice(0, 2)).toMatchObject([
      { action: 'status_changed', subject: null, fields: ['name'] },
      { action: 'status_changed', subject: null, fields: ['name'] },
    ]);
  });

  it('pages 30 at a time with a cursor', async () => {
    for (let n = 1; n <= 31; n++)
      parsed(
        (
          await as(f.anna)
            .patch(`/projects/FLT/types/${current.project.types[0]?.id}`, {
              version: version(),
              name: `Task ${n}`,
            })
            .expect(200)
        ).body,
      );
    const first = await page();
    expect(first.items).toHaveLength(30);
    expect(first.items[0]?.subject).toBe('Task 31');
    // Names now: every rename of the type reads its current name.
    expect(new Set(first.items.map((c) => c.subject))).toEqual(new Set(['Task 31']));
    expect(first.nextCursor).not.toBeNull();
    const second = await page(first.nextCursor ?? '');
    expect(second.items.map((c) => c.action)).toEqual([
      'issue_type_changed',
      'status_changed',
      'status_changed',
      'project_field_changed',
      'status_retired',
      'issue_type_changed',
      'project_created',
    ]);
    expect(second.nextCursor).toBeNull();
  });

  it('shows no refusal and no member change', async () => {
    const before = await page();
    const jan = await signInAs(f.app, 'jan@example.com', 'Jan S.');
    await as(f.anna).put(`/projects/FLT/members/${jan.userId}`, { role: 'Admin' }).expect(200);
    await as(f.piotr).post('/projects/FLT/archive', { version: version() }).expect(403);
    expect((await auditRows('project_archived')).map((e) => e.outcome)).toEqual(['denied']);
    expect(await page()).toEqual(before);
  });

  it('reads visibility changes with from and to', async () => {
    parsed(
      (
        await as(f.anna)
          .patch('/projects/FLT', { version: version(), visibility: 'private' })
          .expect(200)
      ).body,
    );
    parsed(
      (
        await as(f.anna)
          .patch('/projects/FLT', { version: version(), visibility: 'organisation' })
          .expect(200)
      ).body,
    );
    expect(
      (await page(undefined, f.anna)).items
        .slice(0, 2)
        .map((c) => [c.action, c.from, c.to, c.subject]),
    ).toEqual([
      ['project_visibility_changed', 'private', 'organisation', null],
      ['project_visibility_changed', 'organisation', 'private', null],
    ]);
  });

  it('answers a hidden project like a missing one, and refuses a malformed cursor', async () => {
    await as(f.anna)
      .post('/projects', { key: 'SEC', name: 'Secret', template: 'simple', visibility: 'private' })
      .expect(201);
    const before = (await auditRows()).length;
    const hidden = await as(f.piotr).get('/projects/SEC/changes').expect(404);
    const missing = await as(f.piotr).get('/projects/NOPE/changes').expect(404);
    expect(hidden.body).toEqual(missing.body);
    expect(hidden.body.code).toBe('project_not_found');
    expect((await auditRows()).length).toBe(before);
    for (const cursor of [
      'abc',
      cursorOf(['x']),
      cursorOf([1]),
      cursorOf(['1', '2']),
      cursorOf(['0']),
    ])
      expect(
        (await as(f.piotr).get(`/projects/FLT/changes?cursor=${cursor}`).expect(400)).body.code,
      ).toBe('invalid_cursor');
    await as(f.piotr)
      .get(`/projects/FLT/changes?cursor=${'a'.repeat(101)}`)
      .expect(400);
    // A well-formed cursor of another project's entry is a bare audit id: the list stays this project's.
    const sec = (await auditRows('project_created')).at(-1);
    // SEC's entry is newer than every one of FLT, so the page after it is FLT's first page.
    expect(await page(cursorOf([sec?.id]))).toEqual(await page());
  });

  it('says which part of a field switch changed and the Required it set; an entry written before the parts says only the switch (flow scan 2026-12-18)', async () => {
    current = await f.settings();
    const reason = customFieldSchema.parse(
      (await as(f.anna).post('/fields', { name: 'Return reason', type: 'text' }).expect(201)).body,
    );
    const type = current.project.types[0]?.id ?? '';
    const put = async (body: object) =>
      parsed(
        (
          await as(f.anna)
            .put(`/projects/FLT/fields/${reason.id}`, {
              version: version(),
              enabled: true,
              required: false,
              typeIds: null,
              ...body,
            })
            .expect(200)
        ).body,
      );
    await put({});
    await put({ required: true });
    await put({ required: false });
    await put({ typeIds: [type] });
    await put({ enabled: false, typeIds: [type] });
    // An entry from before the parts were recorded: the state after it, nothing about what changed.
    await one(
      sql`insert into audit_log (org_id, actor_id, actor_kind, via, action, target_type, target_id, outcome, request_id, details)
        select o.id, ${f.anna.userId}, 'user', 'web', 'project_field_changed', 'project', ${f.fleet.id}, 'success', uuidv7(), ${JSON.stringify({ fieldId: reason.id, enabled: true, required: true, typeIds: null })}::jsonb
        from organisation o returning id`,
    );
    const changes = (await page()).items.slice(0, 6);
    expect(changes.map((c) => [c.action, c.subject, c.fields, c.enabled, c.required])).toEqual([
      ['project_field_changed', 'Return reason', [], true, true],
      ['project_field_changed', 'Return reason', ['enabled'], false, false],
      ['project_field_changed', 'Return reason', ['typeIds'], true, false],
      ['project_field_changed', 'Return reason', ['required'], true, false],
      ['project_field_changed', 'Return reason', ['required'], true, true],
      ['project_field_changed', 'Return reason', ['enabled'], true, false],
    ]);
  });
});
