import {
  type CustomField,
  customFieldSchema,
  projectDetailSchema,
  projectSettingsSchema,
  type ProjectSettings,
} from '@wilco/contracts';
import { sql } from 'kysely';
import { auditRows, rows } from './support/db.js';
import { createIssue, type Fleet, startFleet } from './support/fleet.js';
import { client, type Person } from './support/http.js';

describe("a project's field switches", () => {
  let f: Fleet;
  let current: ProjectSettings;
  let customer: CustomField;
  let due: CustomField;
  let needsDesign: CustomField;
  let releaseNote: CustomField;
  let simTask: string; // a type of another project
  const as = (who: Person) => client(f.app, who);
  const parsed = (body: unknown) => (current = projectSettingsSchema.parse(body));
  const version = () => current.project.configVersion;
  const typeId = (name: string) => current.project.types.find((t) => t.name === name)?.id ?? '';
  const switchOf = (id: string) => current.fields.find((s) => s.field.id === id);
  const put = (fieldId: string, body: object, who: Person = f.anna) =>
    as(who).put(`/projects/FLT/fields/${fieldId}`, { version: version(), ...body });
  const define = async (body: object) =>
    customFieldSchema.parse((await as(f.anna).post('/fields', body).expect(201)).body);
  const stored = (fieldId: string) =>
    rows<{ enabled: boolean; required: boolean; type_ids: string[] | null }>(
      sql`select enabled, required, type_ids from custom_field_project where project_id = ${f.fleet.id} and field_id = ${fieldId}`,
    );

  beforeAll(async () => {
    f = await startFleet();
    await as(f.anna)
      .post('/projects', { key: 'SIM', name: 'Simple', template: 'simple' })
      .expect(201);
    const sim = projectSettingsSchema.parse(
      (await as(f.anna).get('/projects/SIM/settings').expect(200)).body,
    );
    simTask = sim.project.types[0]?.id ?? '';
    customer = await define({
      name: 'Customer',
      type: 'select',
      options: [{ label: 'Northwind', color: 'st-review' }],
    });
    due = await define({ name: 'Due', type: 'date' });
    needsDesign = await define({ name: 'Needs design', type: 'checkbox' });
    releaseNote = await define({ name: 'Release note', type: 'text' });
    current = await f.settings();
  });
  afterAll(() => f?.app.close());

  it('lists every organisation field as off before a project switches it on', () => {
    expect(current.fields.map((s) => [s.field.name, s.enabled, s.required, s.typeIds])).toEqual([
      ['Customer', false, false, null],
      ['Due', false, false, null],
      ['Needs design', false, false, null],
      ['Release note', false, false, null],
    ]);
  });

  it('switches a field on for every type and lists it in the project detail', async () => {
    parsed(
      (await put(customer.id, { enabled: true, required: false, typeIds: null }).expect(200)).body,
    );
    expect(switchOf(customer.id)).toMatchObject({ enabled: true, required: false, typeIds: null });
    expect(version()).toBe(2);
    expect(
      projectDetailSchema
        .parse((await as(f.piotr).get('/projects/FLT').expect(200)).body)
        .fields.map((x) => x.name),
    ).toEqual(['Customer']);
    expect(
      (await auditRows('project_field_changed')).map((e) => [e.outcome, e.target_id, e.details]),
    ).toEqual([
      [
        'success',
        f.fleet.id,
        {
          fieldId: customer.id,
          enabled: true,
          required: false,
          typeIds: null,
          fields: ['enabled'],
        },
      ],
    ]);
  });

  it('shows it for chosen types and makes it required, a type repeated in any case once', async () => {
    const bug = typeId('Bug');
    parsed(
      (
        await put(due.id, {
          enabled: true,
          required: true,
          typeIds: [bug, bug.toUpperCase()],
        }).expect(200)
      ).body,
    );
    expect(switchOf(due.id)).toMatchObject({ enabled: true, required: true, typeIds: [bug] });
    const detail = projectDetailSchema.parse(
      (await as(f.anna).get('/projects/FLT').expect(200)).body,
    );
    expect(detail.fields.find((x) => x.id === due.id)).toMatchObject({
      required: true,
      typeIds: [bug],
    });
    expect((await auditRows('project_field_changed')).at(-1)?.details).toEqual({
      fieldId: due.id,
      enabled: true,
      required: true,
      typeIds: [bug],
      fields: ['enabled', 'required', 'typeIds'],
    });
  });

  it('refuses types of another project or retired ones, and required on a checkbox', async () => {
    const before = version();
    expect(
      (await put(due.id, { enabled: true, required: true, typeIds: [simTask] }).expect(422)).body
        .fields,
    ).toEqual({ typeIds: 'unknown' });
    parsed(
      (
        await as(f.anna)
          .post('/projects/FLT/types', {
            version: version(),
            name: 'Chore',
            icon: 'task',
            level: 'standard',
          })
          .expect(200)
      ).body,
    );
    const chore = typeId('Chore');
    parsed(
      (
        await as(f.anna)
          .post(`/projects/FLT/types/${chore}/retire`, { version: version() })
          .expect(200)
      ).body,
    );
    expect(
      (
        await put(due.id, {
          enabled: true,
          required: true,
          typeIds: [typeId('Bug'), chore],
        }).expect(422)
      ).body.fields,
    ).toEqual({ typeIds: 'unknown' });
    expect(
      (await put(needsDesign.id, { enabled: true, required: true, typeIds: null }).expect(422)).body
        .fields,
    ).toEqual({ required: 'invalid_value' });
    expect(
      (await put(due.id, { enabled: true, required: true, typeIds: [] }).expect(422)).body.fields,
    ).toEqual({ typeIds: 'too_small' });
    // Only the type's add and retire moved the version.
    expect((await f.version()) - before).toBe(2);
    expect(switchOf(due.id)).toMatchObject({ typeIds: [typeId('Bug')] });
  });

  it('keeps the switch row when a field is switched off', async () => {
    parsed(
      (await put(customer.id, { enabled: false, required: false, typeIds: null }).expect(200)).body,
    );
    expect(switchOf(customer.id)).toMatchObject({ enabled: false, required: false, typeIds: null });
    expect(await stored(customer.id)).toEqual([
      { enabled: false, required: false, type_ids: null },
    ]);
    expect(
      projectDetailSchema
        .parse((await as(f.anna).get('/projects/FLT').expect(200)).body)
        .fields.map((x) => x.name),
    ).toEqual(['Due']);
  });

  it('writes nothing for the same switch again, its types in another order, or a field never switched on sent as off', async () => {
    parsed(
      (
        await put(releaseNote.id, {
          enabled: true,
          required: false,
          typeIds: [typeId('Task'), typeId('Bug')],
        }).expect(200)
      ).body,
    );
    const before = [version(), (await auditRows()).length];
    parsed(
      (
        await put(releaseNote.id, {
          enabled: true,
          required: false,
          typeIds: [typeId('Bug'), typeId('Task')],
        }).expect(200)
      ).body,
    );
    parsed(
      (await put(customer.id, { enabled: false, required: false, typeIds: null }).expect(200)).body,
    );
    parsed(
      (await put(needsDesign.id, { enabled: false, required: false, typeIds: null }).expect(200))
        .body,
    );
    expect([version(), (await auditRows()).length]).toEqual(before);
    expect(await stored(needsDesign.id)).toEqual([]);
  });

  it('refuses a retired field and an unknown one with 404', async () => {
    const field = await define({ name: 'Legacy id', type: 'text' });
    await as(f.anna).post(`/fields/${field.id}/retire`, { version: 1 }).expect(200);
    for (const id of [field.id, '019aa0c0-0000-7000-8000-0000000000ff'])
      expect(
        (await put(id, { enabled: true, required: false, typeIds: null }).expect(404)).body.code,
      ).toBe('field_not_found');
    await as(f.anna)
      .put('/projects/FLT/fields/not-a-uuid', {
        version: version(),
        enabled: true,
        required: false,
        typeIds: null,
      })
      .expect(400);
  });

  it('refuses a stale version with the current one', async () => {
    const refused = await as(f.anna)
      .put(`/projects/FLT/fields/${customer.id}`, {
        version: version() - 1,
        enabled: true,
        required: false,
        typeIds: null,
      })
      .expect(409);
    expect(refused.body).toMatchObject({ code: 'version_conflict', version: version() });
  });

  it('refuses a Member with 403 and records it', async () => {
    const before = (await auditRows()).length;
    await put(customer.id, { enabled: true, required: false, typeIds: null }, f.piotr).expect(403);
    expect(
      (await auditRows()).slice(before).map((e) => [e.action, e.outcome, e.target_id, e.details]),
    ).toEqual([['project_field_changed', 'denied', f.fleet.id, { fieldId: customer.id }]]);
  });

  it('moves a switch shown for a retired type to the type its issues went to, and switches it off when no type is left', async () => {
    // Due is shown for Bug and an issue is a Bug: retiring Bug into Task moves the switch with it.
    await createIssue(f, { title: 'Sync stalls', typeId: typeId('Bug') });
    parsed(
      (
        await as(f.anna)
          .post('/projects/FLT/types', {
            version: version(),
            name: 'Spike',
            icon: 'task',
            level: 'standard',
          })
          .expect(200)
      ).body,
    );
    parsed(
      (
        await put(customer.id, {
          enabled: true,
          required: false,
          typeIds: [typeId('Spike')],
        }).expect(200)
      ).body,
    );
    parsed(
      (
        await as(f.anna)
          .post(`/projects/FLT/types/${typeId('Bug')}/retire`, {
            version: version(),
            moveTo: typeId('Task'),
          })
          .expect(200)
      ).body,
    );
    expect(switchOf(due.id)).toMatchObject({ enabled: true, typeIds: [typeId('Task')] });
    // Release note was shown for Task and Bug: Task once.
    expect(switchOf(releaseNote.id)).toMatchObject({ enabled: true, typeIds: [typeId('Task')] });
    // Customer is shown for Spike alone, which nobody uses: retired, it switches Customer off and keeps its required setting.
    parsed(
      (
        await as(f.anna)
          .post(`/projects/FLT/types/${typeId('Spike')}/retire`, { version: version() })
          .expect(200)
      ).body,
    );
    expect(switchOf(customer.id)).toMatchObject({ enabled: false, required: false, typeIds: null });
    expect((await auditRows('project_field_changed')).at(-1)?.details).toEqual({
      fieldId: customer.id,
      enabled: false,
      required: false,
      typeIds: null,
      fields: ['enabled', 'typeIds'],
    });
    // Every stored switch sent back as it is passes and writes nothing.
    const before = [version(), (await auditRows()).length];
    for (const s of current.fields)
      parsed(
        (
          await put(s.field.id, {
            enabled: s.enabled,
            required: s.required,
            typeIds: s.typeIds,
          }).expect(200)
        ).body,
      );
    expect([version(), (await auditRows()).length]).toEqual(before);
  });
});
