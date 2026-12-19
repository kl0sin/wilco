import { issueSchema, projectSettingsSchema, type ProjectSettings } from '@wilco/contracts';
import { sql } from 'kysely';
import { auditRows, eventRows, one } from './support/db.js';
import { createIssue, type Fleet, startFleet } from './support/fleet.js';
import { client } from './support/http.js';

describe('issue types in project settings', () => {
  let f: Fleet;
  let current: ProjectSettings;
  let simTask: string; // a type of another project
  const as = () => client(f.app, f.anna);
  const parsed = (body: unknown) => (current = projectSettingsSchema.parse(body));
  const version = () => current.project.configVersion;
  const typeId = (name: string) => current.project.types.find((t) => t.name === name)?.id ?? '';
  const names = () => current.project.types.map((t) => t.name);
  const switchOf = (name: string) => current.fields.find((s) => s.field.name === name);
  // An organisation field switched on in Fleet for `typeIds`, made by hand: the field routes come with Task 10 and 11.
  const seedSwitch = async (name: string, typeIds: string[]) => {
    const field = await one(
      sql<{
        id: string;
      }>`insert into custom_field (org_id, name, type, position, created_by) select id, ${name}, 'text', 0, ${f.anna.userId} from organisation returning id`,
    );
    await one(
      sql`insert into custom_field_project (project_id, field_id, enabled, required, type_ids) values (${f.fleet.id}, ${field.id}, true, true, ${typeIds}::uuid[]) returning field_id`,
    );
    return field.id;
  };

  beforeAll(async () => {
    f = await startFleet();
    await as().post('/projects', { key: 'SIM', name: 'Simple', template: 'simple' }).expect(201);
    const sim = projectSettingsSchema.parse(
      (await as().get('/projects/SIM/settings').expect(200)).body,
    );
    simTask = sim.project.types[0]?.id ?? '';
    current = await f.settings();
  });
  afterAll(() => f?.app.close());

  it('adds a type at the end and records it', async () => {
    parsed(
      (
        await as()
          .post('/projects/FLT/types', {
            version: version(),
            name: 'Story',
            icon: 'task',
            level: 'standard',
          })
          .expect(200)
      ).body,
    );
    expect(names()).toEqual(['Task', 'Bug', 'Epic', 'Story']);
    expect(version()).toBe(2);
    expect(
      (await auditRows('issue_type_added')).map((e) => [e.outcome, e.target_id, e.details]),
    ).toEqual([['success', f.fleet.id, { typeId: typeId('Story') }]]);
  });
  it('refuses a name another active type has, in any case', async () => {
    const refused = await as()
      .post('/projects/FLT/types', {
        version: version(),
        name: 'story',
        icon: 'bug',
        level: 'standard',
      })
      .expect(422);
    expect(refused.body.fields).toEqual({ name: 'taken' });
    const renamed = await as()
      .patch(`/projects/FLT/types/${typeId('Bug')}`, { version: version(), name: 'STORY' })
      .expect(422);
    expect(renamed.body.fields).toEqual({ name: 'taken' });
  });
  it('renames and changes the icon, recording which fields changed, and keeps the old name in history', async () => {
    const issue = await createIssue(f, { title: 'Crash on resume', typeId: typeId('Bug') });
    await as()
      .patch(`/issues/${issue.key}`, { version: 1, typeId: typeId('Story') })
      .expect(200);
    parsed(
      (
        await as()
          .patch(`/projects/FLT/types/${typeId('Story')}`, {
            version: version(),
            name: 'User story',
            icon: 'epic',
          })
          .expect(200)
      ).body,
    );
    expect((await auditRows('issue_type_changed')).at(-1)?.details).toEqual({
      typeId: typeId('User story'),
      fields: ['name', 'icon'],
    });
    const [, change] = await eventRows(issue.id);
    expect([change?.old_display, change?.new_display]).toEqual(['Bug', 'Story']);
  });
  it('renames a type to its own name in another case, and writes nothing for the same values', async () => {
    parsed(
      (
        await as()
          .patch(`/projects/FLT/types/${typeId('User story')}`, {
            version: version(),
            name: 'User Story',
          })
          .expect(200)
      ).body,
    );
    parsed(
      (
        await as()
          .patch(`/projects/FLT/types/${typeId('User Story')}`, {
            version: version(),
            name: 'User story',
          })
          .expect(200)
      ).body,
    );
    const before = (await auditRows()).length;
    const at = version();
    parsed(
      (
        await as()
          .patch(`/projects/FLT/types/${typeId('User story')}`, {
            version: at,
            name: 'User story',
            icon: 'epic',
            level: 'standard',
          })
          .expect(200)
      ).body,
    );
    expect([version(), (await auditRows()).length]).toEqual([at, before]);
  });
  it('reorders with the whole active list, and refuses anything else', async () => {
    const ids = ['Bug', 'Task', 'Epic', 'User story'].map(typeId);
    parsed(
      (await as().put('/projects/FLT/types/order', { version: version(), ids }).expect(200)).body,
    );
    expect(names()).toEqual(['Bug', 'Task', 'Epic', 'User story']);
    expect((await auditRows('issue_types_reordered')).map((e) => e.details)).toEqual([{}]);
    for (const wrong of [ids.slice(1), [...ids, simTask], [...ids.slice(1), ids[1] ?? '']])
      expect(
        (
          await as()
            .put('/projects/FLT/types/order', { version: version(), ids: wrong })
            .expect(422)
        ).body.fields,
      ).toEqual({ ids: 'invalid_value' });
  });
  it('makes the first standard type the default for new issues', async () => {
    const issue = issueSchema.parse(
      (await as().post('/projects/FLT/issues', { title: 'Default type' }).expect(201)).body,
    );
    expect(issue.type.name).toBe('Bug');
  });
  it('refuses to retire a type in use without a destination, to itself, or into a type of the other level', async () => {
    const retire = (body: object) =>
      as().post(`/projects/FLT/types/${typeId('Bug')}/retire`, { version: version(), ...body });
    expect((await retire({}).expect(422)).body.fields).toEqual({ moveTo: 'required' });
    expect((await retire({ moveTo: typeId('Bug') }).expect(422)).body.fields).toEqual({
      moveTo: 'invalid_value',
    });
    // The path id in upper case is the same type: still a retire into itself.
    expect(
      (
        await as()
          .post(`/projects/FLT/types/${typeId('Bug').toUpperCase()}/retire`, {
            version: version(),
            moveTo: typeId('Bug'),
          })
          .expect(422)
      ).body.fields,
    ).toEqual({ moveTo: 'invalid_value' });
    expect((await retire({ moveTo: typeId('Epic') }).expect(422)).body.fields).toEqual({
      moveTo: 'invalid_value',
    });
    expect((await retire({ moveTo: simTask }).expect(422)).body.fields).toEqual({
      moveTo: 'unknown',
    });
    expect(
      (await retire({ moveTo: typeId('Task'), resolution: 'Duplicate' }).expect(422)).body.fields,
    ).toEqual({
      resolution: 'unrecognized_keys',
    });
  });
  it('refuses a level change while issues use the type', async () => {
    expect(
      (
        await as()
          .patch(`/projects/FLT/types/${typeId('Bug')}`, { version: version(), level: 'epic' })
          .expect(409)
      ).body,
    ).toEqual({ statusCode: 409, code: 'type_in_use', message: 'Issues use this issue type.' });
  });
  it('changes the level of a type nobody uses', async () => {
    parsed(
      (
        await as()
          .post('/projects/FLT/types', {
            version: version(),
            name: 'Theme',
            icon: 'epic',
            level: 'standard',
          })
          .expect(200)
      ).body,
    );
    parsed(
      (
        await as()
          .patch(`/projects/FLT/types/${typeId('Theme')}`, { version: version(), level: 'epic' })
          .expect(200)
      ).body,
    );
    expect(current.project.types.find((t) => t.name === 'Theme')?.level).toBe('epic');
    expect((await auditRows('issue_type_changed')).at(-1)?.details).toEqual({
      typeId: typeId('Theme'),
      fields: ['level'],
    });
  });
  it('retires a type, moves its issues with a history row each under the request of its audit entry', async () => {
    const issue = await createIssue(f, { title: 'Wrong totals', typeId: typeId('Bug') });
    const customer = await seedSwitch('Customer', [typeId('Bug')]);
    const both = await seedSwitch('Release note', [typeId('Bug'), typeId('Task')]);
    parsed(
      (
        await as()
          .post(`/projects/FLT/types/${typeId('Bug')}/retire`, {
            version: version(),
            moveTo: typeId('Task'),
          })
          .expect(200)
      ).body,
    );
    expect(names()).toEqual(['Task', 'Epic', 'User story', 'Theme']);
    const moved = issueSchema.parse((await as().get(`/issues/${issue.key}`).expect(200)).body);
    expect([moved.type.name, moved.version]).toEqual(['Task', 2]);
    const [entry] = (await auditRows('issue_type_retired')).slice(-1);
    const row = (await eventRows(issue.id)).at(-1);
    expect(row).toMatchObject({
      kind: 'field_changed',
      field_key: 'type',
      old_value: f.type('Bug').id,
      new_value: typeId('Task'),
      old_display: 'Bug',
      new_display: 'Task',
      meta: { reason: 'type_retired' },
      request_id: entry?.request_id,
    });
    expect(entry?.details).toEqual({
      typeId: f.type('Bug').id,
      movedTo: typeId('Task'),
      issuesMoved: 2,
    });
    // The switches shown for Bug follow its issues to Task, each with an entry under the same request.
    expect([switchOf('Customer')?.typeIds, switchOf('Release note')?.typeIds]).toEqual([
      [typeId('Task')],
      [typeId('Task')],
    ]);
    const switched = (await auditRows('project_field_changed')).filter(
      (e) => e.request_id === entry?.request_id,
    );
    expect(switched.map((e) => e.details)).toEqual(
      expect.arrayContaining([
        {
          fieldId: customer,
          enabled: true,
          required: true,
          typeIds: [typeId('Task')],
          fields: ['typeIds'],
        },
        {
          fieldId: both,
          enabled: true,
          required: true,
          typeIds: [typeId('Task')],
          fields: ['typeIds'],
        },
      ]),
    );
    expect(switched).toHaveLength(2);
  });
  it('retires a type nobody uses without a destination, switching off a field shown for it alone', async () => {
    parsed(
      (
        await as()
          .post('/projects/FLT/types', {
            version: version(),
            name: 'Spike',
            icon: 'task',
            level: 'standard',
          })
          .expect(200)
      ).body,
    );
    const due = await seedSwitch('Due', [typeId('Spike')]);
    parsed(
      (
        await as()
          .post(`/projects/FLT/types/${typeId('Spike')}/retire`, { version: version() })
          .expect(200)
      ).body,
    );
    expect((await auditRows('issue_type_retired')).at(-1)?.details).toMatchObject({
      movedTo: null,
      issuesMoved: 0,
    });
    expect(switchOf('Due')).toMatchObject({ enabled: false, required: true, typeIds: null });
    expect((await auditRows('project_field_changed')).at(-1)?.details).toEqual({
      fieldId: due,
      enabled: false,
      required: true,
      typeIds: null,
      fields: ['enabled', 'typeIds'],
    });
  });
  it('refuses a retired type as a destination, and adds a type under a retired name again', async () => {
    const spike = (await auditRows('issue_type_retired')).at(-1)?.details as { typeId: string };
    expect(
      (
        await as()
          .post(`/projects/FLT/types/${typeId('User story')}/retire`, {
            version: version(),
            moveTo: spike.typeId,
          })
          .expect(422)
      ).body.fields,
    ).toEqual({ moveTo: 'unknown' });
    parsed(
      (
        await as()
          .post('/projects/FLT/types', {
            version: version(),
            name: 'spike',
            icon: 'task',
            level: 'standard',
          })
          .expect(200)
      ).body,
    );
    expect(names()).toContain('spike');
  });
  it('retires a type nobody uses with a destination, dropping it from a field shown for it alone, as nothing moved', async () => {
    parsed(
      (
        await as()
          .post('/projects/FLT/types', {
            version: version(),
            name: 'Probe',
            icon: 'task',
            level: 'standard',
          })
          .expect(200)
      ).body,
    );
    const field = await seedSwitch('Due date', [typeId('Probe')]);
    parsed(
      (
        await as()
          .post(`/projects/FLT/types/${typeId('Probe')}/retire`, {
            version: version(),
            moveTo: typeId('Task'),
          })
          .expect(200)
      ).body,
    );
    expect((await auditRows('issue_type_retired')).at(-1)?.details).toMatchObject({
      movedTo: typeId('Task'),
      issuesMoved: 0,
    });
    expect(switchOf('Due date')).toMatchObject({ enabled: false, required: true, typeIds: null });
    expect((await auditRows('project_field_changed')).at(-1)?.details).toEqual({
      fieldId: field,
      enabled: false,
      required: true,
      typeIds: null,
      fields: ['enabled', 'typeIds'],
    });
  });
  it('keeps one standard type: the last cannot be retired or made an epic', async () => {
    for (const name of ['User story', 'spike'])
      parsed(
        (
          await as()
            .post(`/projects/FLT/types/${typeId(name)}/retire`, {
              version: version(),
              moveTo: typeId('Task'),
            })
            .expect(200)
        ).body,
      );
    expect(
      (
        await as()
          .post(`/projects/FLT/types/${typeId('Task')}/retire`, {
            version: version(),
            moveTo: typeId('Epic'),
          })
          .expect(409)
      ).body.code,
    ).toBe('last_standard_type');
    expect(
      (
        await as()
          .patch(`/projects/FLT/types/${typeId('Task')}`, { version: version(), level: 'epic' })
          .expect(409)
      ).body.code,
    ).toBe('last_standard_type');
  });
  it('answers 404 for a type of another project or a retired one, and 400 for a malformed id', async () => {
    for (const id of [f.type('Bug').id, simTask]) {
      expect(
        (
          await as()
            .patch(`/projects/FLT/types/${id}`, { version: version(), name: 'Back' })
            .expect(404)
        ).body.code,
      ).toBe('type_not_found');
      expect(
        (await as().post(`/projects/FLT/types/${id}/retire`, { version: version() }).expect(404))
          .body.code,
      ).toBe('type_not_found');
    }
    await as()
      .patch('/projects/FLT/types/not-a-uuid', { version: version(), name: 'X' })
      .expect(400);
  });
  it('refuses a Member with 403 and records it', async () => {
    const refused = await client(f.app, f.piotr)
      .post('/projects/FLT/types', {
        version: version(),
        name: 'Mine',
        icon: 'task',
        level: 'standard',
      })
      .expect(403);
    expect(refused.body.code).toBe('forbidden');
    expect((await auditRows('issue_type_added')).at(-1)).toMatchObject({
      outcome: 'denied',
      actor_id: f.piotr.userId,
    });
  });
  // Last: it fills the project.
  it('refuses a 101st active type', async () => {
    for (let n = current.project.types.length; n < 100; n += 1)
      parsed(
        (
          await as()
            .post('/projects/FLT/types', {
              version: version(),
              name: `Kind ${n}`,
              icon: 'task',
              level: 'standard',
            })
            .expect(200)
        ).body,
      );
    expect(current.project.types).toHaveLength(100);
    expect(
      (
        await as()
          .post('/projects/FLT/types', {
            version: version(),
            name: 'One more',
            icon: 'task',
            level: 'standard',
          })
          .expect(409)
      ).body,
    ).toEqual({
      statusCode: 409,
      code: 'too_many',
      message: 'A project has at most 100 issue types.',
    });
  });
});
