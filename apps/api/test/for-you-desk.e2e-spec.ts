import { codeProjectSchema, type Issue, issueSchema, mentionForm } from '@wilco/contracts';
import { type RawBuilder, sql } from 'kysely';
import { signInAs } from './support/auth.js';
import { seedCustomer, seedRequest } from './support/customers.js';
import { one, rows } from './support/db.js';
import { day, type Fleet, pastSprint, startFleet } from './support/fleet.js';
import {
  change,
  comment,
  forYou,
  lookAt,
  moveTo,
  opened,
  probe,
  rowOf,
  workGroupOf,
  workRowOf,
} from './support/for-you.js';
import {
  DISPATCH_API,
  DISPATCH_WEB,
  pullRequestEvent,
  pushEvent,
  seedConnection,
  sendWebhook,
  sha,
} from './support/github.js';
import { client, type Person } from './support/http.js';
import { deliveryIssue, putIdea, startBoard, startDelivery } from './support/ideas.js';
import { bulkRank, setDone } from './support/links.js';

// For you as the person's desk, delivery 1 (2026-12-21 For you home design, "Which group an issue is in", "Where it stands", "The strip"; plan delivery 1, Tasks 1.2 to 1.4): `GET /me/for-you` answers my work and what is coming in the read's own snapshot, from facts wilco holds. Fleet (FLT) runs Sprint 1 and has a request desk; Dispatch (DSP) uses dispatch-web, not dispatch-api; Depot floor (DPF) has its sprints and its requests switched off in place by the Review Focus cases, and later releases by environments and uses dispatch-api; Yard check (YRD) is private to Anna K.; the Ideas board (IDEA). Northwind (Lena P.) has access to FLT, DSP and DPF.
describe('For you, the desk', () => {
  let f: Fleet;
  let tom: Person;
  let jan: Person;
  let lena: { userId: string; companyId: string };
  const as = (who: Person) => client(f.app, who);
  /** An issue of `key` assigned to `who` (Tom unless named), made by `by`. */
  const made = async (by: Person, title: string, key: string, who: Person, more: object) =>
    issueSchema.parse(
      (
        await as(by)
          .post(`/projects/${key}/issues`, { title, assigneeId: who.userId, ...more })
          .expect(201)
      ).body,
    );
  /** An issue of my work that needs nothing of me: `who` made it for themselves (since delivery 2 an issue in Needs you stands in no group of my work). */
  const mine = (title: string, key = 'FLT', who: Person = tom, more: object = {}) =>
    made(who, title, key, who, more);
  /** An issue Anna made and gave to `who`: in their Needs you until opened. */
  const given = (title: string, key = 'FLT', who: Person = tom, more: object = {}) =>
    made(f.anna, title, key, who, more);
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
  const pull = (
    number: number,
    issue: Issue,
    reviewers: string[],
    repo = DISPATCH_WEB,
    openedAt?: string,
  ) =>
    sendWebhook(
      f.app,
      'pull_request',
      pullRequestEvent(repo, {
        number,
        title: `${issue.key} ${issue.title}`,
        head: `feature/${issue.key.toLowerCase()}-${number}`,
        reviewers,
        ...(openedAt ? { openedAt } : {}),
      }),
    ).expect(200);
  const blockedBy = (issue: Issue, blocker: Issue) =>
    as(f.anna)
      .post(`/issues/${issue.key}/links`, { as: 'blocked_by', other: blocker.key })
      .expect(201);
  const team = async (title: string, key = 'FLT') =>
    issueSchema.parse(
      (await as(f.anna).post(`/projects/${key}/issues`, { title }).expect(201)).body,
    );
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
  /** A closed blocker or delivering item is a Needs-you act: opened and the look stamped after it, the issue stands in its own group again. */
  const settle = async (key: string, who: Person = tom) => {
    await opened(f.app, who, key);
    await lookAt(f.app, who);
  };
  const projectId = async (key: string) =>
    (await one(sql<{ id: string }>`select id from project where key = ${key}`)).id;

  beforeAll(async () => {
    f = await startFleet();
    tom = await signInAs(f.app, 'tom@example.com', 'Tom R.');
    jan = await signInAs(f.app, 'jan@example.com', 'Jan S.');
    await startDelivery(f, 'DSP', 'Dispatch');
    await startDelivery(f, 'DPF', 'Depot floor');
    await startDelivery(f, 'YRD', 'Yard check', 'private');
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
    for (const key of ['FLT', 'DSP', 'DPF']) await serviceOn(key);
    lena = await seedCustomer({
      company: 'Northwind Logistics',
      shortName: 'Northwind',
      email: 'lena@northwind.example',
      name: 'Lena P.',
      projectKeys: ['FLT', 'DSP', 'DPF'],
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
      expect(workRowOf(read, todo.key)).toMatchObject({ opened: true, acts: [], waits: null });
      // Anna's close is told on its row (design call 4).
      expect(workRowOf(read, done.key)?.acts.map((act) => act.kind)).toEqual(['moved']);
      // Done, it is in the next release by fact (by Done), as its Details say.
      expect(workRowOf(read, done.key)?.plan).toEqual({ sprint: null, release: '1.0' });
      // Someone else's issue is never my work.
      const theirs = await mine('Crane schedule', 'FLT', jan);
      expect(workGroupOf(await forYou(f.app, tom), theirs.key)).toBeNull();
    });

    it('keeps a done customer’s request out of the next release while no code names it, as its Details say (solved-when-shipped design)', async () => {
      const asked = await mine('Can the depot gate stay open on Sundays?');
      await request(asked);
      await close(asked.key);
      const read = await forYou(f.app, tom);
      expect(workGroupOf(read, asked.key)).toBe('done');
      expect(workRowOf(read, asked.key)?.plan).toEqual({ sprint: null, release: null });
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
      await settle(blocked.key);
      expect(workGroupOf(await forYou(f.app, tom), blocked.key)).toBe('waiting');
    });

    it('puts an issue under Waiting for a reviewer asked on an open pull request of a repository its project uses, or for its customer’s turn', async () => {
      const reviewed = await mine('Webhook for route changes', 'DSP');
      await moveTo(f.app, f.anna, reviewed.key, 'Code review');
      await pull(163, reviewed, ['jan-s']);
      const unasked = await mine('Webhook retries', 'DSP');
      await moveTo(f.app, f.anna, unasked.key, 'In progress');
      await pull(164, unasked, []);
      const answered = await mine('Invoices by customer', 'DSP');
      await request(answered, customerTurn);
      const asking = await mine('Invoice totals by customer', 'DSP');
      await request(asking);
      const read = await forYou(f.app, tom);
      expect([reviewed, unasked, answered, asking].map((i) => workGroupOf(read, i.key))).toEqual([
        'waiting',
        'progress',
        'waiting',
        'next',
      ]);
    });

    it('places the ideas I own by stage order and by visible delivering work', async () => {
      const own = async (title: string, stage?: string) => {
        const idea = await putIdea(f, title, jan);
        await change(f.app, tom, idea.key, { assigneeId: tom.userId });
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
      await settle(built.key);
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

    it('tells under Moved on what you follow, once, the acts on a row of my work cut past a hundred', async () => {
      const olek = await signInAs(f.app, 'olek.cap@example.com', 'Olek B.');
      const cut = await mine('Pallet wrap, some day', 'FLT', olek);
      await rows(sql`
        insert into issue (project_id, number, type_id, status_id, title, reporter_id, assignee_id, rank)
        select p.id, 5000 + g, t.id, s.id, 'Pallet wrap ' || g, ${f.anna.userId}::uuid, ${olek.userId}::uuid, ${bulkRank(sql.ref('g'))}
        from project p
        join issue_type t on t.project_id = p.id and t.position = 0
        join status s on s.project_id = p.id and s.position = 0
        cross join generate_series(1001, 1100) g
        where p.key = 'FLT'`);
      // Anna lowers it: a move by someone else on my work, which puts it last in Next, past the cut.
      await change(f.app, f.anna, cut.key, { priority: 'low' });
      const read = await forYou(f.app, olek);
      expect([read.work?.next.length, read.older.work, workGroupOf(read, cut.key)]).toEqual([
        100,
        true,
        null,
      ]);
      expect(read.follow.filter((item) => item.issue.key === cut.key)).toHaveLength(1);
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
      const asked = await given('Northwind’s pallet count', 'FLT');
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
      const due = await mine('Depot gate for Northwind', 'DPF');
      await request(due, replyDue('1 hour'));
      const turn = await mine('Depot map for Northwind', 'DPF');
      await moveTo(f.app, f.anna, turn.key, 'In progress');
      await request(turn, customerTurn);
      const live = await forYou(f.app, tom);
      expect(workRowOf(live, due.key)?.issue.request?.clock).toMatchObject({ kind: 'due' });
      expect(workGroupOf(live, turn.key)).toBe('waiting');
      await rows(sql`update project_service set enabled = false
        where project_id = (select id from project where key = 'DPF')`);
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

    it('puts in the next release by fact, in a project released by environments, what is on the one before the last and not on the last', async () => {
      // Depot floor releases by environments from here on: dev, staging, production, made in another order, so their positions decide.
      const environment = async (name: string, position: number) =>
        (
          await one(sql<{ id: string }>`
            insert into code_environment (project_id, name, position, repository_id, branch)
            values ((select id from project where key = 'DPF'), ${name}, ${position},
              (select id from code_repository where github_id = ${DISPATCH_API.id}), ${name})
            returning id`)
        ).id;
      const production = await environment('production', 2);
      const dev = await environment('dev', 0);
      const staging = await environment('staging', 1);
      const reach = (issue: Issue, on: string[]) =>
        rows(sql`insert into issue_environment (issue_id, environment_id, reached_at, sha, how)
          select ${issue.id}::uuid, e, now(), ${sha(issue.key)}, 'key_in_message'
          from unnest(${on}::uuid[]) e`);
      const staged = await mine('Depot floor scanners', 'DPF');
      await reach(staged, [dev, staging]);
      const building = await mine('Depot floor scales', 'DPF');
      await reach(building, [dev]);
      const shipped = await mine('Depot floor printers', 'DPF');
      await reach(shipped, [dev, staging, production]);
      // Done, but by environments Done alone puts nothing in a release.
      const done = await mine('Depot floor lockers', 'DPF');
      await close(done.key);
      const read = await forYou(f.app, tom);
      expect(
        [staged, building, shipped, done].map((i) => workRowOf(read, i.key)?.plan?.release),
      ).toEqual(['1.0', null, null, null]);
    });
  });
  describe('For you, where it stands', () => {
    // The fact line is the same wherever the row stands: a closed blocker or a delivering item done puts it in Needs you.
    const standsOn = async (key: string, who: Person = tom) =>
      rowOf(await forYou(f.app, who), key)?.item.stands;

    it('says blocked by an issue with its status and its assignee, or nobody', async () => {
      const held = await mine('Route sheet totals', 'DSP');
      const blocker = await mine('Totals export', 'DSP', jan);
      await moveTo(f.app, f.anna, blocker.key, 'Code review');
      await blockedBy(held, blocker);
      expect(await standsOn(held.key)).toEqual({
        kind: 'blocked',
        blocker: {
          key: blocker.key,
          status: 'Code review',
          assignee: { id: jan.userId, name: 'Jan S.', image: null },
        },
        more: false,
      });
      const waiting = await mine('Depot totals');
      const nobody = await team('Depot totals export');
      await blockedBy(waiting, nobody);
      expect(await standsOn(waiting.key)).toEqual({
        kind: 'blocked',
        blocker: { key: nobody.key, status: 'To do', assignee: null },
        more: false,
      });
    });

    it('says the reviewers of the newest open pull request, by commit name or login', async () => {
      const reviewed = await mine('Route changes feed', 'DSP');
      // Jan S.'s commit names the issue, so wilco keeps it, and with it the name his login goes by.
      await sendWebhook(
        f.app,
        'push',
        pushEvent(DISPATCH_WEB, 'main', [
          {
            message: `${reviewed.key} Tidy the route sheet`,
            author: { name: 'Jan S.', username: 'jan-s' },
          },
        ]),
      ).expect(200);

      await moveTo(f.app, f.anna, reviewed.key, 'Code review');
      await pull(170, reviewed, ['jan-s'], DISPATCH_WEB, '2026-12-01T08:00:00Z');
      await pull(171, reviewed, ['jan-s', 'tom-r'], DISPATCH_WEB, '2026-12-02T08:00:00Z');
      expect(await standsOn(reviewed.key)).toEqual({
        kind: 'review',
        number: 171,
        reviewers: [
          { login: 'jan-s', name: 'Jan S.' },
          { login: 'tom-r', name: 'tom-r' },
        ],
      });
    });

    it('names a login two projects share from each project’s own commits', async () => {
      // Depot floor uses dispatch-api from here on; one GitHub login commits as Maja W. on dispatch-web (Dispatch's) and as Olek B. on dispatch-api, later.
      const { version } = codeProjectSchema.parse(
        (await as(f.anna).get('/projects/DPF/code').expect(200)).body,
      );
      const api = await one(
        sql<{ id: string }>`select id from code_repository where github_id = ${DISPATCH_API.id}`,
      );
      await as(f.anna)
        .put('/projects/DPF/code/repositories', { version, repositoryIds: [api.id] })
        .expect(200);
      const web = await mine('Route sheet for the night shift', 'DSP');
      const floor = await mine('Depot floor night shift', 'DPF');
      for (const [repo, issue, name, at] of [
        [DISPATCH_WEB, web, 'Maja W.', '2026-12-03T09:00:00Z'],
        [DISPATCH_API, floor, 'Olek B.', '2026-12-04T09:00:00Z'],
      ] as const) {
        await sendWebhook(
          f.app,
          'push',
          pushEvent(repo, 'main', [
            { message: `${issue.key} Night shift`, at, author: { name, username: 'depot-crew' } },
          ]),
        ).expect(200);
        await moveTo(f.app, f.anna, issue.key, 'Code review');
      }
      await pull(180, web, ['depot-crew']);
      await pull(181, floor, ['depot-crew'], DISPATCH_API);
      const read = await forYou(f.app, tom);
      expect(workRowOf(read, web.key)?.stands).toEqual({
        kind: 'review',
        number: 180,
        reviewers: [{ login: 'depot-crew', name: 'Maja W.' }],
      });
      expect(workRowOf(read, floor.key)?.stands).toEqual({
        kind: 'review',
        number: 181,
        reviewers: [{ login: 'depot-crew', name: 'Olek B.' }],
      });
    });

    it('says the customer’s turn by the company’s short name', async () => {
      const answered = await mine('Northwind’s pallet returns', 'DSP');
      await moveTo(f.app, f.anna, answered.key, 'In progress');
      await request(answered, customerTurn);
      expect(await standsOn(answered.key)).toEqual({ kind: 'customer', company: 'Northwind' });
    });

    it('says the delivering work of an idea in its project, an epic first, with more', async () => {
      const idea = await putIdea(f, 'Drivers see their next stop on the watch', jan);
      await change(f.app, tom, idea.key, { assigneeId: tom.userId });
      await moveTo(f.app, f.anna, idea.key, 'Being built');
      const task = await mine('Watch app: next stop', 'DSP', f.piotr);
      const epic = await deliveryIssue(f, 'DSP', 'Watch app', { epic: true });
      for (const work of [task, epic])
        await as(f.anna)
          .post(`/issues/${idea.key}/links`, { as: 'delivered_by', other: work.key })
          .expect(201);
      expect(await standsOn(idea.key)).toEqual({
        kind: 'built',
        project: 'Dispatch',
        key: epic.key,
        assignee: null,
        more: true,
      });
      // A deleted item keeps its link (deletion is soft), and is never named or counted (Review Focus 4).
      const gone = await mine('Watch app: stop alerts', 'DSP', f.piotr);
      await as(f.anna)
        .post(`/issues/${idea.key}/links`, { as: 'delivered_by', other: gone.key })
        .expect(201);
      await as(f.anna).delete(`/issues/${gone.key}`).expect(204);
      await close(epic.key);
      expect(await standsOn(idea.key)).toEqual({
        kind: 'built',
        project: 'Dispatch',
        key: task.key,
        assignee: { id: f.piotr.userId, name: 'Piotr', image: null },
        more: false,
      });
      // Alone, it does not make the idea wait.
      await close(task.key);
      await settle(idea.key);
      const alone = await forYou(f.app, tom);
      expect(workGroupOf(alone, idea.key)).toBe('progress');
      expect(workRowOf(alone, idea.key)?.stands).toBeNull();
    });

    it('says no pull request yet on an issue in progress in a project that uses a repository, and nothing in one that uses none', async () => {
      const bare = await mine('Route sheet print preview', 'DSP');
      await moveTo(f.app, f.anna, bare.key, 'In progress');
      const pulled = await mine('Route sheet print margins', 'DSP');
      await moveTo(f.app, f.anna, pulled.key, 'In progress');
      await pull(172, pulled, []);
      const fleet = await mine('Fleet print preview');
      await moveTo(f.app, f.anna, fleet.key, 'In progress');
      const read = await forYou(f.app, tom);
      expect(workRowOf(read, bare.key)?.stands).toEqual({ kind: 'no_pull_request' });
      expect(workRowOf(read, pulled.key)?.stands).toBeNull();
      expect(workRowOf(read, fleet.key)?.stands).toBeNull();
    });

    it('says moved back by someone else on an issue sent back to To do, never the person’s own move', async () => {
      const sent = await mine('Driver app login loop', 'DSP');
      await moveTo(f.app, f.anna, sent.key, 'Code review');
      await moveTo(f.app, f.piotr, sent.key, 'To do');
      const back = await one(sql<{ at: Date }>`select occurred_at as at from issue_event
        where issue_id = ${sent.id}::uuid and kind = 'transitioned' order by occurred_at desc limit 1`);
      const own = await mine('Driver app logout', 'DSP');
      await moveTo(f.app, f.anna, own.key, 'In progress');
      await moveTo(f.app, tom, own.key, 'To do');
      const read = await forYou(f.app, tom);
      expect(workRowOf(read, sent.key)?.stands).toEqual({
        kind: 'moved_back',
        by: { id: f.piotr.userId, name: 'Piotr', image: null },
        at: back.at.toISOString(),
      });
      expect(workRowOf(read, own.key)?.stands).toBeNull();
    });

    it('gives a Needs-you row that is mine the fact line of its own group', async () => {
      const held = await given('Gate camera mount', 'FLT');
      const blocker = await team('Gate camera power');
      await blockedBy(held, blocker);
      const theirs = await mine('Gate camera angle', 'FLT', jan);
      await blockedBy(theirs, blocker);
      await comment(
        f.app,
        f.piotr,
        theirs.key,
        `${mentionForm(tom.userId, 'Tom R.')} can you check?`,
      );
      const read = await forYou(f.app, tom);
      expect([rowOf(read, held.key)?.part, rowOf(read, held.key)?.item.stands?.kind]).toEqual([
        'needs',
        'blocked',
      ]);
      // Someone else's issue has the acts alone.
      expect([rowOf(read, theirs.key)?.part, rowOf(read, theirs.key)?.item.stands]).toEqual([
        'needs',
        null,
      ]);
    });

    it('names one blocker of two and says more, and never counts a deleted blocker or one in a project the reader cannot read', async () => {
      const two = await mine('Pallet scanner pairing');
      const older = await team('Scanner firmware');
      const newer = await team('Scanner cradle');
      await blockedBy(two, older);
      await blockedBy(two, newer);
      const deleted = await mine('Pallet scanner battery');
      const live = await team('Scanner charger');
      const gone = await team('Scanner charger cable');
      await blockedBy(deleted, live);
      await blockedBy(deleted, gone);
      await as(f.anna).delete(`/issues/${gone.key}`).expect(204);
      const hiddenToo = await mine('Pallet scanner holster');
      const yard = await deliveryIssue(f, 'YRD', 'Yard scanner mounts');
      await blockedBy(hiddenToo, live);
      await blockedBy(hiddenToo, yard);
      const hiddenOnly = await mine('Pallet scanner strap');
      await blockedBy(hiddenOnly, yard);
      const read = await forYou(f.app, tom);
      const stands = (key: string) => workRowOf(read, key)?.stands;
      expect(stands(two.key)).toMatchObject({ blocker: { key: newer.key }, more: true });
      expect(stands(deleted.key)).toMatchObject({ blocker: { key: live.key }, more: false });
      expect(stands(hiddenToo.key)).toMatchObject({ blocker: { key: live.key }, more: false });
      expect([workGroupOf(read, hiddenOnly.key), stands(hiddenOnly.key)]).toEqual(['next', null]);
      const text = JSON.stringify(read);
      expect(['YRD', 'Yard check', 'Yard scanner mounts'].filter((w) => text.includes(w))).toEqual(
        [],
      );
    });
  });
  describe('For you, what is coming', () => {
    let maja: Person;
    /** Plans a release in `key` (its next free name) with `target`, and answers its name. */
    const planRelease = async (key: string, target: string | null) => {
      const made = (await as(f.anna).post(`/projects/${key}/releases`, {}).expect(201)).body as {
        name: string;
        version: number;
      };
      if (target !== null)
        await as(f.anna)
          .patch(`/projects/${key}/releases/${made.name}`, { version: made.version, target })
          .expect(200);
      return made.name;
    };
    const putIn = (key: string, release: string, issues: Issue[]) =>
      as(f.anna)
        .put(`/projects/${key}/release-issues`, { release, keys: issues.map((i) => i.key) })
        .expect(200);

    beforeAll(async () => {
      maja = await signInAs(f.app, 'maja@example.com', 'Maja W.');
    });

    it('answers the strip from my open work: the running sprint, the release with its target and my keys, the request due', async () => {
      const today = await day();
      const sprinted = await mine('Yard tablet charging', 'FLT', maja);
      await inSprint(sprinted);
      await pastSprint(f, { number: 2, start: await day(12), end: await day(20) });
      const later = await mine('Yard tablet cases', 'FLT', maja);
      await inSprint(later, 'FLT', 2);
      const name = await planRelease('FLT', await day(5));
      const held = [
        await mine('Tablet sign-in', 'FLT', maja, { priority: 'low' }),
        await mine('Tablet sign-out', 'FLT', maja),
        await mine('Tablet lock screen', 'FLT', maja, { priority: 'high' }),
        await mine('Tablet battery saver', 'FLT', maja),
      ];
      await putIn('FLT', name, held);
      const soon = await mine('Northwind’s tablet order', 'FLT', maja);
      await request(soon, replyDue('2 hours'));
      const late = await mine('Northwind’s tablet returns', 'FLT', maja);
      await request(late, replyDue('-1 hour'));
      const solving = await mine('Northwind’s tablet invoice', 'FLT', maja);
      await request(solving, sql`solve_due_at = now() + interval '1 day'`);
      const fourth = await mine('Northwind’s tablet stands', 'FLT', maja);
      await request(fourth, sql`solve_due_at = now() + interval '2 days'`);
      const waiting = await mine('Northwind’s tablet colours', 'FLT', maja);
      await request(waiting);
      const { coming } = await forYou(f.app, maja);
      expect(coming?.sprints).toEqual([
        {
          project: { key: 'FLT', name: 'Fleet' },
          name: 'Sprint 1',
          startDate: await day(-3),
          endDate: await day(10),
          today,
        },
      ]);
      expect(coming?.releases).toEqual([
        {
          project: { key: 'FLT', name: 'Fleet' },
          name,
          target: await day(5),
          beforeSprint: 'Sprint 1',
          mine: [held[2]!, held[1]!, held[3]!].map(({ key }) => ({ key })),
          more: true,
        },
      ]);
      expect(coming?.requests.map((r) => [r.key, r.company, r.clock.kind])).toEqual([
        [late.key, 'Northwind', 'due'],
        [soon.key, 'Northwind', 'due'],
        [solving.key, 'Northwind', 'due'],
      ]);
      expect(coming?.requests[2]).toMatchObject({
        title: 'Northwind’s tablet invoice',
        clock: { target: 'solve' },
      });
    });

    it('leaves out of the strip a release without a target, a shipped release, and a done issue’s sprint and release', async () => {
      const ewa = await signInAs(f.app, 'ewa.depot@example.com', 'Ewa N.');
      const untimed = await planRelease('DSP', null);
      const plain = await mine('Route sheet footer', 'DSP', ewa);
      await putIn('DSP', untimed, [plain]);
      const shippedName = await planRelease('DSP', await day(4));
      const shipped = await mine('Route sheet header', 'DSP', ewa);
      await putIn('DSP', shippedName, [shipped]);
      await rows(sql`update code_release set cut_at = now(), shipped_at = now()
        where name = ${shippedName} and project_id = (select id from project where key = 'DSP')`);
      await pastSprint(f, {
        number: 1,
        start: await day(-2),
        end: await day(5),
        project: await projectId('DSP'),
      });
      const finished = await mine('Route sheet logo', 'DSP', ewa);
      await inSprint(finished, 'DSP');
      const timed = await planRelease('DSP', await day(6));
      await putIn('DSP', timed, [finished]);
      await close(finished.key);
      const read = await forYou(f.app, ewa);
      expect(workGroupOf(read, finished.key)).toBe('done');
      expect(read.coming).toEqual({ today: await day(), sprints: [], releases: [], requests: [] });
    });

    it('gives a reader of Ideas only their ideas and no sprint or release', async () => {
      const olek = await signInAs(f.app, 'olek@example.com', 'Olek B.');
      await as(f.anna).put(`/projects/IDEA/members/${olek.userId}`, { role: 'Member' }).expect(200);
      const idea = await putIdea(f, 'Customers track their pallets', olek);
      await change(f.app, olek, idea.key, { assigneeId: olek.userId });
      await moveTo(f.app, f.anna, idea.key, 'Being built');
      const work = await mine('Pallet tracking page', 'DSP', jan);
      await inSprint(work, 'DSP');
      await as(f.anna)
        .post(`/issues/${idea.key}/links`, { as: 'delivered_by', other: work.key })
        .expect(201);
      const read = await forYou(f.app, olek);
      expect(
        Object.values(read.work ?? {}).flatMap((items) => items.map((i) => i.issue.key)),
      ).toEqual([idea.key]);
      expect(workGroupOf(read, idea.key)).toBe('waiting');
      expect(read.coming).toEqual({ today: await day(), sprints: [], releases: [], requests: [] });
    });

    it('leaves the sprint of a project with sprints off out of the strip', async () => {
      await rows(sql`update project set sprints = true where key = 'DPF'`);
      const sprinted = await mine('Depot floor lights', 'DPF', maja);
      await inSprint(sprinted, 'DPF');
      const dpf = (read: Awaited<ReturnType<typeof forYou>>) =>
        read.coming?.sprints.filter((s) => s.project.key === 'DPF');
      expect(dpf(await forYou(f.app, maja))).toEqual([
        expect.objectContaining({ name: 'Sprint 1' }),
      ]);
      await rows(sql`update project set sprints = false where key = 'DPF'`);
      expect(dpf(await forYou(f.app, maja))).toEqual([]);
    });

    it('leaves a request that is no longer live out of the strip', async () => {
      const ewa = await signInAs(f.app, 'ewa.yard@example.com', 'Ewa N.');
      await rows(sql`update project_service set enabled = true
        where project_id = (select id from project where key = 'DPF')`);
      const due = await mine('Depot dock for Northwind', 'DPF', ewa);
      await request(due, replyDue('1 hour'));
      expect((await forYou(f.app, ewa)).coming?.requests.map((r) => r.key)).toEqual([due.key]);
      await rows(sql`update project_service set enabled = false
        where project_id = (select id from project where key = 'DPF')`);
      expect((await forYou(f.app, ewa)).coming?.requests).toEqual([]);
    });
  });

  // Delivery 2, Task 2.1: each issue once, and others' acts on my work told on its row (design call 4).
  describe('For you, once', () => {
    /** Every key the read draws, Needs you, my work and Moved alike. */
    const drawn = (read: Awaited<ReturnType<typeof forYou>>) =>
      [...read.needs, ...Object.values(read.work ?? {}).flat(), ...read.follow].map(
        (item) => item.issue.key,
      );
    /** An issue of mine that no longer needs me: given to me, opened, and the look stamped after it. */
    const settled = async (title: string, who: Person) => {
      const issue = await given(title, 'FLT', who);
      await opened(f.app, who, issue.key);
      await lookAt(f.app, who);
      return issue;
    };

    it('shows each issue once: Needs you over my work, my work over Moved on what you follow', async () => {
      const asks = await given('Dock 4 door sensor');
      const own = await mine('Dock 5 door sensor');
      await moveTo(f.app, f.anna, own.key, 'In progress');
      const watched = await team('Dock 6 lights');
      await as(tom).put(`/issues/${watched.key}/follow`, { state: 'follow' }).expect(200);
      await moveTo(f.app, f.anna, watched.key, 'In progress');
      const read = await forYou(f.app, tom);
      expect([asks, own, watched].map((issue) => rowOf(read, issue.key)?.part)).toEqual([
        'needs',
        'progress',
        'follow',
      ]);
      expect(workGroupOf(read, asks.key)).toBeNull();
      const keys = drawn(read);
      expect(keys.length, 'no issue twice').toBe(new Set(keys).size);
    });

    it('tells a move by someone else on my own work on its row, its time the last move, and not under Moved on what you follow', async () => {
      const own = await settled('Dock 7 door sensor', tom);
      expect(rowOf(await forYou(f.app, tom), own.key)).toMatchObject({
        part: 'next',
        item: { acts: [], opened: true },
      });
      await moveTo(f.app, f.anna, own.key, 'In progress');
      const read = await forYou(f.app, tom);
      const row = rowOf(read, own.key);
      expect([row?.part, row?.item.acts.map((act) => act.kind), row?.item.opened]).toEqual([
        'progress',
        ['moved'],
        false,
      ]);
      expect(row?.item.at).toBe(row?.item.acts.at(-1)?.at);
      expect(row?.item.since).toBe(row?.item.at);
      expect(read.follow.map((item) => item.issue.key)).not.toContain(own.key);
    });

    it('gives a row of my work the time of its newest act told as its last move, not the day it reached its status', async () => {
      const own = await settled('Dock 10 door sensor', tom);
      await moveTo(f.app, f.anna, own.key, 'In progress');
      await change(f.app, f.anna, own.key, { priority: 'high' });
      const row = rowOf(await forYou(f.app, tom), own.key);
      expect(row?.part).toBe('progress');
      expect(row?.item.at).toBe(row?.item.acts.at(-1)?.at);
      expect(row?.item.at).not.toBe(row?.item.since);
    });

    it('lights the sidebar’s mark for a move by someone else on my work, and never for my work alone', async () => {
      const ewa = await signInAs(f.app, 'ewa.once@example.com', 'Ewa N.');
      const own = await settled('Dock 8 door sensor', ewa);
      // forYou checks the probe against the rows of every part, my work's included.
      expect(workGroupOf(await forYou(f.app, ewa), own.key)).toBe('next');
      expect(await probe(f.app, ewa)).toBe(false);
      await moveTo(f.app, f.anna, own.key, 'In progress');
      expect(workGroupOf(await forYou(f.app, ewa), own.key)).toBe('progress');
      expect(await probe(f.app, ewa)).toBe(true);
    });

    it('tells my own issue that someone moved and mentioned me in once, in Needs you', async () => {
      const own = await settled('Dock 9 door sensor', tom);
      await moveTo(f.app, f.anna, own.key, 'In progress');
      await comment(f.app, f.anna, own.key, `${mentionForm(tom.userId, 'Tom R.')} is it fixed?`);
      const read = await forYou(f.app, tom);
      const row = rowOf(read, own.key);
      expect([row?.part, row?.item.acts.map((act) => act.kind)]).toEqual(['needs', ['mentioned']]);
      expect(workGroupOf(read, own.key)).toBeNull();
      expect(drawn(read).filter((key) => key === own.key)).toHaveLength(1);
    });
  });
});
