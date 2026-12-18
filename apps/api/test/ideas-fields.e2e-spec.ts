import { HttpException } from '@nestjs/common';
import {
  type BoardField,
  boardFieldSchema,
  configChangePageSchema,
  customFieldSchema,
  groupIdeas,
  ideasBoardSchema,
  type Issue,
} from '@wilco/contracts';
import { sql } from 'kysely';
import { defineAbilityFor } from '../src/access/ability.js';
import type { Caller } from '../src/access/caller.js';
import { CustomFieldService } from '../src/fields/custom-field.service.js';
import { signInAs } from './support/auth.js';
import { auditRows, rows } from './support/db.js';
import { type Fleet, startFleet, uuidv7 } from './support/fleet.js';
import { client, type Person } from './support/http.js';
import { putIdea, startBoard, startDelivery } from './support/ideas.js';
import { sessionAccess } from './support/links.js';

// Fields added and changed from the Ideas board (Ideas design, "Permissions and visibility" › "Fields and options", "API"; plan task 5.2): anyone on the board adds a field and changes a board field's name and options; retiring, restoring, switching and any change to a shared field stay an Admin's. Anna K. is the Owner; Jan S. an organisation Member put on the board; Ewa N. an organisation Member off it.
describe('the fields of the Ideas board', () => {
  let f: Fleet;
  let jan: Person;
  let ewa: Person;
  let projectId: string;
  let ideaType: string;
  let region: BoardField;
  const as = (who: Person) => client(f.app, who);
  const boardOf = async (who: Person = f.anna) =>
    ideasBoardSchema.parse((await as(who).get('/ideas').expect(200)).body);
  const fieldOf = async (role: string) => {
    const found = (await boardOf()).fields.find((x) => x.role === role);
    if (!found) throw new Error(`The board has no ${role} field.`);
    return found;
  };
  const configVersion = async () =>
    (await as(f.anna).get('/projects/IDEA/settings').expect(200)).body.project
      .configVersion as number;
  const refused = (fields: Record<string, string>) => ({
    statusCode: 422,
    code: 'validation_failed',
    message: 'Some fields are not valid.',
    fields,
  });
  const sentBack = (options: BoardField['options']) =>
    options.map(({ id, label, color, retired }) => ({ id, label, color, retired }));
  const setValue = async (idea: Issue, fieldId: string, value: string) => {
    const now = (await as(f.anna).get(`/issues/${idea.key}`).expect(200)).body;
    await as(f.anna)
      .patch(`/issues/${idea.key}`, { version: now.version, customValues: { [fieldId]: value } })
      .expect(200);
  };

  beforeAll(async () => {
    f = await startFleet();
    jan = await signInAs(f.app, 'jan@example.com', 'Jan S.');
    ewa = await signInAs(f.app, 'ewa@example.com', 'Ewa N.');
    await startBoard(f);
    await startDelivery(f, 'DSP', 'Dispatch');
    await as(f.anna).put(`/projects/IDEA/members/${jan.userId}`, { role: 'Member' }).expect(200);
    projectId = (await rows(sql<{ id: string }>`select id from project where key = 'IDEA'`))[0]!.id;
    ideaType = (await as(f.anna).get('/projects/IDEA').expect(200)).body.types[0].id;
  });
  afterAll(() => f?.app.close());

  it('lets anyone on the board add a field: switched on in Ideas for Idea, in their view, recorded', async () => {
    const version = await configVersion();
    const entries = (await auditRows()).length;
    const anna = (await boardOf(f.anna)).view;
    const before = (await boardOf(jan)).view;
    region = boardFieldSchema.parse(
      (
        await as(jan)
          .post('/ideas/fields', {
            name: ' Region ',
            type: 'select',
            options: [
              { label: 'North', color: 'st-review' },
              { label: 'South', color: 'st-inqa' },
            ],
          })
          .expect(201)
      ).body,
    );
    expect(region).toMatchObject({
      name: 'Region',
      type: 'select',
      version: 1,
      retiredAt: null,
      look: null,
      role: null,
      optionRoles: {},
      shared: false,
    });
    expect(region.options.map((o) => [o.label, o.retired])).toEqual([
      ['North', false],
      ['South', false],
    ]);
    const board = await boardOf(jan);
    expect(board.fields.at(-1)).toEqual(region);
    // The adder's view gains the column (an own row made from the board's view); nobody else's changes.
    expect(board.view).toEqual({
      ...before,
      columns: [...before.columns, `field:${region.id}`],
      mine: true,
    });
    expect((await boardOf(f.anna)).view).toEqual(anna);
    expect(
      await rows(
        sql`select enabled, required, type_ids from custom_field_project where field_id = ${region.id}::uuid`,
      ),
    ).toEqual([{ enabled: true, required: false, type_ids: [ideaType] }]);
    expect(await configVersion()).toBe(version + 1);
    expect(
      (await auditRows())
        .slice(entries)
        .map((e) => [e.action, e.outcome, e.actor_id, e.target_type, e.target_id, e.details]),
    ).toEqual([
      [
        'custom_field_created',
        'success',
        jan.userId,
        'custom_field',
        region.id,
        { type: 'select' },
      ],
      [
        'project_field_changed',
        'success',
        jan.userId,
        'project',
        projectId,
        {
          fieldId: region.id,
          enabled: true,
          required: false,
          typeIds: [ideaType],
          fields: ['enabled', 'typeIds'],
        },
      ],
    ]);
    // The board's own history of its fields is in Settings › Changes.
    const changes = configChangePageSchema.parse(
      (await as(f.anna).get('/projects/IDEA/changes').expect(200)).body,
    );
    expect(changes.items[0]).toMatchObject({
      action: 'project_field_changed',
      subject: 'Region',
      enabled: true,
      actor: { id: jan.userId },
    });
  });

  it('adds a second field to the end of an own view, and never past sixty columns', async () => {
    const due = boardFieldSchema.parse(
      (await as(jan).post('/ideas/fields', { name: 'Due by', type: 'date' }).expect(201)).body,
    );
    expect((await boardOf(jan)).view.columns.slice(-2)).toEqual([
      `field:${region.id}`,
      `field:${due.id}`,
    ]);
    const full = Array.from({ length: 60 }, () => 'health');
    await rows(sql`update board_view set columns = ${full} where user_id = ${jan.userId}::uuid`);
    const more = boardFieldSchema.parse(
      (await as(jan).post('/ideas/fields', { name: 'Budget', type: 'number' }).expect(201)).body,
    );
    expect(more.name).toBe('Budget');
    expect(
      await rows(sql`select columns from board_view where user_id = ${jan.userId}::uuid`),
    ).toEqual([{ columns: full }]);
    await as(jan).delete('/ideas/view').expect(200);
  });

  it('refuses a name another active field has, and the rules of POST /fields, writing nothing', async () => {
    const entries = (await auditRows()).length;
    await as(jan)
      .post('/ideas/fields', { name: 'REGION', type: 'text' })
      .expect(422)
      .expect(refused({ name: 'taken' }));
    await as(jan)
      .post('/ideas/fields', {
        name: 'Notes',
        type: 'text',
        options: [{ label: 'A', color: 'st-todo' }],
      })
      .expect(422)
      .expect(refused({ options: 'invalid_value' }));
    await as(jan)
      .post('/ideas/fields', {
        name: 'Tier',
        type: 'select',
        options: [
          { label: 'Gold', color: 'st-todo' },
          { label: 'gold', color: 'st-done' },
        ],
      })
      .expect(422)
      .expect(refused({ options: 'taken' }));
    // No checkbox from the board.
    await as(jan).post('/ideas/fields', { name: 'Signed', type: 'checkbox' }).expect(422);
    expect((await auditRows()).length).toBe(entries);
  });

  it('refuses a person off the board with 403, recorded, before anything else', async () => {
    const entries = (await auditRows()).length;
    await as(ewa).post('/ideas/fields', { name: 'Tier', type: 'text' }).expect(403);
    await as(ewa)
      .patch(`/ideas/fields/${region.id}`, { version: region.version, name: 'Zone' })
      .expect(403);
    // A field not shown in Ideas, or none at all: the same 403, never a 404 that says what exists.
    await as(ewa)
      .patch('/ideas/fields/019aa0c0-0000-7000-8000-0000000000ee', { version: 1, name: 'Zone' })
      .expect(403);
    expect(
      (await auditRows())
        .slice(entries)
        .map((e) => [e.action, e.outcome, e.actor_id, e.target_type, e.target_id]),
    ).toEqual([
      ['custom_field_created', 'denied', ewa.userId, 'project', projectId],
      ['custom_field_changed', 'denied', ewa.userId, 'project', projectId],
      ['custom_field_changed', 'denied', ewa.userId, 'project', projectId],
    ]);
    expect((await boardOf()).fields.map((x) => x.name)).not.toContain('Tier');
  });

  it('refuses a token, which never changes configuration', async () => {
    const access = await sessionAccess(jan.userId);
    const caller: Caller = {
      ...access.caller,
      credential: { kind: 'token', id: await uuidv7(), scope: 'issues:write', projectIds: null },
      via: 'mcp',
    };
    const token = { ...access, caller, ability: defineAbilityFor(caller, access.bindings) };
    const fields = f.app.get(CustomFieldService);
    for (const work of [
      () => fields.createOnBoard(token, { name: 'Tier', type: 'text' }),
      () => fields.changeOnBoard(token, region.id, { version: region.version, name: 'Zone' }),
    ])
      await expect(work()).rejects.toSatisfy(
        (e: unknown) => e instanceof HttpException && e.getStatus() === 403,
      );
  });

  it('lets anyone on the board change a board field’s name and options; "Urgent" first leads the groups', async () => {
    const horizon = await fieldOf('horizon');
    const later = horizon.options.find((o) => horizon.optionRoles[o.id] === 'later')!;
    const idea = await putIdea(f, 'Weekly delivery summary for each customer');
    const other = await putIdea(f, 'Drivers can work a whole shift without signal');
    await setValue(other, horizon.id, later.id);
    const entries = (await auditRows()).length;
    const changed = boardFieldSchema.parse(
      (
        await as(jan)
          .patch(`/ideas/fields/${horizon.id}`, {
            version: horizon.version,
            options: [
              { label: 'Urgent', color: 'st-reopened', retired: false },
              ...sentBack(horizon.options),
            ],
          })
          .expect(200)
      ).body,
    );
    expect(changed.options.map((o) => o.label)).toEqual(['Urgent', 'Now', 'Next', 'Later']);
    // The role and the option roles stay: nothing finds a field or an option by its name.
    expect(changed).toMatchObject({ role: 'horizon', version: horizon.version + 1, shared: false });
    expect(changed.optionRoles).toEqual(horizon.optionRoles);
    expect(
      (await auditRows())
        .slice(entries)
        .map((e) => [e.action, e.actor_id, e.target_type, e.target_id]),
    ).toEqual([['custom_field_changed', jan.userId, 'custom_field', horizon.id]]);

    // An idea in the new option: its group leads the list, and so Briefing, which draws the list's groups.
    const urgent = changed.options[0]!;
    await setValue(idea, horizon.id, urgent.id);
    const board = await boardOf(jan);
    const groups = groupIdeas(board.items, `field:${horizon.id}`, board.fields, board.statuses);
    expect(groups.map((g) => g.name)).toEqual(['Urgent', 'Later']);

    // A rename by anyone on the board, the option retired while an idea holds it: grouped after the active ones.
    const renamed = boardFieldSchema.parse(
      (
        await as(jan)
          .patch(`/ideas/fields/${horizon.id}`, {
            version: changed.version,
            name: 'Horizon of the business',
            options: sentBack(changed.options).map((o) =>
              o.id === urgent.id ? { ...o, retired: true } : o,
            ),
          })
          .expect(200)
      ).body,
    );
    expect(renamed.name).toBe('Horizon of the business');
    const after = await boardOf(jan);
    expect(
      groupIdeas(after.items, `field:${horizon.id}`, after.fields, after.statuses).map(
        (g) => g.name,
      ),
    ).toEqual(['Later', 'Urgent']);
  });

  it('answers 409 version_conflict to a stale version, with the current one', async () => {
    const area = await fieldOf('area');
    await as(jan)
      .patch(`/ideas/fields/${area.id}`, { version: area.version, name: 'Product area' })
      .expect(200);
    await as(f.anna)
      .patch(`/ideas/fields/${area.id}`, { version: area.version, name: 'Area again' })
      .expect(409)
      .expect({
        statusCode: 409,
        code: 'version_conflict',
        message: 'This field has changed since you loaded it.',
        version: area.version + 1,
      });
  });

  it('answers 404 for a field not shown in Ideas: elsewhere, unknown or retired', async () => {
    const elsewhere = customFieldSchema.parse(
      (await as(f.anna).post('/fields', { name: 'Release train', type: 'select' }).expect(201))
        .body,
    );
    const notFound = { statusCode: 404, code: 'field_not_found', message: 'Field not found' };
    await as(jan)
      .patch(`/ideas/fields/${elsewhere.id}`, { version: 1, name: 'Train' })
      .expect(404)
      .expect(notFound);
    await as(jan)
      .patch('/ideas/fields/019aa0c0-0000-7000-8000-0000000000ee', { version: 1, name: 'Train' })
      .expect(404);
    await as(jan).patch('/ideas/fields/not-a-uuid', { version: 1, name: 'Train' }).expect(400);
    const goal = await fieldOf('goal');
    await as(f.anna).post(`/fields/${goal.id}/retire`, { version: goal.version }).expect(200);
    await as(jan)
      .patch(`/ideas/fields/${goal.id}`, { version: goal.version + 1, name: 'Aim' })
      .expect(404);
  });

  it('refuses any change to a field shared with another project with 409 field_shared, an Admin’s too', async () => {
    const dsp = (await as(f.anna).get('/projects/DSP/settings').expect(200)).body.project
      .configVersion as number;
    await as(f.anna)
      .put(`/projects/DSP/fields/${region.id}`, {
        version: dsp,
        enabled: true,
        required: false,
        typeIds: null,
      })
      .expect(200);
    const shared = (await boardOf()).fields.find((x) => x.id === region.id)!;
    expect(shared.shared).toBe(true);
    for (const who of [jan, f.anna])
      await as(who)
        .patch(`/ideas/fields/${region.id}`, { version: shared.version, name: 'Zone' })
        .expect(409)
        .expect({
          statusCode: 409,
          code: 'field_shared',
          message:
            'This field is shown in another project: an Admin changes it in the organisation’s settings.',
        });
    // Organisation settings still change it, for an Admin.
    await as(f.anna)
      .patch(`/fields/${region.id}`, { version: shared.version, name: 'Zone' })
      .expect(200);
  });

  it('keeps a field shared once it has a row in another project, switched off there or not', async () => {
    const zone = boardFieldSchema.parse(
      (
        await as(jan)
          .post('/ideas/fields', {
            name: 'Depot zone',
            type: 'select',
            options: [{ label: 'Inner', color: 'st-review' }],
          })
          .expect(201)
      ).body,
    );
    for (const enabled of [true, false]) {
      const dsp = (await as(f.anna).get('/projects/DSP/settings').expect(200)).body.project
        .configVersion as number;
      await as(f.anna)
        .put(`/projects/DSP/fields/${zone.id}`, {
          version: dsp,
          enabled,
          required: false,
          typeIds: null,
        })
        .expect(200);
    }
    const now = (await boardOf()).fields.find((x) => x.id === zone.id)!;
    expect(now.shared).toBe(true);
    for (const change of [
      { name: 'Zone' },
      { options: [{ ...sentBack(now.options)[0]!, label: 'Outer' }] },
    ])
      await as(jan)
        .patch(`/ideas/fields/${zone.id}`, { version: now.version, ...change })
        .expect(409)
        .expect((res) => expect(res.body.code).toBe('field_shared'));
  });

  it('keeps retiring, restoring and switching a field an Admin’s', async () => {
    const category = await fieldOf('category');
    await as(jan).post(`/fields/${category.id}/retire`, { version: category.version }).expect(403);
    await as(jan)
      .put(`/projects/IDEA/fields/${category.id}`, {
        version: await configVersion(),
        enabled: false,
        required: false,
        typeIds: null,
      })
      .expect(403);
    expect((await boardOf()).fields.some((x) => x.id === category.id)).toBe(true);
  });

  it('refuses both commands on an archived board with 409 project_archived', async () => {
    const area = await fieldOf('area');
    await as(f.anna)
      .post('/projects/IDEA/archive', { version: await configVersion() })
      .expect(200);
    try {
      const archived = {
        statusCode: 409,
        code: 'project_archived',
        message: 'This project is archived.',
      };
      await as(jan)
        .post('/ideas/fields', { name: 'Tier', type: 'text' })
        .expect(409)
        .expect(archived);
      await as(jan)
        .patch(`/ideas/fields/${area.id}`, { version: area.version, name: 'Zone' })
        .expect(409)
        .expect(archived);
    } finally {
      await as(f.anna)
        .post('/projects/IDEA/unarchive', { version: await configVersion() })
        .expect(200);
    }
  });

  it('answers 404 ideas_board_not_found while there is no board the caller reads', async () => {
    await rows(sql`update project set visibility = 'private' where key = 'IDEA'`);
    try {
      await as(ewa).post('/ideas/fields', { name: 'Tier', type: 'text' }).expect(404).expect({
        statusCode: 404,
        code: 'ideas_board_not_found',
        message: 'Ideas board not found',
      });
      await as(ewa)
        .patch(`/ideas/fields/${region.id}`, { version: 1, name: 'Tier' })
        .expect(404)
        .expect({
          statusCode: 404,
          code: 'ideas_board_not_found',
          message: 'Ideas board not found',
        });
    } finally {
      await rows(sql`update project set visibility = 'organisation_read' where key = 'IDEA'`);
    }
  });
});
