import {
  historyPageSchema,
  issueSchema,
  projectServiceSchema,
  projectSettingsSchema,
  queueSchema,
} from '@wilco/contracts';
import { sql } from 'kysely';
import { type Desk, startDesk } from './support/customers.js';
import { one, rows } from './support/db.js';
import { client } from './support/http.js';
import { seedIssue } from './support/links.js';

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

  // Nothing to answer (solved-when-shipped design, "Nothing to answer"): on a done request whose customer wrote after Done, the team ends the wait with no mail and no comment; its Undo puts the wait back.
  describe('nothing to answer', () => {
    const settleUrl = (key: string) => `/issues/${key}/request/nothing-to-answer`;
    const statusId = (project: typeof d.dsp, name: string) =>
      project.statuses.find((status) => status.name === name)!.id;
    const move = async (key: string, name: string) => {
      const project = key.startsWith('DPF') ? d.dpf : d.dsp;
      const { version } = issueSchema.parse(
        (await client(d.app, d.anna).get(`/issues/${key}`).expect(200)).body,
      );
      await client(d.app, d.anna)
        .post(`/issues/${key}/transition`, { version, toStatusId: statusId(project, name) })
        .expect(200);
    };
    const numberOf = async (id: string) =>
      (
        await one(
          sql<{ number: number }>`select number from service_request where issue_id = ${id}::uuid`,
        )
      ).number;
    const write = async (id: string, text: string) =>
      d
        .portal(d.lena)
        .post(`/requests/${await numberOf(id)}/replies`, { text })
        .expect(201);
    const waitingSince = async (id: string) =>
      (
        await one(
          sql<{
            waiting_since: Date | null;
          }>`select waiting_since from service_request where issue_id = ${id}::uuid`,
        )
      ).waiting_since;
    const settledRows = (id: string) =>
      rows(
        sql<{
          actor_id: string | null;
          old_value: unknown;
          meta: unknown;
        }>`select actor_id, old_value, meta from issue_event where issue_id = ${id}::uuid and kind = 'request_settled' order by occurred_at, id`,
      );
    const outgoing = (id: string) =>
      rows(sql<{ kind: string }>`select kind from mail_outbox where issue_id = ${id}::uuid`);
    const comments = (id: string) =>
      rows(sql<{ id: string }>`select id from issue_comment where issue_id = ${id}::uuid`);
    // Raised by Lena, Done, then written on by Lena: it waits for the team again.
    const wroteAfter = async (title: string) => {
      const request = await raise(title);
      await move(request.key, 'Done');
      await write(request.id, 'Thank you, it works now.');
      return request;
    };
    const inWaiting = async (key: string) => (await queue()).waiting.some((row) => row.key === key);

    it('clears a done request’s wait with no mail and no comment, and its Undo puts it back', async () => {
      const request = await wroteAfter('Night routes print in the wrong order');
      expect(await inWaiting(request.key)).toBe(true);
      const was = await waitingSince(request.id);
      const mails = await outgoing(request.id);
      const notes = await comments(request.id);

      await client(d.app, d.piotr).post(settleUrl(request.key)).expect(204);
      expect(await waitingSince(request.id)).toBeNull();
      expect(await inWaiting(request.key)).toBe(false);
      expect(await outgoing(request.id)).toEqual(mails);
      expect(await comments(request.id)).toEqual(notes);
      const marks = await settledRows(request.id);
      expect(marks).toEqual([
        { actor_id: d.piotr.userId, old_value: expect.any(String), meta: { undo: false } },
      ]);
      expect(new Date(marks[0]!.old_value as string)).toEqual(was);
      const portal = await d.portal(d.lena).get(`/requests/${await numberOf(request.id)}`);
      expect(portal.body.state).toBe('solved');

      await client(d.app, d.piotr).delete(settleUrl(request.key)).expect(204);
      expect(await waitingSince(request.id)).toEqual(was);
      expect(await inWaiting(request.key)).toBe(true);
      expect(await outgoing(request.id)).toEqual(mails);
      expect((await settledRows(request.id)).map((row) => row.meta)).toEqual([
        { undo: false },
        { undo: true },
      ]);
    });

    it('refuses nothing_waits on an open request, on one Done before its customer wrote again, and on one already settled', async () => {
      const refused = async (key: string) =>
        client(d.app, d.anna)
          .post(settleUrl(key))
          .expect(409)
          .expect((answer) => expect(answer.body.code).toBe('nothing_waits'));
      const open = await raise('Depot list loads slowly');
      await refused(open.key);
      // Its wait is from before Done: the Done answered it.
      const before = await raise('Van WX 4420 shows two drivers');
      await move(before.key, 'Done');
      expect(await waitingSince(before.id)).not.toBeNull();
      await refused(before.key);
      const twice = await wroteAfter('Gate log misses the night shift');
      await client(d.app, d.anna).post(settleUrl(twice.key)).expect(204);
      await refused(twice.key);
      for (const each of [open, before]) expect(await settledRows(each.id)).toEqual([]);
      expect(await settledRows(twice.id)).toHaveLength(1);
    });

    it('refuses the Undo with moved_meanwhile after a team reply or a move', async () => {
      const replied = await wroteAfter('Tour sheet loses its last page');
      await client(d.app, d.anna).post(settleUrl(replied.key)).expect(204);
      await reply(replied.key);
      await client(d.app, d.anna)
        .delete(settleUrl(replied.key))
        .expect(409)
        .expect((answer) => {
          expect(answer.body.code).toBe('moved_meanwhile');
          expect(answer.body.wrote).toBeUndefined();
        });
      expect(await waitingSince(replied.id)).toBeNull();

      // The customer wrote again since: the refusal names who, for "Lena P. wrote again" (review d4, minor 6).
      const again = await wroteAfter('Tour sheet prints the depot twice');
      await client(d.app, d.anna).post(settleUrl(again.key)).expect(204);
      await write(again.id, 'And the second page too.');
      await client(d.app, d.anna)
        .delete(settleUrl(again.key))
        .expect(409)
        .expect((answer) =>
          expect(answer.body).toMatchObject({
            code: 'moved_meanwhile',
            wrote: 'Lena P.',
            message: 'Lena P. wrote again; it waits for the team.',
          }),
        );
      expect(await inWaiting(again.key)).toBe(true);

      const moved = await wroteAfter('Dock 2 schedule is a day off');
      const cleared = await waitingSince(moved.id);
      await client(d.app, d.anna).post(settleUrl(moved.key)).expect(204);
      await move(moved.key, 'In progress');
      await client(d.app, d.anna)
        .delete(settleUrl(moved.key))
        .expect(409)
        .expect((answer) => expect(answer.body.wrote).toBeUndefined());
      // The move out of done put the wait back itself.
      expect(await waitingSince(moved.id)).toEqual(cleared);
      // Nothing was ever settled here: no Undo either.
      const never = await wroteAfter('Fuel card list is empty');
      await client(d.app, d.anna)
        .delete(settleUrl(never.key))
        .expect(409)
        .expect((answer) => expect(answer.body.code).toBe('moved_meanwhile'));
    });

    // A mis-tap then a reopen must not read as "The team replied" when nobody replied (review d4, I1).
    it('puts the wait back when a settled request leaves done, unless the team replied since', async () => {
      const reopened = await wroteAfter('Yard map hides gate 4');
      const was = await waitingSince(reopened.id);
      await client(d.app, d.anna).post(settleUrl(reopened.key)).expect(204);
      await move(reopened.key, 'Reopened');
      expect(await waitingSince(reopened.id)).toEqual(was);
      expect(await inWaiting(reopened.key)).toBe(true);
      const portal = await d.portal(d.lena).get(`/requests/${await numberOf(reopened.id)}`);
      expect(portal.body.state).toBe('with_team');

      const answered = await wroteAfter('Yard map shows gate 5 twice');
      await client(d.app, d.anna).post(settleUrl(answered.key)).expect(204);
      await reply(answered.key);
      await move(answered.key, 'Reopened');
      expect(await waitingSince(answered.id)).toBeNull();
      expect((await queue()).replied.some((row) => row.key === answered.key)).toBe(true);
    });

    it('refuses a Member who may not reply, and a request that is no longer live', async () => {
      // Jan S. reads Depot floor only as a Viewer.
      await client(d.app, d.anna)
        .put(`/projects/DPF/members/${d.jan.userId}`, { role: 'Viewer' })
        .expect(200);
      const sent = await d
        .portal(d.lena)
        .post('/requests', {
          project: d.dpf.id,
          kind: (await d.service('DPF')).kinds[0]!.id,
          title: 'Depot gate opens late',
          message: 'The gate opens at 06:10, not 06:00.',
        })
        .expect(201);
      const { key, id } = await one(
        sql<{
          key: string;
          id: string;
        }>`select 'DPF-' || i.number as key, i.id from service_request r join issue i on i.id = r.issue_id join project p on p.id = i.project_id
          where p.key = 'DPF' and r.number = ${sent.body.number as number} and r.company_id = ${d.northwind}::uuid`,
      );
      await move(key, 'Done');
      await write(id, 'Thanks, it is on time now.');
      await client(d.app, d.jan).post(settleUrl(key)).expect(403);
      await client(d.app, d.jan).delete(settleUrl(key)).expect(403);
      expect(await settledRows(id)).toEqual([]);

      const gone = await wroteAfter('Oakline sees our depot names');
      await client(d.app, d.anna)
        .delete(`/projects/DSP/service/companies/${d.northwind}`)
        .expect(200);
      await client(d.app, d.anna)
        .post(settleUrl(gone.key))
        .expect(422)
        .expect((answer) => expect(answer.body.code).toBe('not_a_request'));
      await client(d.app, d.anna).put(`/projects/DSP/service/companies/${d.northwind}`).expect(200);
      const team = await seedIssue('DSP', 'Rework the depot import', d.anna.userId);
      await client(d.app, d.anna).post(settleUrl(team.key)).expect(422);
    });

    // An Undo takes back one Nothing to answer, once (review d4, minor 2): a second Undo has nothing to take back.
    it('refuses an Undo of an Undo', async () => {
      const request = await wroteAfter('Crane log skips the late shift');
      const was = await waitingSince(request.id);
      await client(d.app, d.anna).post(settleUrl(request.key)).expect(204);
      await client(d.app, d.anna).delete(settleUrl(request.key)).expect(204);
      await client(d.app, d.anna)
        .delete(settleUrl(request.key))
        .expect(409)
        .expect((answer) => expect(answer.body.code).toBe('moved_meanwhile'));
      expect(await waitingSince(request.id)).toEqual(was);
      expect((await settledRows(request.id)).map((row) => row.meta)).toEqual([
        { undo: false },
        { undo: true },
      ]);
    });

    // A message after Done starts the wait anew (CS D2 review, M18): a wait from before Done was answered by the Done, so it never carries over; a second message keeps the first one's time.
    it('starts the wait at the first message after Done, not at a wait from before it', async () => {
      const request = await raise('Fuel card reader rejects the night card');
      const before = await waitingSince(request.id);
      await move(request.key, 'Done');
      expect(await waitingSince(request.id)).toEqual(before);
      const { resolved_at: doneAt } = await one(
        sql<{
          resolved_at: Date;
        }>`select resolved_at from issue where id = ${request.id}::uuid`,
      );
      await write(request.id, 'It rejects the day card too.');
      const first = await waitingSince(request.id);
      expect(first!.getTime()).toBeGreaterThan(doneAt.getTime());
      expect((await queue()).waiting.find((row) => row.key === request.key)?.waitingSince).toBe(
        first!.toISOString(),
      );
      await write(request.id, 'And the spare card.');
      expect(await waitingSince(request.id)).toEqual(first);
    });

    // A retired done status moves its issues out of done without applyTransition (`moveAllToStatus`): a settled request's wait comes back there too (review d4, I1).
    it('puts the wait back when a retired done status moves a settled request out of done', async () => {
      const settings = async () =>
        projectSettingsSchema.parse(
          (await client(d.app, d.anna).get('/projects/DSP/settings').expect(200)).body,
        ).project;
      await client(d.app, d.anna)
        .post('/projects/DSP/statuses', {
          version: (await settings()).configVersion,
          name: 'Answered',
          category: 'done',
          color: 'st-done',
        })
        .expect(200);
      const answered = (await settings()).statuses.find((one) => one.name === 'Answered')!.id;
      const request = await raise('Weighbridge ticket shows the wrong bay');
      const { version } = issueSchema.parse(
        (await client(d.app, d.anna).get(`/issues/${request.key}`).expect(200)).body,
      );
      await client(d.app, d.anna)
        .post(`/issues/${request.key}/transition`, { version, toStatusId: answered })
        .expect(200);
      await write(request.id, 'The bay is right now, thanks.');
      const was = await waitingSince(request.id);
      await client(d.app, d.anna).post(settleUrl(request.key)).expect(204);
      expect(await waitingSince(request.id)).toBeNull();
      await client(d.app, d.anna)
        .post(`/projects/DSP/statuses/${answered}/retire`, {
          version: (await settings()).configVersion,
          moveTo: statusId(d.dsp, 'In progress'),
        })
        .expect(200);
      expect(await waitingSince(request.id)).toEqual(was);
      expect(await inWaiting(request.key)).toBe(true);
    });

    it('shows both rows in the history, the second with undo: true', async () => {
      const request = await wroteAfter('Trailer hitch check is skipped');
      await client(d.app, d.anna).post(settleUrl(request.key)).expect(204);
      await client(d.app, d.anna).delete(settleUrl(request.key)).expect(204);
      const history = historyPageSchema.parse(
        (await client(d.app, d.anna).get(`/issues/${request.key}/history`).expect(200)).body,
      );
      const settled = history.items
        .flatMap((entry) => entry.changes.map((change) => ({ actor: entry.actor, change })))
        .filter(({ change }) => change.kind === 'request_settled');
      expect(settled.map(({ actor, change }) => [actor?.name, change.undo])).toEqual([
        ['Anna K.', true],
        ['Anna K.', false],
      ]);
    });
  });

  it('is not there while Customer Service is off', async () => {
    await client(d.app, d.anna)
      .post('/projects/DSP/service/off', { version: (await d.service('DSP')).version })
      .expect(200);
    await client(d.app, d.anna).get('/projects/DSP/requests').expect(404);
  });
});
