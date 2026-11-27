import { issueSchema, projectDetailSchema } from '@wilco/contracts';
import { sql } from 'kysely';
import { eventRows, rows } from './support/db.js';
import { createIssue, type Fleet, startFleet } from './support/fleet.js';
import { client } from './support/http.js';

const conflict = (version: number) => ({
  statusCode: 409,
  code: 'version_conflict',
  message: 'This issue has changed since you loaded it.',
  version,
});

describe('editing issues', () => {
  let f: Fleet;
  const patch = (key: string, body: object, who = f.anna) =>
    client(f.app, who).patch(`/issues/${key}`, body);
  const changes = async (issueId: string) =>
    (await eventRows(issueId)).filter((row) => row.kind === 'field_changed');

  beforeAll(async () => {
    f = await startFleet();
  });
  afterAll(() => f?.app.close());
  it('writes one history row per changed field, all under one request', async () => {
    const issue = await createIssue(f, {
      title: 'Sign-in loop',
      description: 'Seen on tablets.',
      labels: ['auth'],
    });
    const response = await patch('FLT-1', {
      version: 1,
      size: 'L',
      labels: ['auth', ' tablet', 'tablet'],
      priority: 'high',
      assigneeId: f.piotr.userId,
      typeId: f.type('Bug').id,
      description: 'Seen on tablets after an hour.',
      title: 'Sign-in loop on tablets',
    }).expect(200);
    expect(issueSchema.parse(response.body)).toMatchObject({
      version: 2,
      title: 'Sign-in loop on tablets',
      type: { name: 'Bug' },
      assignee: { id: f.piotr.userId },
      priority: 'high',
      labels: ['auth', 'tablet'],
      size: 'L',
    });
    const rows = await changes(issue.id);
    expect(
      rows.map((row) => [
        row.field_key,
        row.old_value,
        row.new_value,
        row.old_display,
        row.new_display,
      ]),
    ).toEqual([
      [
        'title',
        'Sign-in loop',
        'Sign-in loop on tablets',
        'Sign-in loop',
        'Sign-in loop on tablets',
      ],
      ['description', 'Seen on tablets.', 'Seen on tablets after an hour.', null, null],
      ['type', f.type('Task').id, f.type('Bug').id, 'Task', 'Bug'],
      ['assignee', null, f.piotr.userId, null, null],
      ['priority', 'medium', 'high', 'medium', 'high'],
      ['labels', ['auth'], ['auth', 'tablet'], 'auth', 'auth, tablet'],
      ['size', null, 'L', null, 'L'],
    ]);
    expect(new Set(rows.map((row) => row.request_id))).toEqual(
      new Set([response.headers['x-request-id']]),
    );
    expect(
      rows.every(
        (row) =>
          row.actor_id === f.anna.userId &&
          row.via === 'web' &&
          row.credential_kind === 'session' &&
          row.occurred_at.getTime() === rows[0]?.occurred_at.getTime(),
      ),
    ).toBe(true);
  });
  it('writes only what changed, and nothing when nothing did', async () => {
    const issue = await createIssue(f, { title: 'Dark map style', labels: ['map'] });
    const before = (await eventRows()).length;
    const same = await patch(issue.key, {
      version: 1,
      title: 'Dark map style',
      labels: [' map'],
      size: null,
      assigneeId: null,
    }).expect(200);
    expect([same.body.version, (await eventRows()).length]).toEqual([1, before]);
    await patch(issue.key, { version: 1, title: 'Dark map style', priority: 'low' }).expect(200);
    expect((await changes(issue.id)).map((row) => row.field_key)).toEqual(['priority']);
    await patch(issue.key, { version: 2, assigneeId: f.anna.userId }).expect(200);
    await patch(issue.key, { version: 3, assigneeId: null, size: 'S', labels: [] }).expect(200);
    expect(
      (await changes(issue.id))
        .slice(2)
        .map((row) => [row.field_key, row.old_value, row.new_value, row.new_display]),
    ).toEqual([
      ['assignee', f.anna.userId, null, null],
      ['labels', ['map'], [], ''],
      ['size', null, 'S', 'S'],
    ]);
  });
  it('lets only one of two edits based on the same version through', async () => {
    const issue = await createIssue(f, { title: 'Crew switcher' });
    const answers = await Promise.all([
      patch(issue.key, { version: 1, title: 'Crew switcher in the header' }),
      patch(issue.key, { version: 1, title: 'Crew picker' }, f.piotr),
    ]);
    expect(answers.map((answer) => answer.status).sort((a, b) => a - b)).toEqual([200, 409]);
    const won = answers.find((answer) => answer.status === 200);
    expect(answers.find((answer) => answer.status === 409)?.body).toEqual(conflict(2));
    expect((await changes(issue.id)).map((row) => row.new_value)).toEqual([won?.body.title]);
  });
  it('lets only one of two type changes from the same version through', async () => {
    const issue = await createIssue(f, { title: 'Crash on rotate' });
    const answers = await Promise.all([
      patch(issue.key, { version: 1, typeId: f.type('Bug').id }),
      patch(issue.key, { version: 1, typeId: f.type('Epic').id }, f.piotr),
    ]);
    expect(answers.map((answer) => answer.status).sort((a, b) => a - b)).toEqual([200, 409]);
    expect(answers.find((answer) => answer.status === 409)?.body).toEqual(conflict(2));
    expect(await changes(issue.id)).toHaveLength(1);
  });
  it('clears the description, and takes ids in any case', async () => {
    const issue = await createIssue(f, {
      title: 'Upper-case ids',
      description: 'Old text.',
      assigneeId: f.piotr.userId,
    });
    await patch(issue.key, { version: 1, description: '' }).expect(200);
    const same = await patch(issue.key, {
      version: 2,
      typeId: issue.type.id.toUpperCase(),
      assigneeId: f.piotr.userId.toUpperCase(),
    }).expect(200);
    expect(same.body.version).toBe(2);
    const assigned = await patch(issue.key, {
      version: 2,
      assigneeId: f.anna.userId.toUpperCase(),
    }).expect(200);
    expect(assigned.body.assignee.id).toBe(f.anna.userId);
    expect(
      (await changes(issue.id)).map((row) => [row.field_key, row.old_value, row.new_value]),
    ).toEqual([
      ['description', 'Old text.', ''],
      ['assignee', f.piotr.userId, f.anna.userId],
    ]);
  });
  it('refuses an edit based on an old version and says which version is current', async () => {
    const issue = await createIssue(f, { title: 'Offline maps' });
    await patch(issue.key, { version: 1, title: 'Offline maps for crews' }).expect(200);
    await patch(issue.key, { version: 2, priority: 'high' }).expect(200);
    const before = await eventRows(issue.id);
    await patch(issue.key, { version: 1, title: 'Offline maps, again' }, f.piotr).expect(
      409,
      conflict(3),
    );
    await patch(issue.key, { version: 9, title: 'Offline maps, again' }, f.piotr).expect(
      409,
      conflict(3),
    );
    // A stale version is refused even when nothing would change: the version is checked first.
    await patch(issue.key, { version: 1, title: 'Offline maps for crews' }).expect(
      409,
      conflict(3),
    );
    expect(await eventRows(issue.id)).toEqual(before);
    expect(
      (await client(f.app, f.piotr).get(`/issues/${issue.key}`).expect(200)).body,
    ).toMatchObject({ version: 3, title: 'Offline maps for crews' });
  });
  it('refuses values that do not fit', async () => {
    const issue = await createIssue(f, { title: 'Keyboard shortcuts' });
    await client(f.app, f.anna)
      .post('/projects', { key: 'OPS', name: 'Operations', template: 'simple' })
      .expect(201);
    const ops = projectDetailSchema.parse(
      (await client(f.app, f.anna).get('/projects/OPS').expect(200)).body,
    );
    const cases: [body: object, fields: Record<string, string>][] = [
      [{ title: 'x' }, { version: 'invalid_type' }],
      [{ version: 0, title: 'x' }, { version: 'too_small' }],
      [{ version: 1.5, title: 'x' }, { version: 'invalid_type' }],
      [{ version: 1, title: ' ' }, { title: 'too_small' }],
      [{ version: 1, typeId: ops.types[0]?.id }, { typeId: 'unknown' }],
      [
        { version: 1, assigneeId: '019aa0c0-0000-7000-8000-000000000999' },
        { assigneeId: 'unknown' },
      ],
      [{ version: 1, statusId: f.status('Done').id }, { statusId: 'unrecognized_keys' }],
      [{ version: 1, id: issue.id }, { id: 'unrecognized_keys' }],
      [{ version: 1, labels: ['a', 'x'.repeat(51)] }, { 'labels.1': 'too_big' }],
      [{ version: 1, title: 'a\u0000b' }, { title: 'invalid_format' }],
      [{ version: 1, description: 'a\u0000b' }, { description: 'invalid_format' }],
      [{ version: 1, labels: ['a\u0000b'] }, { 'labels.0': 'invalid_format' }],
      [{ version: 1, title: 'a\uD800' }, { title: 'invalid_format' }],
      [{ version: 1, description: '\uDFFF' }, { description: 'invalid_format' }],
      [{ version: 1, labels: ['\uD83D'] }, { 'labels.0': 'invalid_format' }],
    ];
    for (const [body, fields] of cases) {
      expect((await patch(issue.key, body).expect(422)).body, JSON.stringify(body)).toEqual({
        statusCode: 422,
        code: 'validation_failed',
        message: 'Some fields are not valid.',
        fields,
      });
    }
    expect(await changes(issue.id)).toEqual([]);
    await patch('FLT-999', { version: 1, title: 'x' }).expect(404, {
      statusCode: 404,
      code: 'issue_not_found',
      message: 'Issue not found',
    });
  });
  it('keeps a stored assignee who can no longer read the project on a save that leaves the assignee alone', async () => {
    const issue = await createIssue(f, { title: 'Kept assignee', assigneeId: f.piotr.userId });
    // Piotr, an organisation Member without a binding, no longer reads FLT.
    await rows(sql`update project set visibility = 'private' where key = 'FLT'`);
    try {
      await patch(issue.key, { version: issue.version, title: 'Kept assignee, renamed' }).expect(
        200,
      );
    } finally {
      await rows(sql`update project set visibility = 'organisation' where key = 'FLT'`);
    }
  });
});
