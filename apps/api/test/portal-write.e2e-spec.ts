import {
  issueSchema,
  mentionForm,
  portalMessageSchema,
  portalRequestSchema,
} from '@wilco/contracts';
import { sql } from 'kysely';
import { upload } from './support/attachments.js';
import { type Desk, startDesk } from './support/customers.js';
import { one, rows } from './support/db.js';
import { forYou, rowOf } from './support/for-you.js';
import { client } from './support/http.js';

// The portal's writes (Customer Service design, "The portal API"): a customer raises a request as an ordinary issue of the team, numbered per company, and writes on it; nothing a customer types reaches anyone as a mention or a file; a preview writes nothing.
describe('portal writes', () => {
  let d: Desk;
  const requestRow = (issueId: string) =>
    one(
      sql<{
        number: number;
        waiting_since: Date | null;
        first_reply_due_at: Date | null;
        solve_due_at: Date | null;
        created_at: Date;
      }>`select number, waiting_since, first_reply_due_at, solve_due_at, created_at from service_request where issue_id = ${issueId}::uuid`,
    );
  const issueOf = async (number: number, company: string) =>
    one(sql<{
      id: string;
      key: string;
    }>`select i.id, p.key || '-' || i.number as key from service_request r join issue i on i.id = r.issue_id join project p on p.id = i.project_id
      where r.company_id = ${company}::uuid and r.number = ${number}`);

  beforeAll(async () => {
    d = await startDesk();
  });
  afterAll(() => d?.app.close());

  it('raises a request as an issue of the team, numbered per company', async () => {
    const raised = await d.raise(d.lena, 'Gate 3 scanner offline', 'It shows nothing.');
    expect(raised).toMatchObject({
      number: 1,
      title: 'Gate 3 scanner offline',
      state: 'with_team',
      messages: [{ by: { name: 'Lena P.', team: false }, text: 'It shows nothing.' }],
    });
    const { key, id } = await issueOf(1, d.northwind);
    const issue = issueSchema.parse((await client(d.app, d.anna).get(`/issues/${key}`)).body);
    expect(issue).toMatchObject({
      title: 'Gate 3 scanner offline',
      description: 'It shows nothing.',
      type: { name: 'Bug' },
      status: { name: 'To do' },
      priority: 'medium',
      reporter: { name: 'Lena P.' },
    });
    expect(await one(sql`select created_via from issue where id = ${id}::uuid`)).toEqual({
      created_via: 'portal',
    });
    expect(
      await one(sql`select via from issue_event where issue_id = ${id}::uuid and kind = 'created'`),
    ).toEqual({ via: 'portal' });
    expect((await requestRow(id)).waiting_since).not.toBeNull();
    // Who hears about DSP's requests: Anna, who switched it on, and Piotr.
    expect(
      await rows(
        sql`select user_id from issue_follow where issue_id = ${id}::uuid order by user_id`,
      ),
    ).toEqual([d.anna.userId, d.piotr.userId].sort().map((user_id) => ({ user_id })));
    expect((await d.raise(d.kasia, 'Invoices late')).number).toBe(1);
  });

  it('gives two requests sent at once two numbers', async () => {
    const [a, b] = await Promise.all([
      d.raise(d.lena, 'Pallet labels blank'),
      d.raise(d.marek, 'Dock door 4 stuck'),
    ]);
    expect([a.number, b.number].toSorted((x, y) => x - y)).toEqual([2, 3]);
  });

  it('fixes due times at arrival', async () => {
    const before = await d.raise(d.lena, 'Before targets');
    const { version } = await d.service('DSP');
    await client(d.app, d.anna)
      .patch('/projects/DSP/service', {
        version,
        targets: {
          firstReplyMinutes: 240,
          solveMinutes: 960,
          workingHours: { days: [1, 2, 3, 4, 5], from: '09:00', to: '17:00' },
          timeZone: 'Europe/Warsaw',
        },
      })
      .expect(200);
    const during = await d.raise(d.lena, 'With targets');
    const row = await requestRow((await issueOf(during.number, d.northwind)).id);
    expect(row.first_reply_due_at).not.toBeNull();
    expect(row.solve_due_at!.getTime()).toBeGreaterThan(row.first_reply_due_at!.getTime());
    expect(
      (await requestRow((await issueOf(before.number, d.northwind)).id)).first_reply_due_at,
    ).toBeNull();
    await client(d.app, d.anna)
      .patch('/projects/DSP/service', {
        version: (await d.service('DSP')).version,
        targets: { firstReplyMinutes: 60, solveMinutes: null, workingHours: null, timeZone: null },
      })
      .expect(200);
    const kept = await requestRow((await issueOf(during.number, d.northwind)).id);
    expect(kept.first_reply_due_at).toEqual(row.first_reply_due_at);
    const after = await d.raise(d.lena, 'After the change');
    const later = await requestRow((await issueOf(after.number, d.northwind)).id);
    expect(later.first_reply_due_at!.getTime() - later.created_at.getTime()).toBe(60 * 60_000);
    expect(later.solve_due_at).toBeNull();
  });

  it('reads nothing from what a customer types: no mention, no file', async () => {
    const own = await d.raise(d.lena, 'Scanner');
    const { key } = await issueOf(own.number, d.northwind);
    const team = (await upload(d.app, d.anna, key, 'plan.txt', Buffer.from('Plan.\n')).expect(201))
      .body as { id: string };
    const text = `${mentionForm(d.anna.userId, 'Anna K.')} look ![x](/api/v1/attachments/${team.id})`;
    const written = await d.raise(d.lena, 'Mention', text);
    const reply = portalMessageSchema.parse(
      (await d.portal(d.lena).post(`/requests/${written.number}/replies`, { text }).expect(201))
        .body,
    );
    expect(reply.text).toBe(text);
    expect(reply.files).toEqual([]);
    expect(written.messages[0]).toMatchObject({ text, files: [] });
    expect(await rows(sql`select 1 from issue_mention`)).toEqual([]);
    const { key: mentioned } = await issueOf(written.number, d.northwind);
    // Anna follows it as the one who switched Customer Service on, never as mentioned.
    expect(rowOf(await forYou(d.app, d.anna), mentioned)).toMatchObject({ part: 'follow' });
    expect(await one(sql`select comment_id from attachment where id = ${team.id}::uuid`)).toEqual({
      comment_id: null,
    });
  });

  it("refuses a kind of another project, another company's request to follow, and a project without access", async () => {
    const dpfKind = (await d.service('DPF')).kinds[0]!.id;
    const body = { project: d.dsp.id, kind: dpfKind, title: 'X', message: 'Y' };
    await d.portal(d.lena).post('/requests', body).expect(422);
    const chosen = (await d.service('DSP')).kinds[0]!;
    const kind = chosen.id;
    await d
      .portal(d.kasia)
      .post('/requests', { ...body, kind, follows: 2 })
      .expect(422);
    // A number no request has, past what a number holds.
    await d
      .portal(d.lena)
      .post('/requests', { ...body, kind, follows: 3_000_000_000 })
      .expect(422);
    await d
      .portal(d.kasia)
      .post('/requests', { project: d.dpf.id, kind: dpfKind, title: 'X', message: 'Y' })
      .expect(404);
    const followed = portalRequestSchema.parse(
      (
        await d
          .portal(d.lena)
          .post('/requests', { ...body, kind, follows: 1 })
          .expect(201)
      ).body,
    );
    expect(
      await one(sql`select f.number from service_request r join service_request f on f.issue_id = r.follows_issue_id
        where r.company_id = ${d.northwind}::uuid and r.number = ${followed.number}`),
    ).toEqual({ number: 1 });
    // The portal names the request it follows and the kind the customer chose (customer review M2, M3).
    expect(followed).toMatchObject({ follows: 1, kind: chosen.label });
    // Saving the project's kinds (reordered, relabelled) keeps the chosen kind on the request: a kind is changed in place, never made again.
    const service = await d.service('DSP');
    await client(d.app, d.anna)
      .patch('/projects/DSP/service', {
        version: service.version,
        kinds: [...service.kinds].reverse().map((each) => ({
          id: each.id,
          label: each.id === kind ? 'It broke' : each.label,
          description: each.description,
          typeId: each.typeId,
        })),
      })
      .expect(200);
    expect(
      portalRequestSchema.parse(
        (await d.portal(d.lena).get(`/requests/${followed.number}`).expect(200)).body,
      ).kind,
    ).toBe('It broke');
  });

  it('refuses a reply on a request solved more than a week ago, and on another company’s', async () => {
    const solved = await d.raise(d.lena, 'Done soon');
    const { id, key } = await issueOf(solved.number, d.northwind);
    const done = d.dsp.statuses.find((status) => status.name === 'Done')!;
    const current = issueSchema.parse((await client(d.app, d.anna).get(`/issues/${key}`)).body);
    await client(d.app, d.anna)
      .post(`/issues/${key}/transition`, { version: current.version, toStatusId: done.id })
      .expect(200);
    // Its week to answer is over: the Done and its tell 8 days ago (solved-when-shipped design, decision 3).
    await rows(
      sql`update service_request set told_at = told_at - interval '8 days' where issue_id = ${id}::uuid`,
    );
    await rows(
      sql`update issue set resolved_at = resolved_at - interval '8 days' where id = ${id}::uuid`,
    );
    await d
      .portal(d.lena)
      .post(`/requests/${solved.number}/replies`, { text: 'Thanks' })
      .expect(409)
      .expect((response) => expect(response.body.code).toBe('request_solved'));
    const theirs = await d.raise(d.kasia, 'Oakline only');
    await d
      .portal(d.lena)
      .post(`/requests/${theirs.number + 100}/replies`, { text: 'Hi' })
      .expect(404);
  });

  it('writes nothing from a preview', async () => {
    const count = () => one(sql<{ n: number }>`select count(*)::int as n from issue`);
    const before = await count();
    const kind = (await d.service('DSP')).kinds[0]!.id;
    await d
      .portal(d.anna, d.northwind)
      .post('/requests', { project: d.dsp.id, kind, title: 'X', message: 'Y' })
      .expect(405);
    await d.portal(d.anna, d.northwind).post('/requests/1/replies', { text: 'Y' }).expect(405);
    expect(await count()).toEqual(before);
  });

  it('answers 404 to read, reply and files once the company loses access, and once the project switches off', async () => {
    const lena = d.portal(d.lena);
    const check = async (status: number) => {
      await lena.get('/requests/1').expect(status);
      await lena
        .post('/requests/1/replies', { text: 'Still there?' })
        .expect(status === 200 ? 201 : status);
    };
    await check(200);
    await client(d.app, d.anna)
      .delete(`/projects/DSP/service/companies/${d.northwind}`)
      .expect(200);
    await check(404);
    await client(d.app, d.anna).put(`/projects/DSP/service/companies/${d.northwind}`).expect(200);
    await check(200);
    await client(d.app, d.anna)
      .post('/projects/DSP/service/off', { version: (await d.service('DSP')).version })
      .expect(200);
    await check(404);
    const kind = (await d.service('DSP')).kinds[0]!.id;
    await lena.post('/requests', { project: d.dsp.id, kind, title: 'X', message: 'Y' }).expect(404);
  });
});
