import type { Issue } from '@wilco/contracts';
import { sql } from 'kysely';
import { TEST_APP_URL, TEST_MIGRATION_URL, connect, one, rows } from './support/db.js';
import { type Fleet, createIssue, startFleet, uuidv7 } from './support/fleet.js';

// What the database itself guarantees about the Ideas board (migration 0016_ideas), whatever the code does: one board per organisation, archived or not; only the listed visibilities, icons, looks, roles and link kinds; one field per role in a project; a live comment with text or a health; a deleted update keeping its health; one view per person per board and one default.
describe('migration 0016_ideas', () => {
  let f: Fleet;
  let issue: Issue;
  let other: Issue;
  beforeAll(async () => {
    f = await startFleet();
    issue = await createIssue(f, { title: 'Drivers can work a whole shift without signal' });
    other = await createIssue(f, { title: 'Customers see a live arrival window' });
  });
  afterAll(() => f?.app.close());

  const project = (key: string, kind: string, archived = false) =>
    rows(
      sql`insert into project (org_id, key, name, kind, archived_at, created_by)
        select o.id, ${key}, ${key}, ${kind}, ${archived ? sql`now()` : null}, ${f.anna.userId}::uuid from organisation o`,
    );
  const field = async (name: string): Promise<string> =>
    (
      await one(
        sql<{ id: string }>`insert into custom_field (org_id, name, type, position, created_by)
          select o.id, ${name}, 'select', 0, ${f.anna.userId}::uuid from organisation o returning id`,
      )
    ).id;
  const switchOn = (fieldId: string, values: { look?: string; role?: string } = {}) =>
    rows(
      sql`insert into custom_field_project (project_id, field_id, enabled, look, role)
        values (${f.fleet.id}::uuid, ${fieldId}::uuid, true, ${values.look ?? null}, ${values.role ?? null})`,
    );
  const comment = async (values: { body: string; health: string | null; deleted?: boolean }) => {
    const id = await uuidv7();
    await rows(
      sql`insert into issue_comment (id, issue_id, project_id, author_id, body, health, deleted_at, deleted_by)
        values (${id}::uuid, ${issue.id}::uuid, ${f.fleet.id}::uuid, ${f.anna.userId}::uuid, ${values.body}, ${values.health},
          ${values.deleted ? sql`now()` : null}, ${values.deleted ? f.anna.userId : null}::uuid)`,
    );
    return id;
  };

  it('makes every project a delivery project unless it says otherwise', async () => {
    expect(await one(sql<{ kind: string }>`select kind from project where key = 'FLT'`)).toEqual({
      kind: 'delivery',
    });
    await expect(project('SVC', 'service')).rejects.toThrow(/check constraint/);
  });

  it('allows one Ideas project per organisation, archived or not', async () => {
    await project('IDEA', 'ideas', true);
    await expect(project('IDEAS', 'ideas')).rejects.toThrow(/project_one_ideas/);
    await expect(project('IDEAS', 'ideas', true)).rejects.toThrow(/project_one_ideas/);
    await expect(project('DPF', 'delivery')).resolves.toBeDefined();
  });

  it('knows three visibilities', async () => {
    for (const visibility of ['organisation', 'organisation_read', 'private'])
      await rows(sql`update project set visibility = ${visibility} where key = 'FLT'`);
    await expect(
      rows(sql`update project set visibility = 'public' where key = 'FLT'`),
    ).rejects.toThrow(/project_visibility_check/);
    await rows(sql`update project set visibility = 'organisation' where key = 'FLT'`);
  });

  it('draws a type with the idea glyph, and no glyph it does not know', async () => {
    const insert = (icon: string) =>
      rows(
        sql`insert into issue_type (project_id, name, icon, level, position)
          values (${f.fleet.id}::uuid, ${`Kind ${icon}`}, ${icon}, 'standard', 9)`,
      );
    await expect(insert('idea')).resolves.toBeDefined();
    await expect(insert('lightbulb')).rejects.toThrow(/issue_type_icon/);
  });

  it('takes a scale look, a role and option roles on a switched-on field, each from its list', async () => {
    await expect(
      switchOn(await field('Impact'), { look: 'scale', role: 'impact' }),
    ).resolves.toBeDefined();
    await expect(switchOn(await field('Stars'), { look: 'stars' })).rejects.toThrow(
      /check constraint/,
    );
    await expect(switchOn(await field('Region'), { role: 'region' })).rejects.toThrow(
      /check constraint/,
    );
    const horizon = await field('Horizon');
    await rows(
      sql`insert into custom_field_project (project_id, field_id, enabled, role, option_roles)
        values (${f.fleet.id}::uuid, ${horizon}::uuid, true, 'horizon', ${JSON.stringify({ a: 'now' })}::jsonb)`,
    );
    const stored = await one(
      sql<{
        option_roles: unknown;
      }>`select option_roles from custom_field_project where field_id = ${horizon}::uuid`,
    );
    expect(stored.option_roles).toEqual({ a: 'now' });
  });

  it('refuses two fields with one role in one project, and allows many without a role', async () => {
    await switchOn(await field('Effort'), { role: 'effort' });
    await expect(switchOn(await field('Effort 2'), { role: 'effort' })).rejects.toThrow(
      /custom_field_project_role/,
    );
    await switchOn(await field('Budget'));
    await expect(switchOn(await field('Budget 2'))).resolves.toBeDefined();
  });

  it('gives the application role no update of the look, the role or the option roles', async () => {
    const id = await field('Category');
    await switchOn(id, { role: 'category' });
    for (const set of [sql`look = 'scale'`, sql`role = 'goal'`, sql`option_roles = '{}'::jsonb`])
      await expect(
        rows(
          sql`update custom_field_project set ${set} where field_id = ${id}::uuid`,
          TEST_APP_URL,
        ),
      ).rejects.toMatchObject({ code: '42501' });
  });

  it('takes a fourth link kind, delivers, and nothing else', async () => {
    const link = (kind: string) =>
      rows(
        sql`insert into issue_link (id, kind, from_issue_id, to_issue_id, created_by)
          values (uuidv7(), ${kind}, ${issue.id}::uuid, ${other.id}::uuid, ${f.anna.userId}::uuid)`,
      );
    await expect(link('delivers')).resolves.toBeDefined();
    await expect(link('builds')).rejects.toThrow(/issue_link_kind_check/);
  });

  it('keeps a live comment with text or a health, and refuses one with neither', async () => {
    await expect(comment({ body: 'Seen on DPF.', health: null })).resolves.toBeTypeOf('string');
    await expect(comment({ body: '', health: 'at_risk' })).resolves.toBeTypeOf('string');
    await expect(comment({ body: 'Car parks next week.', health: 'on_track' })).resolves.toBeTypeOf(
      'string',
    );
    await expect(comment({ body: '', health: null })).rejects.toThrow(/issue_comment_body/);
    await expect(comment({ body: 'x', health: 'green' })).rejects.toThrow(/check constraint/);
  });

  it('keeps a deleted update without text and with its health; a deleted one with text is refused', async () => {
    const id = await comment({ body: '', health: 'off_track', deleted: true });
    expect(
      await one(sql<{ health: string }>`select health from issue_comment where id = ${id}::uuid`),
    ).toEqual({ health: 'off_track' });
    await expect(
      comment({ body: 'still here', health: 'off_track', deleted: true }),
    ).rejects.toThrow(/issue_comment_body/);
  });

  it('lets the application role write a health on insert and never change it', async () => {
    const id = await uuidv7();
    await rows(
      sql`insert into issue_comment (id, issue_id, project_id, author_id, body, health)
        values (${id}::uuid, ${issue.id}::uuid, ${f.fleet.id}::uuid, ${f.anna.userId}::uuid, '', 'at_risk')`,
      TEST_APP_URL,
    );
    await expect(
      rows(sql`update issue_comment set health = 'on_track' where id = ${id}::uuid`, TEST_APP_URL),
    ).rejects.toMatchObject({ code: '42501' });
  });

  it('keeps one view per person per board, and one default (no person)', async () => {
    const view = (userId: string | null) =>
      rows(
        sql`insert into board_view (project_id, user_id, columns, group_by, sort_by, updated_by)
          values (${f.fleet.id}::uuid, ${userId}::uuid, ${['health', 'update']}::text[], 'stage', 'rank', ${f.anna.userId}::uuid)`,
        TEST_APP_URL,
      );
    await view(f.anna.userId);
    await view(f.piotr.userId);
    await view(null);
    await expect(view(f.anna.userId)).rejects.toThrow(/unique/);
    await expect(view(null)).rejects.toThrow(/unique/);
  });

  it('holds at most 60 columns in a view', async () => {
    const columns = Array.from({ length: 61 }, () => 'health');
    await expect(
      rows(
        sql`insert into board_view (project_id, user_id, columns, group_by, sort_by, updated_by)
          values (${f.fleet.id}::uuid, ${f.anna.userId}::uuid, ${columns}::text[], 'stage', 'rank', ${f.anna.userId}::uuid)`,
      ),
    ).rejects.toThrow(/check constraint/);
  });

  it('lets the application role change a view and delete it, never its board or person', async () => {
    await rows(
      sql`update board_view set columns = ${['owner']}::text[], group_by = 'owner', sort_by = 'title', updated_at = now(), updated_by = ${f.piotr.userId}::uuid
        where user_id = ${f.piotr.userId}::uuid`,
      TEST_APP_URL,
    );
    for (const set of [sql`user_id = ${f.anna.userId}::uuid`, sql`project_id = project_id`])
      await expect(
        rows(
          sql`update board_view set ${set} where user_id = ${f.piotr.userId}::uuid`,
          TEST_APP_URL,
        ),
      ).rejects.toMatchObject({ code: '42501' });
    await rows(sql`delete from board_view where user_id = ${f.piotr.userId}::uuid`, TEST_APP_URL);
    await expect(rows(sql`truncate board_view`, TEST_APP_URL)).rejects.toMatchObject({
      code: '42501',
    });
  });
});

// What the database guarantees about a project's own Ideas (migration 0021_ideas_per_project), whatever the code does: a child of kind ideas under a delivery project, one per project, its visibility and name the parent's in the same statement, its parent never changed by the application role; the organisation's Ideas as it was.
describe('migration 0021_ideas_per_project', () => {
  let f: Fleet;
  beforeAll(async () => {
    f = await startFleet();
  });
  afterAll(() => f?.app.close());

  const insert = (key: string, values: { kind?: string; parent?: string; visibility?: string }) =>
    rows(
      sql`insert into project (org_id, key, name, kind, visibility, parent_id, created_by)
        select o.id, ${key}, ${'Named ' + key}, ${values.kind ?? 'ideas'}, ${values.visibility ?? 'organisation'},
          (select id from project where key = ${values.parent ?? null}), ${f.anna.userId}::uuid
        from organisation o`,
      TEST_APP_URL,
    );
  const row = (key: string) =>
    one(
      sql<{
        name: string;
        visibility: string;
        parent: string | null;
      }>`select p.name, p.visibility, c.key as parent from project p left join project c on c.id = p.parent_id where p.key = ${key}`,
    );

  it('gives a delivery project one Ideas of its own, beside the organisation’s', async () => {
    await insert('DSP', { kind: 'delivery', visibility: 'private' });
    await insert('IDEA', { visibility: 'organisation_read' });
    await insert('DSPI', { parent: 'DSP', visibility: 'organisation' });
    expect(await row('DSPI')).toEqual({ name: 'Named DSP', visibility: 'private', parent: 'DSP' });
    expect(await row('IDEA')).toEqual({
      name: 'Named IDEA',
      visibility: 'organisation_read',
      parent: null,
    });
    await expect(insert('DSPI2', { parent: 'DSP' })).rejects.toThrow(
      /project_one_ideas_of_project/,
    );
    await expect(insert('IDEAS', {})).rejects.toThrow(/project_one_ideas"/);
  });

  it('refuses a parent that is not a delivery project, and a child that is not Ideas', async () => {
    await expect(insert('NEST', { parent: 'DSPI' })).rejects.toThrow(/delivery project/);
    await expect(insert('NEST', { parent: 'IDEA' })).rejects.toThrow(/delivery project/);
    await expect(insert('DPF', { kind: 'delivery', parent: 'DSP' })).rejects.toThrow(
      /project_parent_ideas/,
    );
  });

  it('keeps the child’s visibility and name the parent’s: the role cannot set them apart, and the parent’s change reaches it in the same statement', async () => {
    await rows(
      sql`update project set visibility = 'organisation', name = 'Elsewhere' where key = 'DSPI'`,
      TEST_APP_URL,
    );
    expect(await row('DSPI')).toMatchObject({ name: 'Named DSP', visibility: 'private' });
    await rows(
      sql`update project set visibility = 'organisation_read', name = 'Dispatch' where key = 'DSP'`,
      TEST_APP_URL,
    );
    expect(await row('DSPI')).toMatchObject({ name: 'Dispatch', visibility: 'organisation_read' });
  });

  it('never lets the application role change a parent', async () => {
    await insert('DPF', { kind: 'delivery' });
    await expect(
      rows(
        sql`update project set parent_id = (select id from project where key = 'DPF') where key = 'DSPI'`,
        TEST_APP_URL,
      ),
    ).rejects.toThrow(/permission denied/);
  });

  // The guard reads a person's bindings with their projects' Ideas on every request, the token reads its projects' Ideas, a settings change locks them: each by `parent_id` alone, which a scan of every project must never answer. With scans priced out, the plan must look the parent up in an index.
  it('finds a project’s Ideas by its parent through an index', async () => {
    const db = connect(TEST_MIGRATION_URL);
    try {
      const plans = await db.transaction().execute(async (trx) => {
        await sql`set local enable_seqscan = off`.execute(trx);
        const plan = async (query: string) =>
          (
            await sql<{ 'QUERY PLAN': string }>`explain (costs off) ${sql.raw(query)}`.execute(trx)
          ).rows
            .map((r) => r['QUERY PLAN'])
            .join('\n');
        return [
          await plan(
            `select c.id from role_binding b left join project c on b.scope_type = 'project' and c.parent_id = b.scope_id where b.principal_id = '${f.anna.userId}'`,
          ),
          await plan(
            `select id from project where parent_id = any(array(select id from project where key = 'DSP')) for update`,
          ),
        ];
      });
      for (const plan of plans) expect(plan).toMatch(/Index Cond: \(parent_id = /);
    } finally {
      await db.destroy();
    }
  });
});
