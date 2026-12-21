import { issueSchema, projectServiceSchema, queueSchema } from '@wilco/contracts';
import { sql } from 'kysely';
import { type Desk, startDesk } from './support/customers.js';
import { one, rows } from './support/db.js';
import { client } from './support/http.js';

// The Customer requests queue and its pace (Customer Service design, "The Customer requests queue", "Pace"): waiting requests by one key, the due time shown or since when they waited, earliest first; replied ones by newest activity; the pace only from five requests answered or solved in 30 days.
describe('the Customer requests queue', () => {
  let d: Desk;
  const keys = new Map<string, string>();
  const raise = async (title: string, who = d.lena) => {
    const sent = await d.raise(who, title);
    const company = who === d.kasia ? d.oakline : d.northwind;
    const { key, id } = await one(
      sql<{
        key: string;
        id: string;
      }>`select p.key || '-' || i.number as key, i.id from service_request r join issue i on i.id = r.issue_id join project p on p.id = i.project_id
        where r.company_id = ${company}::uuid and r.number = ${sent.number}`,
    );
    keys.set(title, key);
    return { key, id };
  };
  const set = (id: string, columns: { due?: string; waiting: string }) =>
    rows(sql`update service_request set
      waiting_since = now() - ${columns.waiting}::interval,
      created_at = now() - ${columns.waiting}::interval,
      first_reply_due_at = ${columns.due ?? null}::interval + now()
      where issue_id = ${id}::uuid`);
  const queue = async (query = '', who = d.anna) =>
    queueSchema.parse(
      (await client(d.app, who).get(`/projects/DSP/requests${query}`).expect(200)).body,
    );
  const reply = (key: string) =>
    client(d.app, d.anna)
      .post(`/issues/${key}/comments`, { body: 'On it.', visibility: 'public' })
      .expect(201);

  beforeAll(async () => {
    d = await startDesk();
    const late = await raise('Late by two hours');
    await set(late.id, { waiting: '6 hours', due: '-2 hours' });
    const soon = await raise('Due in forty minutes');
    await set(soon.id, { waiting: '3 hours', due: '40 minutes' });
    const old = await raise('Waiting five days');
    await set(old.id, { waiting: '5 days' });
    const fresh = await raise('Waiting ten minutes');
    await set(fresh.id, { waiting: '10 minutes' });
    await reply((await raise('Answered')).key);
    await raise('Oakline invoices', d.kasia);
  });
  afterAll(() => d?.app.close());

  it('sorts waiting requests by one key and keeps replied ones apart', async () => {
    const read = await queue('', d.jan);
    expect(read.waiting.map((row) => row.key)).toEqual(
      [
        'Waiting five days',
        'Late by two hours',
        'Waiting ten minutes',
        'Oakline invoices',
        'Due in forty minutes',
      ].map((title) => keys.get(title)),
    );
    expect(read.replied.map((row) => row.key)).toEqual([keys.get('Answered')]);
    expect(read.waiting[1]).toMatchObject({
      title: 'Late by two hours',
      company: { id: d.northwind, name: 'Northwind Logistics', mark: 'Northwind' },
      requester: { name: 'Lena P.' },
      assignee: null,
      clock: { kind: 'due', target: 'reply' },
    });
    expect(read.waiting[0]?.clock).toMatchObject({ kind: 'waiting' });
    expect(read.companies.map((company) => company.name)).toEqual([
      'Northwind Logistics',
      'Oakline Freight',
    ]);
    expect((await queue(`?company=${d.oakline}`)).waiting.map((row) => row.key)).toEqual([
      keys.get('Oakline invoices'),
    ]);
  });

  it('leaves out a done request and one whose company lost access', async () => {
    const key = keys.get('Waiting ten minutes')!;
    const done = d.dsp.statuses.find((status) => status.name === 'Done')!;
    const { version } = issueSchema.parse((await client(d.app, d.anna).get(`/issues/${key}`)).body);
    await client(d.app, d.anna)
      .post(`/issues/${key}/transition`, { version, toStatusId: done.id })
      .expect(200);
    await client(d.app, d.anna).delete(`/projects/DSP/service/companies/${d.oakline}`).expect(200);
    const read = await queue();
    expect(read.waiting.map((row) => row.key)).not.toContain(key);
    expect(read.waiting.map((row) => row.key)).not.toContain(keys.get('Oakline invoices'));
    expect(read.companies.map((company) => company.name)).toEqual(['Northwind Logistics']);
  });

  it('says a pace only from five requests answered in 30 days, on time only with a target', async () => {
    // Answered so far: "Answered" and the solved one (a solve counts). Two more make four.
    for (const title of ['Pace one', 'Pace two']) await reply((await raise(title)).key);
    expect((await queue()).pace).toBeNull();
    await reply((await raise('Pace three')).key);
    const { pace } = await queue();
    expect(pace).toMatchObject({ onTimeInTen: null, dayMinutes: 1440 });
    expect(pace?.firstReplyMinutes).not.toBeNull();
    const service = projectServiceSchema.parse(
      (await client(d.app, d.anna).get('/projects/DSP/service').expect(200)).body,
    );
    expect(service.pace).toEqual(pace);
  });

  it('sorts a request solved and opened again by since when it waited, not by its met solve due time', async () => {
    const again = await raise('Solved and open again');
    await rows(sql`update service_request set
      created_at = now() - interval '10 days', waiting_since = now() - interval '1 minute',
      solve_due_at = now() - interval '9 days', solved_at = now() - interval '9 days 1 hour',
      solve_minutes = 1380, first_reply_minutes = 60
      where issue_id = ${again.id}::uuid`);
    const read = await queue();
    expect(read.waiting.map((row) => row.key)).toEqual(
      [
        'Waiting five days',
        'Late by two hours',
        'Solved and open again',
        'Due in forty minutes',
      ].map((title) => keys.get(title)),
    );
    expect(read.waiting[2]?.clock).toMatchObject({ kind: 'waiting' });
  });

  it('says since when and whose message a request waits once the first reply is in, and notes the request it follows', async () => {
    const first = await raise('Route export leaves out the last stop');
    const rowOf = async (key: string, who = d.anna) => {
      const read = await queue('', who);
      const row = [...read.waiting, ...read.replied].find((one) => one.key === key);
      if (!row) throw new Error(`${key} is not in the queue.`);
      return row;
    };
    // Before the first reply it waits on the request itself.
    expect(await rowOf(first.key)).toMatchObject({ replied: false, waitingBy: 'Lena P.' });
    await reply(first.key);
    expect(await rowOf(first.key)).toMatchObject({
      replied: true,
      waitingSince: null,
      waitingBy: null,
      note: null,
    });
    const { number } = await one(
      sql<{
        number: number;
      }>`select number from service_request where issue_id = ${first.id}::uuid`,
    );
    await d.portal(d.marek).post(`/requests/${number}/replies`, { text: 'Van 7 too.' }).expect(201);
    const { waiting_since } = await one(
      sql<{
        waiting_since: Date;
      }>`select waiting_since from service_request where issue_id = ${first.id}::uuid`,
    );
    expect(await rowOf(first.key)).toMatchObject({
      replied: true,
      waitingSince: waiting_since.toISOString(),
      waitingBy: 'Marek D.',
    });

    // A follow-up notes the earlier request by its key, solved once that one is.
    const kinds = (await d.service('DSP')).kinds;
    const follow = async (project: string, kind: string, title: string, follows: number) => {
      const sent = await d
        .portal(d.lena)
        .post('/requests', { project, kind, title, message: `${title}.`, follows })
        .expect(201);
      return (
        await one(
          sql<{
            key: string;
          }>`select p.key || '-' || i.number as key from service_request r join issue i on i.id = r.issue_id join project p on p.id = i.project_id
            where r.company_id = ${d.northwind}::uuid and r.number = ${(sent.body as { number: number }).number}`,
        )
      ).key;
    };
    const again = await follow(d.dsp.id, kinds[0]!.id, 'The last stop is missing again', number);
    expect((await rowOf(again)).note).toEqual({
      kind: 'follows',
      number,
      key: first.key,
      solvedAt: null,
    });
    const done = d.dsp.statuses.find((status) => status.name === 'Done')!;
    const { version } = issueSchema.parse(
      (await client(d.app, d.anna).get(`/issues/${first.key}`)).body,
    );
    await client(d.app, d.anna)
      .post(`/issues/${first.key}/transition`, { version, toStatusId: done.id })
      .expect(200);
    const { resolved_at } = await one(
      sql<{ resolved_at: Date }>`select resolved_at from issue where id = ${first.id}::uuid`,
    );
    expect((await rowOf(again)).note).toEqual({
      kind: 'follows',
      number,
      key: first.key,
      solvedAt: resolved_at.toISOString(),
    });

    // Jan reads Dispatch, not Depot floor: a follow-up of a Depot floor request names it by number alone.
    const earlier = await d
      .portal(d.lena)
      .post('/requests', {
        project: d.dpf.id,
        kind: (await d.service('DPF')).kinds[0]!.id,
        title: 'Bay 7 scale',
        message: 'Zero.',
      })
      .expect(201);
    const earlierNumber = (earlier.body as { number: number }).number;
    const across = await follow(d.dsp.id, kinds[0]!.id, 'Bay 7 scale again', earlierNumber);
    expect((await rowOf(across, d.jan)).note).toEqual({
      kind: 'follows',
      number: earlierNumber,
      key: null,
      solvedAt: null,
    });
    expect((await rowOf(across)).note).toMatchObject({ key: 'DPF-1' });
  });

  it('is not there while Customer Service is off', async () => {
    await client(d.app, d.anna)
      .post('/projects/DSP/service/off', { version: (await d.service('DSP')).version })
      .expect(200);
    await client(d.app, d.anna).get('/projects/DSP/requests').expect(404);
  });
});
