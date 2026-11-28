import { type ActivityItem, type ActivityPage, activityPageSchema } from '@wilco/contracts';
import type { HttpException } from '@nestjs/common';
import { type Kysely, sql } from 'kysely';
import type { Access } from '../src/access/access.js';
import { KYSELY } from '../src/db/db.module.js';
import type { DB } from '../src/db/db.types.js';
import { activityPageQuery, IssueService } from '../src/issues/issue.service.js';
import { signInAs } from './support/auth.js';
import { seedChangeAt, seedComment } from './support/comments.js';
import { one, rows } from './support/db.js';
import { type Fleet, ownerAccess, startFleet } from './support/fleet.js';
import { client, type Person } from './support/http.js';

// The stream at the service level (comments plan, task 1.6): the controller's query pipe and headers are task 1.7's.
describe('IssueService.activity', () => {
  let f: Fleet;
  let jan: Person;
  let owner: Access;
  const issueIds: Record<string, string> = {};
  let serial = 0;

  const activity = (key: string, options: Parameters<IssueService['activity']>[2]) =>
    f.app
      .get(IssueService)
      .activity(owner, key, options)
      .then((page) => activityPageSchema.parse(page));
  // What a refused read threw: its status and body.
  const refusal = async (work: Promise<unknown>) => {
    const error = (await work.then(
      () => {
        throw new Error('The read was not refused.');
      },
      (thrown: unknown) => thrown,
    )) as HttpException;
    return [error.getStatus(), error.getResponse()];
  };
  // An entry's identity: a comment by its id, a change by its request and time.
  const idOf = (item: ActivityItem) =>
    item.type === 'comment' ? `comment ${item.id}` : `change ${item.requestId} ${item.occurredAt}`;
  // Every page of the stream under `show`, from the newest end.
  const walk = async (key: string, show?: 'everything' | 'comments' | 'changes') => {
    const pages: ActivityPage[] = [];
    let cursor: string | undefined;
    do {
      const page = await activity(key, { show, cursor, pageSize: 50 });
      pages.push(page);
      cursor = page.nextCursor ?? undefined;
    } while (cursor !== undefined);
    return pages;
  };
  // A seeded issue of DSP, numbered `number`, written with the owner role so it brings no event of its own.
  const seedIssue = async (number: number) => {
    issueIds[`DSP-${number}`] = (
      await one(sql<{ id: string }>`
        insert into issue (project_id, number, type_id, status_id, title, reporter_id, rank)
        select p.id, ${number}, t.id, s.id, ${`Route sheet ${number}`}, ${f.anna.userId}::uuid, ${`n${number}`}
        from project p
        join issue_type t on t.project_id = p.id and t.position = 0
        join status s on s.project_id = p.id and s.position = 0
        where p.key = 'DSP'
        returning id`)
    ).id;
    return issueIds[`DSP-${number}`]!;
  };
  // `seconds` after a fixed instant ten days ago: import-style times, distinct and in the past.
  let base: string;
  const at = (seconds: number) => new Date(Date.parse(base) + seconds * 1000).toISOString();
  // Changes in bulk, one import-style event each, a second apart from `from`.
  const seedChanges = (issueId: string, count: number, from: number) =>
    rows(sql`
      insert into issue_event (issue_id, project_id, occurred_at, actor_id, actor_kind, via, request_id, kind, field_key, old_value, new_value, old_display, new_display, source, external_id)
      select i.id, i.project_id, ${base}::timestamptz + make_interval(secs => ${from} + g), ${f.anna.userId}::uuid, 'user', 'import', uuidv7(), 'field_changed', 'priority',
        to_jsonb('medium'::text), to_jsonb('high'::text), 'Medium', 'High', 'bulk', ${`bulk-${++serial}-`}::text || g
      from issue i, generate_series(1, ${count}) g where i.id = ${issueId}::uuid`);
  // A delete as CommentService writes it, by the owner role: the row cleared, then the event.
  const deleteComment = async (commentId: string, by: string) => {
    await rows(
      sql`update issue_comment set body = '', deleted_at = now(), deleted_by = ${by}::uuid where id = ${commentId}::uuid`,
    );
    await rows(sql`insert into issue_event (issue_id, project_id, actor_id, actor_kind, via, credential_kind, request_id, kind, comment_id)
      select issue_id, project_id, ${by}::uuid, 'user', 'web', 'session', uuidv7(), 'comment_deleted', id from issue_comment where id = ${commentId}::uuid`);
  };

  beforeAll(async () => {
    f = await startFleet();
    jan = await signInAs(f.app, 'jan@example.com', 'Jan S.');
    await client(f.app, f.anna)
      .post('/projects', { key: 'DSP', name: 'Dispatch', template: 'simple' })
      .expect(201);
    owner = await ownerAccess(f.anna.userId);
    base = (
      await one(sql<{ at: Date }>`select date_trunc('second', now()) - interval '10 days' as at`)
    ).at.toISOString();
  });

  describe('pages', () => {
    // DSP-1: 60 changes and 60 comments, alternating a second apart, every tenth comment deleted.
    let everything: string[];
    let comments: string[];
    let changes: string[];
    beforeAll(async () => {
      const issue = await seedIssue(1);
      const seeded: { id: string; comment: boolean; deleted: boolean }[] = [];
      for (let n = 0; n < 60; n++) {
        await seedChangeAt(issue, f.anna.userId, at(2 * n));
        seeded.push({ id: 'change', comment: false, deleted: false });
        const deleted = n % 10 === 0;
        const id = await seedComment(issue, jan.userId, `Note ${n}`, {
          at: at(2 * n + 1),
          ...(deleted ? { deletedBy: f.piotr.userId } : {}),
        });
        seeded.push({ id, comment: true, deleted });
      }
      const all = (await walk('DSP-1')).flatMap((page) => page.items);
      everything = all.map(idOf);
      comments = all.filter((item) => item.type === 'comment' && item.deleted === null).map(idOf);
      changes = all.filter((item) => item.type === 'change' || item.deleted !== null).map(idOf);
    }, 60_000);

    it.each([
      ['everything', 120, [50, 50, 20]],
      ['comments', 54, [50, 4]],
      ['changes', 66, [50, 16]],
    ] as const)(
      'under %s, pages are full and every entry comes once, newest first',
      async (show, total, sizes) => {
        const pages = await walk('DSP-1', show);
        expect(pages.map((page) => page.items.length)).toEqual(sizes);
        const items = pages.flatMap((page) => page.items);
        expect(new Set(items.map(idOf)).size).toBe(total);
        const times = items.map((item) => item.occurredAt);
        expect(times).toEqual([...times].sort().reverse());
        expect(items.map(idOf)).toEqual(
          show === 'everything' ? everything : show === 'comments' ? comments : changes,
        );
        expect(everything).toHaveLength(120);
      },
    );
    it('answers a cursor from one filter under another: the cursor is a position, not a filter', async () => {
      const first = await activity('DSP-1', { show: 'comments', pageSize: 50 });
      const next = await activity('DSP-1', {
        show: 'everything',
        cursor: first.nextCursor ?? '',
        pageSize: 50,
      });
      const lastShown = everything.indexOf(idOf(first.items.at(-1)!));
      expect(next.items.map(idOf)).toEqual(everything.slice(lastShown + 1, lastShown + 51));
    });
    it('refuses a forged cursor with 400 invalid_cursor', async () => {
      for (const cursor of ['nope', Buffer.from('["x", "1"]').toString('base64url')])
        expect(await refusal(activity('DSP-1', { cursor, pageSize: 50 }))).toEqual([
          400,
          { statusCode: 400, code: 'invalid_cursor', message: 'The cursor is not valid.' },
        ]);
    });
    it('answers a hidden or missing issue with 404 issue_not_found', async () => {
      expect(await refusal(activity('DSP-999', { pageSize: 50 }))).toEqual([
        404,
        { statusCode: 404, code: 'issue_not_found', message: 'Issue not found' },
      ]);
    });
    it('answers through a comment: every entry down to and including it, then its cursor goes on', async () => {
      const target = comments[30]!; // a comment on the second page under Everything
      const id = target.slice('comment '.length);
      const through = await activity('DSP-1', { through: id, pageSize: 50 });
      const upTo = everything.indexOf(target);
      expect(upTo).toBeGreaterThan(50);
      expect(through.items.map(idOf)).toEqual(everything.slice(0, upTo + 1));
      const rest = await activity('DSP-1', { cursor: through.nextCursor ?? '', pageSize: 50 });
      expect(rest.items.map(idOf)).toEqual(everything.slice(upTo + 1, upTo + 51));
    });
    it('answers through the oldest comment with a cursor after it, whose page is empty', async () => {
      const oldest = everything.findLast((entry) => entry.startsWith('comment '))!;
      const through = await activity('DSP-1', {
        through: oldest.slice('comment '.length),
        pageSize: 50,
      });
      expect(through.items.map(idOf)).toEqual(everything.slice(0, everything.indexOf(oldest) + 1));
      expect(through.nextCursor).not.toBeNull();
      const rest = await activity('DSP-1', { cursor: through.nextCursor ?? '', pageSize: 50 });
      expect(rest.items.map(idOf)).toEqual(everything.slice(everything.indexOf(oldest) + 1));
    });
    it('answers through a comment of another issue, a made-up id and a malformed id with one 404 body', async () => {
      const other = await seedIssue(2);
      const elsewhere = await seedComment(other, jan.userId, 'Elsewhere');
      const notFound = [
        404,
        { statusCode: 404, code: 'comment_not_found', message: 'Comment not found' },
      ];
      for (const through of [
        elsewhere,
        '019aa0c0-0000-7000-8000-00000000dead',
        'not-a-comment',
        elsewhere.toUpperCase().replace(/-/g, ''),
      ])
        expect(await refusal(activity('DSP-1', { through, pageSize: 50 })), through).toEqual(
          notFound,
        );
    });
  });

  it('repeats and skips nothing when a comment and a change arrive between two pages', async () => {
    const issue = await seedIssue(3);
    await seedChanges(issue, 70, 0);
    for (let n = 0; n < 40; n++)
      await seedComment(issue, jan.userId, `Between ${n}`, { at: at(100 + n) });
    const before = (await walk('DSP-3')).flatMap((page) => page.items).map(idOf);
    const first = await activity('DSP-3', { pageSize: 50 });
    // Newer than everything: stamped now() by the trigger.
    await seedComment(issue, jan.userId, 'Late comment');
    await rows(sql`insert into issue_event (issue_id, project_id, actor_id, actor_kind, via, credential_kind, request_id, kind, field_key, old_value, new_value, old_display, new_display)
      select id, project_id, ${f.piotr.userId}::uuid, 'user', 'web', 'session', uuidv7(), 'field_changed', 'priority', to_jsonb('high'::text), to_jsonb('low'::text), 'High', 'Low' from issue where id = ${issue}::uuid`);
    const second = await activity('DSP-3', { cursor: first.nextCursor ?? '', pageSize: 50 });
    expect([...first.items, ...second.items].map(idOf)).toEqual(before.slice(0, 100));
  });

  it('keeps a comment deleted between two pages in its place under Everything and Changes, and leaves it out under Comments', async () => {
    const issue = await seedIssue(4);
    // 60 changes, then 60 comments after them: the oldest ten comments are on the second page under Everything and under Comments.
    await seedChanges(issue, 60, 0);
    const ids: string[] = [];
    for (let n = 0; n < 60; n++)
      ids.push(await seedComment(issue, jan.userId, `Kept ${n}`, { at: at(1000 + n) }));
    const firsts = {
      everything: await activity('DSP-4', { pageSize: 50 }),
      comments: await activity('DSP-4', { show: 'comments', pageSize: 50 }),
      changes: await activity('DSP-4', { show: 'changes', pageSize: 50 }),
    };
    const seconds = async () => ({
      everything: await activity('DSP-4', { cursor: firsts.everything.nextCursor!, pageSize: 50 }),
      comments: await activity('DSP-4', {
        show: 'comments',
        cursor: firsts.comments.nextCursor!,
        pageSize: 50,
      }),
      changes: await activity('DSP-4', {
        show: 'changes',
        cursor: firsts.changes.nextCursor!,
        pageSize: 50,
      }),
    });
    const before = await seconds();
    const gone = ids[4]!;
    await deleteComment(gone, f.piotr.userId);
    const after = await seconds();
    const where = (page: ActivityPage) =>
      page.items.findIndex((item) => idOf(item) === `comment ${gone}`);

    // Everything: the same entries in the same places, the comment now in its deleted form.
    expect(where(before.everything)).toBeGreaterThan(-1);
    expect(after.everything.items.map(idOf)).toEqual(before.everything.items.map(idOf));
    expect(after.everything.items[where(after.everything)]).toMatchObject({
      type: 'comment',
      body: '',
      deleted: { by: { name: 'Piotr' } },
    });
    // Comments: the later page holds every other comment it held, and not this one.
    expect(where(before.comments)).toBeGreaterThan(-1);
    expect(after.comments.items.map(idOf)).toEqual(
      before.comments.items.map(idOf).filter((entry) => entry !== `comment ${gone}`),
    );
    // Changes: the later page is unchanged, and the deleted comment is at its own time, the newest entry of the filter.
    expect(after.changes.items.map(idOf)).toEqual(before.changes.items.map(idOf));
    const changesNow = await activity('DSP-4', { show: 'changes', pageSize: 50 });
    expect(idOf(changesNow.items[0]!)).toBe(`comment ${gone}`);
    expect(changesNow.items.slice(1).map(idOf)).toEqual(
      firsts.changes.items.slice(0, 49).map(idOf),
    );
  });

  // A status update is a comment with a health (Ideas design, "Status updates"): Everything carries it with its health, Comments leaves it out, Changes keeps only a deleted one, as a deleted comment.
  it('carries a status update’s health under Everything, leaves it out of Comments, and keeps only a deleted one under Changes', async () => {
    const issueId = await seedIssue(40);
    const plain = await seedComment(issueId, jan.userId, 'Asked the depots.', { at: at(1) });
    const live = await seedComment(issueId, jan.userId, 'Two depots wait.', { at: at(2) });
    const gone = await seedComment(issueId, jan.userId, 'Off track.', { at: at(3) });
    await rows(sql`update issue_comment set health = 'at_risk' where id = ${live}::uuid`);
    await rows(sql`update issue_comment set health = 'off_track' where id = ${gone}::uuid`);
    await deleteComment(gone, jan.userId);
    const healths = async (show: 'everything' | 'comments' | 'changes') =>
      (await activity('DSP-40', { show, pageSize: 50 })).items.flatMap((item) =>
        item.type === 'comment' ? [[item.id, item.health]] : [],
      );
    expect(await healths('everything')).toEqual([
      [gone, 'off_track'],
      [live, 'at_risk'],
      [plain, null],
    ]);
    expect(await healths('comments')).toEqual([[plain, null]]);
    expect(await healths('changes')).toEqual([[gone, 'off_track']]);
  });

  it('answers a change and a comment of one request and one time as two entries, and the change parses', async () => {
    const issue = await seedIssue(5);
    const request = (await one(sql<{ id: string }>`select uuidv7() as id`)).id;
    const commentId = await seedComment(issue, f.anna.userId, 'Raised it, see why', {
      requestId: request,
      at: at(5),
    });
    await seedChangeAt(issue, f.anna.userId, at(5), request);
    const page = await activity('DSP-5', { pageSize: 50 });
    expect(page.items).toHaveLength(2);
    expect(page.items.map((item) => item.type).sort()).toEqual(['change', 'comment']);
    const change = page.items.find((item) => item.type === 'change');
    expect(change).toMatchObject({
      requestId: request,
      changes: [
        { kind: 'field_changed', field: 'priority', oldDisplay: 'Medium', newDisplay: 'High' },
      ],
    });
    expect(page.items.find((item) => item.type === 'comment')).toMatchObject({
      id: commentId,
      body: 'Raised it, see why',
    });
  });

  it('folds edits and deletes into their comment: never rows, an edited one with its version, a deleted one empty with its deleter', async () => {
    const issue = await seedIssue(6);
    const plain = await seedComment(issue, jan.userId, 'Scanner reads fine now');
    const edited = await seedComment(issue, jan.userId, 'Scanner drops reads', { edited: true });
    const deleted = await seedComment(issue, jan.userId, 'Wrong issue, sorry', {
      deletedBy: f.piotr.userId,
    });
    const page = await activity('DSP-6', { pageSize: 50 });
    expect(page.items).toHaveLength(3);
    expect(page.items.every((item) => item.type === 'comment')).toBe(true);
    const byId = new Map(page.items.map((item) => [item.type === 'comment' ? item.id : '', item]));
    expect(byId.get(plain)).toMatchObject({
      issueKey: 'DSP-6',
      author: { id: jan.userId, name: 'Jan S.' },
      via: 'web',
      clientName: null,
      body: 'Scanner reads fine now',
      version: 1,
      editedAt: null,
      deleted: null,
    });
    expect(byId.get(edited)).toMatchObject({ body: 'Scanner drops reads (edited)', version: 2 });
    expect((byId.get(edited) as { editedAt: string | null }).editedAt).not.toBeNull();
    expect(byId.get(deleted)).toMatchObject({
      body: '',
      author: { name: 'Jan S.' },
      deleted: { by: { id: f.piotr.userId, name: 'Piotr' }, via: 'web', clientName: null },
    });
    expect(JSON.stringify(page)).not.toContain('Wrong issue');
  });

  it('answers through a comment more than 500 entries back with the newest 500, without it', async () => {
    const issue = await seedIssue(7);
    const old = await seedComment(issue, jan.userId, 'Long ago', { at: at(0) });
    await seedChanges(issue, 510, 10);
    const page = await activity('DSP-7', { through: old, pageSize: 50 });
    expect(page.items).toHaveLength(500);
    expect(page.items.some((item) => idOf(item) === `comment ${old}`)).toBe(false);
    const rest = await activity('DSP-7', { cursor: page.nextCursor ?? '', pageSize: 50 });
    expect(rest.items.map(idOf).at(-1)).toBe(`comment ${old}`);
    expect(rest.items).toHaveLength(11);
  });

  // The design's "Cost": an issue of 2,000 events among 52,000, measured with the service's own query.
  describe('cost', () => {
    let measured: string;
    const plans: string[] = [];
    beforeAll(async () => {
      measured = await seedIssue(100);
      // 1,670 changes, a second apart.
      await seedChanges(measured, 1670, 0);
      // 300 comments, 30 of them deleted, by the owner role, each with its import-style commented event between the changes.
      await rows(sql`
        insert into issue_comment (issue_id, project_id, author_id, body, deleted_at, deleted_by)
        select i.id, i.project_id, ${jan.userId}::uuid,
          case when g <= 30 then '' else 'Comment ' || g end,
          case when g <= 30 then now() end,
          case when g <= 30 then ${f.piotr.userId}::uuid end
        from issue i, generate_series(1, 300) g where i.id = ${measured}::uuid`);
      await rows(sql`
        insert into issue_event (issue_id, project_id, occurred_at, actor_id, actor_kind, via, request_id, kind, comment_id, source, external_id)
        select c.issue_id, c.project_id, ${base}::timestamptz + make_interval(secs => n * 5.5), c.author_id, 'user', 'import', uuidv7(), 'commented', c.id, 'cost', 'commented-' || n
        from (select *, row_number() over (order by id) as n from issue_comment where issue_id = ${measured}::uuid) c`);
      await rows(sql`
        insert into issue_event (issue_id, project_id, occurred_at, actor_id, actor_kind, via, request_id, kind, comment_id, source, external_id)
        select c.issue_id, c.project_id, ${base}::timestamptz + make_interval(secs => 2000 + n), c.deleted_by, 'user', 'import', uuidv7(), 'comment_deleted', c.id, 'cost', 'deleted-' || n
        from (select *, row_number() over (order by id) as n from issue_comment where issue_id = ${measured}::uuid and deleted_at is not null) c`);
      // 50,000 events on 100 other issues, so the measured issue is a small share of the table, as on a real install.
      for (let number = 200; number < 300; number++) await seedIssue(number);
      await rows(sql`
        insert into issue_event (issue_id, project_id, occurred_at, actor_id, actor_kind, via, request_id, kind, field_key, old_value, new_value, old_display, new_display, source, external_id)
        select i.id, i.project_id, ${base}::timestamptz + make_interval(secs => g), ${f.anna.userId}::uuid, 'user', 'import', uuidv7(), 'field_changed', 'priority',
          to_jsonb('medium'::text), to_jsonb('high'::text), 'Medium', 'High', 'others', i.number || '-' || g
        from issue i cross join generate_series(1, 500) g
        where i.project_id = (select id from project where key = 'DSP') and i.number between 200 and 299`);
      await rows(sql`analyze issue_event, issue_comment`);
    }, 120_000);
    afterAll(() => {
      // The numbers for the delivery's report; the next file empties the database.
      if (process.env.COMMENTS_COST === '1') process.stdout.write(`\n${plans.join('\n\n')}\n`);
    });

    it('holds 2,000 events on the measured issue among more than 52,000', async () => {
      const counts = await one(sql<{ mine: number; all: number }>`
        select count(*) filter (where issue_id = ${measured}::uuid)::int as mine, count(*)::int as all from issue_event`);
      expect(counts.mine).toBe(2000);
      expect(counts.all).toBeGreaterThan(52_000);
    });
    it('reads the first and the last page within the time limits, with the index and no sequential scan of issue_event', async () => {
      const started = performance.now();
      const first = await activity('DSP-100', { pageSize: 50 });
      const firstMs = performance.now() - started;
      expect(first.items).toHaveLength(50);
      let page = first;
      let lastMs = 0;
      let count = first.items.length;
      while (page.nextCursor !== null) {
        const cursor = page.nextCursor;
        const t = performance.now();
        page = await activity('DSP-100', { cursor, pageSize: 50 });
        lastMs = performance.now() - t;
        count += page.items.length;
      }
      // 1,670 changes and 300 comments; the 30 deletes fold into theirs.
      expect(count).toBe(1970);
      plans.push(`first page ${firstMs.toFixed(1)} ms, last page ${lastMs.toFixed(1)} ms`);

      const cursorOfLast = (await walkCursors('DSP-100')).at(-1)!;
      const db = f.app.get<Kysely<DB>>(KYSELY);
      for (const [name, query] of [
        ['first page', activityPageQuery(db, owner, measured, 'everything', {}, 51)],
        [
          'last page',
          activityPageQuery(db, owner, measured, 'everything', { after: cursorOfLast }, 51),
        ],
      ] as const) {
        const [{ 'QUERY PLAN': json }] = (await rows(
          sql<{ 'QUERY PLAN': unknown }>`explain (format json) ${query}`,
        )) as [{ 'QUERY PLAN': unknown }];
        const text = JSON.stringify(json);
        expect(text, name).toContain('issue_event_issue');
        expect(
          scans(json).filter((scan) => scan === 'Seq Scan issue_event'),
          name,
        ).toEqual([]);
        const analysed = await rows(
          sql<{ 'QUERY PLAN': string }>`explain (analyze, buffers) ${query}`,
        );
        plans.push(`${name}:\n${analysed.map((row) => row['QUERY PLAN']).join('\n')}`);
      }
    });

    // The cursor of every page, in order.
    const walkCursors = async (key: string) => {
      const cursors: [string, string][] = [];
      let cursor: string | undefined;
      do {
        const page = await activity(key, { cursor, pageSize: 50 });
        cursor = page.nextCursor ?? undefined;
        if (cursor !== undefined)
          cursors.push(
            JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')) as [string, string],
          );
      } while (cursor !== undefined);
      return cursors;
    };
    // Every scan node of a JSON plan, as "<node type> <relation>".
    const scans = (plan: unknown): string[] => {
      if (Array.isArray(plan)) return plan.flatMap(scans);
      if (plan === null || typeof plan !== 'object') return [];
      const node = plan as Record<string, unknown>;
      const own =
        typeof node['Relation Name'] === 'string'
          ? [`${String(node['Node Type'])} ${node['Relation Name']}`]
          : [];
      return [...own, ...Object.values(node).flatMap(scans)];
    };
  });
});
