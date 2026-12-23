import { randomUUID } from 'node:crypto';
import {
  commentSchema,
  issueSchema,
  mentionForm,
  portalMessageSchema,
  projectDetailSchema,
} from '@wilco/contracts';
import { type Kysely, sql } from 'kysely';
import { KYSELY } from '../src/db/db.module.js';
import type { DB } from '../src/db/db.types.js';
import { applyTransition } from '../src/issues/transition-step.js';
import { type Desk, startDesk } from './support/customers.js';
import { one, rows } from './support/db.js';
import { client } from './support/http.js';
import { seedIssue } from './support/links.js';

// The team's reply and the solve (Customer Service design, "Words", "Email"): a note stays the team's, a reply reaches the customer side by mail, and every way into done tells them once, in the transaction of the move.
describe('request replies and solves', () => {
  let d: Desk;
  const requestOf = async (number: number) =>
    one(
      sql<{
        id: string;
        key: string;
      }>`select i.id, p.key || '-' || i.number as key from service_request r join issue i on i.id = r.issue_id join project p on p.id = i.project_id
        where r.company_id = ${d.northwind}::uuid and r.number = ${number}`,
    );
  const mails = (issueId: string, kind: 'replied' | 'solved') =>
    rows(
      sql<{
        to: string;
        text: string;
        html: string;
      }>`select "to", text, html from mail_outbox where issue_id = ${issueId}::uuid and kind = ${kind} order by "to", created_at`,
    );
  const clocks = (issueId: string) =>
    one(
      sql<{
        waiting_since: Date | null;
        first_reply_minutes: number | null;
        solved_at: Date | null;
        solve_minutes: number | null;
      }>`select waiting_since, first_reply_minutes, solved_at, solve_minutes from service_request where issue_id = ${issueId}::uuid`,
    );
  const comment = (key: string, body: string, visibility?: 'public') =>
    client(d.app, d.piotr).post(`/issues/${key}/comments`, {
      body,
      ...(visibility ? { visibility } : {}),
    });
  const status = (name: string) => d.dsp.statuses.find((s) => s.name === name)!.id;
  // Moves the issue as Anna, the move answered 200.
  const move = async (key: string, name: string, resolution?: string) => {
    const { version } = issueSchema.parse(
      (await client(d.app, d.anna).get(`/issues/${key}`).expect(200)).body,
    );
    await client(d.app, d.anna)
      .post(`/issues/${key}/transition`, {
        version,
        toStatusId: status(name),
        ...(resolution ? { resolution } : {}),
      })
      .expect(200);
  };

  beforeAll(async () => {
    d = await startDesk();
    await d.raise(d.lena, 'Gate 3 scanner offline');
  });
  afterAll(() => d?.app.close());

  it('keeps a note the team’s and mails a reply to the people of the company on the request', async () => {
    const { id, key } = await requestOf(1);
    const marek = portalMessageSchema.parse(
      (await d.portal(d.marek).post('/requests/1/replies', { text: 'Same at gate 4.' }).expect(201))
        .body,
    );
    await comment(key, 'Check the gate 3 firmware first.').expect(201);
    expect(await mails(id, 'replied')).toEqual([]);
    expect((await clocks(id)).waiting_since).not.toBeNull();
    const reply = commentSchema.parse(
      (
        await comment(
          key,
          'We restarted it. ![screen](/api/v1/attachments/x) See **gate 3** on [the status page](https://status.example).',
          'public',
        ).expect(201)
      ).body,
    );
    expect(reply).toMatchObject({ visibility: 'public', customer: null });
    const sent = await mails(id, 'replied');
    expect(sent.map((mail) => mail.to)).toEqual([
      'lena@northwind.example',
      'marek@northwind.example',
    ]);
    // The reply's Markdown drawn in the HTML and read as plain words in the text (role scan 2026-12-20).
    expect(sent[0]!.text).toContain(
      'We restarted it. screen See gate 3 on the status page (https://status.example).',
    );
    expect(sent[0]!.html).toContain(
      'See <strong>gate 3</strong> on <a href="https://status.example">the status page</a>.',
    );
    expect(sent[0]!.html).not.toContain('/api/v1/attachments');
    expect(sent[0]!.text).toContain('Piotr replied');
    expect(sent[0]!.text).not.toContain('firmware');
    const answered = await clocks(id);
    expect(answered.waiting_since).toBeNull();
    expect(answered.first_reply_minutes).not.toBeNull();
    await d.portal(d.lena).post('/requests/1/replies', { text: 'Thanks, it works.' }).expect(201);
    const again = await clocks(id);
    expect(again.waiting_since).not.toBeNull();
    expect(again.first_reply_minutes).toBe(answered.first_reply_minutes);
    expect(
      commentSchema.parse((await client(d.app, d.anna).get(`/comments/${marek.id}`)).body),
    ).toMatchObject({ visibility: 'public', customer: { company: 'Northwind' } });
  });

  it('refuses a reply on an issue that is no request, one with a mention written or edited in, and one after the company lost access', async () => {
    const team = await seedIssue('DSP', 'Rotate the dock keys', d.anna.userId);
    await comment(team.key, 'Hello', 'public')
      .expect(422)
      .expect((answer) => expect(answer.body.code).toBe('not_a_request'));
    const { key } = await requestOf(1);
    await comment(key, `${mentionForm(d.anna.userId, 'Anna K.')} look`, 'public')
      .expect(422)
      .expect((answer) => expect(answer.body.code).toBe('reply_mentions'));
    const reply = commentSchema.parse(
      (await comment(key, 'On our list.', 'public').expect(201)).body,
    );
    await client(d.app, d.piotr)
      .patch(`/comments/${reply.id}`, {
        body: `${mentionForm(d.anna.userId, 'Anna K.')} on our list.`,
        version: reply.version,
      })
      .expect(422)
      .expect((answer) => expect(answer.body.code).toBe('reply_mentions'));
    expect(
      commentSchema.parse((await client(d.app, d.anna).get(`/comments/${reply.id}`)).body).body,
    ).toBe('On our list.');
    await client(d.app, d.anna)
      .delete(`/projects/DSP/service/companies/${d.northwind}`)
      .expect(200);
    await comment(key, 'Still there?', 'public').expect(422);
    await client(d.app, d.anna).put(`/projects/DSP/service/companies/${d.northwind}`).expect(200);
  });

  it('marks nothing solved and mails nobody once the company lost access', async () => {
    const lost = await requestOf((await d.raise(d.lena, 'Forklift 2 battery flat')).number);
    await client(d.app, d.anna)
      .delete(`/projects/DSP/service/companies/${d.northwind}`)
      .expect(200);
    await move(lost.key, 'Done');
    expect(await mails(lost.id, 'solved')).toEqual([]);
    expect((await clocks(lost.id)).solved_at).toBeNull();
    await client(d.app, d.anna).put(`/projects/DSP/service/companies/${d.northwind}`).expect(200);
  });

  it('tells the customer side once on each way into done, never between two done statuses', async () => {
    const { id, key } = await requestOf(1);
    await move(key, 'Done');
    const solved = await mails(id, 'solved');
    expect(solved.map((mail) => mail.to)).toEqual([
      'lena@northwind.example',
      'marek@northwind.example',
    ]);
    expect(solved[0]!.text).toContain('Your request 1, “Gate 3 scanner offline”, is solved.');
    expect(solved[0]!.text).not.toContain('Piotr');
    const { solve_minutes } = await clocks(id);
    expect(solve_minutes).not.toBeNull();
    await move(key, 'Closed', "Won't do");
    expect(await mails(id, 'solved')).toHaveLength(2);
    await move(key, 'In progress');
    await move(key, 'Done');
    expect(await mails(id, 'solved')).toHaveLength(4);
    expect((await clocks(id)).solve_minutes).toBe(solve_minutes);

    // Closed with a resolution says "closed"; a request never answered gets its first reply counted at the solve.
    const two = await d.raise(d.lena, 'Dock door 4 stuck');
    const second = await requestOf(two.number);
    await move(second.key, 'Closed', "Won't do");
    const closed = await mails(second.id, 'solved');
    expect(closed.map((mail) => mail.to)).toEqual(['lena@northwind.example']);
    expect(closed[0]!.text).toContain('is closed.');
    expect((await clocks(second.id)).first_reply_minutes).not.toBeNull();
  });

  it('tells them through the board, a rule’s move and a retired status, and rolls back with a move that fails', async () => {
    const board = await requestOf((await d.raise(d.lena, 'Pallet labels blank')).number);
    await client(d.app, d.anna)
      .post('/projects/DSP/board/move', {
        key: board.key,
        fromStatusId: status('To do'),
        toStatusId: status('Done'),
      })
      .expect(200);
    expect(await mails(board.id, 'solved')).toHaveLength(1);

    const db = d.app.get<Kysely<DB>>(KYSELY);
    const ruled = await requestOf((await d.raise(d.lena, 'Printer jams')).number);
    const current = () =>
      db
        .selectFrom('issue')
        .select(['id', 'project_id', 'status_id', 'resolution'])
        .where('id', '=', ruled.id)
        .executeTakeFirstOrThrow();
    const rule = { automation: { requestId: randomUUID(), meta: {} } };
    await expect(
      db.transaction().execute(async (trx) => {
        await applyTransition(trx, rule, await current(), { toStatusId: status('Done') });
        throw new Error('the command fails after the move');
      }),
    ).rejects.toThrow('the command fails');
    expect(await mails(ruled.id, 'solved')).toEqual([]);
    expect((await clocks(ruled.id)).solved_at).toBeNull();
    await db
      .transaction()
      .execute(async (trx) =>
        applyTransition(trx, rule, await current(), { toStatusId: status('Done') }),
      );
    expect(await mails(ruled.id, 'solved')).toHaveLength(1);

    const retired = await requestOf((await d.raise(d.lena, 'Scale reads zero')).number);
    await move(retired.key, 'Ready for QA');
    const { configVersion } = projectDetailSchema.parse(
      (await client(d.app, d.anna).get('/projects/DSP')).body,
    );
    await client(d.app, d.anna)
      .post(`/projects/DSP/statuses/${status('Ready for QA')}/retire`, {
        version: configVersion,
        moveTo: status('Done'),
      })
      .expect(200);
    expect(await mails(retired.id, 'solved')).toHaveLength(1);
  });

  // A person removed from the company, then added to another: their message stays the first company's, and its replies reach only the people still in it.
  it('keeps a removed customer’s message theirs and mails only the people still in the company', async () => {
    const sent = await d.raise(d.lena, 'Gate 5 barrier stuck');
    const { id, key } = await requestOf(sent.number);
    const marek = portalMessageSchema.parse(
      (
        await d
          .portal(d.marek)
          .post(`/requests/${sent.number}/replies`, { text: 'Gate 6 too.' })
          .expect(201)
      ).body,
    );
    const read = async () =>
      commentSchema.parse((await client(d.app, d.anna).get(`/comments/${marek.id}`)).body);
    await client(d.app, d.anna)
      .delete(`/customers/${d.northwind}/people/${d.marek.userId}`)
      .expect(204);
    expect(await read()).toMatchObject({
      visibility: 'public',
      customer: { company: 'Northwind' },
    });
    await client(d.app, d.anna)
      .post(`/customers/${d.oakline}/people`, {
        email: 'marek@northwind.example',
        name: 'Marek D.',
      })
      .expect(201);
    expect(await read()).toMatchObject({ customer: { company: 'Northwind' } });
    await comment(key, 'The barrier is fixed.', 'public').expect(201);
    expect((await mails(id, 'replied')).map((mail) => mail.to)).toEqual(['lena@northwind.example']);
  });
});
