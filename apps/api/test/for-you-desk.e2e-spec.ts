import { codeProjectSchema, type Issue, issueSchema } from '@wilco/contracts';
import { type RawBuilder, sql } from 'kysely';
import { signInAs } from './support/auth.js';
import { seedCustomer, seedRequest } from './support/customers.js';
import { one, rows } from './support/db.js';
import { day, type Fleet, pastSprint, startFleet } from './support/fleet.js';
import { change, forYou, moveTo, rowOf, workGroupOf, workRowOf } from './support/for-you.js';
import {
  DISPATCH_API,
  DISPATCH_WEB,
  pullRequestEvent,
  seedConnection,
  sendWebhook,
} from './support/github.js';
import { client, type Person } from './support/http.js';
import { putIdea, startBoard, startDelivery } from './support/ideas.js';
import { bulkRank, setDone } from './support/links.js';

// For you as the person's desk, delivery 1 (2026-12-21 For you home design, "Which group an issue is in", "Where it stands", "The strip"; plan delivery 1, Tasks 1.2 to 1.4): `GET /me/for-you` answers my work and what is coming in the read's own snapshot, from facts wilco holds. Fleet (FLT) runs Sprint 1 and has a request desk; Dispatch (DSP) uses dispatch-web, not dispatch-api; Depot floor (DPF) and Yard check (YRD) are switched in place by the Review Focus cases; the Ideas board (IDEA). Northwind (Lena P.) has access to FLT, DSP and YRD.
describe('For you, the desk', () => {
  let f: Fleet;
  let tom: Person;
  let jan: Person;
  let lena: { userId: string; companyId: string };
  const as = (who: Person) => client(f.app, who);
  /** An issue of `key` assigned to `who` (Tom unless named), made by Anna. */
  const mine = async (title: string, key = 'FLT', who: Person = tom, more: object = {}) =>
    issueSchema.parse(
      (
        await as(f.anna)
          .post(`/projects/${key}/issues`, { title, assigneeId: who.userId, ...more })
          .expect(201)
      ).body,
    );
  let requests = 0;
  /** Makes the issue Northwind's request, waiting on the team since now, then sets `set` on it by SQL. */
  const request = async (issue: Issue, set?: RawBuilder<unknown>) => {
    await seedRequest({
      issueId: issue.id,
      userId: lena.userId,
      companyId: lena.companyId,
      number: ++requests,
      title: issue.title,
      message: 'Can you look at this?',
    });
    if (set) await rows(sql`update service_request set ${set} where issue_id = ${issue.id}::uuid`);
  };
  const customerTurn = sql`first_replied_at = now(), waiting_since = null`;
  const replyDue = (interval: string) => sql`first_reply_due_at = now() + ${interval}::interval`;
  const pull = (number: number, issue: Issue, reviewers: string[], repo = DISPATCH_WEB) =>
    sendWebhook(
      f.app,
      'pull_request',
      pullRequestEvent(repo, {
        number,
        title: `${issue.key} ${issue.title}`,
        head: `feature/${issue.key.toLowerCase()}-work`,
        reviewers,
      }),
    ).expect(200);
  const close = async (key: string, resolution?: string) => {
    const { version } = issueSchema.parse(
      (await as(f.anna).get(`/issues/${key}`).expect(200)).body,
    );
    const project = (
      await as(f.anna)
        .get(`/projects/${key.split('-')[0]}`)
        .expect(200)
    ).body as {
      statuses: { id: string; name: string }[];
    };
    await as(f.anna)
      .post(`/issues/${key}/transition`, {
        version,
        toStatusId: project.statuses.find((s) => s.name === (resolution ? 'Closed' : 'Done'))?.id,
        ...(resolution ? { resolution } : {}),
      })
      .expect(200);
  };
  const serviceOn = async (key: string) => {
    const { version } = (await as(f.anna).get(`/projects/${key}/service`).expect(200)).body as {
      version: number;
    };
    await as(f.anna).post(`/projects/${key}/service/on`, { version, defaults: true }).expect(200);
  };
  const projectId = async (key: string) =>
    (await one(sql<{ id: string }>`select id from project where key = ${key}`)).id;

  beforeAll(async () => {
    f = await startFleet();
    tom = await signInAs(f.app, 'tom@example.com', 'Tom R.');
    jan = await signInAs(f.app, 'jan@example.com', 'Jan S.');
    await startDelivery(f, 'DSP', 'Dispatch');
    await startDelivery(f, 'DPF', 'Depot floor');
    await startDelivery(f, 'YRD', 'Yard check');
    await startBoard(f);
    for (const who of [tom, jan, f.piotr])
      await as(f.anna).put(`/projects/IDEA/members/${who.userId}`, { role: 'Member' }).expect(200);
    const ids = await seedConnection(f.app, f.anna, [DISPATCH_WEB, DISPATCH_API]);
    const { version } = codeProjectSchema.parse(
      (await as(f.anna).get('/projects/DSP/code').expect(200)).body,
    );
    await as(f.anna)
      .put('/projects/DSP/code/repositories', {
        version,
        repositoryIds: [ids.get(DISPATCH_WEB.id)],
      })
      .expect(200);
    await pastSprint(f, { number: 1, start: await day(-3), end: await day(10) });
    for (const key of ['FLT', 'DSP', 'YRD']) await serviceOn(key);
    lena = await seedCustomer({
      company: 'Northwind Logistics',
      shortName: 'Northwind',
      email: 'lena@northwind.example',
      name: 'Lena P.',
      projectKeys: ['FLT', 'DSP', 'YRD'],
    });
  });
  afterAll(() => f?.app.close());

  const inSprint = async (issue: Issue, key = 'FLT', number = 1) =>
    rows(sql`update issue set sprint_id = (select s.id from sprint s join project p on p.id = s.project_id
      where p.key = ${key} and s.number = ${number}) where id = ${issue.id}::uuid`);

  describe('For you, my work', () => {
    it('places my work: a to-do issue Next, an in-progress one In progress, one done today Done lately, a Closed one too, and one done eight days ago nowhere', async () => {
      const todo = await mine('Route sheet margins');
      const going = await mine('Driver rota export');
      await moveTo(f.app, f.anna, going.key, 'In progress');
      const done = await mine('Depot gate timer');
      await close(done.key);
      const closed = await mine('Yard light poles');
      await close(closed.key, "Won't do");
      const old = await mine('Old pallet labels');
      await close(old.key);
      await rows(
        sql`update issue set resolved_at = now() - interval '8 days' where id = ${old.id}::uuid`,
      );
      const read = await forYou(f.app, tom);
      expect([todo, going, done, closed, old].map((i) => workGroupOf(read, i.key))).toEqual([
        'next',
        'progress',
        'done',
        'done',
        null,
      ]);
      expect(workRowOf(read, done.key)).toMatchObject({ opened: true, acts: [], waits: null });
      // Done, it is in the next release by fact (by Done), as its Details say.
      expect(workRowOf(read, done.key)?.plan).toEqual({ sprint: null, release: '1.0' });
      // Someone else's issue is never my work.
      const theirs = await mine('Crane schedule', 'FLT', jan);
      expect(workGroupOf(await forYou(f.app, tom), theirs.key)).toBeNull();
    });

    it('puts an issue blocked by a readable open issue under Blocked, even when a pull request waits on its review', async () => {
      const blocked = await mine('Lock routes once they are billed', 'DSP');
      const blocker = await mine('Billing export', 'DSP', jan);
      await as(f.anna)
        .post(`/issues/${blocked.key}/links`, { as: 'blocked_by', other: blocker.key })
        .expect(201);
      await pull(161, blocked, ['jan-s']);
      expect(workGroupOf(await forYou(f.app, tom), blocked.key)).toBe('blocked');
      // A closed blocker blocks nothing: the review is what it waits on.
      await close(blocker.key);
      expect(workGroupOf(await forYou(f.app, tom), blocked.key)).toBe('waiting');
    });

    it('puts an issue under Waiting for a reviewer asked on an open pull request of a repository its project uses, or for its customer’s turn', async () => {
      const reviewed = await mine('Webhook for route changes', 'DSP');
      await moveTo(f.app, f.anna, reviewed.key, 'Code review');
      await pull(163, reviewed, ['jan-s']);
      const unasked = await mine('Webhook retries', 'DSP');
      await moveTo(f.app, f.anna, unasked.key, 'In progress');
      await pull(164, unasked, []);
      // dispatch-api is not one Dispatch uses: its pull request says nothing.
      const elsewhere = await mine('Webhook signatures', 'DSP');
      await moveTo(f.app, f.anna, elsewhere.key, 'In progress');
      await pull(165, elsewhere, ['jan-s'], DISPATCH_API);
      const answered = await mine('Invoices by customer', 'DSP');
      await request(answered, customerTurn);
      const asking = await mine('Invoice totals by customer', 'DSP');
      await request(asking);
      const read = await forYou(f.app, tom);
      expect(
        [reviewed, unasked, elsewhere, answered, asking].map((i) => workGroupOf(read, i.key)),
      ).toEqual(['waiting', 'progress', 'progress', 'waiting', 'next']);
    });

    it('places the ideas I own by stage order and by visible delivering work', async () => {
      const own = async (title: string, stage?: string) => {
        const idea = await putIdea(f, title, jan);
        await change(f.app, f.anna, idea.key, { assigneeId: tom.userId });
        if (stage) await moveTo(f.app, f.anna, idea.key, stage);
        return idea;
      };
      const fresh = await own('Drivers swap shifts in the app');
      const worked = await own('Paperless proof of delivery', 'Being worked out');
      const building = await own('Offline scans', 'Being built');
      const built = await own('Night rounds in the app', 'Being built');
      const work = await mine('Night rounds screen', 'DSP', jan);
      await as(f.anna)
        .post(`/issues/${built.key}/links`, { as: 'delivered_by', other: work.key })
        .expect(201);
      const read = await forYou(f.app, tom);
      expect([fresh, worked, building, built].map((i) => workGroupOf(read, i.key))).toEqual([
        'next',
        'progress',
        'progress',
        'waiting',
      ]);
      expect(workRowOf(read, fresh.key)?.issue.kind).toBe('idea');
      // Its delivering work done, the idea stands in its own stage again.
      await close(work.key);
      expect(workGroupOf(await forYou(f.app, tom), built.key)).toBe('progress');
    });

    it('orders Next by the nearest date held to, and keeps a hundred rows a group with older.work', async () => {
      const ewa = await signInAs(f.app, 'ewa@example.com', 'Ewa N.');
      const sprinted = await mine('Pallet slots in the sprint', 'FLT', ewa);
      await inSprint(sprinted);
      const released = await mine('Pallet slots in the release', 'FLT', ewa);
      await as(f.anna)
        .put('/projects/FLT/release-issues', { release: 'next', keys: [released.key] })
        .expect(200);
      const release = (await as(f.anna).get('/projects/FLT/releases/1.0').expect(200)).body as {
        version: number;
      };
      await as(f.anna)
        .patch('/projects/FLT/releases/1.0', { version: release.version, target: await day(3) })
        .expect(200);
      const due = await mine('Pallet slots for Northwind', 'FLT', ewa);
      await request(due, replyDue('2 hours'));
      const high = await mine('Pallet slots, high', 'FLT', ewa, { priority: 'high' });
      const low = await mine('Pallet slots, low', 'FLT', ewa, { priority: 'low' });
      const read = await forYou(f.app, ewa);
      expect(read.work?.next.map((item) => item.issue.key)).toEqual(
        [due, released, sprinted, high, low].map((i) => i.key),
      );
      expect(read.older.work).toBe(false);

      const maja = await signInAs(f.app, 'maja@example.com', 'Maja W.');
      await rows(sql`
        insert into issue (project_id, number, type_id, status_id, title, reporter_id, assignee_id, rank)
        select p.id, 5000 + g, t.id, s.id, 'Pallet ' || g, ${f.anna.userId}::uuid, ${maja.userId}::uuid, ${bulkRank(sql.ref('g'))}
        from project p
        join issue_type t on t.project_id = p.id and t.position = 0
        join status s on s.project_id = p.id and s.position = 0
        cross join generate_series(1, 101) g
        where p.key = 'FLT'`);
      const full = await forYou(f.app, maja);
      expect([full.work?.next.length, full.older.work]).toEqual([100, true]);
    });

    it('gives every row its since, plan and request mark: my work, Needs you and what I follow', async () => {
      const held = await mine('Trailer check-in on the yard tablet');
      await inSprint(held);
      await as(f.anna)
        .put('/projects/FLT/release-issues', { release: 'next', keys: [held.key] })
        .expect(200);
      await moveTo(f.app, f.anna, held.key, 'In progress');
      const moved = await one(sql<{ at: Date }>`select occurred_at as at from issue_event
        where issue_id = ${held.id}::uuid and kind = 'transitioned' order by occurred_at desc limit 1`);
      const asked = await mine('Northwind’s pallet count', 'FLT');
      await request(asked, replyDue('3 hours'));
      const reported = issueSchema.parse(
        (await as(tom).post('/projects/FLT/issues', { title: 'Forklift horn volume' }).expect(201))
          .body,
      );
      await moveTo(f.app, f.piotr, reported.key, 'In progress');
      const read = await forYou(f.app, tom);
      expect(workRowOf(read, held.key)).toMatchObject({
        since: moved.at.toISOString(),
        at: moved.at.toISOString(),
        plan: { sprint: 'Sprint 1', release: '1.0' },
        issue: { request: null, customer: null },
      });
      // Anna made it assigned to Tom: it needs him, and carries its facts there too.
      expect(rowOf(read, asked.key)?.part).toBe('needs');
      expect(rowOf(read, asked.key)?.item).toMatchObject({
        since: expect.any(String),
        // Open, and in no release's rows: the next release holds it only once it is done (by Done).
        plan: { sprint: null, release: null },
        issue: {
          customer: 'Northwind',
          request: { company: 'Northwind', clock: { kind: 'due', target: 'reply' } },
        },
      });
      expect(rowOf(read, reported.key)?.part).toBe('follow');
      expect(rowOf(read, reported.key)?.item).toMatchObject({
        since: expect.any(String),
        plan: { sprint: null, release: null },
        stands: null,
        issue: { request: null },
      });
    });

    it('answers no work, no facts and no strip with ?project=', async () => {
      const read = await forYou(f.app, tom, '?project=FLT');
      expect(read.needs.length).toBeGreaterThan(0);
      expect([read.work, read.older.work]).toEqual([undefined, undefined]);
      expect('coming' in read).toBe(false);
      for (const item of read.needs)
        expect([item.since, item.plan, item.stands, item.issue.request]).toEqual([
          undefined,
          undefined,
          undefined,
          undefined,
        ]);
    });

    it('keeps an issue that needs me in Needs you and in its work group until delivery 2', async () => {
      const given = await mine('Dock 4 door sensor');
      const read = await forYou(f.app, tom);
      expect([rowOf(read, given.key)?.part, workGroupOf(read, given.key)]).toEqual([
        'needs',
        'next',
      ]);
    });

    it('shows no sprint of a project whose sprints are off, on the Plan or in Next’s order', async () => {
      await pastSprint(f, {
        number: 1,
        start: await day(-1),
        end: await day(2),
        project: await projectId('DPF'),
      });
      const sprinted = await mine('Depot floor markings', 'DPF');
      await inSprint(sprinted, 'DPF');
      const urgent = await mine('Depot floor drains', 'DPF', tom, { priority: 'highest' });
      const order = (read: Awaited<ReturnType<typeof forYou>>) =>
        (read.work?.next ?? [])
          .map((item) => item.issue.key)
          .filter((key) => key === sprinted.key || key === urgent.key);
      const on = await forYou(f.app, tom);
      expect(workRowOf(on, sprinted.key)?.plan?.sprint).toBe('Sprint 1');
      expect(order(on)).toEqual([sprinted.key, urgent.key]);
      await rows(sql`update project set sprints = false where key = 'DPF'`);
      const off = await forYou(f.app, tom);
      expect(workRowOf(off, sprinted.key)?.plan?.sprint).toBeNull();
      expect(order(off)).toEqual([urgent.key, sprinted.key]);
    });

    it('reads a request that is no longer live as no due time and not the customer’s turn', async () => {
      const due = await mine('Yard gate for Northwind', 'YRD');
      await request(due, replyDue('1 hour'));
      const turn = await mine('Yard map for Northwind', 'YRD');
      await moveTo(f.app, f.anna, turn.key, 'In progress');
      await request(turn, customerTurn);
      const live = await forYou(f.app, tom);
      expect(workRowOf(live, due.key)?.issue.request?.clock).toMatchObject({ kind: 'due' });
      expect(workGroupOf(live, turn.key)).toBe('waiting');
      await rows(sql`update project_service set enabled = false
        where project_id = (select id from project where key = 'YRD')`);
      const off = await forYou(f.app, tom);
      expect(workRowOf(off, due.key)?.issue.request).toMatchObject({
        company: 'Northwind',
        clock: null,
      });
      expect(workGroupOf(off, turn.key)).toBe('progress');
    });

    it('puts an issue reopened after being done back under Next, never Done lately', async () => {
      const again = await mine('Depot gate opens twice');
      await close(again.key);
      expect(workGroupOf(await forYou(f.app, tom), again.key)).toBe('done');
      await moveTo(f.app, f.anna, again.key, 'Reopened');
      expect(workGroupOf(await forYou(f.app, tom), again.key)).toBe('next');
      await setDone(again.id, false);
      expect(workGroupOf(await forYou(f.app, tom), again.key)).toBe('next');
    });
  });
});
