import {
  boardSchema,
  type IssueListItem,
  issueListSchema,
  issueSchema,
  portalRequestSchema,
  projectViewSchema,
} from '@wilco/contracts';
import { sql } from 'kysely';
import { customerSession, type Desk, startDesk } from './support/customers.js';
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
    expect(await as(d.anna)).toEqual({
      number: earlier.number,
      key: 'DPF-1',
      title: 'Bay 7 scale',
      solvedAt: null,
    });
    expect(await as(d.jan)).toEqual({
      number: earlier.number,
      key: null,
      title: null,
      solvedAt: null,
    });
  });

  it("names the requests that follow it, and the earlier one's title, by key only to a reader of that project", async () => {
    const earlier = await d.raise(d.lena, 'Wrong depot on van WX 4420');
    const earlierKey = await keyOf(earlier.number);
    const raiseIn = async (project: { id: string; key: string }, title: string) =>
      portalRequestSchema.parse(
        (
          await d
            .portal(d.lena)
            .post('/requests', {
              project: project.id,
              kind: (await d.service(project.key)).kinds[0]!.id,
              title,
              message: `${title}.`,
              follows: earlier.number,
            })
            .expect(201)
        ).body,
      );
    // The Depot floor follow-up first, so it has the lower number.
    const there = await raiseIn(d.dpf, 'Wrong depot at Depot floor');
    const here = await raiseIn(d.dsp, 'Wrong depot is back on van WX 4420');
    const hereKey = await keyOf(here.number);
    const read = async (who: typeof d.anna, key: string) =>
      issueSchema.parse((await client(d.app, who).get(`/issues/${key}`).expect(200)).body).request!;
    expect((await read(d.anna, earlierKey)).followedBy).toEqual([
      { number: there.number, key: 'DPF-2', title: 'Wrong depot at Depot floor' },
      { number: here.number, key: hereKey, title: 'Wrong depot is back on van WX 4420' },
    ]);
    expect((await read(d.jan, earlierKey)).followedBy).toEqual([
      { number: there.number, key: null, title: null },
      { number: here.number, key: hereKey, title: 'Wrong depot is back on van WX 4420' },
    ]);
    expect((await read(d.jan, hereKey)).follows).toEqual({
      number: earlier.number,
      key: earlierKey,
      title: 'Wrong depot on van WX 4420',
      solvedAt: null,
    });
    // A deleted follow-up leaves the list.
    await client(d.app, d.anna).delete(`/issues/${hereKey}`).expect(204);
    expect((await read(d.anna, earlierKey)).followedBy.map((one) => one.number)).toEqual([
      there.number,
    ]);
  });

  it("names the waiting message's author, the next one once it is deleted, and nobody once none is left", async () => {
    const kasia = await customerSession(
      d.app,
      'kasia.w@northwind.example',
      'Kasia W.',
      'Northwind Logistics',
    );
    const sent = await d.raise(d.lena, 'Dock door 2 sensor');
    const key = await keyOf(sent.number);
    const request = async () => (await issue(key)).request!;
    // The request itself waits, on its requester.
    expect(await request()).toMatchObject({ waitingBy: 'Lena P.' });
    await reply(key);
    expect(await request()).toMatchObject({ waitingSince: null, waitingBy: null });
    const write = (who: typeof d.lena, text: string) =>
      d.portal(who).post(`/requests/${sent.number}/replies`, { text }).expect(201);
    const first = (await write(kasia, 'Door 2 again.')).body as { id: string };
    const second = (await write(d.lena, 'And door 3.')).body as { id: string };
    expect(await request()).toMatchObject({ waitingBy: 'Kasia W.' });
    // Kasia leaves the company: her message still opens the wait, under her name.
    await client(d.app, d.anna)
      .delete(`/customers/${d.northwind}/people/${kasia.userId}`)
      .expect(204);
    expect(await request()).toMatchObject({ waitingBy: 'Kasia W.' });
    const { waitingSince } = await request();
    const remove = (id: string) =>
      one(
        sql`update issue_comment set deleted_at = now(), deleted_by = author_id, body = '' where id = ${id}::uuid returning id`,
      );
    await remove(first.id);
    expect(await request()).toMatchObject({ waitingSince, waitingBy: 'Lena P.' });
    await remove(second.id);
    expect(await request()).toMatchObject({ waitingSince, waitingBy: null });
  });

  // The wait is the request itself until the first reply (CS D1 review): another customer writing then does not take it over.
  it('names the requester while the wait is the request itself, though another customer wrote before the first reply', async () => {
    const sent = await d.raise(d.lena, 'Dock door 4 sensor');
    const key = await keyOf(sent.number);
    await d
      .portal(d.marek)
      .post(`/requests/${sent.number}/replies`, { text: 'Door 4 here too.' })
      .expect(201);
    expect((await issue(key)).request).toMatchObject({ waitingBy: 'Lena P.' });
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
