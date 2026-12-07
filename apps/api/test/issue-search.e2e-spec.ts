import { type IssueSearch, issueSearchSchema, projectSettingsSchema } from '@wilco/contracts';
import request from 'supertest';
import { CompiledQuery, type Kysely, sql } from 'kysely';
import pg from 'pg';
import { KYSELY } from '../src/db/db.module.js';
import type { DB } from '../src/db/db.types.js';
import { signInAs } from './support/auth.js';
import { IssueService } from '../src/issues/issue.service.js';
import { auditRows, eventRows, rows } from './support/db.js';
import { createIssue, type Fleet, ownerAccess, startFleet } from './support/fleet.js';
import { client, type Person } from './support/http.js';
import { bulkRank } from './support/links.js';

// `GET /issues?text=`: the command menu's search across projects. Fleet (FLT) is open to the organisation; Dispatch (DSP) and Depot floor (DPF) are private, Piotr is a Member of DSP only and Jan S. a Viewer of DPF only, Tom R. holds no binding; Archive (ARC) is archived.
describe('searching issues across projects', () => {
  let f: Fleet;
  let tom: Person;
  let jan: Person;
  const as = (who: Person) => client(f.app, who);
  const search = async (who: Person, query: string): Promise<IssueSearch> =>
    issueSearchSchema.parse((await as(who).get(`/issues?${query}`).expect(200)).body);
  const keys = async (who: Person, query: string) =>
    (await search(who, query)).items.map((item) => item.key);
  const written = async () => [(await eventRows()).length, (await auditRows()).length];

  beforeAll(async () => {
    f = await startFleet();
    tom = await signInAs(f.app, 'tom@example.com', 'Tom R.');
    jan = await signInAs(f.app, 'jan@example.com', 'Jan S.');
    for (const [key, name] of [
      ['DSP', 'Dispatch'],
      ['DPF', 'Depot floor'],
    ])
      await as(f.anna)
        .post('/projects', { key, name, template: 'software', visibility: 'private' })
        .expect(201);
    await as(f.anna).put(`/projects/DSP/members/${f.piotr.userId}`, { role: 'Member' }).expect(200);
    await as(f.anna).put(`/projects/DPF/members/${jan.userId}`, { role: 'Viewer' }).expect(200);
    await as(f.anna)
      .post('/projects', { key: 'ARC', name: 'Archive', template: 'software' })
      .expect(201);
    await as(f.anna).post('/projects/ARC/issues', { title: 'Reroute the old depot' }).expect(201);
    const arc = projectSettingsSchema.parse(
      (await as(f.anna).get('/projects/ARC/settings').expect(200)).body,
    );
    await as(f.anna)
      .post('/projects/ARC/archive', { version: arc.project.configVersion })
      .expect(200);
    // Oldest first: FLT-1, then DSP-1, then the hidden DPF ones, the newest.
    await createIssue(f, { title: 'Reroute the depot van', assigneeId: f.piotr.userId });
    await createIssue(f, { title: '100% of stops_done' });
    await as(f.anna).post('/projects/DSP/issues', { title: 'Reroute a driver' }).expect(201);
    for (const title of ['Reroute the forklift', 'Forklift battery swap'])
      await as(f.anna).post('/projects/DPF/issues', { title }).expect(201);
  });
  afterAll(() => f?.app.close());

  it('answers the row a result needs, newest change first, in the projects the person reads', async () => {
    const found = await search(f.piotr, 'text=reroute');
    expect(found.items.map((item) => item.key)).toEqual(['DSP-1', 'FLT-1']);
    const [dsp, flt] = found.items;
    expect(dsp?.project).toEqual({ key: 'DSP', name: 'Dispatch' });
    expect(flt).toMatchObject({
      key: 'FLT-1',
      title: 'Reroute the depot van',
      status: { name: 'To do', category: 'todo' },
      project: { key: 'FLT', name: 'Fleet' },
      assignee: { id: f.piotr.userId, name: 'Piotr' },
    });
    expect(flt?.status.color).toEqual(expect.any(String));
  });
  it('never lets a hidden match take a place in the page', async () => {
    // DPF-1 is newer than both and also matches; a page of one still holds what Piotr may read.
    expect(await keys(f.piotr, 'text=reroute&limit=1')).toEqual(['DSP-1']);
    expect(await keys(tom, 'text=reroute&limit=1')).toEqual(['FLT-1']);
  });
  it('answers a word that lives only in a private project exactly like a word that lives nowhere', async () => {
    const before = await written();
    const nowhere = (await as(f.piotr).get('/issues?text=zzz-nothing').expect(200)).text;
    expect(JSON.parse(nowhere)).toEqual({ items: [] });
    for (const query of ['text=forklift', 'text=FORKLIFT', 'text=DPF-1', 'text=dpf', 'text=DPF-'])
      expect((await as(f.piotr).get(`/issues?${query}`).expect(200)).text).toBe(nowhere);
    for (const query of ['text=forklift', 'text=dsp', 'text=DSP-1', 'text=driver'])
      expect((await as(tom).get(`/issues?${query}`).expect(200)).text).toBe(nowhere);
    expect(await written()).toEqual(before);
  });
  it('finds issues of a private project for its Viewer, by title and by key', async () => {
    expect(await keys(jan, 'text=forklift')).toEqual(['DPF-2', 'DPF-1']);
    expect(await keys(jan, 'text=dpf-2')).toEqual(['DPF-2']);
    expect((await search(jan, 'text=dpf-1')).items[0]?.project).toEqual({
      key: 'DPF',
      name: 'Depot floor',
    });
    expect(await keys(jan, 'text=driver')).toEqual([]);
  });
  it('leaves archived projects and deleted issues out, for an Owner too', async () => {
    expect(await keys(f.anna, 'text=reroute')).toEqual(['DPF-1', 'DSP-1', 'FLT-1']);
    expect(await keys(f.anna, 'text=ARC')).toEqual([]);
    await rows(
      sql`update issue set deleted_at = now(), deleted_by = ${f.anna.userId} where title = 'Reroute a driver'`,
    );
    expect(await keys(f.piotr, 'text=reroute')).toEqual(['FLT-1']);
  });
  it('drops the rows of a project made private between the search and the names', async () => {
    const service = f.app.get(IssueService);
    const search = service.search.bind(service);
    const spy = vi.spyOn(service, 'search').mockImplementationOnce(async (...args) => {
      const found = await search(...args);
      await rows(sql`update project set visibility = 'private' where key = 'FLT'`);
      return found;
    });
    try {
      expect(await keys(tom, 'text=reroute')).toEqual([]);
      expect(spy).toHaveBeenCalledOnce();
    } finally {
      spy.mockRestore();
      await rows(sql`update project set visibility = 'organisation' where key = 'FLT'`);
    }
    expect(await keys(tom, 'text=reroute')).toEqual(['FLT-1']);
  });
  it('takes % and _ as themselves', async () => {
    expect(await keys(f.piotr, 'text=100%25')).toEqual(['FLT-2']);
    expect(await keys(f.piotr, 'text=s_d')).toEqual(['FLT-2']);
    expect(await keys(f.piotr, 'text=%25')).toEqual(['FLT-2']);
    expect(await keys(f.piotr, 'text=_')).toEqual(['FLT-2']);
  });
  it.each([
    ['no text', ''],
    ['blank text', 'text=%20%20'],
    ['101 characters', `text=${'a'.repeat(101)}`],
    ['text twice', 'text=a&text=b'],
    ['a limit of 21', 'text=a&limit=21'],
    ['a limit of 0', 'text=a&limit=0'],
    ['a project', 'text=a&project=DSP'],
    ['a cursor', 'text=a&cursor=x'],
  ])('refuses %s', async (_name, query) => {
    const answer = await as(f.piotr).get(`/issues?${query}`).expect(400);
    expect(answer.body.code).toBe('invalid_request');
  });
  it('asks a person who is not signed in to sign in', async () => {
    const answer = await request(f.app.getHttpServer()).get('/api/v1/issues?text=reroute');
    expect([answer.status, answer.body.code]).toEqual([401, 'unauthenticated']);
  });
});

describe('the text search on a large organisation', () => {
  let f: Fleet;
  beforeAll(async () => {
    f = await startFleet();
    // 20,000 issues with a description of a few sentences and a comment each; one description says "tachograph" and one comment "odometer". Below some thousands of rows a scan of every text costs the planner less than an index, and it rightly takes the scan.
    const project = f.fleet.id;
    await rows(sql`
      insert into issue (project_id, number, type_id, status_id, title, reporter_id, rank, description)
      select ${project}::uuid, n + 1, ${f.type('Task').id}::uuid, ${f.status('To do').id}::uuid, 'Work ' || n, ${f.anna.userId}::uuid, ${bulkRank(sql.ref('n'))},
        case when n = 4321 then 'Export the tachograph files'
        else repeat('The ' || (array['driver', 'depot', 'pallet', 'route', 'van', 'forklift', 'dock', 'invoice'])[n % 8 + 1] || ' needs a ' || (array['check', 'swap', 'fix', 'note', 'call', 'scan'])[n % 6 + 1] || ' before shift ' || n || '. ', 4) end
      from generate_series(0, 19999) n`);
    await rows(sql`update project set next_issue_number = 20001 where id = ${project}::uuid`);
    await rows(sql`
      insert into issue_comment (issue_id, project_id, author_id, body)
      select i.id, i.project_id, ${f.anna.userId}::uuid,
        case when i.number = 1234 then 'Check the odometer first' else 'Seen at the ' || (array['gate', 'bay', 'yard', 'ramp'])[i.number % 4 + 1] || ' on shift ' || i.number end
      from issue i where i.project_id = ${project}::uuid`);
    // Rows written after a GIN index wait in its pending list, which every search reads whole, until a vacuum moves them in, as autovacuum does on a real install.
    await rows(sql`vacuum analyze issue`);
    await rows(sql`vacuum analyze issue_comment`);
  });
  afterAll(() => f?.app.close());

  it.each([
    ['tachograph', 'FLT-4322', 'issue_text_trgm'],
    ['odometer', 'FLT-1234', 'issue_comment_body_trgm'],
  ])('finds "%s" through a trigram index, with no scan of every text', async (text, key, index) => {
    const service = f.app.get(IssueService);
    const db = f.app.get<Kysely<DB>>(KYSELY);
    const owner = await ownerAccess(f.anna.userId);
    // The statement search_issues sends, with its values, caught on its way to the driver.
    const spy = vi.spyOn(pg.Client.prototype, 'query');
    let found: Awaited<ReturnType<IssueService['search']>>;
    let calls: unknown[][];
    try {
      found = await service.search(owner, { text, textEverywhere: true }, 'updated', undefined, 25);
    } finally {
      calls = [...spy.mock.calls];
      spy.mockRestore();
    }
    expect(found.items.map((item) => item.key)).toEqual([key]);
    const sent = calls
      .map(([statement, values]) => ({
        text: typeof statement === 'string' ? statement : (statement as { text: string }).text,
        values: (values ?? []) as unknown[],
      }))
      .find((call) => call.text.includes('ilike'));
    if (!sent) throw new Error('The search statement was not sent.');
    const [plan] = (
      await db.executeQuery<{ 'QUERY PLAN': unknown }>(
        CompiledQuery.raw(`explain (format json) ${sent.text}`, sent.values),
      )
    ).rows.map((row) => row['QUERY PLAN']);
    const json = JSON.stringify(plan);
    expect(json).toContain(`"Index Name":"${index}"`);
    expect(json).not.toMatch(/"Seq Scan"[^}]*"Relation Name":"issue_comment"/);
  });
});
