import { randomUUID } from 'node:crypto';
import { Logger } from '@nestjs/common';
import { issueSchema, projectDetailSchema } from '@wilco/contracts';
import { sql } from 'kysely';
import request from 'supertest';
import { signInAs } from './support/auth.js';
import { eventRows, one, rows } from './support/db.js';
import { createIssue, type Fleet, startFleet, uuidv7 } from './support/fleet.js';
import { client } from './support/http.js';

const notFound = { statusCode: 404, code: 'issue_not_found', message: 'Issue not found' };

describe('creating and reading issues', () => {
  let f: Fleet;
  const post = (body: object, who = f.anna, key = 'FLT') =>
    client(f.app, who).post(`/projects/${key}/issues`, body);
  const count = () =>
    one(
      sql<{
        issues: number;
        events: number;
        next: number;
      }>`select (select count(*)::int from issue) as issues, (select count(*)::int from issue_event) as events, (select next_issue_number from project where key = 'FLT') as next`,
    );

  beforeAll(async () => {
    f = await startFleet();
  });
  afterAll(() => f?.app.close());
  it('fills in the defaults and writes one history row', async () => {
    const response = await post({ title: '  Sign-in loop with single sign-on ' }).expect(201);
    const issue = issueSchema.parse(response.body);
    expect(issue).toMatchObject({
      key: 'FLT-1',
      projectKey: 'FLT',
      title: 'Sign-in loop with single sign-on',
      description: '',
      resolution: null,
      assignee: null,
      reporter: { id: f.anna.userId, name: 'Anna K.', image: null },
      priority: 'medium',
      labels: [],
      size: null,
      parentId: null,
      version: 1,
      createdVia: 'web',
      resolvedAt: null,
    });
    expect([issue.type.name, issue.status.name, issue.id[14]]).toEqual(['Task', 'To do', '7']);
    expect(issue.transitions.map((transition) => transition.name)).toEqual([
      'Reopened',
      'In progress',
      'Code review',
      'Ready for QA',
      'In QA',
      'Done',
      'Closed',
    ]);
    const session = await one(
      sql<{ id: string }>`select id from session where user_id = ${f.anna.userId}`,
    );
    expect(await eventRows(issue.id)).toMatchObject([
      {
        kind: 'created',
        project_id: f.fleet.id,
        actor_id: f.anna.userId,
        actor_kind: 'user',
        via: 'web',
        credential_kind: 'session',
        credential_id: session.id,
        request_id: response.headers['x-request-id'],
        field_key: null,
        old_value: null,
        new_value: null,
        meta: {},
      },
    ]);
    await client(f.app, f.piotr).get('/issues/FLT-1').expect(200, response.body);
  });
  it('takes every field at creation and cleans the labels', async () => {
    const issue = await createIssue(f, {
      title: 'Map pin flicker',
      description: 'Seen on **tablets**.',
      typeId: f.type('Bug').id,
      assigneeId: f.piotr.userId,
      priority: 'high',
      labels: [' tablet', 'map ', 'tablet'],
      size: 'M',
    });
    expect(issue).toMatchObject({
      key: 'FLT-2',
      description: 'Seen on **tablets**.',
      type: { name: 'Bug', icon: 'bug' },
      assignee: { id: f.piotr.userId, name: 'Piotr' },
      priority: 'high',
      labels: ['tablet', 'map'],
      size: 'M',
    });
  });
  it('gives issues created at the same moment their own numbers and ranks, in one order', async () => {
    const answers = await Promise.all(
      Array.from({ length: 10 }, (_, index) => post({ title: `At once ${index}` })),
    );
    expect(answers.map((answer) => answer.status)).toEqual(Array(10).fill(201));
    const all = await rows(
      sql<{ number: number; rank: string }>`select number, rank from issue order by rank`,
    );
    expect(all.map((row) => row.number)).toEqual(
      Array.from({ length: 12 }, (_, index) => index + 1),
    );
    expect(new Set(all.map((row) => row.rank)).size).toBe(12);
    expect((await count()).next).toBe(13);
  });
  it('answers a repeated create with the same issue and writes nothing', async () => {
    const body = { id: await uuidv7(), title: 'Sent twice' };
    const first = await post(body).expect(201);
    const before = await count();
    expect((await post(body).expect(200)).body).toEqual(first.body);
    expect(await count()).toEqual(before);
  });
  it('makes one issue out of the same create sent five times at once', async () => {
    const id = await uuidv7();
    const before = await count();
    const answers = await Promise.all(
      Array.from({ length: 5 }, () => post({ id, title: 'Sent five times' })),
    );
    expect(answers.map((answer) => answer.status).sort((a, b) => a - b)).toEqual([
      200, 200, 200, 200, 201,
    ]);
    expect(new Set(answers.map((answer) => answer.body.key)).size).toBe(1);
    expect(await count()).toEqual({
      issues: before.issues + 1,
      events: before.events + 1,
      next: before.next + 1,
    });
  });
  it('refuses an id that somebody else used, or that lives in another project', async () => {
    const id = await uuidv7();
    await post({ id, title: 'Mine' }).expect(201);
    await client(f.app, f.anna)
      .post('/projects', { key: 'OPS', name: 'Operations', template: 'simple' })
      .expect(201);
    const before = await count();
    const conflict = { statusCode: 409, code: 'id_conflict', message: 'This id is already used.' };
    await post({ id, title: 'Mine' }, f.piotr).expect(409, conflict);
    await post({ id, title: 'Mine' }, f.anna, 'OPS').expect(409, conflict);
    expect((await post({ id: randomUUID(), title: 'Not a v7' }).expect(422)).body.fields).toEqual({
      id: 'invalid_format',
    });
    expect(await count()).toEqual(before);
  });
  it('refuses what does not fit the project', async () => {
    const ops = projectDetailSchema.parse(
      (await client(f.app, f.anna).get('/projects/OPS').expect(200)).body,
    );
    const jan = await signInAs(f.app, 'jan@example.com', 'Jan S.');
    await rows(sql`update "user" set disabled_at = now() where id = ${jan.userId}`);
    const before = await count();
    const cases: [body: object, fields: Record<string, string>][] = [
      [{ title: 'x', typeId: ops.types[0]?.id }, { typeId: 'unknown' }],
      [{ title: 'x', typeId: f.status('To do').id }, { typeId: 'unknown' }],
      [
        { title: 'x', assigneeId: '019aa0c0-0000-7000-8000-000000000999' },
        { assigneeId: 'unknown' },
      ],
      [{ title: 'x', assigneeId: jan.userId }, { assigneeId: 'unknown' }],
      [{ title: '   ' }, { title: 'too_small' }],
      [{ title: 'x'.repeat(256) }, { title: 'too_big' }],
      [{ title: 'x', description: 'x'.repeat(50_001) }, { description: 'too_big' }],
      [
        { title: 'x', labels: Array.from({ length: 21 }, (_, index) => `l${index}`) },
        { labels: 'too_big' },
      ],
      [{ title: 'x', labels: ['ok', ' '] }, { 'labels.1': 'too_small' }],
      [{ title: 'x', labels: ['x'.repeat(51)] }, { 'labels.0': 'too_big' }],
      [{ title: 'x', priority: 'urgent' }, { priority: 'invalid_value' }],
      [{ title: 'x', size: 'XXL' }, { size: 'invalid_value' }],
      [{ title: 'x', statusId: f.status('Done').id }, { statusId: 'unrecognized_keys' }],
      [{ title: 'x', version: 3 }, { version: 'unrecognized_keys' }],
      [{ title: 'a\u0000b' }, { title: 'invalid_format' }],
      [{ title: 'x', description: 'a\u0000b' }, { description: 'invalid_format' }],
      [{ title: 'a\uD800b' }, { title: 'invalid_format' }],
      [{ title: 'x', description: '\uDFFF' }, { description: 'invalid_format' }],
      [{ title: 'x', labels: ['\uD83D'] }, { 'labels.0': 'invalid_format' }],
    ];
    for (const [body, fields] of cases) {
      const response = await post(body).expect(422);
      expect(response.body, JSON.stringify(body).slice(0, 80)).toEqual({
        statusCode: 422,
        code: 'validation_failed',
        message: 'Some fields are not valid.',
        fields,
      });
    }
    expect(await count()).toEqual(before);
  });
  it('answers keys that cannot be found, and wants an origin', async () => {
    await post({ title: 'x' }, f.anna, 'NOPE').expect(404, {
      statusCode: 404,
      code: 'project_not_found',
      message: 'Project not found',
    });
    for (const key of ['FLT-999', 'flt-1', 'FLT-0', 'FLT-01', 'FLT', 'FLT-99999999999'])
      await client(f.app, f.anna).get(`/issues/${key}`).expect(404, notFound);
    await rows(
      sql`update issue set deleted_at = now(), deleted_by = ${f.anna.userId} where number = 3`,
    ); // nothing in the product deletes yet
    await client(f.app, f.anna).get('/issues/FLT-3').expect(404, notFound);
    const response = await request(f.app.getHttpServer())
      .post('/api/v1/projects/FLT/issues')
      .set('Cookie', f.anna.cookie)
      .send({ title: 'x' })
      .expect(403);
    expect(response.body.code).toBe('origin_not_allowed');
  });
  it('answers a project key that cannot exist like a missing project, on every route', async () => {
    const missing = { statusCode: 404, code: 'project_not_found', message: 'Project not found' };
    const error = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    try {
      const before = await count();
      // A NUL, a space, lower case, too long, too short, a dash, a dot and an encoded slash: each reaches the route as the key.
      for (const key of [
        'A%00B',
        'FLT%00',
        '%20',
        'flt',
        'ABCDEFGHIJK',
        'F',
        'FL-T',
        'FL.T',
        'F%2FT',
      ])
        for (const send of [
          () => client(f.app, f.anna).get(`/projects/${key}`),
          () => client(f.app, f.anna).get(`/projects/${key}/issues`),
          () => client(f.app, f.anna).post(`/projects/${key}/issues`, { title: 'x' }),
        ])
          expect(await send().then((response) => [response.status, response.body]), key).toEqual([
            404,
            missing,
          ]);
      // These never reach a route, whatever project they name: an encoded lone surrogate or a cut-off character cannot be decoded, and an empty key leaves no route to match.
      for (const [path, body] of [
        ['/projects/%ED%A0%80', { statusCode: 400, code: 'bad_request', message: 'Bad request' }],
        [
          '/projects/%F0%9F/issues',
          { statusCode: 400, code: 'bad_request', message: 'Bad request' },
        ],
        ['/projects//issues', { statusCode: 404, code: 'not_found', message: 'Not found' }],
      ] as const) {
        for (const response of [
          await client(f.app, f.anna).get(path),
          await client(f.app, f.anna).post(path, { title: 'x' }),
        ])
          expect([response.status, response.body], path).toEqual([body.statusCode, body]);
      }
      expect(await count()).toEqual(before);
      expect(error).not.toHaveBeenCalled();
    } finally {
      error.mockRestore();
    }
  });
  it('refuses an assignee who cannot read the project, as it refuses an unknown person', async () => {
    const tom = await signInAs(f.app, 'tom@example.com', 'Tom R.');
    await client(f.app, f.anna)
      .post('/projects', { key: 'SEC', name: 'Secret', template: 'simple' })
      .expect(201);
    await rows(sql`update project set visibility = 'private' where key = 'SEC'`); // Task 4 adds the field to the create body
    const stranger = await client(f.app, f.anna)
      .post('/projects/SEC/issues', { title: 'x', assigneeId: tom.userId })
      .expect(422);
    const unknown = await client(f.app, f.anna)
      .post('/projects/SEC/issues', {
        title: 'x',
        assigneeId: '019aa0c0-0000-7000-8000-00000000dead',
      })
      .expect(422);
    expect(stranger.body).toEqual(unknown.body);
  });
});
