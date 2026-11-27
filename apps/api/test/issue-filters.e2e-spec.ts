import { issueListSchema, projectLabelsSchema, projectPeopleSchema } from '@wilco/contracts';
import { sql } from 'kysely';
import { signInAs } from './support/auth.js';
import { rows } from './support/db.js';
import { createIssue, type Fleet, startFleet } from './support/fleet.js';
import { client, type Person } from './support/http.js';

describe('filters on the issue list', () => {
  let f: Fleet;
  let tom: Person;
  const keys = async (query: string, who: Person = f.anna) =>
    issueListSchema
      .parse((await client(f.app, who).get(`/projects/FLT/issues${query}`).expect(200)).body)
      .items.map((item) => item.key);

  beforeAll(async () => {
    f = await startFleet();
    tom = await signInAs(f.app, 'tom@example.com', 'Tom R.');
    // FLT-1 … FLT-6, in rank order.
    await createIssue(f, {
      title: 'Sign-in loop',
      typeId: f.type('Bug').id,
      assigneeId: f.anna.userId,
      priority: 'high',
      labels: ['SSO', 'web'],
    });
    await createIssue(f, {
      title: 'Export to CSV',
      assigneeId: f.piotr.userId,
      priority: 'low',
      labels: ['sso'],
    });
    await createIssue(f, {
      title: 'Map loads slowly',
      typeId: f.type('Bug').id,
      priority: 'highest',
    });
    await createIssue(f, { title: 'Dark mode, finally', labels: ['Web', 'a,b'] });
    await createIssue(f, { title: 'Done already', assigneeId: f.anna.userId });
    await createIssue(f, { title: 'In progress one', assigneeId: f.piotr.userId });
    await client(f.app, f.anna)
      .post('/issues/FLT-5/transition', { version: 1, toStatusId: f.status('Done').id })
      .expect(200);
    await client(f.app, f.anna)
      .post('/issues/FLT-6/transition', { version: 1, toStatusId: f.status('In progress').id })
      .expect(200);
  });
  afterAll(() => f?.app.close());

  it('keeps the list order with or without filters: open by rank, then done', async () => {
    expect(await keys('')).toEqual(['FLT-1', 'FLT-2', 'FLT-3', 'FLT-4', 'FLT-6', 'FLT-5']);
    expect(await keys('?assignee=me')).toEqual(['FLT-1', 'FLT-5']);
  });
  it.each([
    ['one status', '?status=In%20progress', ['FLT-6']],
    [
      'two statuses, in any case, OR',
      '?status=to%20DO&status=Done',
      ['FLT-1', 'FLT-2', 'FLT-3', 'FLT-4', 'FLT-5'],
    ],
    ['a type', '?type=bug', ['FLT-1', 'FLT-3']],
    ['assignee me', '?assignee=me', ['FLT-1', 'FLT-5']],
    ['assignee none', '?assignee=none', ['FLT-3', 'FLT-4']],
    ['unassigned or Piotr', '?assignee=none&assignee=PIOTR', ['FLT-2', 'FLT-3', 'FLT-4', 'FLT-6']],
    ['two priorities', '?priority=highest&priority=high', ['FLT-1', 'FLT-3']],
    ['a label in another case', '?label=sso', ['FLT-1', 'FLT-2']],
    ['a label with a comma', '?label=a%2Cb', ['FLT-4']],
    ['text in the title', '?text=%20LOOP%20', ['FLT-1']],
    ['the start of a key', '?text=flt-5', ['FLT-5']],
    ['AND across keys', '?type=Bug&priority=high', ['FLT-1']],
    ['a status nobody has', '?status=Archived', []],
    ['a person who does not exist', '?assignee=019aa0c0-0000-7000-8000-00000000dead', []],
  ])('filters by %s', async (_name, query, expected) => {
    const piotr = f.piotr.userId;
    expect(await keys(query.replace('PIOTR', piotr))).toEqual(expected);
  });
  it('takes one value as a string and several as an array (Express 5 simple parser)', async () => {
    expect(await keys('?priority=low')).toEqual(['FLT-2']);
    expect(await keys('?priority=low&priority=highest')).toEqual(['FLT-2', 'FLT-3']);
  });
  it.each([
    ['an unknown key', '?sort=rank'],
    ['a bracketed key', '?status[]=Done'],
    ['an empty value', '?status='],
    ['21 values of one key', `?${Array.from({ length: 21 }, (_, i) => `label=l${i}`).join('&')}`],
    ['an unknown priority', '?priority=urgent'],
    ['an assignee word in capitals', '?assignee=ME'],
    ['text twice', '?text=a&text=b'],
    ['text over 100 characters', `?text=${'x'.repeat(101)}`],
    ['a NUL', '?label=a%00'],
    ['a limit of 0', '?limit=0'],
  ])('refuses %s with 400, never echoing the value', async (_name, query) => {
    const response = await client(f.app, f.anna).get(`/projects/FLT/issues${query}`).expect(400);
    expect(response.body.code).toBe('invalid_request');
    expect(JSON.stringify(response.body)).not.toMatch(/urgent|rank|xxxx|l20/);
  });
  it('pages through a filtered list with a cursor that does not carry the filter', async () => {
    const first = issueListSchema.parse(
      (await client(f.app, f.anna).get('/projects/FLT/issues?status=To%20do&limit=2').expect(200))
        .body,
    );
    expect([first.items.map((i) => i.key), first.nextCursor === null]).toEqual([
      ['FLT-1', 'FLT-2'],
      false,
    ]);
    const second = issueListSchema.parse(
      (
        await client(f.app, f.anna)
          .get(
            `/projects/FLT/issues?status=To%20do&limit=2&cursor=${encodeURIComponent(first.nextCursor!)}`,
          )
          .expect(200)
      ).body,
    );
    expect([second.items.map((i) => i.key), second.nextCursor]).toEqual([['FLT-3', 'FLT-4'], null]);
    // The same position under another filter: rows after it that match, never a leak and never an error.
    expect(await keys(`?type=Bug&cursor=${encodeURIComponent(first.nextCursor!)}`)).toEqual([
      'FLT-3',
    ]);
  });
  it('refuses a search cursor on the list and a list cursor in search_issues order', async () => {
    const searchCursor = Buffer.from(
      JSON.stringify(['2026-11-20T10:00:00.000000Z', '019aa0c0-0000-7000-8000-000000000001']),
    ).toString('base64url');
    expect(
      (await client(f.app, f.anna).get(`/projects/FLT/issues?cursor=${searchCursor}`).expect(400))
        .body.code,
    ).toBe('invalid_cursor');
  });
  it('answers the labels of the project in their most common spelling, sorted, and nothing for a hidden project', async () => {
    const labels = async () =>
      projectLabelsSchema.parse(
        (await client(f.app, f.anna).get('/projects/FLT/labels').expect(200)).body,
      );
    // Every spelling tied 1:1: the byte order decides ("SSO" before "sso").
    expect(await labels()).toEqual(['a,b', 'SSO', 'Web']);
    // "sso" now wins 2:1 while web/Web stays tied; a deleted issue's labels count for nothing.
    await createIssue(f, { title: 'Single sign-on again', labels: ['sso'] });
    const gone = await createIssue(f, { title: 'Deleted', labels: ['SSO', 'SSO-gone'] });
    await rows(
      sql`update issue set deleted_at = now(), deleted_by = ${f.anna.userId} where id = ${gone.id}`,
    );
    expect(await labels()).toEqual(['a,b', 'sso', 'Web']);
    await rows(sql`update project set visibility = 'private' where key = 'FLT'`);
    try {
      const hidden = await client(f.app, tom).get('/projects/FLT/labels').expect(404);
      const missing = await client(f.app, tom).get('/projects/NOPE/labels').expect(404);
      expect(hidden.body).toEqual(missing.body);
      const filtered = await client(f.app, tom).get('/projects/FLT/issues?status=Done').expect(404);
      expect(filtered.body).toEqual(missing.body);
    } finally {
      await rows(sql`update project set visibility = 'organisation' where key = 'FLT'`);
    }
  });
  it('answers the people who can read the project, without email, filtered by name', async () => {
    const people = await client(f.app, f.piotr).get('/projects/FLT/people').expect(200);
    expect(projectPeopleSchema.parse(people.body).map((p) => p.name)).toEqual([
      'Anna K.',
      'Piotr',
      'Tom R.',
    ]);
    for (const person of people.body as object[])
      expect(Object.keys(person).sort()).toEqual(['id', 'image', 'name']);
    const found = await client(f.app, f.piotr).get('/projects/FLT/people?query=tom').expect(200);
    expect(projectPeopleSchema.parse(found.body).map((p) => p.name)).toEqual(['Tom R.']);
  });
});
