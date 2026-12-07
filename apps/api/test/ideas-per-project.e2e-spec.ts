import { type Issue, ideasBoardSchema, issueSchema, projectSettingsSchema } from '@wilco/contracts';
import { sql } from 'kysely';
import { signInAs } from './support/auth.js';
import { auditRows, one, rows } from './support/db.js';
import { type Fleet, startFleet } from './support/fleet.js';
import { client, type Person } from './support/http.js';
import { startBoard, startDelivery, startIdeasOf } from './support/ideas.js';
import { callTool, mcpClient, tokenFor } from './support/mcp.js';

// A project's own Ideas through the API (Ideas per project design, "Keys", "Fields", "The API", "Starting"; plan tasks 1.2, 1.4 to 1.7). Dispatch (DSP) is the organisation's, Jan S. bound Member and Olek B. bound Viewer on it; Ewa N. holds no binding; Anna K. is the Owner. Its Ideas, DSPI, holds no binding of its own.
describe('a project’s own Ideas', () => {
  let f: Fleet;
  let jan: Person;
  let olek: Person;
  let ewa: Person;
  const as = (who: Person) => client(f.app, who);
  const versionOf = async (key: string) =>
    projectSettingsSchema.parse(
      (await as(f.anna).get(`/projects/${key}/settings`).expect(200)).body,
    ).project.configVersion;
  const row = (key: string) =>
    one(
      sql<{
        name: string;
        visibility: string;
        archived: boolean;
        version: number;
      }>`select name, visibility, archived_at is not null as archived, config_version as version from project where key = ${key}`,
    );

  beforeAll(async () => {
    f = await startFleet();
    jan = await signInAs(f.app, 'jan@example.com', 'Jan S.');
    olek = await signInAs(f.app, 'olek@example.com', 'Olek B.');
    ewa = await signInAs(f.app, 'ewa@example.com', 'Ewa N.');
    await startBoard(f);
    await startDelivery(f, 'DSP', 'Dispatch');
    await startDelivery(f, 'DPF', 'Depot floor');
    await as(f.anna).put(`/projects/DSP/members/${jan.userId}`, { role: 'Member' }).expect(200);
    await as(f.anna).put(`/projects/DSP/members/${olek.userId}`, { role: 'Viewer' }).expect(200);
  });
  afterAll(() => f?.app.close());

  describe('starting', () => {
    it('is a project Admin’s: a Member or a reader gets a recorded 403, a missing key 404', async () => {
      for (const who of [jan, olek, ewa])
        await as(who).post('/projects/DSP/ideas').expect(403).expect({
          statusCode: 403,
          code: 'forbidden',
          message: 'You are not allowed to do this.',
        });
      expect(
        (await auditRows('ideas_started')).map((entry) => [entry.outcome, entry.actor_id]),
      ).toEqual([
        ['denied', jan.userId],
        ['denied', olek.userId],
        ['denied', ewa.userId],
      ]);
      await as(f.anna).post('/projects/NOPE/ideas').expect(404).expect({
        statusCode: 404,
        code: 'project_not_found',
        message: 'Project not found',
      });
    });

    it('makes DSPI with the project’s name and visibility, no binding, the template’s rows and the organisation’s fields by role', async () => {
      const started = await as(f.anna).post('/projects/DSP/ideas').expect(201);
      expect(started.body).toEqual({ key: 'DSPI', version: expect.any(Number) });
      expect(await row('DSPI')).toMatchObject({
        name: 'Dispatch',
        visibility: 'organisation',
        archived: false,
      });
      expect(
        await rows(
          sql`select 1 from role_binding where scope_id = (select id from project where key = 'DSPI')`,
        ),
      ).toEqual([]);
      const roles = (key: string) =>
        rows(
          sql<{ role: string; field_id: string; look: string | null; option_roles: unknown }>`
            select s.role, s.field_id, s.look, s.option_roles from custom_field_project s join project p on p.id = s.project_id
            where p.key = ${key} and s.role is not null order by s.role`,
        );
      expect(await roles('DSPI')).toEqual(await roles('IDEA'));
      expect(await rows(sql`select name from custom_field where name like '% (Ideas)'`)).toEqual(
        [],
      );
      const board = ideasBoardSchema.parse(
        (await as(jan).get('/projects/DSP/ideas').expect(200)).body,
      );
      expect(board.statuses.map((s) => s.name)).toEqual([
        'New, waiting to be looked at',
        'Being worked out',
        'Being built',
        'Shipped',
        'Not doing',
      ]);
      expect(board.project).toEqual({ key: 'DSPI', name: 'Dispatch', archived: false });
      const audit = await auditRows('ideas_started');
      expect(audit.at(-1)).toMatchObject({
        outcome: 'success',
        actor_id: f.anna.userId,
        target_type: 'project',
        details: { key: 'DSPI' },
      });
    });

    it('answers a live one 200 unchanged', async () => {
      const version = await versionOf('DSPI');
      await as(f.anna).post('/projects/DSP/ideas').expect(200).expect({ key: 'DSPI', version });
      await as(f.anna).post('/projects/DSPI/ideas').expect(200).expect({ key: 'DSPI', version });
    });

    it('takes the next free key, cuts a long one to ten characters, and says when none is free', async () => {
      await as(f.anna)
        .post('/projects', { key: 'DPFI', name: 'Depot floor inbound', template: 'software' })
        .expect(201);
      await as(f.anna)
        .post('/projects/DPF/ideas')
        .expect(201)
        .expect((answer) => expect(answer.body.key).toBe('DPFI2'));
      await startDelivery(f, 'WAREHOUSE1', 'Warehouse one');
      await as(f.anna)
        .post('/projects/WAREHOUSE1/ideas')
        .expect(201)
        .expect((answer) => expect(answer.body.key).toBe('WAREHOUSEI'));
      await startDelivery(f, 'RT', 'Routes');
      for (const end of ['I', 'I2', 'I3', 'I4', 'I5', 'I6', 'I7', 'I8', 'I9'])
        await startDelivery(f, `RT${end}`, `Routes ${end}`);
      await as(f.anna).post('/projects/RT/ideas').expect(409).expect({
        statusCode: 409,
        code: 'ideas_key_taken',
        message: "No key is free for Routes's ideas.",
      });
    });

    it('gives one board to two starts at once', async () => {
      await startDelivery(f, 'YRD', 'Yard');
      const answers = await Promise.all([
        as(f.anna).post('/projects/YRD/ideas'),
        as(f.anna).post('/projects/YRD/ideas'),
      ]);
      expect(answers.map((a) => a.status).toSorted((a, b) => a - b)).toEqual([200, 201]);
      expect(answers.map((a) => a.body.key)).toEqual(['YRDI', 'YRDI']);
      expect(
        await rows(
          sql`select key from project where parent_id = (select id from project where key = 'YRD')`,
        ),
      ).toEqual([{ key: 'YRDI' }]);
    });

    it('undoes by archiving: the project then has no Ideas, and starting again brings them back with a new version', async () => {
      await startDelivery(f, 'UND', 'Undo yard');
      await startIdeasOf(f, 'UND');
      await as(f.anna)
        .post('/projects/UNDI/archive', { version: await versionOf('UNDI') })
        .expect(200);
      for (const key of ['UND', 'UNDI'])
        await as(f.anna)
          .get(`/projects/${key}/ideas`)
          .expect(key === 'UND' ? 404 : 200)
          .expect((answer) => {
            if (key === 'UND')
              expect(answer.body).toEqual({
                statusCode: 404,
                code: 'ideas_board_not_found',
                message: 'Ideas board not found',
              });
          });
      const before = (await row('UNDI')).version;
      const started = (await auditRows('ideas_started')).length;
      await as(f.anna)
        .post('/projects/UND/ideas')
        .expect(200)
        .expect({ key: 'UNDI', version: before + 1 });
      const audit = await auditRows('ideas_started');
      expect([audit.length, audit.at(-1)]).toMatchObject([
        started + 1,
        { outcome: 'success', actor_id: f.anna.userId, details: { key: 'UNDI' } },
      ]);
      await as(f.anna).get('/projects/UND/ideas').expect(200);
    });

    it('refuses an archived project with 409 project_archived', async () => {
      await startDelivery(f, 'OLD', 'Old depot');
      await as(f.anna)
        .post('/projects/OLD/archive', { version: await versionOf('OLD') })
        .expect(200);
      await as(f.anna)
        .post('/projects/OLD/ideas')
        .expect(409)
        .expect((answer) => expect(answer.body.code).toBe('project_archived'));
    });
  });

  describe('the keyed routes', () => {
    let idea: Issue;
    beforeAll(async () => {
      idea = issueSchema.parse(
        (
          await as(jan)
            .post('/projects/DSPI/issues', { title: 'Drivers swap rounds in the app' })
            .expect(201)
        ).body,
      );
    });

    it('serve the same board by the project’s key and by the Ideas’ own, and the organisation’s by IDEA as /ideas does', async () => {
      const byProject = (await as(jan).get('/projects/DSP/ideas').expect(200)).body;
      expect((await as(jan).get('/projects/DSPI/ideas').expect(200)).body).toEqual(byProject);
      expect(byProject.items.map((item: { key: string }) => item.key)).toEqual([idea.key]);
      expect(idea.key).toBe('DSPI-1');
      expect((await as(f.piotr).get('/projects/IDEA/ideas').expect(200)).body).toEqual(
        (await as(f.piotr).get('/ideas').expect(200)).body,
      );
      expect((await as(jan).get(`/ideas/${idea.key}`).expect(200)).body).toMatchObject({
        latestUpdate: null,
      });
    });

    it('put the role on the project on its Ideas: Member and Admin on the board, Viewer and Ewa N. by the organisation as the matrix says', async () => {
      const you = async (who: Person) =>
        ideasBoardSchema.parse((await as(who).get('/projects/DSP/ideas').expect(200)).body).you;
      expect(await you(jan)).toEqual({ onBoard: true, admin: false });
      expect(await you(olek)).toEqual({ onBoard: true, admin: false });
      expect(await you(ewa)).toEqual({ onBoard: true, admin: false });
      expect(await you(f.anna)).toEqual({ onBoard: true, admin: true });
    });

    it('answer 404 project_not_found for a missing key and ideas_board_not_found for a project without Ideas', async () => {
      await as(jan).get('/projects/NOPE/ideas').expect(404).expect({
        statusCode: 404,
        code: 'project_not_found',
        message: 'Project not found',
      });
      await startDelivery(f, 'BAY', 'Loading bay');
      await as(jan).get('/projects/BAY/ideas').expect(404).expect({
        statusCode: 404,
        code: 'ideas_board_not_found',
        message: 'Ideas board not found',
      });
      await as(jan)
        .put('/projects/BAY/ideas/view', { columns: [], group: 'stage', sort: 'rank' })
        .expect(404);
    });

    it('keep a person’s view, the board’s default and the board’s fields on the board the key names', async () => {
      const view = { columns: [], group: 'health', sort: 'title' };
      await as(jan)
        .put('/projects/DSP/ideas/view', view)
        .expect(200)
        .expect({ ...view, mine: true });
      expect(
        ideasBoardSchema.parse((await as(jan).get('/projects/DSPI/ideas').expect(200)).body).view,
      ).toMatchObject({ ...view, mine: true });
      expect(ideasBoardSchema.parse((await as(jan).get('/ideas').expect(200)).body).view.mine).toBe(
        false,
      );
      await as(jan).delete('/projects/DSPI/ideas/view').expect(200);
      await as(jan).put('/projects/DSP/ideas/view/default', view).expect(200);
      await as(ewa).put('/projects/DSP/ideas/view/default', view).expect(200);
      const field = (
        await as(jan)
          .post('/projects/DSP/ideas/fields', { name: 'Dispatch desk', type: 'text' })
          .expect(201)
      ).body as { id: string; version: number };
      await as(jan)
        .patch(`/projects/DSPI/ideas/fields/${field.id}`, { version: field.version, name: 'Desk' })
        .expect(200);
      expect(
        ideasBoardSchema
          .parse((await as(jan).get('/projects/DSP/ideas').expect(200)).body)
          .fields.map((f) => f.name),
      ).toContain('Desk');
      expect(
        ideasBoardSchema
          .parse((await as(jan).get('/ideas').expect(200)).body)
          .fields.map((f) => f.name),
      ).not.toContain('Desk');
    });

    it('leave a shared template field to the organisation’s Ideas, which keeps changing it', async () => {
      const horizon = ideasBoardSchema
        .parse((await as(f.anna).get('/projects/DSP/ideas').expect(200)).body)
        .fields.find((field) => field.role === 'horizon');
      if (!horizon) throw new Error('No Horizon on DSPI');
      await as(f.anna)
        .patch(`/projects/DSP/ideas/fields/${horizon.id}`, {
          version: horizon.version,
          name: 'When',
        })
        .expect(409)
        .expect({
          statusCode: 409,
          code: 'field_shared',
          message: 'The organisation’s ideas use this field too; change it there.',
        });
      const orgHorizon = ideasBoardSchema
        .parse((await as(f.anna).get('/ideas').expect(200)).body)
        .fields.find((field) => field.id === horizon.id);
      expect(orgHorizon).toMatchObject({ shared: false, sharedWith: [] });
      await as(f.anna)
        .patch(`/ideas/fields/${horizon.id}`, { version: horizon.version, name: 'When' })
        .expect(200);
      expect(
        ideasBoardSchema
          .parse((await as(f.anna).get('/projects/DSP/ideas').expect(200)).body)
          .fields.find((field) => field.id === horizon.id)?.name,
      ).toBe('When');
    });
  });

  describe('the people and settings of a project’s Ideas', () => {
    it('lists the project’s members and refuses a member change with 409 ideas_follow_project, after the read check', async () => {
      expect((await as(jan).get('/projects/DSPI/members').expect(200)).body).toEqual(
        (await as(jan).get('/projects/DSP/members').expect(200)).body,
      );
      expect((await as(jan).get('/projects/DSPI/people').expect(200)).body).toEqual(
        (await as(jan).get('/projects/DSP/people').expect(200)).body,
      );
      const follows = {
        statusCode: 409,
        code: 'ideas_follow_project',
        message: "These ideas follow Dispatch's people: change them on Dispatch.",
      };
      for (const who of [f.anna, jan]) {
        await as(who)
          .put(`/projects/DSPI/members/${ewa.userId}`, { role: 'Member' })
          .expect(409)
          .expect(follows);
        await as(who).delete(`/projects/DSPI/members/${jan.userId}`).expect(409).expect(follows);
      }
      await as(f.anna)
        .patch('/projects/DSPI', { version: await versionOf('DSPI'), name: 'Elsewhere' })
        .expect(409)
        .expect(follows);
      await as(f.anna)
        .patch('/projects/DSPI', { version: await versionOf('DSPI'), visibility: 'private' })
        .expect(409)
        .expect(follows);
    });

    it('follows the project’s name, visibility and archive in the same statement, and comes back only with it', async () => {
      await as(f.anna)
        .patch('/projects/DSP', { version: await versionOf('DSP'), name: 'Dispatch hub' })
        .expect(200);
      expect(await row('DSPI')).toMatchObject({ name: 'Dispatch hub' });
      await as(f.anna)
        .patch('/projects/DSP', { version: await versionOf('DSP'), name: 'Dispatch' })
        .expect(200);
      await as(f.anna)
        .post('/projects/DSP/archive', { version: await versionOf('DSP') })
        .expect(200);
      const [both] = await rows(
        sql<{
          same: boolean;
        }>`select c.archived_at = p.archived_at as same from project c join project p on p.id = c.parent_id where c.key = 'DSPI'`,
      );
      expect(both).toEqual({ same: true });
      // Archived with its project, the board is found, archived.
      expect(
        ideasBoardSchema.parse((await as(jan).get('/projects/DSP/ideas').expect(200)).body).project
          .archived,
      ).toBe(true);
      await as(f.anna)
        .post('/projects/DSPI/unarchive', { version: await versionOf('DSPI') })
        .expect(409)
        .expect((answer) => expect(answer.body.code).toBe('project_archived'));
      const before = (await row('DSPI')).version;
      await as(f.anna)
        .post('/projects/DSP/unarchive', { version: await versionOf('DSP') })
        .expect(200);
      expect(await row('DSPI')).toMatchObject({ archived: false, version: before + 1 });
    });

    it('keeps an Ideas archived by Undo archived when its project comes back', async () => {
      await as(f.anna)
        .post('/projects/UND/archive', { version: await versionOf('UND') })
        .expect(200);
      await as(f.anna)
        .post('/projects/UNDI/archive', { version: await versionOf('UNDI') })
        .expect(409);
      await as(f.anna)
        .post('/projects/UND/unarchive', { version: await versionOf('UND') })
        .expect(200);
      expect(await row('UNDI')).toMatchObject({ archived: false });
      await as(f.anna)
        .post('/projects/UNDI/archive', { version: await versionOf('UNDI') })
        .expect(200);
      await as(f.anna)
        .post('/projects/UND/archive', { version: await versionOf('UND') })
        .expect(200);
      await as(f.anna)
        .post('/projects/UND/unarchive', { version: await versionOf('UND') })
        .expect(200);
      expect(await row('UNDI')).toMatchObject({ archived: true });
    });
  });

  describe('tokens', () => {
    const ideasOver = async (secret: string, project: string) => {
      const mcp = await mcpClient(f.app, secret, 'modern');
      try {
        return await callTool(mcp, 'list_ideas', { project });
      } finally {
        await mcp.close();
      }
    };
    const idOf = async (key: string) =>
      (await one(sql<{ id: string }>`select id from project where key = ${key}`)).id;

    it('reach a limited project’s Ideas, and not another’s', async () => {
      const toDispatch = await tokenFor(f.app, jan, { projectIds: [await idOf('DSP')] });
      for (const key of ['DSP', 'DSPI'])
        expect((await ideasOver(toDispatch.secret, key)).text).toContain(
          'Drivers swap rounds in the app',
        );
      const toDepot = await tokenFor(f.app, jan, { projectIds: [await idOf('DPF')] });
      expect(await ideasOver(toDepot.secret, 'DSPI')).toEqual(
        await ideasOver(toDepot.secret, 'NOPE'),
      );
      expect((await ideasOver(toDepot.secret, 'DSPI')).isError).toBe(true);
    });

    it('cannot name a project’s Ideas in a limit: it answers as an unknown id', async () => {
      await as(jan)
        .post('/tokens', {
          name: 'Assistant',
          scope: 'issues:read',
          expiresInDays: 30,
          projectIds: [await idOf('DSPI')],
        })
        .expect(422)
        .expect((answer) => expect(answer.body.fields).toEqual({ projectIds: 'not_found' }));
    });
  });

  describe('beside the organisation’s Ideas', () => {
    it('still refuses a second organisation board', async () => {
      await as(f.anna)
        .post('/projects', { key: 'IDEAS', name: 'More ideas', template: 'ideas' })
        .expect(409)
        .expect((answer) => expect(answer.body.code).toBe('ideas_board_exists'));
    });
  });
});

describe('a project’s own Ideas before the organisation’s', () => {
  let f: Fleet;
  beforeAll(async () => {
    f = await startFleet();
    await startDelivery(f, 'DSP', 'Dispatch');
    await startIdeasOf(f, 'DSP');
  });
  afterAll(() => f?.app.close());

  it('names no organisation board in the session while only a project has Ideas', async () => {
    expect((await client(f.app, f.anna).get('/me').expect(200)).body.ideasBoard).toBeNull();
  });

  it('lets the organisation make its own board, with fields of its own', async () => {
    await startBoard(f);
    // A project's Ideas shares only the organisation's Ideas' fields (Ideas per project design, "Fields"), so the organisation's board made later makes its own.
    const fieldIds = (key: string) =>
      rows(
        sql<{
          field_id: string;
        }>`select s.field_id from custom_field_project s join project p on p.id = s.project_id where p.key = ${key} and s.role is not null`,
      );
    const dspi = new Set((await fieldIds('DSPI')).map((r) => r.field_id));
    const idea = await fieldIds('IDEA');
    expect(idea.length).toBeGreaterThan(0);
    expect(idea.filter((r) => dspi.has(r.field_id))).toEqual([]);
    await client(f.app, f.anna).get('/ideas').expect(200);
    expect((await client(f.app, f.anna).get('/me').expect(200)).body.ideasBoard).toMatchObject({
      key: 'IDEA',
    });
  });
});

// A private project's Ideas keeps its fields to itself (security review A2-2, A2-3): its fields are listed by `GET /fields` only to those who read it, and no other project switches one on or renames it. Dispatch (DSP) is private, Anna K. its Owner; Depot floor (DPF) is the organisation's, Piotr its Admin, who does not read Dispatch.
describe('the fields of a private project’s Ideas', () => {
  let f: Fleet;
  let secret: { id: string; version: number };
  const as = (who: Person) => client(f.app, who);
  const names = async (who: Person) =>
    ((await as(who).get('/fields').expect(200)).body as { name: string }[]).map((x) => x.name);
  const nameOf = async (id: string) =>
    (await one(sql<{ name: string }>`select name from custom_field where id = ${id}::uuid`)).name;

  beforeAll(async () => {
    f = await startFleet();
    await startDelivery(f, 'DSP', 'Dispatch', 'private');
    await startDelivery(f, 'DPF', 'Depot floor');
    await as(f.anna).put(`/projects/DPF/members/${f.piotr.userId}`, { role: 'Admin' }).expect(200);
    await startIdeasOf(f, 'DSP');
    await startIdeasOf(f, 'DPF');
    secret = (
      await as(f.anna)
        .post('/projects/DSP/ideas/fields', { name: 'Night dispatch codes', type: 'text' })
        .expect(201)
    ).body;
    await as(f.anna).post('/fields', { name: 'Customer', type: 'text' }).expect(201);
  });
  afterAll(() => f?.app.close());

  it('lists a field only to those who read a project it is set up in, or when it is set up in none', async () => {
    expect(await names(f.piotr)).toContain('Customer');
    expect(await names(f.piotr)).not.toContain('Night dispatch codes');
    expect(await names(f.anna)).toContain('Night dispatch codes');
    const switches = async (who: Person) =>
      projectSettingsSchema
        .parse((await as(who).get('/projects/DPF/settings').expect(200)).body)
        .fields.map((x) => x.field.name);
    expect(await switches(f.piotr)).toContain('Customer');
    expect(await switches(f.piotr)).not.toContain('Night dispatch codes');
    expect(await switches(f.anna)).toContain('Night dispatch codes');
  });

  it('answers a switch of that field in another project as an unknown field, writing nothing', async () => {
    const version = async () =>
      projectSettingsSchema.parse(
        (await as(f.piotr).get('/projects/DPF/settings').expect(200)).body,
      ).project.configVersion;
    const body = { enabled: true, required: false, typeIds: null };
    const hidden = await as(f.piotr)
      .put(`/projects/DPF/fields/${secret.id}`, { version: await version(), ...body })
      .expect(404);
    const unknown = await as(f.piotr)
      .put(`/projects/DPF/fields/01900000-0000-7000-8000-000000000000`, {
        version: await version(),
        ...body,
      })
      .expect(404);
    expect(hidden.body).toEqual(unknown.body);
    expect(
      await rows(sql`select 1 from custom_field_project where field_id = ${secret.id}::uuid`),
    ).toHaveLength(1);
  });

  it('answers a rename from another board as an unknown field, even once an Admin showed it there', async () => {
    // Shown on Depot floor's Ideas by hand, as an organisation Admin who reads both could do.
    await rows(
      sql`insert into custom_field_project (project_id, field_id, enabled) select id, ${secret.id}::uuid, true from project where key = 'DPFI'`,
    );
    const answer = await as(f.piotr)
      .patch(`/projects/DPF/ideas/fields/${secret.id}`, { version: secret.version, name: 'Mine' })
      .expect(404);
    expect(answer.body.code).toBe('field_not_found');
    expect(JSON.stringify(answer.body)).not.toContain('Dispatch');
    expect(await nameOf(secret.id)).toBe('Night dispatch codes');
    // Anna reads both: the field is hers to rename from either board.
    await as(f.anna)
      .patch(`/projects/DPF/ideas/fields/${secret.id}`, { version: secret.version, name: 'Codes' })
      .expect(200);
  });
});
