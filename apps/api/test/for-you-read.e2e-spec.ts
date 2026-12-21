import {
  type CustomField,
  customFieldSchema,
  type Issue,
  issueLinkSchema,
  mentionForm,
} from '@wilco/contracts';
import { sql } from 'kysely';
import { signInAs } from './support/auth.js';
import { seedComment } from './support/comments.js';
import { one, rows } from './support/db.js';
import { createIssue, type Fleet, place, startFleet } from './support/fleet.js';
import {
  change,
  comment,
  forYou,
  lookAt,
  moveTo,
  opened,
  probe,
  reached,
  rowOf,
  settings,
} from './support/for-you.js';
import { client, type Person } from './support/http.js';
import { deliveryIssue, putIdea, startBoard, startDelivery } from './support/ideas.js';
import { callTool, mcpClient, tokenFor } from './support/mcp.js';

// For you's read (design "What reaches a person, and what never does", "The read, exactly"; plan task 1.3 and 1.4): every row of the reach table (the mentions and rule (c) in their own describe, plan task 4c.1), every "never", the token exception, the windows, the order and the cap, the probe beside each read. Live rows throughout: the database stamps their time, the horizon is set in seconds, the look and the opens are stamped through their routes.
describe('For you, the read', () => {
  let f: Fleet;
  let tom: Person;
  let jan: Person;
  const as = (who: Person) => client(f.app, who);
  const create = (body: object, who: Person = f.anna) => createIssue(f, body, who);
  const assign = (who: Person, key: string, to: Person | null) =>
    change(f.app, who, key, { assigneeId: to?.userId ?? null });

  beforeAll(async () => {
    f = await startFleet();
    tom = await signInAs(f.app, 'tom@example.com', 'Tom R.');
    jan = await signInAs(f.app, 'jan@example.com', 'Jan S.');
  });
  afterAll(() => f?.app.close());

  it('tells an assignment and a creation assigned under Needs you, and a take-off once under On what you follow', async () => {
    const given = await create({ title: 'Route sheet prints the old depot' });
    await assign(f.piotr, given.key, tom);
    const born = await create({ title: 'Dock 4 door sensor', assigneeId: tom.userId }, f.piotr);
    await assign(f.piotr, born.key, jan);
    const taken = await create({ title: 'Driver rota export', assigneeId: tom.userId }, tom);
    await assign(f.piotr, taken.key, jan);
    const grabbed = await create({ title: 'Crew switcher', assigneeId: tom.userId }, tom);
    await assign(f.piotr, grabbed.key, f.piotr);

    const read = await forYou(f.app, tom);
    expect(rowOf(read, given.key)?.part).toBe('needs');
    expect(rowOf(read, given.key)?.item.acts).toEqual([
      expect.objectContaining({
        kind: 'assigned_you',
        actor: expect.objectContaining({ name: 'Piotr' }),
      }),
    ]);
    // Given on to Jan, Tom's creation assigned no longer needs him (call 5 of the 2026-12-21 For you home design): he hears the take-off once.
    expect(await reached(f.app, tom, born.key)).toEqual(['follow', ['took_off_you']]);
    expect(await reached(f.app, jan, born.key)).toEqual(['needs', ['assigned_you']]);
    expect(rowOf(read, taken.key)?.part).toBe('follow');
    expect(rowOf(read, taken.key)?.item.acts).toEqual([
      expect.objectContaining({
        kind: 'took_off_you',
        person: expect.objectContaining({ name: 'Jan S.' }),
      }),
    ]);
    expect(rowOf(read, grabbed.key)?.item.acts).toEqual([
      expect.objectContaining({
        kind: 'took_off_you',
        person: expect.objectContaining({ name: 'Piotr' }),
      }),
    ]);
  });

  it('leaves an assignment out of Needs you once the issue was given to someone else, and needs the person again when it comes back (call 5)', async () => {
    const given = await create({ title: 'Depot gate keypad codes' }, f.piotr);
    await assign(f.piotr, given.key, tom);
    await assign(f.piotr, given.key, jan);
    expect(await reached(f.app, tom, given.key)).toEqual(['follow', ['took_off_you']]);
    expect(await reached(f.app, jan, given.key)).toEqual(['needs', ['assigned_you']]);
    await assign(f.piotr, given.key, tom);
    expect(await reached(f.app, tom, given.key)).toEqual([
      'needs',
      ['assigned_you', 'assigned_you'],
    ]);
  });

  it('leaves out an assignment of an issue that is done by now, a comment there still needing the person, and tells it again once the issue is reopened (flow scan 2026-12-18)', async () => {
    // Made assigned to Tom, then finished: nothing needs him; the move is told on its row of his work, under Done lately (2026-12-21 For you home design, call 4).
    const finished = await create(
      { title: 'Depot gate opens twice', assigneeId: tom.userId },
      f.piotr,
    );
    await moveTo(f.app, f.piotr, finished.key, 'Done');
    // Assigned to him after it was done: nothing needs him either.
    const handed = await create({ title: 'Yard light timer' }, f.piotr);
    await moveTo(f.app, f.piotr, handed.key, 'Done');
    await assign(f.piotr, handed.key, tom);
    const read = await forYou(f.app, tom);
    expect(rowOf(read, finished.key)?.part).toBe('done');
    expect(rowOf(read, finished.key)?.item.acts.map((a) => a.kind)).toEqual(['moved']);
    expect(rowOf(read, handed.key)?.part).toBe('done');
    expect(rowOf(read, handed.key)?.item.acts.map((a) => a.kind)).not.toContain('assigned_you');

    // A comment on his finished work still needs him, as on any issue assigned to him.
    await comment(f.app, jan, finished.key, 'The gate still opens twice at night.');
    expect(await reached(f.app, tom, finished.key)).toEqual(['needs', ['commented']]);
    // Reopened, the assignment needs him again.
    await moveTo(f.app, f.piotr, handed.key, 'Reopened');
    expect(await reached(f.app, tom, handed.key)).toEqual(['needs', ['assigned_you']]);
  });

  it('tells a comment on the work assigned, and an answer to the person, quoting it', async () => {
    const work = await create({ title: 'Photo upload from the job sheet', assigneeId: tom.userId });
    await opened(f.app, tom, work.key);
    await comment(f.app, f.piotr, work.key, '**Can** you look at the _upload_ size?');
    const row = rowOf(await forYou(f.app, tom), work.key);
    expect(row?.part).toBe('needs');
    expect(row?.item.acts.map((a) => a.kind)).toEqual(['created_assigned_you', 'commented']);
    expect(row?.item.quote?.text).toBe('Can you look at the upload size?');

    const talk = await create({ title: 'Which depot prints first' });
    await comment(f.app, jan, talk.key, 'Which depot first?');
    await comment(f.app, f.piotr, talk.key, 'Dock 4, then the yard.');
    await comment(f.app, tom, talk.key, 'Agreed.');
    // Tom's comment follows Piotr's, not Jan's: Jan, who wrote on it, follows it.
    const forJan = rowOf(await forYou(f.app, jan), talk.key);
    expect(forJan?.part).toBe('needs');
    expect(forJan?.item.acts.map((a) => a.kind)).toEqual(['answered']);
    expect(forJan?.item.quote?.text).toBe('Dock 4, then the yard.');
    expect(await reached(f.app, f.piotr, talk.key)).toEqual(['needs', ['answered']]);
  });

  it('tells what moved on what the person follows, under On what you follow', async () => {
    const own = await create({ title: 'Read-only tokens for assistants' }, tom);
    await moveTo(f.app, f.piotr, own.key, 'In progress');
    await change(f.app, f.piotr, own.key, { priority: 'high' });
    await as(f.anna).delete(`/issues/${own.key}`).expect(204);
    await as(f.anna).post(`/issues/${own.key}/restore`, {}).expect(200);
    const row = rowOf(await forYou(f.app, tom), own.key);
    expect(row?.part).toBe('follow');
    expect(
      row?.item.acts.map(({ kind, status, field, value }) => ({ kind, status, field, value })),
    ).toEqual([
      { kind: 'moved', status: 'In progress', field: undefined, value: undefined },
      { kind: 'changed', status: undefined, field: 'priority', value: 'high' },
      { kind: 'restored', status: undefined, field: undefined, value: undefined },
    ]);
    // Who is not involved hears nothing.
    expect(rowOf(await forYou(f.app, jan), own.key)).toBeNull();
  });

  it("never tells the person's own acts, the system's, reorders, links, comment edits, imported rows or another's user field", async () => {
    const quiet = await create({ title: 'Sync stalls when the clock changes' }, tom);
    const other = await create({ title: 'Clock drift report' }, tom);
    await change(f.app, tom, quiet.key, { priority: 'high' });
    await comment(f.app, tom, quiet.key, 'Noting it for myself.');
    await rows(sql`
      insert into issue_event (issue_id, project_id, actor_kind, via, request_id, kind, field_key, new_display)
      values (${quiet.id}::uuid, ${f.fleet.id}::uuid, 'system', 'automation', uuidv7(), 'field_changed', 'sprint', 'Sprint 2')`);
    await place(f, { keys: [quiet.key], after: other.key }, f.piotr);
    await as(f.piotr)
      .post(`/issues/${quiet.key}/links`, { as: 'relates', other: other.key })
      .expect(201);
    await rows(sql`
      insert into issue_event (issue_id, project_id, occurred_at, actor_id, actor_kind, via, request_id, kind, field_key, old_value, new_value, old_display, new_display, source, external_id)
      values (${quiet.id}::uuid, ${f.fleet.id}::uuid, now() - interval '1 hour', ${f.piotr.userId}::uuid, 'user', 'import', uuidv7(), 'field_changed', 'priority',
        to_jsonb('high'::text), to_jsonb('low'::text), 'High', 'Low', 'test', 'for-you-1')`);
    expect(await reached(f.app, tom, quiet.key)).toBeNull();
    // Nor his own web change on his own assigned work: only his token's acts there reach him. It stands in his work, telling nothing.
    const assigned = await create({ title: 'Dock 6 shutter timer', assigneeId: tom.userId }, tom);
    await change(f.app, tom, assigned.key, { priority: 'high' });
    expect(await reached(f.app, tom, assigned.key)).toEqual(['next', []]);

    // A comment edited by its author is told once, as the comment.
    await seedComment(other.id, f.piotr.userId, 'Seen it twice', { edited: true });
    expect(await reached(f.app, tom, other.key)).toEqual(['follow', ['commented']]);

    // A custom field of type user naming Tom is another person's field: it does not reach him.
    const reviewer = customFieldSchema.parse(
      (await as(f.anna).post('/fields', { name: 'Reviewer', type: 'user' }).expect(201)).body,
    ) as CustomField;
    const version = (
      (await as(f.anna).get('/projects/FLT/settings').expect(200)).body as {
        project: { configVersion: number };
      }
    ).project.configVersion;
    await as(f.anna)
      .put(`/projects/FLT/fields/${reviewer.id}`, {
        version,
        enabled: true,
        required: false,
        typeIds: null,
      })
      .expect(200);
    const named = await create({ title: 'Depot handover notes' });
    await change(f.app, f.piotr, named.key, { customValues: { [reviewer.id]: tom.userId } });
    expect(await reached(f.app, tom, named.key)).toBeNull();
    expect(await reached(f.app, f.anna, named.key)).toEqual(['follow', ['changed']]);
  });

  it('lights the probe only for what the read tells: a field change after an opened ask stays quiet', async () => {
    const olek = await signInAs(f.app, 'olek@example.com', 'Olek B.');
    const asked = await create({ title: 'Kerb ramp survey', assigneeId: olek.userId }, f.piotr);
    await opened(f.app, olek, asked.key);
    await change(f.app, f.piotr, asked.key, { priority: 'high' });
    // Under Needs you only the assignment is told, and it was opened: forYou checks the probe agrees.
    expect(await probe(f.app, olek)).toBe(false);
    const row = rowOf(await forYou(f.app, olek), asked.key);
    expect([row?.part, row?.item.opened, row?.item.acts.map((a) => a.kind)]).toEqual([
      'needs',
      true,
      ['created_assigned_you'],
    ]);
  });

  it('keeps the probe dark when a followed move lands on an ask still unopened from before the look', async () => {
    const olek = await signInAs(f.app, 'olek@example.com', 'Olek B.');
    const waiting = await create({ title: 'Tyre pressure log', assigneeId: olek.userId }, f.piotr);
    expect(rowOf(await lookAt(f.app, olek), waiting.key)?.part).toBe('needs');
    await change(f.app, f.piotr, waiting.key, { priority: 'high' });
    // The page shows the old ask only, older than the look: nothing new, so no mark.
    const read = await forYou(f.app, olek);
    const row = rowOf(read, waiting.key);
    expect([row?.part, row?.item.opened, row?.item.acts.map((a) => a.kind)]).toEqual([
      'needs',
      false,
      ['created_assigned_you'],
    ]);
    expect((row?.item.at ?? '') < (read.look ?? '')).toBe(true);
    expect(await probe(f.app, olek)).toBe(false);
  });

  it('leaves a deleted issue out at once', async () => {
    const gone = await create({ title: 'Duplicate of the dock sensor' }, tom);
    await comment(f.app, f.piotr, gone.key, 'This one is a duplicate.');
    expect(await reached(f.app, tom, gone.key)).toEqual(['follow', ['commented']]);
    await as(f.anna).delete(`/issues/${gone.key}`).expect(204);
    expect(await reached(f.app, tom, gone.key)).toBeNull();
  });

  it("tells the person's own work done with their token over MCP, and nothing else of theirs", async () => {
    const token = await tokenFor(f.app, tom, { scope: 'issues:write' });
    const mcp = await mcpClient(f.app, token.secret, 'modern');
    try {
      const mine = await create({ title: 'Barcode labels for pallets', assigneeId: tom.userId });
      const loose = await create({ title: 'Pallet weights' });
      const others = await create({ title: 'Forklift checklist', assigneeId: jan.userId });
      await opened(f.app, tom, mine.key);
      expect(
        (
          await callTool(mcp, 'transition_issue', {
            key: mine.key,
            version: mine.version,
            to: 'Code review',
          })
        ).isError,
      ).toBe(false);
      expect((await callTool(mcp, 'start_issue', { key: loose.key })).isError).toBe(false);
      expect(
        (await callTool(mcp, 'add_comment', { key: others.key, body: 'Looked at it.' })).isError,
      ).toBe(false);
      const read = await forYou(f.app, tom);
      expect(
        rowOf(read, mine.key)?.item.acts.map((a) => [a.kind, a.viaMcp, a.actor?.name]),
      ).toEqual([
        ['created_assigned_you', false, 'Anna K.'],
        ['moved', true, 'Tom R.'],
      ]);
      expect(rowOf(read, mine.key)?.item.acts[1]?.status).toBe('Code review');
      expect(rowOf(read, loose.key)?.part).toBe('needs');
      expect(rowOf(read, loose.key)?.item.acts.map((a) => [a.kind, a.viaMcp])).toEqual([
        ['took', true],
        ['moved', true],
      ]);
      // His token's comment on Jan's work is his own act: it reaches Jan, not him; having written on it, he now follows it.
      expect(rowOf(read, others.key)?.part).toBe('follow');
      expect(rowOf(read, others.key)?.item.acts.map((a) => a.kind)).toEqual(['created']);
      expect(await reached(f.app, jan, others.key)).toEqual([
        'needs',
        ['created_assigned_you', 'commented'],
      ]);
      // No token read stamps anything.
      await callTool(mcp, 'get_issue', { key: mine.key });
      await callTool(mcp, 'get_board', { project: 'FLT' });
      await mcp.readResource({ uri: `wilco://issues/${mine.key}/brief` }).catch(() => undefined);
      expect(
        (
          await one(
            sql<{
              n: number;
            }>`select count(*)::int as n from issue_seen where user_id = ${tom.userId}::uuid and issue_id = ${loose.id}::uuid`,
          )
        ).n,
      ).toBe(0);
    } finally {
      await mcp.close();
    }
  });

  it("tells a closed blocker on each of the person's blocked rows, opened by the row's own issue", async () => {
    const first = await create({ title: 'Load plan for dock 4', assigneeId: tom.userId });
    const second = await create({ title: 'Load plan for dock 5', assigneeId: tom.userId });
    const blocker = await create({ title: 'Dock layout survey' });
    for (const blocked of [first, second])
      await as(f.anna)
        .post(`/issues/${blocker.key}/links`, { as: 'blocks', other: blocked.key })
        .expect(201);
    await moveTo(f.app, f.piotr, blocker.key, 'In progress');
    await opened(f.app, tom, first.key);
    await opened(f.app, tom, second.key);
    expect(rowOf(await forYou(f.app, tom), first.key)?.item.acts.map((a) => a.kind)).toEqual([
      'created_assigned_you',
    ]);
    await moveTo(f.app, f.piotr, blocker.key, 'Done');
    await opened(f.app, tom, first.key);
    const read = await forYou(f.app, tom);
    for (const blocked of [first, second]) {
      const row = rowOf(read, blocked.key);
      expect(row?.part).toBe('needs');
      expect(row?.item.acts.filter((a) => a.kind === 'blocker_closed')).toEqual([
        expect.objectContaining({
          blocker: { key: blocker.key },
          actor: expect.objectContaining({ name: 'Piotr' }),
        }),
      ]);
    }
    expect(rowOf(read, first.key)?.item.opened).toBe(true);
    expect(rowOf(read, second.key)?.item.opened).toBe(false);
    // The blocker itself is nobody's row here: Tom has no part in it.
    expect(rowOf(read, blocker.key)).toBeNull();
  });

  it('stops telling a blocker once its link is removed, and never one the person closed', async () => {
    const work = await create({ title: 'Load plan for dock 6', assigneeId: tom.userId });
    const own = await create({ title: 'Dock 6 power check' });
    await as(f.anna)
      .post(`/issues/${own.key}/links`, { as: 'blocks', other: work.key })
      .expect(201);
    await moveTo(f.app, tom, own.key, 'Done');
    const blocker = await create({ title: 'Dock 6 floor survey' });
    const { id } = issueLinkSchema.parse(
      (
        await as(f.anna)
          .post(`/issues/${blocker.key}/links`, { as: 'blocks', other: work.key })
          .expect(201)
      ).body,
    );
    await as(f.anna).delete(`/issues/${blocker.key}/links/${id}`).expect(204);
    await moveTo(f.app, f.piotr, blocker.key, 'Done');
    expect(await reached(f.app, tom, work.key)).toEqual(['needs', ['created_assigned_you']]);
  });

  describe('on ideas', () => {
    let idea: Issue;
    beforeAll(async () => {
      await startBoard(f);
      for (const who of [tom, jan, f.piotr])
        await as(f.anna)
          .put(`/projects/IDEA/members/${who.userId}`, { role: 'Member' })
          .expect(200);
      idea = await putIdea(f, 'Drivers work a whole shift without signal', jan);
      await assign(f.anna, idea.key, tom);
    });

    it('tells the owner every update and the raiser an At risk or Off track one', async () => {
      await as(f.piotr)
        .post(`/issues/${idea.key}/updates`, { health: 'at_risk', body: 'Tunnels drop sync.' })
        .expect(201);
      await as(f.piotr)
        .post(`/issues/${idea.key}/updates`, { health: 'on_track', body: 'Fixed in the yard.' })
        .expect(201);
      const owner = rowOf(await forYou(f.app, tom), idea.key);
      expect(owner?.item.issue.kind).toBe('idea');
      expect(owner?.item.acts.map((a) => [a.kind, a.health])).toEqual([
        ['assigned_you', undefined],
        ['health', 'at_risk'],
        ['updated', 'on_track'],
      ]);
      expect(owner?.item.quote?.text).toBe('Fixed in the yard.');
      expect(await reached(f.app, jan, idea.key)).toEqual(['needs', ['health']]);
    });

    it('tells an answer with the updates between skipped', async () => {
      const raised = await putIdea(f, 'Paperless proof of delivery', jan);
      await comment(f.app, jan, raised.key, 'Can the scanners sign?');
      await as(f.anna)
        .post(`/issues/${raised.key}/updates`, { health: 'on_track', body: 'Started.' })
        .expect(201);
      await comment(f.app, f.piotr, raised.key, 'They can.');
      expect(await reached(f.app, jan, raised.key)).toEqual(['needs', ['answered']]);
    });

    it('tells the owner and the raiser that work they can read and that delivers the idea is done', async () => {
      await startDelivery(f, 'DPF', 'Depot floor');
      const work = await deliveryIssue(f, 'DPF', 'Offline queue for scans');
      await as(f.anna)
        .post(`/issues/${idea.key}/links`, { as: 'delivered_by', other: work.key })
        .expect(201);
      await moveTo(f.app, f.piotr, work.key, 'In progress');
      expect(rowOf(await forYou(f.app, tom), idea.key)?.item.acts.map((a) => a.kind)).not.toContain(
        'delivered',
      );
      await moveTo(f.app, f.piotr, work.key, 'Done');
      for (const who of [tom, jan]) {
        const acts = rowOf(await forYou(f.app, who), idea.key)?.item.acts ?? [];
        expect(acts.filter((a) => a.kind === 'delivered')).toEqual([
          expect.objectContaining({ delivery: { key: work.key } }),
        ]);
      }
    });
  });

  describe('the windows', () => {
    let maja: Person;
    beforeAll(async () => {
      maja = await signInAs(f.app, 'maja@example.com', 'Maja W.');
    });
    afterEach(() => {
      settings(f.app).horizonSeconds = 42 * 24 * 60 * 60;
    });

    it('keeps what still needs the person after the look, drops what they follow, and an opened ask', async () => {
      const asked = await create(
        { title: 'Invoice run for depot', assigneeId: maja.userId },
        f.piotr,
      );
      const own = await create({ title: 'Shift handover sheet' }, maja);
      await moveTo(f.app, f.piotr, own.key, 'In progress');

      const first = await lookAt(f.app, maja);
      expect(first.look).toBeNull();
      expect(rowOf(first, asked.key)?.part).toBe('needs');
      expect(rowOf(first, own.key)?.part).toBe('follow');

      const next = await forYou(f.app, maja);
      expect(next.look).toBe(first.readAt);
      expect(rowOf(next, asked.key)?.part).toBe('needs');
      expect(rowOf(next, own.key)).toBeNull();
      expect(await probe(f.app, maja)).toBe(false);

      // The same visit, read again from its own since: what it showed is still there.
      const again = await forYou(
        f.app,
        maja,
        `?since=${encodeURIComponent('2000-01-01T00:00:00.000Z')}`,
      );
      expect(rowOf(again, own.key)?.part).toBe('follow');

      // Opened during the page's visit (it began with `next`), the carried-over ask stays for the visit, quiet; read without the visit, it is gone.
      const since = `?since=${encodeURIComponent(next.look ?? '')}`;
      const visit = `${since}&visit=${encodeURIComponent(next.readAt)}`;
      expect(rowOf(await forYou(f.app, maja, visit), asked.key)?.item.opened).toBe(false);
      await opened(f.app, maja, asked.key);
      const back = rowOf(await forYou(f.app, maja, visit), asked.key);
      expect([back?.part, back?.item.opened]).toEqual(['needs', true]);
      // Out of Needs you, it is her work (2026-12-21 For you home design, "Which group an issue is in").
      expect(rowOf(await forYou(f.app, maja, since), asked.key)?.part).toBe('next');

      await lookAt(f.app, maja);
      expect(rowOf(await forYou(f.app, maja), asked.key)?.part).toBe('next');

      await comment(f.app, f.piotr, own.key, 'Handover moved to 06:00.');
      expect(await probe(f.app, maja)).toBe(true);
      expect(rowOf(await forYou(f.app, maja), own.key)?.item.opened).toBe(false);
      await opened(f.app, maja, own.key);
      expect(await probe(f.app, maja)).toBe(false);
      expect(rowOf(await forYou(f.app, maja), own.key)?.item.opened).toBe(true);
    });

    it('tells a move on an issue the person only wrote on for one look', async () => {
      const written = await create({ title: 'Yard gate rota' });
      await comment(f.app, maja, written.key, 'I can take Fridays.');
      await moveTo(f.app, f.piotr, written.key, 'In progress');
      expect(await reached(f.app, maja, written.key)).toEqual(['follow', ['created', 'moved']]);
      await lookAt(f.app, maja);
      expect(rowOf(await forYou(f.app, maja), written.key)).toBeNull();
    });

    it('follows nothing resolved before the horizon', async () => {
      const old = await create({ title: 'Winter grit order' });
      await comment(f.app, maja, old.key, 'Ordered for December.');
      await rows(
        sql`update issue set resolved_at = now() - interval '43 days' where id = ${old.id}::uuid`,
      );
      await change(f.app, f.piotr, old.key, { priority: 'high' });
      expect(await reached(f.app, maja, old.key)).toBeNull();
    });

    it('reads nothing older than the horizon', async () => {
      const late = await create({ title: 'Yard lights timer', assigneeId: maja.userId }, f.piotr);
      expect(rowOf(await forYou(f.app, maja), late.key)?.part).toBe('needs');
      settings(f.app).horizonSeconds = 0.001;
      const read = await forYou(f.app, maja);
      expect([read.needs, read.follow]).toEqual([[], []]);
      expect(await probe(f.app, maja)).toBe(false);
    });

    it('stamps the look never later than now and never back', async () => {
      const stamp = (readAt: string) => as(maja).post('/me/for-you/look', { readAt }).expect(204);
      const stored = async () =>
        await one(
          sql<{
            seen_at: Date;
            now: Date;
          }>`select seen_at, now() as now from for_you_look where user_id = ${maja.userId}::uuid`,
        );
      await stamp('2999-01-01T00:00:00.000Z');
      const ahead = await stored();
      expect(ahead.seen_at.getTime()).toBeLessThanOrEqual(ahead.now.getTime());
      await stamp('2001-01-01T00:00:00.000Z');
      expect((await stored()).seen_at).toEqual(ahead.seen_at);
      await as(maja).post('/me/for-you/look', { readAt: 'yesterday' }).expect(422);
    });

    it('stamps an open with the database clock, never back', async () => {
      const issue = await create({ title: 'Gate camera angle' });
      await opened(f.app, maja, issue.key);
      await rows(
        sql`update issue_seen set seen_at = '2999-01-01' where user_id = ${maja.userId}::uuid and issue_id = ${issue.id}::uuid`,
      );
      await opened(f.app, maja, issue.key);
      expect(
        (
          await one(
            sql<{
              seen_at: Date;
            }>`select seen_at from issue_seen where user_id = ${maja.userId}::uuid and issue_id = ${issue.id}::uuid`,
          )
        ).seen_at.toISOString(),
      ).toBe('2999-01-01T00:00:00.000Z');
    });
  });

  it('orders a part newest first and keeps a hundred rows, saying older moves exist', async () => {
    const ewa = await signInAs(f.app, 'ewa@example.com', 'Ewa N.');
    const made: string[] = [];
    for (let n = 1; n <= 101; n++)
      made.push((await create({ title: `Pallet slot ${n}`, assigneeId: ewa.userId }, f.piotr)).key);
    const read = await forYou(f.app, ewa);
    expect(read.needs.map((item) => item.issue.key)).toEqual(made.slice(1).reverse());
    // Each issue once (2026-12-21 For you home design): the hundred in Needs you are in no group of her work; the one Needs you cut stands in Next.
    expect(read.older).toEqual({ needs: true, follow: false, work: false });
    expect(read.work?.next.map((item) => item.issue.key)).toEqual([made[0]]);
    // A project's own rows are not capped.
    const flt = await forYou(f.app, ewa, '?project=FLT');
    expect(flt.needs).toHaveLength(101);
    expect(flt.follow).toEqual([]);
  });

  // Mentions (plan task 4c.1 and 4c.2; design "Which mentions wait", rule (c) of waits.ts). The cases titled `rule (c)` are the rule's: changing WAITING_SOURCES changes them.
  describe('mentions', () => {
    let olek: Person;
    const named = (who: Person) => mentionForm(who.userId, 'Olek B.');
    const ask = (key: string, words = 'can you check the tablets?', who: Person = f.piotr) =>
      comment(f.app, who, key, `${named(olek)} ${words}`);
    const release = (key: string) => as(olek).post(`/issues/${key}/release`);
    const releasedAt = async (issueId: string) =>
      (
        await one(
          sql<{
            at: string | null;
          }>`select released_at::text as at from issue_seen where user_id = ${olek.userId}::uuid and issue_id = ${issueId}::uuid`,
        )
      ).at;

    beforeAll(async () => {
      olek = await signInAs(f.app, 'olek@example.com', 'Olek B.');
    });

    it('rule (c): a comment mention waits through an open and carries to the next look, asks first', async () => {
      const asked = await create({ title: 'Tablet lock on the depot screens' });
      const id = await ask(asked.key);
      const newer = await create({ title: 'Kerb survey photos', assigneeId: olek.userId }, f.piotr);
      const read = await forYou(f.app, olek);
      const row = rowOf(read, asked.key);
      expect([row?.part, row?.item.acts.map((a) => a.kind)]).toEqual(['needs', ['mentioned']]);
      expect(row?.item.waits).toEqual({
        since: row?.item.at,
        by: expect.objectContaining({ name: 'Piotr' }),
        commentId: id,
      });
      // A leading mention of the person is dropped from the quote.
      expect(row?.item.quote?.text).toBe('can you check the tablets?');
      // Asks first: the waiting row stands before the newer assignment.
      const keys = read.needs.map((item) => item.issue.key);
      expect(keys.indexOf(asked.key)).toBeLessThan(keys.indexOf(newer.key));

      await opened(f.app, olek, asked.key);
      await lookAt(f.app, olek);
      const next = rowOf(await forYou(f.app, olek), asked.key);
      expect([next?.part, next?.item.opened, next?.item.waits?.commentId]).toEqual([
        'needs',
        true,
        id,
      ]);
      // Opened, nothing is new: no mark.
      expect(await probe(f.app, olek)).toBe(false);
    });

    it('rule (c): answered by a comment, a status change and a field change, not by a rank', async () => {
      const byComment = await create({ title: 'Scanner battery report' });
      const byMove = await create({ title: 'Scanner charging rack' });
      const byField = await create({ title: 'Scanner straps' });
      const byRank = await create({ title: 'Scanner holsters' });
      for (const issue of [byComment, byMove, byField, byRank]) await ask(issue.key);
      await comment(f.app, olek, byComment.key, 'Checked: all fine.');
      await moveTo(f.app, olek, byMove.key, 'In progress');
      await change(f.app, olek, byField.key, { priority: 'high' });
      // Before byComment, so a rank row is really written; and an imported act of Olek's after the mention.
      await place(f, { keys: [byRank.key], before: byComment.key }, olek);
      expect(
        await rows(
          sql`select 1 from issue_event where issue_id = ${byRank.id}::uuid and actor_id = ${olek.userId}::uuid and field_key = 'rank'`,
        ),
      ).toHaveLength(1);
      const byImport = await create({ title: 'Scanner lanyards' });
      await ask(byImport.key);
      await rows(sql`insert into issue_event (issue_id, project_id, occurred_at, actor_id, actor_kind, via, request_id, kind, field_key, old_display, new_display, source, external_id)
        values (${byImport.id}::uuid, ${f.fleet.id}::uuid, now(), ${olek.userId}::uuid, 'user', 'import', gen_random_uuid(), 'transitioned', 'status', 'To do', 'In progress', 'test', ${`fy-import-${byImport.key}`})`);
      const read = await forYou(f.app, olek);
      expect(rowOf(read, byImport.key)?.item.waits).not.toBeNull();
      expect(
        [byComment, byMove, byField, byRank].map((issue) => rowOf(read, issue.key)?.item.waits),
      ).toEqual([null, null, null, expect.objectContaining({ by: expect.anything() })]);
      await lookAt(f.app, olek);
      const next = await forYou(f.app, olek);
      expect([byComment, byMove, byField].map((issue) => rowOf(next, issue.key))).toEqual([
        null,
        null,
        null,
      ]);
      expect(rowOf(next, byRank.key)?.item.waits).not.toBeNull();
    });

    it("rule (c): answered by the person's own token over MCP, told as theirs", async () => {
      const work = await create({ title: 'Depot wifi survey', assigneeId: olek.userId }, f.piotr);
      await ask(work.key);
      const token = await tokenFor(f.app, olek, { scope: 'issues:write' });
      const mcp = await mcpClient(f.app, token.secret, 'modern');
      try {
        expect(
          (await callTool(mcp, 'add_comment', { key: work.key, body: 'On it.' })).isError,
        ).toBe(false);
      } finally {
        await mcp.close();
      }
      const row = rowOf(await forYou(f.app, olek), work.key);
      expect(row?.item.waits).toBeNull();
      expect(row?.item.acts.map((a) => [a.kind, a.viaMcp])).toEqual([
        ['created_assigned_you', false],
        ['mentioned', false],
        ['commented', true],
      ]);
    });

    it('quotes another person’s mention with their current name, and the stored words of someone who reads nothing here', async () => {
      const asked = await create({ title: 'Ramp sensor names' });
      const nobody = '019aa0c0-0000-7000-8000-00000000beef';
      await comment(
        f.app,
        f.piotr,
        asked.key,
        `${named(olek)} ask ${mentionForm(f.anna.userId, 'Anna')} and ${mentionForm(nobody, 'Ewa N.')}`,
      );
      const row = rowOf(await forYou(f.app, olek), asked.key);
      expect(row?.item.quote?.text).toBe('ask @Anna K. and @Ewa N.');
    });

    it('quotes a real person who cannot read the project with the stored words, never the name they go by now', async () => {
      await startDelivery(f, 'DSP', 'Dispatch', 'private');
      for (const who of [f.piotr, olek])
        await as(f.anna).put(`/projects/DSP/members/${who.userId}`, { role: 'Member' }).expect(200);
      const outside = await signInAs(f.app, 'ewa.outside@example.com', 'Ewa N.');
      await one(
        sql`update "user" set name = 'Ewa Renamed' where id = ${outside.userId}::uuid returning id`,
      );
      const asked = await deliveryIssue(f, 'DSP', 'Depot names ask');
      await comment(
        f.app,
        f.piotr,
        asked.key,
        `${named(olek)} ask ${mentionForm(outside.userId, 'Ewa N.')}`,
      );
      const row = rowOf(await forYou(f.app, olek), asked.key);
      expect(row?.item.quote?.text).toBe('ask @Ewa N.');
    });

    it('rule (c): a mention with a move waits and names the status; one with an assignment clears when opened', async () => {
      const moved = await create({ title: 'Gate camera night mode' });
      await moveTo(f.app, f.piotr, moved.key, 'In progress');
      await ask(moved.key, 'please review.');
      const given = await create({ title: 'Gate camera mount' });
      await assign(f.piotr, given.key, olek);
      await ask(given.key, 'yours now.');
      const read = await forYou(f.app, olek);
      const withMove = rowOf(read, moved.key)?.item;
      expect(withMove?.acts.map((a) => [a.kind, a.status])).toEqual([['mentioned', 'In progress']]);
      expect(withMove?.waits).not.toBeNull();
      const withGift = rowOf(read, given.key)?.item;
      expect(withGift?.acts.map((a) => a.kind)).toEqual(['assigned_you', 'mentioned']);
      expect(withGift?.waits).toBeNull();
      for (const issue of [moved, given]) await opened(f.app, olek, issue.key);
      await lookAt(f.app, olek);
      const next = await forYou(f.app, olek);
      expect(rowOf(next, moved.key)?.item.waits).not.toBeNull();
      // Out of Needs you, it is his work, telling nothing.
      expect(rowOf(next, given.key)).toMatchObject({ part: 'next', item: { acts: [] } });
    });

    it('rule (c): a description mention reaches and clears when opened, from a creation and a change', async () => {
      const born = await create(
        { title: 'Pallet labels', description: `For ${named(olek)} to read.` },
        f.piotr,
      );
      const later = await create({ title: 'Pallet weights' });
      await change(f.app, f.piotr, later.key, { description: `Ask ${named(olek)} first.` });
      const read = await forYou(f.app, olek);
      for (const issue of [born, later]) {
        const row = rowOf(read, issue.key);
        expect([row?.part, row?.item.acts.map((a) => a.kind), row?.item.waits]).toEqual([
          'needs',
          ['mentioned_in_description'],
          null,
        ]);
        await opened(f.app, olek, issue.key);
      }
      await lookAt(f.app, olek);
      const next = await forYou(f.app, olek);
      expect([rowOf(next, born.key), rowOf(next, later.key)]).toEqual([null, null]);
    });

    it('tells the description mention of a creation assigned to the person on its own once the issue was given to someone else (call 5)', async () => {
      const born = await create(
        {
          title: 'Pallet wrap rolls',
          description: `For ${named(olek)} to read.`,
          assigneeId: olek.userId,
        },
        f.piotr,
      );
      expect(await reached(f.app, olek, born.key)).toEqual(['needs', ['created_assigned_you']]);
      await assign(f.piotr, born.key, tom);
      expect(await reached(f.app, olek, born.key)).toEqual(['needs', ['mentioned_in_description']]);
    });

    it('reaches with an edit that adds the mention; never once the comment is deleted or edited away, nor a description edited away', async () => {
      const added = await create({ title: 'Yard light timers' });
      const later = await comment(f.app, f.piotr, added.key, 'Timers are set.');
      await as(f.piotr)
        .patch(`/comments/${later}`, { version: 1, body: `Timers are set. ${named(olek)}?` })
        .expect(200);
      const row = rowOf(await forYou(f.app, olek), added.key);
      expect([row?.part, row?.item.waits?.commentId]).toEqual(['needs', later]);

      const deleted = await create({ title: 'Yard light sensors' });
      const gone = await ask(deleted.key);
      await as(f.piotr).delete(`/comments/${gone}`).expect(204);
      const edited = await create({ title: 'Yard light poles' });
      const away = await ask(edited.key);
      await as(f.piotr).patch(`/comments/${away}`, { version: 1, body: 'Never mind.' }).expect(200);
      const wiped = await create({
        title: 'Yard light cables',
        description: `For ${named(olek)} to read.`,
      });
      await change(f.app, f.piotr, wiped.key, { description: 'For the yard crew.' });
      const read = await forYou(f.app, olek);
      expect(rowOf(read, wiped.key)?.item.acts.map((a) => a.kind) ?? []).not.toContain(
        'mentioned_in_description',
      );
      for (const issue of [deleted, edited]) {
        const told = rowOf(read, issue.key);
        expect(told?.part).not.toBe('needs');
        expect(told?.item.acts.map((a) => a.kind) ?? []).not.toContain('mentioned');
      }
    });

    it('of two releases at once, one writes and the other answers 409', async () => {
      // Five times: the race is not forced.
      for (let n = 1; n <= 5; n++) {
        const asked = await create({ title: `Forklift mirror ${n}` });
        await ask(asked.key);
        const answers = await Promise.all([
          release(asked.key).then((r) => r),
          release(asked.key).then((r) => r),
        ]);
        expect(answers.map((r) => r.status).toSorted((a, b) => a - b)).toEqual([200, 409]);
        expect(answers.find((r) => r.status === 200)?.body).toEqual({ previous: null });
        expect(answers.find((r) => r.status === 409)?.body.code).toBe('nothing_waits');
      }
    });

    it('releases only where a mention waits, and its Undo writes the previous value back exactly', async () => {
      const asked = await create({ title: 'Forklift horn volume' });
      await ask(asked.key);
      expect((await release(asked.key).expect(200)).body).toEqual({ previous: null });
      // Never opened, it is not opened by the release: the release alone answers.
      const read = await forYou(f.app, olek);
      expect([rowOf(read, asked.key)?.item.waits, rowOf(read, asked.key)?.item.opened]).toEqual([
        null,
        false,
      ]);
      const first = await releasedAt(asked.id);
      expect(first).not.toBeNull();
      // Nothing waits any more: refused, nothing written.
      expect((await release(asked.key).expect(409)).body.code).toBe('nothing_waits');
      const plain = await create({ title: 'Forklift seat' });
      await release(plain.key).expect(409);

      await ask(asked.key, 'and the reverse beep?');
      const { previous } = (await release(asked.key).expect(200)).body as { previous: string };
      expect(previous).not.toBeNull();
      await as(olek).post(`/issues/${asked.key}/release/undo`, { previous }).expect(204);
      expect(await releasedAt(asked.id)).toBe(first);
      expect(rowOf(await forYou(f.app, olek), asked.key)?.item.waits).not.toBeNull();
      await as(olek).post(`/issues/${asked.key}/release/undo`, { previous: null }).expect(204);
      expect(await releasedAt(asked.id)).toBeNull();

      // A release keeps the row for the page's visit, gone on the next look: looked at before, so only the release during the visit holds it.
      await lookAt(f.app, olek);
      const before = await forYou(f.app, olek);
      expect(rowOf(before, asked.key)?.item.waits).not.toBeNull();
      await release(asked.key).expect(200);
      const visit = `?since=${encodeURIComponent(before.look ?? '2000-01-01T00:00:00.000Z')}&visit=${encodeURIComponent(before.readAt)}`;
      expect(rowOf(await forYou(f.app, olek, visit), asked.key)?.item.waits).toBeNull();
      expect(rowOf(await forYou(f.app, olek, visit), asked.key)).not.toBeNull();
      await lookAt(f.app, olek);
      expect(rowOf(await forYou(f.app, olek), asked.key)).toBeNull();
    });
  });
});
