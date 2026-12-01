import {
  type IdeaRow,
  type IdeaState,
  ideasBoardSchema,
  ideasPlacesSchema,
  ideaStateSchema,
  type Issue,
  issueSchema,
  projectDetailSchema,
  statusUpdateSchema,
} from '@wilco/contracts';
import { sql } from 'kysely';
import { IdeasService } from '../src/ideas/ideas.service.js';
import { signInAs } from './support/auth.js';
import { countQueries, rows } from './support/db.js';
import { type Fleet, startFleet } from './support/fleet.js';
import { client, type Person } from './support/http.js';
import { deliveryIssue, putIdea, startBoard, startDelivery } from './support/ideas.js';
import { sessionAccess, setDeleted } from './support/links.js';

// The board's reads (Ideas design, "The share", "API"; plan task 1.7): GET /ideas and GET /ideas/:key. Anna K. is the Owner; Piotr an organisation Member put on the board; Jan S. an organisation Member off it, who reads everything. Dispatch (DSP) and Depot floor (DPF) are delivery projects everyone works in.
describe('the Ideas board reads', () => {
  let f: Fleet;
  let jan: Person;
  const as = (who: Person) => client(f.app, who);
  const boardOf = async (who: Person = f.anna) =>
    ideasBoardSchema.parse((await as(who).get('/ideas').expect(200)).body);
  const rowOf = async (key: string, who: Person = f.anna): Promise<IdeaRow> => {
    const row = (await boardOf(who)).items.find((item) => item.key === key);
    if (!row) throw new Error(`${key} is not on the board.`);
    return row;
  };
  const stateOf = async (key: string, who: Person = f.anna): Promise<IdeaState> =>
    ideaStateSchema.parse((await as(who).get(`/ideas/${key}`).expect(200)).body);
  const statusId = async (projectKey: string, name: string) => {
    const project = projectDetailSchema.parse(
      (await as(f.anna).get(`/projects/${projectKey}`).expect(200)).body,
    );
    const found = project.statuses.find((s) => s.name === name);
    if (!found) throw new Error(`${projectKey} has no ${name}.`);
    return found.id;
  };
  const move = async (key: string, status: string, note?: string, who: Person = f.anna) => {
    const issue = issueSchema.parse((await as(who).get(`/issues/${key}`).expect(200)).body);
    return issueSchema.parse(
      (
        await as(who)
          .post(`/issues/${key}/transition`, {
            version: issue.version,
            toStatusId: await statusId(key.split('-')[0] ?? '', status),
            ...(note === undefined ? {} : { note }),
          })
          .expect(200)
      ).body,
    );
  };
  const done = (key: string) => move(key, 'Done');
  // The owner role sets the time an issue was finished, as a flow's own fixture does (plan call 7).
  const resolvedDaysAgo = (issue: Issue, days: number) =>
    rows(
      sql`update issue set resolved_at = now() - make_interval(days => ${days}) where id = ${issue.id}::uuid`,
    );
  const attach = (idea: Issue, work: Issue, who: Person = f.anna) =>
    as(who).post(`/issues/${idea.key}/links`, { as: 'delivered_by', other: work.key }).expect(201);
  const update = async (idea: Issue, health: string, body = '', who: Person = f.anna) =>
    (await as(who).post(`/issues/${idea.key}/updates`, { health, body }).expect(201)).body as {
      id: string;
    };
  const share = async (idea: Issue) => (await rowOf(idea.key)).delivery;

  beforeAll(async () => {
    f = await startFleet();
    jan = await signInAs(f.app, 'jan@example.com', 'Jan S.');
  });
  afterAll(() => f?.app.close());

  it('answers 404 ideas_board_not_found while the organisation has no board', async () => {
    await as(f.anna)
      .get('/ideas')
      .expect(404)
      .expect({ statusCode: 404, code: 'ideas_board_not_found', message: 'Ideas board not found' });
    await as(jan).get('/ideas/IDEA-1').expect(404);
  });

  describe('with the board', () => {
    beforeAll(async () => {
      await startBoard(f);
      await as(f.anna)
        .put(`/projects/IDEA/members/${f.piotr.userId}`, { role: 'Member' })
        .expect(200);
      await startDelivery(f, 'DSP', 'Dispatch');
      await startDelivery(f, 'DPF', 'Depot floor');
    });

    it('answers the board, its stages, fields, the board’s view and who the caller is on it', async () => {
      const board = await boardOf();
      expect(board.project).toEqual({ key: 'IDEA', name: 'Ideas', archived: false });
      expect(board.statuses.map((s) => s.name)).toEqual([
        'New, waiting to be looked at',
        'Being worked out',
        'Being built',
        'Shipped',
        'Not doing',
      ]);
      expect(
        board.fields.map((field) => [field.name, field.role, field.look, field.shared]),
      ).toEqual([
        ['Horizon', 'horizon', null, false],
        ['Impact', 'impact', 'scale', false],
        ['Effort', 'effort', 'scale', false],
        ['Category', 'category', null, false],
        ['Confidence', 'confidence', null, false],
        ['Area', 'area', null, false],
        ['Customer segments', 'segments', null, false],
        ['Customers', 'customers', null, false],
        ['Goal', 'goal', null, false],
        ['Start', 'start', null, false],
        ['Target', 'target', null, false],
      ]);
      const horizon = board.fields[0];
      expect(Object.values(horizon?.optionRoles ?? {})).toEqual(['now', 'next', 'later']);
      const id = (name: string) => `field:${board.fields.find((x) => x.name === name)?.id}`;
      expect(board.boardView).toEqual({
        columns: [
          'health',
          'update',
          'delivery',
          id('Impact'),
          id('Effort'),
          id('Horizon'),
          'owner',
        ],
        group: id('Horizon'),
        sort: 'rank',
      });
      expect(board.view).toEqual({ ...board.boardView, mine: false });
      expect(board.you).toEqual({ onBoard: true, admin: true });
      expect((await boardOf(f.piotr)).you).toEqual({ onBoard: true, admin: false });
      expect((await boardOf(jan)).you).toEqual({ onBoard: false, admin: false });
      expect(board.truncated).toBe(false);
    });

    it('answers a field set up in another project as shared, and still once it is switched off there', async () => {
      const board = await boardOf();
      const area = board.fields.find((x) => x.role === 'area');
      const fleet = await f.settings();
      await as(f.anna)
        .put(`/projects/FLT/fields/${area?.id}`, {
          version: fleet.project.configVersion,
          enabled: true,
          required: false,
          typeIds: null,
        })
        .expect(200);
      expect((await boardOf(jan)).fields.find((x) => x.role === 'area')?.shared).toBe(true);
      await as(f.anna)
        .put(`/projects/FLT/fields/${area?.id}`, {
          version: await f.version(),
          enabled: false,
          required: false,
          typeIds: null,
        })
        .expect(200);
      // Its issues there still hold its options (Ideas design, "Fields and options": any row in another project).
      expect((await boardOf(jan)).fields.find((x) => x.role === 'area')?.shared).toBe(true);
    });

    it('answers each idea with its pitch, owner, who raised it, its fields, version and no share', async () => {
      const idea = issueSchema.parse(
        (
          await as(f.piotr)
            .post('/projects/IDEA/issues', {
              title: 'Drivers can work a whole shift without signal',
              description:
                "The driver app keeps the day's **stops**, photos and signatures.\n\nWhy it matters: tunnels and car parks.",
              assigneeId: jan.userId,
            })
            .expect(201)
        ).body,
      );
      const row = await rowOf(idea.key, jan);
      expect(row).toMatchObject({
        key: idea.key,
        title: idea.title,
        pitch: "The driver app keeps the day's stops, photos and signatures.",
        status: { name: 'New, waiting to be looked at', category: 'todo' },
        owner: { id: jan.userId, name: 'Jan S.' },
        raisedBy: { id: f.piotr.userId, name: 'Piotr' },
        customValues: {},
        latestUpdate: null,
        doneWords: null,
        delivery: { attached: false, empty: false, done: 0, inProgress: 0, doneWeekAgo: 0 },
        lastCommentAt: null,
        version: idea.version,
        updatedAt: idea.updatedAt,
        createdAt: idea.createdAt,
      });
    });

    it('answers every open idea in the one order and the done ones of the last 90 days, never a deleted one', async () => {
      const [a, b, c] = [
        await putIdea(f, 'Weekly delivery summary for each customer'),
        await putIdea(f, 'Customers see a live arrival window'),
        await putIdea(f, 'Drivers get the next stop by voice'),
      ];
      await as(f.anna)
        .post('/projects/IDEA/order', { keys: [c.key], before: a.key })
        .expect(200);
      const shipped = await putIdea(f, 'Proof of delivery photos in the portal');
      await move(shipped.key, 'Shipped', 'Customers see the photo in the portal.');
      const old = await putIdea(f, 'Paper manifests at the gate');
      await move(old.key, 'Not doing', 'The gate went digital.');
      await resolvedDaysAgo(old, 91);
      const gone = await putIdea(f, 'Fax confirmations');
      await setDeleted(gone.id, f.anna.userId);
      const keys = (await boardOf(jan)).items.map((item) => item.key);
      expect(keys.filter((key) => [a.key, b.key, c.key].includes(key))).toEqual([
        c.key,
        a.key,
        b.key,
      ]);
      expect(keys).toContain(shipped.key);
      expect(keys).not.toContain(old.key);
      expect(keys).not.toContain(gone.key);
      expect((await rowOf(shipped.key)).doneWords).toEqual({
        note: 'Customers see the photo in the portal.',
        by: { id: f.anna.userId, name: 'Anna K.', image: null },
        at: expect.any(String),
      });
      // The rank's one order: the answer's order is our order, open before done.
      const ranks = await rows(
        sql<{ key: string }>`
          select p.key || '-' || i.number as key from issue i join project p on p.id = i.project_id
          where p.key = 'IDEA' and i.deleted_at is null
            and (i.resolved_at is null or i.resolved_at >= now() - interval '90 days')
          order by i.resolved_at is not null, i.rank`,
      );
      expect(keys).toEqual(ranks.map((r) => r.key));
    });

    it('answers the newest live update by its event, a deleted one falling back, a health alone with no text', async () => {
      const idea = await putIdea(f, 'Scanners keep scanning without network');
      const first = await update(idea, 'on_track', 'Tunnel test passed.', f.piotr);
      // The newer update has the smaller id: the event's order decides, never the comment's id.
      const older = '01800000-0000-7000-8000-000000000001';
      const second = (
        await as(f.piotr)
          .post(`/issues/${idea.key}/updates`, { id: older, health: 'at_risk' })
          .expect(201)
      ).body as { id: string };
      expect(second.id).toBe(older);
      expect((await rowOf(idea.key, jan)).latestUpdate).toEqual({
        id: older,
        health: 'at_risk',
        body: '',
        author: { id: f.piotr.userId, name: 'Piotr', image: null },
        occurredAt: expect.any(String),
        editedAt: null,
      });
      await as(f.piotr).delete(`/comments/${older}`).expect(204);
      expect((await rowOf(idea.key)).latestUpdate).toMatchObject({
        id: first.id,
        health: 'on_track',
        body: 'Tunnel test passed.',
      });
      await as(f.piotr).delete(`/comments/${first.id}`).expect(204);
      expect((await rowOf(idea.key)).latestUpdate).toBeNull();
      expect((await stateOf(idea.key, jan)).latestUpdate).toBeNull();
    });

    it('answers the last comment’s time, leaving out updates and deleted comments', async () => {
      const idea = await putIdea(f, 'Depot doors report their state');
      await update(idea, 'on_track', 'Doors wired.');
      expect((await rowOf(idea.key)).lastCommentAt).toBeNull();
      const kept = (
        await as(f.anna).post(`/issues/${idea.key}/comments`, { body: 'Dock 4 first.' }).expect(201)
      ).body as { id: string; occurredAt: string };
      const later = (
        await as(f.anna).post(`/issues/${idea.key}/comments`, { body: 'Dock 5 too.' }).expect(201)
      ).body as { id: string; occurredAt: string };
      expect((await rowOf(idea.key)).lastCommentAt).toBe(later.occurredAt);
      await as(f.anna).delete(`/comments/${later.id}`).expect(204);
      expect((await rowOf(idea.key)).lastCommentAt).toBe(kept.occurredAt);
    });

    describe('the share', () => {
      it('counts each issue of the delivery set once, across an epic’s children, the same issue attached alone, and two projects, never the epic itself', async () => {
        const idea = await putIdea(f, 'Live arrival window everywhere');
        const epic = await deliveryIssue(f, 'DSP', 'Arrival window service', { epic: true });
        const [one, two, three] = [
          await deliveryIssue(f, 'DSP', 'Window from the route', { parent: epic.id }),
          await deliveryIssue(f, 'DSP', 'Window in the SMS', { parent: epic.id }),
          await deliveryIssue(f, 'DSP', 'Window in the portal', { parent: epic.id }),
        ];
        const scanner = await deliveryIssue(f, 'DPF', 'Scanner reads the window');
        await attach(idea, epic);
        expect(await share(idea)).toEqual({
          attached: true,
          empty: false,
          done: 0,
          inProgress: 0,
          doneWeekAgo: 0,
        });
        await attach(idea, one);
        await attach(idea, scanner);
        await done(one.key);
        await move(two.key, 'In progress');
        // Four issues: one done, one in progress; the epic is not one of them, the child attached alone counts once.
        expect(await share(idea)).toEqual({
          attached: true,
          empty: false,
          done: 25,
          inProgress: 25,
          doneWeekAgo: 0,
        });
        await done(epic.key);
        expect(await share(idea)).toMatchObject({ done: 25, inProgress: 25 });
        // Deleted issues leave the set; a deleted epic takes its children out, the one attached alone stays.
        await setDeleted(three.id, f.anna.userId);
        expect(await share(idea)).toMatchObject({ done: 33, inProgress: 33 });
        await setDeleted(epic.id, f.anna.userId);
        expect(await share(idea)).toMatchObject({ done: 50, inProgress: 0 });
        await setDeleted(epic.id, f.anna.userId, false);
        await setDeleted(three.id, f.anna.userId, false);
        await Promise.all([done(two.key), done(three.key), done(scanner.key)]);
        expect(await share(idea)).toMatchObject({ done: 100, inProgress: 0 });
        expect((await stateOf(idea.key, jan)).delivery).toEqual(await share(idea));
      });

      it('is attached and empty for an epic with no issues, and not attached when nothing counts', async () => {
        const idea = await putIdea(f, 'Planning sees driver breaks');
        const epic = await deliveryIssue(f, 'DPF', 'Break planner', { epic: true });
        await attach(idea, epic);
        expect(await share(idea)).toEqual({
          attached: true,
          empty: true,
          done: 0,
          inProgress: 0,
          doneWeekAgo: 0,
        });
        // An inert link counts nowhere: its idea deleted, the epic attached to another, the first restored.
        const other = await putIdea(f, 'Breaks shown to dispatchers');
        await setDeleted(idea.id, f.anna.userId);
        await attach(other, epic);
        await setDeleted(idea.id, f.anna.userId, false);
        expect((await share(idea)).attached).toBe(false);
        expect((await share(other)).attached).toBe(true);
        expect((await stateOf(idea.key)).items).toEqual([]);
        // A deleted piece of work is nothing attached.
        const lone = await putIdea(f, 'Depot sees the van’s fuel');
        const task = await deliveryIssue(f, 'DPF', 'Fuel reading');
        await attach(lone, task);
        await setDeleted(task.id, f.anna.userId);
        expect((await share(lone)).attached).toBe(false);
      });

      it('says how much was done a week ago by resolved_at: work done before and still done, never a reopened one', async () => {
        const idea = await putIdea(f, 'Customers rebook a missed delivery');
        const epic = await deliveryIssue(f, 'DSP', 'Rebooking', { epic: true });
        const tasks = [];
        for (const title of ['Rebook link', 'Rebook slots', 'Rebook email', 'Rebook SMS'])
          tasks.push(await deliveryIssue(f, 'DSP', title, { parent: epic.id }));
        const [a, b, c] = tasks as [Issue, Issue, Issue, Issue];
        await attach(idea, epic);
        // Done this week: no figure a week ago (a board younger than a week says the share alone).
        await done(a.key);
        expect(await share(idea)).toMatchObject({ done: 25, doneWeekAgo: 0 });
        // Done eight days ago: counts then too, so a week ago equals today's.
        await resolvedDaysAgo(a, 8);
        expect(await share(idea)).toMatchObject({ done: 25, doneWeekAgo: 25 });
        // Exactly seven days is a week ago.
        await done(b.key);
        await resolvedDaysAgo(b, 7);
        await done(c.key);
        expect(await share(idea)).toMatchObject({ done: 75, doneWeekAgo: 50 });
        // Reopened and finished again within the week: not done then.
        await move(a.key, 'Reopened');
        await done(a.key);
        expect(await share(idea)).toMatchObject({ done: 75, doneWeekAgo: 25 });
        // An old done epic attached today counts as done a week ago.
        const old = await deliveryIssue(f, 'DPF', 'Old rebook form');
        await done(old.key);
        await resolvedDaysAgo(old, 30);
        await attach(idea, old);
        expect(await share(idea)).toMatchObject({ done: 80, doneWeekAgo: 40 });
      });
    });

    describe('one idea', () => {
      it('answers its visible delivery as list rows with their project, an epic’s children and the link', async () => {
        const idea = await putIdea(f, 'Drivers see parking at the next stop');
        const epic = await deliveryIssue(f, 'DSP', 'Parking hints', { epic: true });
        await deliveryIssue(f, 'DSP', 'Parking from the map', { parent: epic.id });
        const task = await deliveryIssue(f, 'DPF', 'Gate shows parking');
        const epicLink = (await attach(idea, epic)).body as { id: string };
        const taskLink = (await attach(idea, task)).body as { id: string };
        const state = await stateOf(idea.key, jan);
        expect(state.items).toEqual([
          {
            visible: true,
            level: 'epic',
            issue: expect.objectContaining({ key: epic.key, title: epic.title }),
            project: { key: 'DSP', name: 'Dispatch' },
            children: { todo: 1, inProgress: 0, done: 0 },
            linkId: epicLink.id,
          },
          {
            visible: true,
            level: 'standard',
            issue: expect.objectContaining({ key: task.key, title: task.title }),
            project: { key: 'DPF', name: 'Depot floor' },
            children: null,
            linkId: taskLink.id,
          },
        ]);
        expect(state.otherHiddenWork).toBe(false);
        expect(state.delivery).toEqual({
          attached: true,
          empty: false,
          done: 0,
          inProgress: 0,
          doneWeekAgo: 0,
        });
      });

      it('answers 404 issue_not_found for an issue that is not an idea, a deleted idea and a key that cannot exist', async () => {
        const NOT_FOUND = { statusCode: 404, code: 'issue_not_found', message: 'Issue not found' };
        const task = await deliveryIssue(f, 'DSP', 'Not an idea');
        const gone = await putIdea(f, 'Gone idea');
        await setDeleted(gone.id, f.anna.userId);
        for (const key of [task.key, gone.key, 'IDEA-9999', 'nope', 'IDEA-0'])
          await as(jan).get(`/ideas/${key}`).expect(404).expect(NOT_FOUND);
      });
    });

    it('reads the board in at most six statements, whatever its size', async () => {
      const service = f.app.get(IdeasService);
      const counted = [];
      for (const extra of [0, 5]) {
        for (let i = 0; i < extra; i++) await putIdea(f, `Board size idea ${i}`);
        const access = await sessionAccess(jan.userId);
        counted.push((await countQueries(() => service.board(access))).queries.length);
      }
      expect(counted[0]).toBeLessThanOrEqual(6);
      expect(counted[1]).toBe(counted[0]);
    });

    it('answers truncated past 1,000 open ideas, keeping the first 1,000 by rank', async () => {
      await rows(sql`
        insert into issue (project_id, number, type_id, status_id, title, reporter_id, rank)
        select p.id, 100000 + n, t.id, s.id, 'Bulk idea ' || n, ${f.anna.userId}::uuid, 'zz' || lpad(n::text, 5, '0')
        from project p
        join issue_type t on t.project_id = p.id and t.position = 0
        join status s on s.project_id = p.id and s.position = 0
        cross join generate_series(1, 1001) n
        where p.key = 'IDEA'`);
      const board = await boardOf();
      const open = board.items.filter((item) => item.status.category !== 'done');
      expect(board.truncated).toBe(true);
      expect(open).toHaveLength(1000);
      expect(open.at(-1)?.title).not.toBe('Bulk idea 1001');
      expect(board.items.some((item) => item.status.category === 'done')).toBe(true);
      await rows(
        sql`update issue set deleted_at = now(), deleted_by = ${f.anna.userId}::uuid where number > 100000`,
      );
      expect((await boardOf()).truncated).toBe(false);
    });
  });
});

// Workspace › Ideas' read (Ideas per project design, "The API", `GET /ideas/places`; plan task 3.1). Anna K. is the Owner. Dispatch (DSP) and Depot floor (DPF) are the organisation's; Jan S. is Depot floor's bound Admin, on the organisation's board, and works in Dispatch as everyone does; Yard (YRD) is archived; Back office (BOF) is private to Anna; Fleet (FLT) is the fleet's own. Dispatch has its own Ideas.
describe('the places of Ideas', () => {
  let f: Fleet;
  let jan: Person;
  const as = (who: Person) => client(f.app, who);
  const placesOf = async (who: Person = f.anna) =>
    ideasPlacesSchema.parse((await as(who).get('/ideas/places').expect(200)).body);
  const versionOf = async (key: string) =>
    (
      (await as(f.anna).get(`/projects/${key}/settings`).expect(200)).body as {
        project: { configVersion: number };
      }
    ).project.configVersion;
  const update = (key: string, who: Person) =>
    as(who).post(`/issues/${key}/updates`, { health: 'at_risk', body: 'Waiting on the vans.' });

  beforeAll(async () => {
    f = await startFleet();
    jan = await signInAs(f.app, 'jan@example.com', 'Jan S.');
    await startBoard(f);
    await startDelivery(f, 'DSP', 'Dispatch');
    await startDelivery(f, 'DPF', 'Depot floor');
    await startDelivery(f, 'YRD', 'Yard');
    await startDelivery(f, 'BOF', 'Back office', 'private');
    await as(f.anna).put(`/projects/DPF/members/${jan.userId}`, { role: 'Admin' }).expect(200);
    await as(f.anna).put(`/projects/IDEA/members/${jan.userId}`, { role: 'Member' }).expect(200);
    await as(f.anna)
      .post('/projects/YRD/archive', { version: await versionOf('YRD') })
      .expect(200);
    await as(f.anna).post('/projects/DSP/ideas').expect(201);
  });
  afterAll(() => f?.app.close());

  it('answers the organisation’s first, then each project’s by its name, who reads it, and the live projects without Ideas the caller administers', async () => {
    expect(await placesOf()).toEqual({
      places: [
        { key: 'IDEA', parentKey: null, name: 'Ideas', readers: 'organisation', latest: null },
        { key: 'DSPI', parentKey: 'DSP', name: 'Dispatch', readers: 'project', latest: null },
      ],
      startable: [
        { key: 'BOF', name: 'Back office' },
        { key: 'DPF', name: 'Depot floor' },
        { key: 'FLT', name: 'Fleet' },
      ],
    });
    // Jan administers Depot floor alone: Dispatch's Ideas is his to read, Back office is not his to know.
    expect(await placesOf(jan)).toEqual({
      places: [
        { key: 'IDEA', parentKey: null, name: 'Ideas', readers: 'organisation', latest: null },
        { key: 'DSPI', parentKey: 'DSP', name: 'Dispatch', readers: 'project', latest: null },
      ],
      startable: [{ key: 'DPF', name: 'Depot floor' }],
    });
  });

  it('is declared before /ideas/:key', async () => {
    await as(jan).get('/ideas/places').expect(200).expect('Cache-Control', 'no-store');
  });

  it('says each place’s newest live update, by whom and when, never one of a deleted idea or a deleted update', async () => {
    const dispatch = issueSchema.parse(
      (
        await as(f.anna)
          .post('/projects/DSPI/issues', { title: 'Vans report a skipped stop' })
          .expect(201)
      ).body,
    );
    const board = await putIdea(f, 'Customers see a live arrival window');
    const posted = async (key: string, who: Person) =>
      statusUpdateSchema.parse((await update(key, who).expect(201)).body);
    const onDispatch = await posted(dispatch.key, jan);
    const older = await posted(board.key, f.anna);
    const later = await putIdea(f, 'Drivers swap rounds in the app');
    const newest = await posted(later.key, jan);
    const latestOf = async (key: string) =>
      (await placesOf(jan)).places.find((place) => place.key === key)?.latest ?? null;
    const janRef = { id: jan.userId, name: 'Jan S.', image: null };
    expect(await latestOf('IDEA')).toEqual({ by: janRef, at: newest.occurredAt });
    expect(await latestOf('DSPI')).toEqual({ by: janRef, at: onDispatch.occurredAt });
    // Its idea deleted, the update before it is the newest; that one deleted, the board has none.
    await setDeleted(later.id, f.anna.userId);
    expect(await latestOf('IDEA')).toEqual({
      by: { id: f.anna.userId, name: 'Anna K.', image: null },
      at: older.occurredAt,
    });
    await as(f.anna).delete(`/comments/${older.id}`).expect(204);
    expect(await latestOf('IDEA')).toBeNull();
  });

  it('takes a project’s Ideas out once archived by Undo, and offers its project to start again', async () => {
    await as(f.anna)
      .post('/projects/DSPI/archive', { version: await versionOf('DSPI') })
      .expect(200);
    const places = await placesOf(jan);
    expect(places.places.map((place) => place.key)).toEqual(['IDEA']);
    expect((await placesOf()).startable.map((project) => project.key)).toEqual([
      'BOF',
      'DPF',
      'DSP',
      'FLT',
    ]);
    await as(f.anna).post('/projects/DSP/ideas').expect(200);
    expect((await placesOf(jan)).places.map((place) => place.key)).toEqual(['IDEA', 'DSPI']);
  });
});
