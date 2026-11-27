import type { HttpException } from '@nestjs/common';
import {
  boardSchema,
  historyPageSchema,
  activityPageSchema,
  issueLinksSchema,
} from '@wilco/contracts';
import { sql } from 'kysely';
import type request from 'supertest';
import { LinkService } from '../src/issues/link.service.js';
import { signInAs } from './support/auth.js';
import { countQueries, holdingProject, rows } from './support/db.js';
import { type Fleet, startFleet, uuidv7 } from './support/fleet.js';
import { client, type Person } from './support/http.js';
import { seedIssue, seedLink, sessionAccess, setDeleted } from './support/links.js';

// Nobody learns anything about an issue they cannot see through a link (links plan, task 1.7, "Leaks"; design "Permissions and visibility", anti-goals). Piotr is an organisation Member who reads Dispatch (DSP) and Depot floor (DPF), and not Harbour (HRB). Jan S. is a Member bound in Harbour.
describe('link leaks', () => {
  let f: Fleet;
  let jan: Person;
  const as = (who: Person) => client(f.app, who);
  const issue = (key: string, title: string) => seedIssue(key, title, f.anna.userId);
  const ISSUE_NOT_FOUND = { statusCode: 404, code: 'issue_not_found', message: 'Issue not found' };
  const LINK_NOT_FOUND = { statusCode: 404, code: 'link_not_found', message: 'Link not found' };
  // What a client can compare: the status, the body as sent, and the headers that are not per request.
  const seen = (response: request.Response) => ({
    status: response.status,
    text: response.text,
    type: response.headers['content-type'],
    cache: response.headers['cache-control'],
    length: response.headers['content-length'],
  });
  const refusal = async (work: Promise<unknown>) => {
    const error = (await work.then(
      () => {
        throw new Error('Not refused.');
      },
      (thrown: unknown) => thrown,
    )) as HttpException;
    return [error.getStatus(), error.getResponse()];
  };
  const piotrsAudit = () =>
    rows(
      sql`select 1 from audit_log where actor_id = ${f.piotr.userId}::uuid and action like 'issue_%link%'`,
    );

  beforeAll(async () => {
    f = await startFleet();
    jan = await signInAs(f.app, 'jan@example.com', 'Jan S.');
    for (const [key, name, visibility] of [
      ['DSP', 'Dispatch', 'organisation'],
      ['DPF', 'Depot floor', 'organisation'],
      ['HRB', 'Harbour', 'private'],
    ])
      await as(f.anna).post('/projects', { key, name, template: 'simple', visibility }).expect(201);
    await as(f.anna).put(`/projects/HRB/members/${jan.userId}`, { role: 'Member' }).expect(200);
    await as(f.piotr).get('/projects/HRB').expect(404);
  });
  afterAll(() => f?.app.close());

  it('shows an outsider nothing of a link to a hidden issue: no row, no history, no Activity, no blocker, no changed mark', async () => {
    const visible = await issue('DSP', 'Route sheet prints twice');
    const hidden = await issue('HRB', 'Berth plan for the night shift');
    const { readAt } = boardSchema.parse(
      (await as(f.piotr).get('/projects/DSP/board').expect(200)).body,
    );
    await as(f.piotr).post('/projects/DSP/board/visit', { readAt }).expect(204);
    const before = {
      history: (await as(f.piotr).get(`/issues/${visible.key}/history`).expect(200)).text,
      activity: (await as(f.piotr).get(`/issues/${visible.key}/activity`).expect(200)).text,
    };
    await as(f.anna)
      .post(`/issues/${visible.key}/links`, { as: 'blocked_by', other: hidden.key })
      .expect(201);
    expect(
      issueLinksSchema.parse(
        (await as(f.piotr).get(`/issues/${visible.key}/links`).expect(200)).body,
      ).items,
    ).toEqual([]);
    expect((await as(f.piotr).get(`/issues/${visible.key}/history`).expect(200)).text).toBe(
      before.history,
    );
    expect((await as(f.piotr).get(`/issues/${visible.key}/activity`).expect(200)).text).toBe(
      before.activity,
    );
    const card = boardSchema
      .parse((await as(f.piotr).get('/projects/DSP/board').expect(200)).body)
      .cards.find((c) => c.key === visible.key);
    expect(card).toMatchObject({ blockedBy: [], changed: false });
    // Anna sees it everywhere.
    expect(
      historyPageSchema.parse(
        (await as(f.anna).get(`/issues/${visible.key}/history`).expect(200)).body,
      ).items[0]?.changes[0]?.link,
    ).toEqual({
      as: 'blocked_by',
      issue: { key: hidden.key, title: 'Berth plan for the night shift' },
    });
    expect(
      activityPageSchema.parse(
        (await as(f.anna).get(`/issues/${visible.key}/activity`).expect(200)).body,
      ).items,
    ).toHaveLength(1);
  });

  it('answers a hidden other the body of a made-up key, and a hidden, made-up or malformed path key one 404', async () => {
    const visible = await issue('DSP', 'Cold store door alarm');
    const hidden = await issue('HRB', 'Crane schedule for the morning');
    const answers = [];
    for (const other of [hidden.key, 'HRB-9999', 'DSP-9999', 'NOPE-1'])
      answers.push(
        seen(await as(f.piotr).post(`/issues/${visible.key}/links`, { as: 'relates', other })),
      );
    expect(answers[0]).toMatchObject({ status: 404, text: JSON.stringify(ISSUE_NOT_FOUND) });
    for (const answer of answers.slice(1)) expect(answer).toEqual(answers[0]);
    const paths = [];
    for (const key of [hidden.key, 'HRB-9999', 'DSP-9999', 'dsp%201', 'NOPE-1'])
      paths.push(
        seen(await as(f.piotr).post(`/issues/${key}/links`, { as: 'relates', other: visible.key })),
      );
    for (const answer of paths) expect(answer).toEqual(answers[0]);
    expect(await piotrsAudit()).toEqual([]);
  });

  it('answers a hidden other that is already linked as a made-up key, by POST and by removeBetween, and records nothing', async () => {
    const visible = await issue('DSP', 'Pallet labels print blank');
    const hidden = await issue('HRB', 'Old berth labels');
    await seedLink(visible.id, hidden.id, 'blocks', f.anna.userId);
    // Neither the self check nor the pair's link may answer before both ends are known visible.
    for (const wording of ['blocks', 'relates', 'blocked_by'])
      expect(
        seen(
          await as(f.piotr).post(`/issues/${visible.key}/links`, {
            as: wording,
            other: hidden.key,
          }),
        ),
      ).toEqual(
        seen(
          await as(f.piotr).post(`/issues/${visible.key}/links`, {
            as: wording,
            other: 'HRB-9999',
          }),
        ),
      );
    const service = f.app.get(LinkService);
    const access = await sessionAccess(f.piotr.userId);
    expect(await refusal(service.removeBetween(access, visible.key, hidden.key))).toEqual([
      404,
      LINK_NOT_FOUND,
    ]);
    expect(await refusal(service.removeBetween(access, visible.key, 'HRB-9999'))).toEqual([
      404,
      LINK_NOT_FOUND,
    ]);
    expect(await refusal(service.removeBetween(access, visible.key, 'DSP-9999'))).toEqual([
      404,
      LINK_NOT_FOUND,
    ]);
    expect(await refusal(service.removeBetween(access, hidden.key, visible.key))).toEqual([
      404,
      ISSUE_NOT_FOUND,
    ]);
    expect(await piotrsAudit()).toEqual([]);
    expect(
      await rows(
        sql`select 1 from issue_link where removed_at is not null and from_issue_id = ${visible.id}::uuid`,
      ),
    ).toEqual([]);
  });

  it('does not remove a link of two other issues named under a third', async () => {
    const [a, b, c] = [
      await issue('DSP', 'Van check sheet'),
      await issue('DSP', 'Van tyre order'),
      await issue('DPF', 'Tyre supplier call'),
    ];
    const bc = await seedLink(b.id, c.id, 'relates', f.anna.userId);
    await as(f.piotr).delete(`/issues/${a.key}/links/${bc}`).expect(404, LINK_NOT_FOUND);
    await as(f.anna).delete(`/issues/${a.key}/links/${bc}`).expect(404, LINK_NOT_FOUND);
    // Refused by the first query, as a made-up id is: no lock taken on the pair's projects or issues.
    const service = f.app.get(LinkService);
    const runs = [];
    for (const id of [bc, await uuidv7()]) {
      const access = await sessionAccess(f.anna.userId);
      runs.push(await countQueries(() => refusal(service.remove(access, a.key, id))));
    }
    expect(runs[0]?.result).toEqual([404, LINK_NOT_FOUND]);
    expect(runs[0]).toEqual(runs[1]);
    expect(
      await rows(sql`select 1 from issue_link where id = ${bc}::uuid and removed_at is null`),
    ).toHaveLength(1);
  });

  it('answers a remove of a hidden link with the body of a made-up id, after the same queries', async () => {
    const visible = await issue('DSP', 'Shift summary email');
    const hidden = await issue('HRB', 'Harbour shift summary');
    const link = await seedLink(visible.id, hidden.id, 'relates', f.anna.userId);
    const removed = await seedLink(
      visible.id,
      (await issue('HRB', 'Harbour rota')).id,
      'blocks',
      f.anna.userId,
      {
        removedBy: f.anna.userId,
      },
    );
    const madeUp = await uuidv7();
    const service = f.app.get(LinkService);
    const runs = [];
    for (const id of [link, removed, madeUp]) {
      const access = await sessionAccess(f.piotr.userId);
      const { result, queries } = await countQueries(() =>
        refusal(service.remove(access, visible.key, id)),
      );
      runs.push({ result, queries });
    }
    expect(runs[0]?.result).toEqual([404, LINK_NOT_FOUND]);
    for (const run of runs.slice(1)) expect(run).toEqual(runs[0]);
    // Over the route too, byte for byte.
    const answers = [];
    for (const id of [link, removed, madeUp])
      answers.push(seen(await as(f.piotr).delete(`/issues/${visible.key}/links/${id}`)));
    for (const answer of answers.slice(1)) expect(answer).toEqual(answers[0]);
    expect(await piotrsAudit()).toEqual([]);
  });

  it('answers a made-up key when the other end’s project turns private while a link or a remove waits on its lock', async () => {
    const visible = await issue('DSP', 'Night shift handover sheet');
    const other = await issue('DPF', 'Bay lights on the night shift');
    const linked = await seedLink(
      visible.id,
      (await issue('DPF', 'Bay light bulbs')).id,
      'relates',
      f.anna.userId,
    );
    const madeUpLink = seen(
      await as(f.piotr).post(`/issues/${visible.key}/links`, { as: 'relates', other: 'DPF-9999' }),
    );
    const madeUpRemove = seen(
      await as(f.piotr).delete(`/issues/${visible.key}/links/${await uuidv7()}`),
    );
    const privately = (trx: Parameters<Parameters<typeof holdingProject>[0]>[0]) =>
      sql`update project set visibility = 'private' where key = 'DPF'`.execute(trx);
    try {
      const link = await holdingProject(
        privately,
        () => as(f.piotr).post(`/issues/${visible.key}/links`, { as: 'relates', other: other.key }),
        'DPF',
      );
      expect(seen(link)).toEqual(madeUpLink);
      await rows(sql`update project set visibility = 'organisation' where key = 'DPF'`);
      const remove = await holdingProject(
        privately,
        () => as(f.piotr).delete(`/issues/${visible.key}/links/${linked}`),
        'DPF',
      );
      expect(seen(remove)).toEqual(madeUpRemove);
    } finally {
      await rows(sql`update project set visibility = 'organisation' where key = 'DPF'`);
    }
    expect(
      await rows(
        sql`select 1 from issue_link where from_issue_id = ${visible.id}::uuid and to_issue_id = ${other.id}::uuid`,
      ),
    ).toEqual([]);
    expect(
      await rows(sql`select 1 from issue_link where id = ${linked}::uuid and removed_at is null`),
    ).toHaveLength(1);
    expect(await piotrsAudit()).toEqual([]);
  });

  it('refuses a link whose caller became a Viewer of the other project while it waited, and writes nothing', async () => {
    const visible = await issue('DSP', 'Gate barrier sensor');
    const other = await issue('HRB', 'Harbour gate log');
    const answer = await holdingProject(
      (trx) =>
        sql`update role_binding set role = 'Viewer' where principal_id = ${jan.userId}::uuid and scope_type = 'project'`.execute(
          trx,
        ),
      () => as(jan).post(`/issues/${visible.key}/links`, { as: 'relates', other: other.key }),
      'HRB',
    );
    try {
      expect(answer.status).toBe(403);
      expect(
        await rows(sql`select 1 from issue_link where from_issue_id = ${visible.id}::uuid`),
      ).toEqual([]);
      expect(
        await rows(
          sql`select 1 from issue_event where issue_id in (${visible.id}::uuid, ${other.id}::uuid)`,
        ),
      ).toEqual([]);
    } finally {
      await rows(
        sql`update role_binding set role = 'Member' where principal_id = ${jan.userId}::uuid and scope_type = 'project'`,
      );
    }
  });

  it('keeps the other issue’s key and title out of history rows and the audit log, through links, removes and refusals', async () => {
    const visible = await issue('DSP', 'Forklift charger trips');
    const other = await issue('HRB', 'Harbour charger cabinet Q7Z');
    // A link and a remove by Jan, who sees both; a Viewer's refusal (Piotr is made a Viewer of Harbour for it).
    const made = (
      await as(jan)
        .post(`/issues/${visible.key}/links`, { as: 'blocks', other: other.key })
        .expect(201)
    ).body.id as string;
    await as(f.anna).put(`/projects/HRB/members/${f.piotr.userId}`, { role: 'Viewer' }).expect(200);
    try {
      // The ability comes before the pair's link: a Viewer is refused, not told how the pair is linked.
      await as(f.piotr)
        .post(`/issues/${visible.key}/links`, { as: 'relates', other: other.key })
        .expect(403);
      await as(f.piotr).delete(`/issues/${visible.key}/links/${made}`).expect(403);
      await as(f.piotr)
        .post(`/issues/${other.key}/links`, { as: 'relates', other: 'DSP-9999' })
        .expect(404);
      await as(jan).delete(`/issues/${visible.key}/links/${made}`).expect(204);
      const viewerLink = await as(f.piotr)
        .post(`/issues/${visible.key}/links`, {
          as: 'relates',
          other: (await issue('HRB', 'Harbour spare keys')).key,
        })
        .expect(403);
      expect(viewerLink.body.code).toBe('forbidden');
    } finally {
      await as(f.anna).delete(`/projects/HRB/members/${f.piotr.userId}`).expect(204);
    }
    for (const needle of [other.key, 'Q7Z', 'Harbour charger'])
      for (const table of ['issue_event', 'audit_log'])
        expect(
          await rows(sql`select 1 from ${sql.table(table)} t where t::text like ${`%${needle}%`}`),
          `${needle} in ${table}`,
        ).toEqual([]);
    // The refusals are recorded with the other issue by id.
    const audit = await rows(
      sql<{
        action: string;
        details: Record<string, unknown>;
      }>`select action, details from audit_log where actor_id = ${f.piotr.userId}::uuid and outcome = 'denied' order by id`,
    );
    expect(audit).toEqual([
      { action: 'issue_linked', details: { key: visible.key, otherId: other.id, as: 'relates' } },
      { action: 'issue_unlinked', details: { key: visible.key, linkId: made } },
      {
        action: 'issue_linked',
        details: { key: visible.key, otherId: expect.any(String), as: 'relates' },
      },
    ]);
  });

  it('answers a link to a deleted issue 404, and a remove of a link whose other end is deleted 404 link_not_found', async () => {
    const visible = await issue('DSP', 'Depot keys handover');
    const gone = await issue('DSP', 'Old key cabinet');
    const linked = await seedLink(visible.id, gone.id, 'relates', f.anna.userId);
    await setDeleted(gone.id, f.anna.userId);
    await as(f.anna)
      .post(`/issues/${visible.key}/links`, { as: 'blocks', other: gone.key })
      .expect(404, ISSUE_NOT_FOUND);
    await as(f.anna)
      .post(`/issues/${gone.key}/links`, { as: 'blocks', other: visible.key })
      .expect(404, ISSUE_NOT_FOUND);
    await as(f.anna).delete(`/issues/${visible.key}/links/${linked}`).expect(404, LINK_NOT_FOUND);
    await as(f.anna).delete(`/issues/${gone.key}/links/${linked}`).expect(404, ISSUE_NOT_FOUND);
    expect(
      await rows(sql`select 1 from issue_link where id = ${linked}::uuid and removed_at is null`),
    ).toHaveLength(1);
  });
});
