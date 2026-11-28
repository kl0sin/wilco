import { ideasBoardSchema, meSchema, projectDetailSchema, projectSchema } from '@wilco/contracts';
import { sql } from 'kysely';
import type { CallerBinding } from '../src/access/ability.js';
import { defineAbilityFor } from '../src/access/ability.js';
import type { Caller } from '../src/access/caller.js';
import { createDb } from '../src/db/create-db.js';
import type { DB } from '../src/db/db.types.js';
import { insertField } from '../src/fields/custom-field.service.js';
import { ideasBoardOf } from '../src/projects/ideas-board.js';
import { signInAs } from './support/auth.js';
import {
  TEST_APP_URL,
  TEST_MIGRATION_URL,
  auditRows,
  one,
  rows,
  untilWaiting,
} from './support/db.js';
import { type Fleet, startFleet, uuidv7 } from './support/fleet.js';
import { client, type Person } from './support/http.js';

// The Ideas template and the project kind (Ideas design, "What an idea is", "The idea's own fields", "Verification": the template): one board per organisation, made by an Owner or Admin, read by everyone, with its type, five stages, eleven fields with roles and the board's default view.
describe('the Ideas template', () => {
  let f: Fleet;
  let jan: Person; // organisation Admin
  let board: { id: string; key: string };
  const as = (who: Person) => client(f.app, who);
  const me = async (who: Person) => meSchema.parse((await as(who).get('/me').expect(200)).body);
  const createBoard = (who: Person, key = 'IDEA', extra: object = {}) =>
    as(who).post('/projects', { key, name: 'Ideas', template: 'ideas', ...extra });

  beforeAll(async () => {
    f = await startFleet();
    jan = await signInAs(f.app, 'jan@example.com', 'Jan S.');
    await rows(sql`update role_binding set role = 'Admin' where principal_id = ${jan.userId}`);
  });
  afterAll(() => f?.app.close());

  it('names no board in the session before there is one', async () => {
    expect((await me(f.anna)).ideasBoard).toBeNull();
    expect((await me(f.piotr)).ideasBoard).toBeNull();
  });

  it('refuses an organisation Member, records it, and makes nothing', async () => {
    const before = (await auditRows()).length;
    await createBoard(f.piotr).expect(403);
    expect((await auditRows()).slice(before).map((e) => [e.action, e.outcome, e.actor_id])).toEqual(
      [['project_created', 'denied', f.piotr.userId]],
    );
    expect(await rows(sql`select 1 from project where kind = 'ideas'`)).toEqual([]);
  });

  it('names its fields "<name> (Ideas)" when an active field has the name, of any type, and never reuses one', async () => {
    // Fields the organisation already has: Area as text, Horizon as a select, and "Goal (Ideas)" too; a retired Target holds no name.
    const field = async (name: string, type: string, retire = false) => {
      const made = await as(f.anna).post('/fields', { name, type }).expect(201);
      if (retire)
        await as(f.anna)
          .post(`/fields/${made.body.id}/retire`, { version: made.body.version })
          .expect(200);
      return made.body.id as string;
    };
    const area = await field('Area', 'text');
    const horizon = await field('Horizon', 'select');
    await field('Goal', 'text');
    await field('Goal (Ideas)', 'text');
    await field('Target', 'date', true);

    const response = await createBoard(f.anna).expect(201);
    const created = projectSchema.parse(response.body);
    board = { id: created.id, key: created.key };
    expect(created).toMatchObject({
      key: 'IDEA',
      name: 'Ideas',
      kind: 'ideas',
      visibility: 'organisation_read',
    });

    const names = (
      await rows(
        sql<{ name: string; role: string }>`select f.name, s.role from custom_field_project s
          join custom_field f on f.id = s.field_id where s.project_id = ${board.id}::uuid order by f.position`,
      )
    ).map((r) => [r.role, r.name]);
    expect(names).toEqual([
      ['horizon', 'Horizon (Ideas)'],
      ['impact', 'Impact'],
      ['effort', 'Effort'],
      ['category', 'Category'],
      ['confidence', 'Confidence'],
      ['area', 'Area (Ideas)'],
      ['segments', 'Customer segments'],
      ['customers', 'Customers'],
      ['goal', 'Goal (Ideas 2)'],
      ['start', 'Start'],
      ['target', 'Target'],
    ]);
    // None of the eleven is shared: each is switched on in Ideas alone, and the clashing fields are left as they were.
    expect(
      await rows(
        sql`select s.field_id from custom_field_project s
          where s.field_id in (select field_id from custom_field_project where project_id = ${board.id}::uuid)
          group by s.field_id having count(*) > 1`,
      ),
    ).toEqual([]);
    expect(
      await rows(
        sql`select 1 from custom_field_project where field_id in (${area}::uuid, ${horizon}::uuid)`,
      ),
    ).toEqual([]);
  });

  it('makes the type, the five stages, every move, and the creator its Admin', async () => {
    const detail = projectDetailSchema.parse(
      (await as(f.piotr).get('/projects/IDEA').expect(200)).body,
    );
    expect(detail).toMatchObject({
      kind: 'ideas',
      visibility: 'organisation_read',
      role: 'Viewer',
    });
    expect(detail.types.map((t) => [t.name, t.icon, t.level])).toEqual([
      ['Idea', 'idea', 'standard'],
    ]);
    expect(detail.statuses.map((s) => [s.name, s.category, s.color])).toEqual([
      ['New, waiting to be looked at', 'todo', 'st-todo'],
      ['Being worked out', 'todo', 'st-review'],
      ['Being built', 'in_progress', 'st-progress'],
      ['Shipped', 'done', 'st-done'],
      ['Not doing', 'done', 'st-closed'],
    ]);
    expect(detail.transitions.map((t) => [t.fromStatusId, t.name])).toEqual(
      detail.statuses.map((s) => [null, s.name]),
    );
    expect(
      await rows(
        sql`select role from role_binding where scope_id = ${board.id}::uuid and principal_id = ${f.anna.userId}`,
      ),
    ).toEqual([{ role: 'Admin' }]);
    expect((await auditRows('project_created')).at(-1)).toMatchObject({
      outcome: 'success',
      target_id: board.id,
      details: { key: 'IDEA', template: 'ideas', visibility: 'organisation_read' },
    });
  });

  it('switches its eleven fields on for the Idea type, with their kinds, options, looks and roles', async () => {
    const detail = projectDetailSchema.parse(
      (await as(f.anna).get('/projects/IDEA').expect(200)).body,
    );
    const idea = detail.types[0]!.id;
    expect(detail.fields.map((field) => [field.type, field.typeIds, field.required])).toEqual(
      [
        'select',
        'select',
        'select',
        'select',
        'select',
        'select',
        'multi_select',
        'multi_select',
        'text',
        'date',
        'date',
      ].map((type) => [type, [idea], false]),
    );
    const labels = Object.fromEntries(
      detail.fields.map((field) => [field.name, field.options.map((o) => o.label)]),
    );
    expect(labels).toEqual({
      'Horizon (Ideas)': ['Now', 'Next', 'Later'],
      Impact: ['very low', 'low', 'medium', 'high', 'very high'],
      Effort: ['very low', 'low', 'medium', 'high', 'very high'],
      Category: ['Quick win', 'New feature', 'Large bet', 'Unblocks the team'],
      Confidence: ['Low', 'Medium', 'High'],
      'Area (Ideas)': ['Driver app', 'Customer portal', 'Planning', 'Billing', 'Depot'],
      'Customer segments': ['Parcel carriers', 'Grocery', 'Retail', 'Pharma'],
      Customers: [],
      'Goal (Ideas 2)': [],
      Start: [],
      Target: [],
    });
    const stored = await rows(
      sql<{ role: string; look: string | null; option_roles: Record<string, string> | null }>`
        select s.role, s.look, s.option_roles from custom_field_project s
        join custom_field f on f.id = s.field_id where s.project_id = ${board.id}::uuid order by f.position`,
    );
    expect(stored.filter((s) => s.look !== null).map((s) => [s.role, s.look])).toEqual([
      ['impact', 'scale'],
      ['effort', 'scale'],
    ]);
    // Horizon's option roles name its options by the ids the server made, in order.
    const horizon = detail.fields[0]!;
    expect(stored[0]!.option_roles).toEqual({
      [horizon.options[0]!.id]: 'now',
      [horizon.options[1]!.id]: 'next',
      [horizon.options[2]!.id]: 'later',
    });
    expect(stored.slice(1).every((s) => s.option_roles === null)).toBe(true);
    // Each field made is recorded as the organisation's, by the creator.
    expect(
      (await auditRows('custom_field_created'))
        .filter((e) => e.actor_id === f.anna.userId)
        .slice(-11)
        .map((e) => e.target_id),
    ).toEqual(detail.fields.map((field) => field.id));
  });

  it("writes the board's default view: Health, Latest update, Delivery, Impact, Effort, Horizon, Owner; by Horizon; our order", async () => {
    const detail = projectDetailSchema.parse(
      (await as(f.anna).get('/projects/IDEA').expect(200)).body,
    );
    const id = (name: string) => `field:${detail.fields.find((field) => field.name === name)!.id}`;
    expect(
      await rows(
        sql`select user_id, columns, group_by, sort_by, updated_by from board_view where project_id = ${board.id}::uuid`,
      ),
    ).toEqual([
      {
        user_id: null,
        columns: [
          'health',
          'update',
          'delivery',
          id('Impact'),
          id('Effort'),
          id('Horizon (Ideas)'),
          'owner',
        ],
        group_by: id('Horizon (Ideas)'),
        sort_by: 'rank',
        updated_by: f.anna.userId,
      },
    ]);
  });

  it('gives an idea the Idea type when none is named', async () => {
    const created = await as(f.anna)
      .post('/projects/IDEA/issues', { title: 'Invoices split by depot' })
      .expect(201);
    expect(created.body).toMatchObject({
      projectKind: 'ideas',
      type: { name: 'Idea', icon: 'idea' },
    });
  });

  it('names the board in the session of everyone who reads it, and whether they are on it, as the board read says', async () => {
    expect((await me(f.anna)).ideasBoard).toEqual({ key: 'IDEA', onBoard: true, archived: false });
    expect((await me(f.piotr)).ideasBoard).toEqual({
      key: 'IDEA',
      onBoard: false,
      archived: false,
    });
    expect((await me(jan)).ideasBoard).toEqual({ key: 'IDEA', onBoard: true, archived: false });
    for (const who of [f.anna, f.piotr, jan])
      expect((await me(who)).ideasBoard?.onBoard).toBe(
        ideasBoardSchema.parse((await as(who).get('/ideas').expect(200)).body).you.onBoard,
      );
  });

  it('names no board to a token limited away from it, and the board to one limited to it', async () => {
    const db = createDb<DB>(TEST_APP_URL);
    try {
      const org = (await one(sql<{ id: string }>`select id from organisation`)).id;
      const bindings: CallerBinding[] = [
        { scopeType: 'organisation', scopeId: org, role: 'Member' },
      ];
      const tokenLimitedTo = async (projectIds: string[]) => {
        const caller: Caller = {
          userId: f.piotr.userId,
          credential: { kind: 'token', id: await uuidv7(), scope: 'issues:read', projectIds },
          via: 'mcp',
          ip: null,
          userAgent: null,
          requestId: await uuidv7(),
          clientName: null,
        };
        return { caller, bindings, ability: defineAbilityFor(caller, bindings) };
      };
      expect(await ideasBoardOf(db, await tokenLimitedTo([f.fleet.id]))).toBeNull();
      expect(await ideasBoardOf(db, await tokenLimitedTo([board.id]))).toEqual({
        key: 'IDEA',
        onBoard: false,
        archived: false,
      });
    } finally {
      await db.destroy();
    }
  });

  it('refuses a second board with 409 ideas_board_exists, and writes nothing', async () => {
    const before = await one(sql<{ n: number }>`select count(*)::int as n from project`);
    const second = await createBoard(jan, 'IDEAS').expect(409);
    expect(second.body).toEqual({
      statusCode: 409,
      code: 'ideas_board_exists',
      message: 'This organisation already has an Ideas board.',
    });
    expect(await one(sql<{ n: number }>`select count(*)::int as n from project`)).toEqual(before);
  });

  it('refuses a second board while the first is archived, too: it is unarchived, never replaced', async () => {
    const { version } = await one(
      sql<{ version: number }>`select config_version as version from project where key = 'IDEA'`,
    );
    await as(f.anna).post('/projects/IDEA/archive', { version }).expect(200);
    await createBoard(f.anna, 'IDEAS').expect(409);
    // The session still names it, archived, so the list says so at once (delivery 2).
    expect((await me(f.piotr)).ideasBoard).toEqual({ key: 'IDEA', onBoard: false, archived: true });
  });
});

describe('two Ideas boards asked for at once', () => {
  let f: Fleet;
  beforeAll(async () => {
    f = await startFleet();
  });
  afterAll(() => f?.app.close());

  it('makes one and answers the other 409 ideas_board_exists', async () => {
    const answers = await Promise.all(
      ['IDEA', 'IDEAS'].map((key) =>
        client(f.app, f.anna).post('/projects', { key, name: 'Ideas', template: 'ideas' }),
      ),
    );
    expect(answers.map((a) => a.status).sort((a, b) => a - b)).toEqual([201, 409]);
    expect(answers.find((a) => a.status === 409)?.body.code).toBe('ideas_board_exists');
    expect(await rows(sql`select key from project where kind = 'ideas'`)).toHaveLength(1);
  });
});

// The template picks free names and then inserts: an Organisation settings field command of the same name in flight must not meet the unique index there (a 500). Field commands take the organisation row FOR SHARE and the board's create takes it FOR NO KEY UPDATE first, so the two run one after the other and the board's free names are read after the field is in.
describe('the Ideas template beside a field made at that moment', () => {
  let f: Fleet;
  beforeAll(async () => {
    f = await startFleet();
  });
  afterAll(() => f?.app.close());
  const impactName = async () =>
    (
      await one(
        sql<{
          name: string;
        }>`select f.name from custom_field_project s join custom_field f on f.id = s.field_id
          join project p on p.id = s.project_id where p.kind = 'ideas' and s.role = 'impact'`,
      )
    ).name;

  it('waits for a field command in flight and names its field "<name> (Ideas)"', async () => {
    const db = createDb<DB>(TEST_MIGRATION_URL);
    const trx = await db.startTransaction().execute();
    try {
      const org = await sql<{
        id: string;
      }>`select id from organisation for share`.execute(trx);
      await insertField(trx, org.rows[0]!.id, { name: 'impact', type: 'text' }, f.anna.userId);
      const answer = Promise.resolve(
        client(f.app, f.anna).post('/projects', { key: 'IDEA', name: 'Ideas', template: 'ideas' }),
      );
      await untilWaiting(1);
      await trx.commit().execute();
      expect((await answer).status).toBe(201);
    } finally {
      await db.destroy();
    }
    expect(await impactName()).toBe('Impact (Ideas)');
  });

  it('and a field command that comes second waits for the board and is refused 422 taken', async () => {
    const effort = await one(
      sql<{
        name: string;
      }>`select f.name from custom_field_project s join custom_field f on f.id = s.field_id
        join project p on p.id = s.project_id where p.kind = 'ideas' and s.role = 'effort'`,
    );
    expect(effort.name).toBe('Effort');
    // The board's create played by hand at its first step, with a field of its own made: the field command waits for it, then reads the name as taken.
    const db = createDb<DB>(TEST_MIGRATION_URL);
    const trx = await db.startTransaction().execute();
    try {
      const org = await sql<{
        id: string;
      }>`select id from organisation for no key update`.execute(trx);
      await insertField(trx, org.rows[0]!.id, { name: 'Reach', type: 'number' }, f.anna.userId);
      const answer = Promise.resolve(
        client(f.app, f.anna).post('/fields', { name: 'reach', type: 'text' }),
      );
      await untilWaiting(1);
      await trx.commit().execute();
      const refused = await answer;
      expect([refused.status, refused.body.code, refused.body.fields]).toEqual([
        422,
        'validation_failed',
        { name: 'taken' },
      ]);
    } finally {
      await db.destroy();
    }
  });
});
