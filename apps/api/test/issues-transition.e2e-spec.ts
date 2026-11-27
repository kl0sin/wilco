import { issueSchema, projectDetailSchema } from '@wilco/contracts';
import { sql } from 'kysely';
import { eventRows, rows } from './support/db.js';
import { createIssue, type Fleet, startFleet } from './support/fleet.js';
import { client } from './support/http.js';

const failure = (statusCode: number, code: string, message: string) => ({
  statusCode,
  code,
  message,
});
const invalidResolution = failure(
  422,
  'resolution_invalid',
  'This resolution is not offered by this status.',
);
const notAllowed = failure(
  422,
  'transition_not_allowed',
  'This move is not allowed by the workflow.',
);

describe('moving issues', () => {
  let f: Fleet;
  const move = (key: string, body: object, who = f.anna) =>
    client(f.app, who).post(`/issues/${key}/transition`, body);
  const to = (name: string) => f.status(name).id;
  const moved = async (key: string, body: object) =>
    issueSchema.parse((await move(key, body).expect(200)).body);

  beforeAll(async () => {
    f = await startFleet();
  });
  afterAll(() => f?.app.close());
  it('moves to a status, with a note, and writes it to history', async () => {
    const issue = await createIssue(f, { title: 'Sync stalls when the clock changes' });
    const response = await move(issue.key, {
      version: 1,
      toStatusId: to('In progress'),
      note: '  Starting with the tablet build. ',
    }).expect(200);
    const started = issueSchema.parse(response.body);
    expect(started).toMatchObject({
      version: 2,
      status: { name: 'In progress' },
      resolution: null,
      resolvedAt: null,
    });
    expect(started.updatedAt > issue.updatedAt).toBe(true);
    expect(started.transitions.map((transition) => transition.name)).toEqual([
      'To do',
      'Reopened',
      'Code review',
      'Ready for QA',
      'In QA',
      'Done',
      'Closed',
    ]);
    const [, row, ...more] = await eventRows(issue.id);
    expect(more).toEqual([]);
    expect(row).toMatchObject({
      kind: 'transitioned',
      field_key: 'status',
      old_value: to('To do'),
      new_value: to('In progress'),
      old_display: 'To do',
      new_display: 'In progress',
      meta: { note: 'Starting with the tablet build.' },
      actor_id: f.anna.userId,
      via: 'web',
      credential_kind: 'session',
      request_id: response.headers['x-request-id'],
    });
  });
  it('asks for a resolution from the list when the status has one', async () => {
    const issue = await createIssue(f, { title: 'Duplicate push after reconnect' });
    await move(issue.key, { version: 1, toStatusId: to('Closed') }).expect(
      422,
      failure(422, 'resolution_required', 'This status needs a resolution.'),
    );
    await move(issue.key, { version: 1, toStatusId: to('Closed'), resolution: 'Fixed' }).expect(
      422,
      invalidResolution,
    );
    await move(issue.key, { version: 1, toStatusId: to('Done'), resolution: 'Duplicate' }).expect(
      422,
      invalidResolution,
    );
    expect(await eventRows(issue.id)).toHaveLength(1);
    const closed = await moved(issue.key, {
      version: 1,
      toStatusId: to('Closed'),
      resolution: "Won't do",
    });
    expect(closed).toMatchObject({
      version: 2,
      status: { name: 'Closed' },
      resolution: "Won't do",
    });
    expect(closed.resolvedAt).not.toBeNull();
    const rows = (await eventRows(issue.id)).slice(1);
    expect(
      rows.map((row) => [
        row.kind,
        row.field_key,
        row.old_value,
        row.new_value,
        row.old_display,
        row.new_display,
        row.meta,
      ]),
    ).toEqual([
      ['transitioned', 'status', to('To do'), to('Closed'), 'To do', 'Closed', {}],
      ['field_changed', 'resolution', null, "Won't do", null, "Won't do", {}],
    ]);
    expect(rows[0]?.request_id).toBe(rows[1]?.request_id);
  });
  it('keeps the resolved time between two done statuses and clears the resolution where there is no list', async () => {
    const issue = await createIssue(f, { title: 'Map tiles blank after a locale switch' });
    const closed = await moved(issue.key, {
      version: 1,
      toStatusId: to('Closed'),
      resolution: 'Duplicate',
    });
    const done = await moved(issue.key, { version: 2, toStatusId: to('Done') });
    expect([done.resolution, done.resolvedAt]).toEqual([null, closed.resolvedAt]);
    expect(
      (await eventRows(issue.id))
        .slice(-2)
        .map((row) => [row.field_key, row.old_value, row.new_value]),
    ).toEqual([
      ['status', to('Closed'), to('Done')],
      ['resolution', 'Duplicate', null],
    ]);
  });
  it('clears the resolved time when the issue is reopened', async () => {
    const issue = await createIssue(f, { title: 'Wrong time zone in the weekly summary' });
    await moved(issue.key, { version: 1, toStatusId: to('Closed'), resolution: 'No repro' });
    const reopened = await moved(issue.key, { version: 2, toStatusId: to('Reopened') });
    expect([reopened.status.name, reopened.resolution, reopened.resolvedAt]).toEqual([
      'Reopened',
      null,
      null,
    ]);
    expect((await eventRows(issue.id)).map((row) => row.field_key)).toEqual([
      null,
      'status',
      'resolution',
      'status',
      'resolution',
    ]);
  });
  it('refuses a move to the status it is in, and one based on an old version', async () => {
    const issue = await createIssue(f, { title: 'Export the change history' });
    await move(issue.key, { version: 1, toStatusId: to('To do') }).expect(
      409,
      failure(409, 'same_status', 'The issue is already in this status.'),
    );
    await moved(issue.key, { version: 1, toStatusId: to('In QA') });
    await move(issue.key, { version: 1, toStatusId: to('Done') }).expect(409, {
      ...failure(409, 'version_conflict', 'This issue has changed since you loaded it.'),
      version: 2,
    });
    expect(await eventRows(issue.id)).toHaveLength(2);
  });
  it('takes a status id in upper case like the lower-case one', async () => {
    const issue = await createIssue(f, { title: 'Crew list sorts by surname' });
    const started = await moved(issue.key, {
      version: 1,
      toStatusId: to('In progress').toUpperCase(),
    });
    expect([started.version, started.status.id]).toEqual([2, to('In progress')]);
    expect((await eventRows(issue.id)).map((row) => row.new_value)).toEqual([
      null,
      to('In progress'),
    ]);
  });
  it('lets only one of two moves from the same version through', async () => {
    const issue = await createIssue(f, { title: 'Per-crew sync schedule' });
    const answers = await Promise.all([
      move(issue.key, { version: 1, toStatusId: to('In progress') }),
      move(issue.key, { version: 1, toStatusId: to('Code review') }, f.piotr),
    ]);
    expect(answers.map((answer) => answer.status).sort((a, b) => a - b)).toEqual([200, 409]);
    expect(answers.find((answer) => answer.status === 409)?.body).toEqual({
      ...failure(409, 'version_conflict', 'This issue has changed since you loaded it.'),
      version: 2,
    });
    expect((await eventRows(issue.id)).filter((row) => row.kind === 'transitioned')).toHaveLength(
      1,
    );
  });
  it('follows the workflow once a project narrows it', async () => {
    await client(f.app, f.anna)
      .post('/projects', { key: 'OPS', name: 'Operations', template: 'simple' })
      .expect(201);
    const ops = projectDetailSchema.parse(
      (await client(f.app, f.anna).get('/projects/OPS').expect(200)).body,
    );
    const id = (name: string) => ops.statuses.find((status) => status.name === name)?.id ?? '';
    // As the migration role: the workflow route names a transition after its target, and this test pins that an issue offers the stored name ('Finish').
    await rows(
      sql`delete from workflow_transition where project_id = ${ops.id} and to_status_id = ${id('Done')}`,
    );
    await rows(
      sql`insert into workflow_transition (project_id, from_status_id, to_status_id, name) values (${ops.id}, ${id('In progress')}, ${id('Done')}, 'Finish')`,
    );
    const issue = issueSchema.parse(
      (
        await client(f.app, f.anna)
          .post('/projects/OPS/issues', { title: 'Rotate the keys' })
          .expect(201)
      ).body,
    );
    expect(issue.transitions.map((transition) => transition.name)).toEqual(['In progress']);
    for (const toStatusId of [id('Done'), to('Done'), '019aa0c0-0000-7000-8000-000000000999'])
      await move(issue.key, { version: 1, toStatusId }).expect(422, notAllowed);
    expect(await eventRows(issue.id)).toHaveLength(1);
    const started = await moved(issue.key, { version: 1, toStatusId: id('In progress') });
    expect(started.transitions.map((transition) => transition.name)).toEqual(['To do', 'Finish']);
    await moved(issue.key, { version: 2, toStatusId: id('Done') });
  });
  it('refuses bodies that do not fit', async () => {
    const issue = await createIssue(f, { title: 'Empty state for a new project' });
    const cases: [body: object, fields: Record<string, string>][] = [
      [{ toStatusId: to('Done') }, { version: 'invalid_type' }],
      [{ version: 1, toStatusId: 'done' }, { toStatusId: 'invalid_format' }],
      [{ version: 1, toStatusId: to('Done'), note: ' ' }, { note: 'too_small' }],
      [{ version: 1, toStatusId: to('Done'), note: 'x'.repeat(2001) }, { note: 'too_big' }],
      [{ version: 1, toStatusId: to('Closed'), resolution: '' }, { resolution: 'too_small' }],
      [{ version: 1, toStatusId: to('Done'), note: 'a\u0000b' }, { note: 'invalid_format' }],
      [{ version: 1, toStatusId: to('Done'), note: '\uD800' }, { note: 'invalid_format' }],
      [
        { version: 1, toStatusId: to('Done'), statusId: to('Done') },
        { statusId: 'unrecognized_keys' },
      ],
    ];
    for (const [body, fields] of cases)
      expect(
        (await move(issue.key, body).expect(422)).body.fields,
        JSON.stringify(body).slice(0, 80),
      ).toEqual(fields);
    expect(await eventRows(issue.id)).toHaveLength(1);
  });
  // Last, so that it checks every issue the tests above moved.
  it('leaves every issue with a resolved time exactly when it is done, and a resolution only from its status', async () => {
    const issue = await createIssue(f, { title: 'Walk the whole workflow' });
    let version = 1;
    for (const name of [
      'In progress',
      'Closed',
      'Reopened',
      'Done',
      'Closed',
      'Done',
      'To do',
      'Closed',
      'In QA',
      'Done',
    ]) {
      const status = f.status(name);
      const resolution = status.resolutions.at(-1);
      version = (
        await moved(issue.key, {
          version,
          toStatusId: status.id,
          ...(resolution === undefined ? {} : { resolution }),
        })
      ).version;
    }
    expect(version).toBe(11);
    const broken = await rows(sql`
      select i.number from issue i join status s on s.id = i.status_id
      where (s.category = 'done') <> (i.resolved_at is not null)
         or (i.resolution is not null and not i.resolution = any (s.resolutions))
         or (cardinality(s.resolutions) > 0 and i.resolution is null)`);
    expect(broken).toEqual([]);
  });
});
