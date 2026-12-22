import type { INestApplication } from '@nestjs/common';
import {
  type ProjectDetail,
  projectDetailSchema,
  projectListSchema,
  projectPeopleSchema,
  projectSchema,
} from '@wilco/contracts';
import { sql } from 'kysely';
import request from 'supertest';
import { type CallerBinding, defineAbilityFor } from '../src/access/ability.js';
import type { Caller } from '../src/access/caller.js';
import { ProjectService } from '../src/projects/project.service.js';
import { signInAs } from './support/auth.js';
import { auditRows, freshDatabase, one, rows } from './support/db.js';
import { startApp } from './support/env.js';
import { client, type Person } from './support/http.js';

const SOFTWARE_STATUSES: [string, string, string, string[]][] = [
  ['To do', 'todo', 'st-todo', []],
  ['Reopened', 'todo', 'st-reopened', []],
  ['In progress', 'in_progress', 'st-progress', []],
  ['Code review', 'in_progress', 'st-review', []],
  ['Ready for QA', 'in_progress', 'st-readyqa', []],
  ['In QA', 'in_progress', 'st-inqa', []],
  ['Done', 'done', 'st-done', []],
  ['Closed', 'done', 'st-closed', ['Duplicate', "Won't do", 'No repro']],
];
const shape = (detail: ProjectDetail) => {
  const name = new Map(detail.statuses.map((status) => [status.id, status.name]));
  return {
    types: detail.types.map((type) => [type.name, type.icon, type.level]),
    statuses: detail.statuses.map((status) => [
      status.name,
      status.category,
      status.color,
      status.resolutions,
    ]),
    transitions: detail.transitions.map((transition) => [
      transition.fromStatusId,
      name.get(transition.toStatusId),
      transition.name,
    ]),
  };
};

describe('projects', () => {
  let app: INestApplication;
  let anna: Person;
  let piotr: Person;
  const create = (who: Person, body: object) => client(app, who).post('/projects', body);
  const detail = async (who: Person, key: string) =>
    projectDetailSchema.parse((await client(app, who).get(`/projects/${key}`).expect(200)).body);
  const keys = async (who: Person) =>
    projectListSchema
      .parse((await client(app, who).get('/projects').expect(200)).body)
      .map((project) => project.key);

  beforeAll(async () => {
    await freshDatabase();
    app = await startApp();
    anna = await signInAs(app, 'anna@example.com', 'Anna K.');
    piotr = await signInAs(app, 'piotr@example.com', 'Piotr');
  });
  afterAll(() => app?.close());
  it('creates Fleet from the software template and logs it', async () => {
    const response = await create(anna, {
      key: 'FLT',
      name: '  Fleet ',
      template: 'software',
    }).expect(201);
    const fleet = projectSchema.parse(response.body);
    expect([fleet.key, fleet.name, fleet.description, fleet.kind, fleet.id[14]]).toEqual([
      'FLT',
      'Fleet',
      null,
      'delivery',
      '7',
    ]);
    expect(shape(await detail(piotr, 'FLT'))).toEqual({
      types: [
        ['Task', 'task', 'standard'],
        ['Bug', 'bug', 'standard'],
        ['Epic', 'epic', 'epic'],
      ],
      statuses: SOFTWARE_STATUSES,
      transitions: SOFTWARE_STATUSES.map(([name]) => [null, name, name]), // any status to any status: one row per target
    });
    expect(
      await one(
        sql`select visibility, next_issue_number, created_by from project where key = 'FLT'`,
      ),
    ).toEqual({ visibility: 'organisation', next_issue_number: 1, created_by: anna.userId });
    expect(await auditRows('project_created')).toMatchObject([
      {
        outcome: 'success',
        actor_kind: 'user',
        actor_id: anna.userId,
        target_type: 'project',
        target_id: fleet.id,
        request_id: response.headers['x-request-id'],
        details: { key: 'FLT', template: 'software' },
      },
    ]);
  });
  it('gives a simple project three statuses and rows of its own', async () => {
    await create(anna, { key: 'OPS', name: 'Operations', template: 'simple' }).expect(201);
    const [ops, fleet] = [await detail(anna, 'OPS'), await detail(anna, 'FLT')];
    expect(shape(ops)).toEqual({
      types: [['Task', 'task', 'standard']],
      statuses: [
        ['To do', 'todo', 'st-todo', []],
        ['In progress', 'in_progress', 'st-progress', []],
        ['Done', 'done', 'st-done', []],
      ],
      transitions: [
        [null, 'To do', 'To do'],
        [null, 'In progress', 'In progress'],
        [null, 'Done', 'Done'],
      ],
    });
    const ids = (project: ProjectDetail) =>
      [...project.types, ...project.statuses, ...project.transitions].map((row) => row.id);
    expect(ids(ops).filter((id) => ids(fleet).includes(id))).toEqual([]);
  });
  it('refuses a key that is taken, also when two people ask at once', async () => {
    const taken = await create(anna, { key: 'FLT', name: 'Other', template: 'simple' }).expect(409);
    expect(taken.body).toEqual({
      statusCode: 409,
      code: 'project_key_taken',
      message: 'This key is already used by another project.',
    });
    const desk = { key: 'DSK', name: 'Desk', template: 'simple' };
    const answers = await Promise.all([create(anna, desk), create(anna, desk)]);
    expect(answers.map((answer) => answer.status).sort((a, b) => a - b)).toEqual([201, 409]);
    expect(
      await rows(
        sql`select 1 from status s join project p on p.id = s.project_id where p.key = 'DSK'`,
      ),
    ).toHaveLength(3); // one copy, not one and a half
    expect(await auditRows('project_created')).toHaveLength(3);
  });
  it('lets only Owners and Admins create, and logs what it refused', async () => {
    const refused = await create(piotr, { key: 'FLT', name: 'Mine', template: 'simple' }).expect(
      403,
    ); // the key is taken, and a Member is not told
    expect(refused.body).toEqual({
      statusCode: 403,
      code: 'forbidden',
      message: 'You are not allowed to do this.',
    });
    expect((await auditRows('project_created')).at(-1)).toMatchObject({
      outcome: 'denied',
      actor_id: piotr.userId,
      target_id: null,
      details: { key: 'FLT' },
    });
    await rows(
      sql`update role_binding set role = 'Admin' where principal_id = ${piotr.userId} and scope_type = 'organisation'`,
    );
    await create(piotr, { key: 'LAB', name: 'Lab', template: 'simple' }).expect(201);
    await rows(
      sql`update role_binding set role = 'Member' where principal_id = ${piotr.userId} and scope_type = 'organisation'`,
    );
    // LAB's creator binding (decision 9) would keep Piotr reading LAB once a later case makes it private: he must be a plain Member there.
    await rows(
      sql`delete from role_binding where principal_id = ${piotr.userId} and scope_type = 'project'`,
    );
  });
  it.each<[body: object, fields: Record<string, string>]>([
    [{ key: 'flt', name: 'New', template: 'software' }, { key: 'invalid_format' }],
    [{ key: 'N', name: 'New', template: 'software' }, { key: 'invalid_format' }],
    [{ key: 'NEWNEWNEWNE', name: 'New', template: 'software' }, { key: 'invalid_format' }],
    [{ key: 'NEW', name: '   ', template: 'software' }, { name: 'too_small' }],
    [{ key: 'NEW', name: 'x'.repeat(101), template: 'software' }, { name: 'too_big' }],
    [{ key: 'NEW', name: 'a\u0000b', template: 'software' }, { name: 'invalid_format' }],
    [{ key: 'NEW', name: 'a\uD800', template: 'software' }, { name: 'invalid_format' }],
    [{ key: 'NEW', name: 'New', template: 'kanban' }, { template: 'invalid_value' }],
    [
      { key: 'NEW', name: 'New', template: 'simple', description: 'x'.repeat(201) },
      { description: 'too_big' },
    ],
    [
      { key: 'NEW', name: 'New', template: 'simple', description: 'a\u0000b' },
      { description: 'invalid_format' },
    ],
    [
      { key: 'NEW', name: 'New', template: 'simple', description: 'a\uDFFF' },
      { description: 'invalid_format' },
    ],
    [
      { key: 'NEW', name: 'New', template: 'simple', visibility: 'secret' },
      { visibility: 'invalid_value' },
    ],
  ])('answers %j with 422 and %j', async (body, fields) => {
    const response = await create(anna, body).expect(422);
    expect(response.body).toMatchObject({ statusCode: 422, code: 'validation_failed', fields });
    expect(await rows(sql`select 1 from project where name = 'New' or key = 'NEW'`)).toEqual([]);
  });
  it('keeps a description of one sentence, and none for an empty one', async () => {
    const sentence = '  Shared services, imported from the old tracker 😀 ';
    const created = await create(anna, {
      key: 'PLT',
      name: 'Platform',
      template: 'simple',
      description: sentence,
    }).expect(201);
    expect(projectSchema.parse(created.body).description).toBe(sentence.trim());
    await create(anna, {
      key: 'ARC',
      name: 'Archive',
      template: 'simple',
      description: ' ',
    }).expect(201);
    expect([
      (await detail(piotr, 'PLT')).description,
      (await detail(piotr, 'ARC')).description,
    ]).toEqual([sentence.trim(), null]);
    expect(
      await rows(
        sql`select key, description from project where key in ('PLT', 'ARC') order by key`,
      ),
    ).toEqual([
      { key: 'ARC', description: null },
      { key: 'PLT', description: sentence.trim() },
    ]);
    await expect(
      rows(sql`update project set description = ${'x'.repeat(201)} where key = 'PLT'`),
    ).rejects.toThrow(/project_description_length/); // the database keeps the limit too
  });
  it('lists what the caller can see, by name while nothing has history', async () => {
    const list = projectListSchema.parse(
      (await client(app, piotr).get('/projects').expect(200)).body,
    );
    expect(list.map((project) => [project.name, project.key, project.description])).toEqual([
      ['Archive', 'ARC', null],
      ['Desk', 'DSK', null],
      ['Fleet', 'FLT', null],
      ['Lab', 'LAB', null],
      ['Operations', 'OPS', null],
      ['Platform', 'PLT', 'Shared services, imported from the old tracker 😀'],
    ]);
  });
  it('hides a private project from a Member as if it did not exist', async () => {
    await rows(sql`update project set visibility = 'private' where key = 'LAB'`); // nothing in the product does this before milestone 6
    const notFound = { statusCode: 404, code: 'project_not_found', message: 'Project not found' };
    for (const key of ['LAB', 'NOPE', 'lab', 'L', 'new'])
      await client(app, piotr).get(`/projects/${key}`).expect(404, notFound);
    expect([await keys(piotr), await keys(anna)]).toEqual([
      ['ARC', 'DSK', 'FLT', 'OPS', 'PLT'],
      ['ARC', 'DSK', 'FLT', 'LAB', 'OPS', 'PLT'],
    ]);
    await client(app, anna).get('/projects/LAB').expect(200);
  });
  it('wants a session, and an origin for a change', async () => {
    await request(app.getHttpServer()).get('/api/v1/projects').expect(401);
    const response = await request(app.getHttpServer())
      .post('/api/v1/projects')
      .set('Cookie', anna.cookie)
      .send({ key: 'NEW', name: 'New', template: 'simple' })
      .expect(403);
    expect(response.body.code).toBe('origin_not_allowed');
  });
  it('creates a private project with the creator as its explicit Admin, and records the visibility', async () => {
    const created = await client(app, anna)
      .post('/projects', { key: 'SEC', name: 'Secret', template: 'simple', visibility: 'private' })
      .expect(201);
    expect(created.body).toMatchObject({ key: 'SEC', visibility: 'private' });
    expect(
      await rows(
        sql`select role from role_binding where scope_type = 'project' and scope_id = ${created.body.id}::uuid and principal_id = ${anna.userId}`,
      ),
    ).toEqual([{ role: 'Admin' }]);
    expect((await auditRows('project_created')).at(-1)?.details).toEqual({
      key: 'SEC',
      template: 'simple',
      visibility: 'private',
    });
  });
  it('answers each caller their own role, and the visibility', async () => {
    const detail = (who: Person) =>
      client(app, who)
        .get('/projects/FLT')
        .expect(200)
        .then((r) => projectDetailSchema.parse(r.body));
    expect([
      (await detail(anna)).role,
      (await detail(piotr)).role,
      (await detail(piotr)).visibility,
    ]).toEqual(['Admin', 'Member', 'organisation']);
    const list = projectListSchema.parse(
      (await client(app, piotr).get('/projects').expect(200)).body,
    );
    expect(list.map((p) => [p.key, p.role, p.visibility])).toContainEqual([
      'FLT',
      'Member',
      'organisation',
    ]);
  });
  it('shows a Member a private project with the role of their binding', async () => {
    const sec = (
      await client(app, anna)
        .post('/projects', { key: 'LAB2', name: 'Lab', template: 'simple', visibility: 'private' })
        .expect(201)
    ).body.id;
    await rows(
      sql`insert into role_binding (org_id, principal_type, principal_id, scope_type, scope_id, role) select o.id, 'user', ${piotr.userId}::uuid, 'project', ${sec}::uuid, 'Viewer' from organisation o`,
    );
    expect(
      projectDetailSchema.parse((await client(app, piotr).get('/projects/LAB2').expect(200)).body)
        .role,
    ).toBe('Viewer');
  });
  it('answers the people who can read a project, by name and without email', async () => {
    const people = await client(app, piotr).get('/projects/FLT/people').expect(200);
    for (const person of people.body as object[])
      expect(Object.keys(person).sort()).toEqual(['id', 'image', 'name']);
    expect(projectPeopleSchema.parse(people.body).map((p) => p.name)).toEqual(['Anna K.', 'Piotr']);
    expect(
      projectPeopleSchema
        .parse((await client(app, piotr).get('/projects/FLT/people?query=pio').expect(200)).body)
        .map((p) => p.name),
    ).toEqual(['Piotr']);
    await client(app, piotr).get('/projects/FLT/people?q=x').expect(400);
    await client(app, piotr).get('/projects/FLT/people?query=').expect(400);
    // A NUL never reaches the database: 400, like any other value the query refuses.
    await client(app, piotr).get('/projects/FLT/people?query=%00').expect(400);
    await client(app, piotr).get('/projects/FLT/people?query=a%00b').expect(400);
    // A disabled person is no reader, and a hidden project answers like a missing one.
    const jan = await signInAs(app, 'jan@example.com', 'Jan S.');
    await rows(sql`update "user" set disabled_at = now() where id = ${jan.userId}`);
    expect(
      projectPeopleSchema
        .parse((await client(app, anna).get('/projects/FLT/people').expect(200)).body)
        .map((p) => p.name),
    ).toEqual(['Anna K.', 'Piotr']);
    const notFound = { statusCode: 404, code: 'project_not_found', message: 'Project not found' };
    await client(app, piotr).get('/projects/LAB/people').expect(404, notFound);
    await client(app, piotr).get('/projects/NOPE/people').expect(404, notFound);
  });
  // Flow fixes 2026-12-18, item 6: a disabled person who still holds issues could not be found in the Assignee filter.
  it('adds, when asked for holders, the disabled people who still hold live issues in the project, marked disabled, in name order with the readers', async () => {
    await create(anna, {
      key: 'YRD',
      name: 'Yard check',
      template: 'simple',
      visibility: 'organisation',
    }).expect(201);
    const ewa = await signInAs(app, 'ewa@example.com', 'Ewa N.');
    const olek = await signInAs(app, 'olek@example.com', 'Olek B.');
    await client(app, anna)
      .post('/projects/YRD/issues', {
        title: 'Gate camera misses the trailer plate',
        assigneeId: ewa.userId,
      })
      .expect(201);
    // A reader who holds a live issue too: listed once, as a reader (review m6).
    await client(app, anna)
      .post('/projects/YRD/issues', {
        title: 'Yard lights stay on after the last shift',
        assigneeId: piotr.userId,
      })
      .expect(201);
    const gone = (
      await client(app, anna)
        .post('/projects/YRD/issues', {
          title: 'Yard map shows an old bay',
          assigneeId: olek.userId,
        })
        .expect(201)
    ).body as { key: string };
    await client(app, anna).delete(`/issues/${gone.key}`).expect(204);
    await rows(
      sql`update "user" set disabled_at = now() where id in (${ewa.userId}, ${olek.userId})`,
    );
    const names = async (path: string) => {
      const body = (await client(app, piotr).get(path).expect(200)).body as object[];
      return projectPeopleSchema
        .parse(body)
        .map((p) => (p.disabled ? `${p.name} (disabled)` : p.name));
    };
    // Plain: readers only, as every picker that assigns needs them.
    expect(await names('/projects/YRD/people')).toEqual(['Anna K.', 'Piotr']);
    // With holders: Ewa, who holds a live issue; never Olek, whose only issue is deleted.
    expect(await names('/projects/YRD/people?holders=1')).toEqual([
      'Anna K.',
      'Ewa N. (disabled)',
      'Piotr',
    ]);
    expect(await names('/projects/YRD/people?holders=1&query=ew')).toEqual(['Ewa N. (disabled)']);
    await client(app, piotr).get('/projects/YRD/people?holders=yes').expect(400);
  });
  it("writes the creator's binding with the project only: one per created project, none for a refused create or the losing one of two at once", async () => {
    // LAB's was removed by hand above; DSK was asked for twice at once and created once.
    expect(
      await rows(sql`
        select p.key from project p
        where (select count(*) from role_binding b where b.scope_type = 'project' and b.scope_id = p.id and b.principal_id = p.created_by) <> 1
        order by p.key`),
    ).toEqual([{ key: 'LAB' }]);
    expect(
      await rows(
        sql`select 1 from role_binding b where b.scope_type = 'project' and not exists (select 1 from project p where p.id = b.scope_id)`,
      ),
    ).toEqual([]);
  });
  it('fails loudly, never drops or shows the row, when the SQL lets through a project the rules refuse', async () => {
    const org = (await one(sql<{ id: string }>`select id from organisation`)).id;
    const caller: Caller = {
      userId: piotr.userId,
      credential: { kind: 'session', id: 'probe' },
      via: 'web',
      ip: null,
      userAgent: null,
      requestId: '019aa0c0-0000-7000-8000-00000000d1f7',
      clientName: null,
    };
    const member: CallerBinding[] = [{ scopeType: 'organisation', scopeId: org, role: 'Member' }];
    const owner: CallerBinding[] = [{ scopeType: 'organisation', scopeId: org, role: 'Owner' }];
    // The bindings snapshot (which the SQL reads) says Owner, the ability says Member: the two halves disagree on LAB.
    const drift = { caller, ability: defineAbilityFor(caller, member), bindings: owner };
    const projects = app.get(ProjectService);
    await expect(projects.list(drift)).rejects.toThrow(/disagree on project/);
    await expect(projects.getSchema(drift, 'LAB')).rejects.toMatchObject({
      response: { code: 'project_not_found' },
    });
  });
});
