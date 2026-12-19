import {
  boardSchema,
  type IssueListItem,
  issueListSchema,
  issueSchema,
  portalRequestSchema,
  projectViewSchema,
} from '@wilco/contracts';
import { sql } from 'kysely';
import { type Desk, startDesk } from './support/customers.js';
import { one } from './support/db.js';
import { client } from './support/http.js';
import { seedIssue } from './support/links.js';

// Requests in the team's reads (Customer Service design, "Keeping requests in sight"): the list, the board and the backlog mark a request with its company and its one time; the issue read carries the request (its words are the issue's own, locked); `customer=1` keeps requests only.
describe('request marks', () => {
  let d: Desk;
  let team: { key: string };
  const keyOf = async (number: number) =>
    (
      await one(
        sql<{
          key: string;
        }>`select p.key || '-' || i.number as key from service_request r join issue i on i.id = r.issue_id join project p on p.id = i.project_id
          where r.company_id = ${d.northwind}::uuid and r.number = ${number}`,
      )
    ).key;
  const list = async (query = '') =>
    issueListSchema.parse(
      (await client(d.app, d.anna).get(`/projects/DSP/issues${query}`).expect(200)).body,
    ).items;
  const rowOf = async (key: string, query = ''): Promise<IssueListItem> => {
    const found = (await list(query)).find((item) => item.key === key);
    if (!found) throw new Error(`${key} is not listed.`);
    return found;
  };
  const board = async (query = '') =>
    boardSchema.parse(
      (await client(d.app, d.anna).get(`/projects/DSP/board?scope=open${query}`).expect(200)).body,
    );
  const reply = (key: string) =>
    client(d.app, d.anna)
      .post(`/issues/${key}/comments`, { body: 'We are on it.', visibility: 'public' })
      .expect(201);
  const issue = async (key: string) =>
    issueSchema.parse((await client(d.app, d.anna).get(`/issues/${key}`).expect(200)).body);

  beforeAll(async () => {
    d = await startDesk();
    team = await seedIssue('DSP', 'Rotate the dock keys', d.anna.userId);
    await d.raise(d.lena, 'Gate 3 scanner offline', 'It shows nothing since 7:00.');
  });
  afterAll(() => d?.app.close());

  it('marks a request on the list, the board and the backlog, and leaves a team issue unmarked', async () => {
    const key = await keyOf(1);
    const mark = (await rowOf(key)).customer;
    expect(mark).toMatchObject({
      company: 'Northwind',
      state: 'with_team',
      clock: { kind: 'waiting' },
    });
    expect((await rowOf(key, '?sprint=backlog')).customer).toEqual(mark);
    expect((await board()).cards.find((card) => card.key === key)?.customer).toEqual(mark);
    expect((await rowOf(team.key)).customer).toBeNull();
    await reply(key);
    expect((await rowOf(key)).customer).toEqual({
      company: 'Northwind',
      state: 'team_replied',
      clock: null,
    });
  });

  it('shows the reply due time, then the solve due time, and none once done or opened again', async () => {
    const { version } = await d.service('DSP');
    await client(d.app, d.anna)
      .patch('/projects/DSP/service', {
        version,
        targets: { firstReplyMinutes: 240, solveMinutes: 960, workingHours: null, timeZone: null },
      })
      .expect(200);
    const sent = await d.raise(d.lena, 'Dock door 4 stuck');
    const key = await keyOf(sent.number);
    const due = (await rowOf(key)).customer?.clock;
    if (due?.kind !== 'due') throw new Error('No due time.');
    expect(due.target).toBe('reply');
    const read = await issue(key);
    expect(Date.parse(due.at) - Date.parse(read.request!.sentAt)).toBe(240 * 60_000);
    expect(Date.parse(due.at) - Date.parse(due.soonAt)).toBe(60 * 60_000);
    await reply(key);
    expect((await rowOf(key)).customer?.clock).toMatchObject({ kind: 'due', target: 'solve' });
    const done = d.dsp.statuses.find((status) => status.name === 'Done')!;
    await client(d.app, d.anna)
      .post(`/issues/${key}/transition`, {
        version: (await issue(key)).version,
        toStatusId: done.id,
      })
      .expect(200);
    expect((await rowOf(key)).customer).toMatchObject({ state: 'solved', clock: null });
    // Solved: what it took and its target, for "Solved in …, target …" (team review I2).
    expect((await issue(key)).request).toMatchObject({
      state: 'solved',
      solveMinutes: expect.any(Number),
      solveTargetMinutes: 960,
    });
    // Moved out of done again: the solve target was met, so it shows nothing.
    const progress = d.dsp.statuses.find((status) => status.name === 'In progress')!;
    await client(d.app, d.anna)
      .post(`/issues/${key}/transition`, {
        version: (await issue(key)).version,
        toStatusId: progress.id,
      })
      .expect(200);
    expect((await rowOf(key)).customer).toMatchObject({ state: 'team_replied', clock: null });
    expect((await issue(key)).request?.clock).toBeNull();
  });

  it('keeps requests only with customer=1, done ones too, on the list, the board and a saved view', async () => {
    const requests = [await keyOf(1), await keyOf(2)].sort();
    expect((await list('?customer=1')).map((item) => item.key).sort()).toEqual(requests);
    const read = await board('&customer=1');
    expect([...read.cards, ...read.done].map((card) => card.key).sort()).toEqual(requests);
    await client(d.app, d.anna).get('/projects/DSP/issues?customer=2').expect(400);
    const view = projectViewSchema.parse(
      (
        await client(d.app, d.anna)
          .post('/projects/DSP/views', { page: 'issues', name: 'Requests', query: 'customer=1' })
          .expect(201)
      ).body,
    );
    expect(view.query).toBe('customer=1');
  });

  it('names the request it follows by its key only to a reader of that project', async () => {
    const kind = (await d.service('DPF')).kinds[0]!.id;
    const earlier = portalRequestSchema.parse(
      (
        await d
          .portal(d.lena)
          .post('/requests', { project: d.dpf.id, kind, title: 'Bay 7 scale', message: 'Zero.' })
          .expect(201)
      ).body,
    );
    const dspKind = (await d.service('DSP')).kinds[0]!.id;
    const next = portalRequestSchema.parse(
      (
        await d
          .portal(d.lena)
          .post('/requests', {
            project: d.dsp.id,
            kind: dspKind,
            title: 'Bay 7 scale again',
            message: 'Still zero.',
            follows: earlier.number,
          })
          .expect(201)
      ).body,
    );
    const key = await keyOf(next.number);
    const as = async (who: typeof d.anna) =>
      issueSchema.parse((await client(d.app, who).get(`/issues/${key}`).expect(200)).body).request
        ?.follows;
    expect(await as(d.anna)).toEqual({ number: earlier.number, key: 'DPF-1' });
    expect(await as(d.jan)).toEqual({ number: earlier.number, key: null });
  });

  it("keeps a request's title and description as the customer wrote them, and every other field the team's", async () => {
    const key = await keyOf(1);
    const { version, title, description } = await issue(key);
    for (const body of [
      { title: 'Scanner at gate 3 shows nothing' },
      { description: 'Firmware 2.1.' },
    ]) {
      const refused = await client(d.app, d.anna)
        .patch(`/issues/${key}`, { version, ...body })
        .expect(409);
      expect(refused.body.code).toBe('request_text_locked');
    }
    expect(await issue(key)).toMatchObject({ version, title, description });
    // The words sent back as they are, with another field, save that field.
    const saved = await client(d.app, d.anna)
      .patch(`/issues/${key}`, { version, title, description, priority: 'high' })
      .expect(200);
    expect(saved.body).toMatchObject({ title, description, priority: 'high' });
    // A team issue is edited as ever.
    const other = await issue(team.key);
    await client(d.app, d.anna)
      .patch(`/issues/${team.key}`, {
        version: other.version,
        title: 'Rotate the dock keys each quarter',
        description: 'Gate 1 first.',
      })
      .expect(200);
    expect(await issue(team.key)).toMatchObject({
      title: 'Rotate the dock keys each quarter',
      description: 'Gate 1 first.',
    });
  });

  it("reads the request on the issue, the customer's words as its title and description, and no clock once the company loses access or the project switches off", async () => {
    const key = await keyOf(1);
    const read = await issue(key);
    expect(read).toMatchObject({
      title: 'Gate 3 scanner offline',
      description: 'It shows nothing since 7:00.',
    });
    expect(read.request).toMatchObject({
      number: 1,
      requester: { name: 'Lena P.' },
      company: { id: d.northwind, name: 'Northwind Logistics', mark: 'Northwind' },
      follows: null,
      live: true,
    });
    // The kind its customer chose, whatever type the team gives it (customer review M3).
    const chosen = (await d.service('DSP')).kinds[0]!.label;
    const raised = await keyOf((await d.raise(d.lena, 'Gate 5 scanner', undefined, 0)).number);
    expect((await issue(raised)).request).toMatchObject({ kind: chosen, state: 'with_team' });
    expect((await issue(team.key)).request).toBeNull();
    const names = (people: readonly { name: string }[] | undefined) =>
      (people ?? []).map((person) => person.name);
    // A reply is emailed to the requester alone until another person of the company writes on it; everyone at the company reads it in the portal.
    expect(names((await issue(key)).request?.emailed)).toEqual(['Lena P.']);
    expect(names((await issue(key)).request?.seenBy)).toEqual(['Lena P.', 'Marek D.']);
    await d.portal(d.marek).post('/requests/1/replies', { text: 'Same at Gdańsk.' }).expect(201);
    // A note mentions nobody to the customer and adds nobody to the email.
    await client(d.app, d.anna)
      .post(`/issues/${key}/comments`, { body: 'Checking the depot logs.' })
      .expect(201);
    expect(names((await issue(key)).request?.emailed)).toEqual(['Lena P.', 'Marek D.']);
    // Request 1 came before the targets: it shows how long it has waited.
    await d.portal(d.lena).post('/requests/1/replies', { text: 'Again.' }).expect(201);
    expect((await issue(key)).request?.clock).toMatchObject({ kind: 'waiting' });
    expect((await rowOf(key)).customer?.clock).toMatchObject({ kind: 'waiting' });
    // The company loses access: no clock, until it has it again.
    await client(d.app, d.anna)
      .delete(`/projects/DSP/service/companies/${d.northwind}`)
      .expect(200);
    expect((await issue(key)).request).toMatchObject({ live: false, clock: null, seenBy: [] });
    expect((await rowOf(key)).customer).toMatchObject({ company: 'Northwind', clock: null });
    await client(d.app, d.anna).put(`/projects/DSP/service/companies/${d.northwind}`).expect(200);
    expect((await issue(key)).request).toMatchObject({ live: true, clock: { kind: 'waiting' } });
    await client(d.app, d.anna)
      .post('/projects/DSP/service/off', { version: (await d.service('DSP')).version })
      .expect(200);
    const off = await issue(key);
    expect(off.request).toMatchObject({ live: false, clock: null });
    expect((await rowOf(key)).customer).toMatchObject({ company: 'Northwind', clock: null });
  });
});
