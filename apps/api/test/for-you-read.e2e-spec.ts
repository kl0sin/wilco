import { type CustomField, customFieldSchema, type Issue, issueLinkSchema } from '@wilco/contracts';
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

// For you's read (design "What reaches a person, and what never does", "The read, exactly"; plan task 1.3 and 1.4): every row of the reach table but mentions, every "never", the token exception, the windows, the order and the cap, the probe beside each read. Live rows throughout: the database stamps their time, the horizon is set in seconds, the look and the opens are stamped through their routes.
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
    // In Needs you only the acts that need the person are told: the take-off is in the issue's Activity.
    expect(await reached(f.app, tom, born.key)).toEqual(['needs', ['created_assigned_you']]);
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
    // Nor his own web change on his own assigned work: only his token's acts there reach him.
    const assigned = await create({ title: 'Dock 6 shutter timer', assigneeId: tom.userId }, tom);
    await change(f.app, tom, assigned.key, { priority: 'high' });
    expect(await reached(f.app, tom, assigned.key)).toBeNull();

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
      expect(rowOf(await forYou(f.app, maja, since), asked.key)).toBeNull();

      await lookAt(f.app, maja);
      expect(rowOf(await forYou(f.app, maja), asked.key)).toBeNull();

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
    expect(read.older).toEqual({ needs: true, follow: false });
    // A project's own rows are not capped.
    const flt = await forYou(f.app, ewa, '?project=FLT');
    expect(flt.needs).toHaveLength(101);
    expect(flt.follow).toEqual([]);
  });
});
