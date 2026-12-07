import { type IssueLink, issueLinkSchema, issueLinksSchema, issueSchema } from '@wilco/contracts';
import { sql } from 'kysely';
import { LinkService } from '../src/issues/link.service.js';
import { signInAs } from './support/auth.js';
import { one, rows } from './support/db.js';
import { type Fleet, startFleet, uuidv7 } from './support/fleet.js';
import { client, type Person } from './support/http.js';
import { seedIssue, seedLink, sessionAccess } from './support/links.js';

// Linking and removing through the routes, with sessions (links plan, task 1.7, "The rest"; design "API", "The order of checks"). Anna is the organisation Owner; Jan S. an organisation Member, who may change every issue of the organisation's projects.
describe('links between issues', () => {
  let f: Fleet;
  let jan: Person;
  const as = (who: Person) => client(f.app, who);
  const issue = (key: string, title: string) => seedIssue(key, title, f.anna.userId);
  const link = (who: Person, key: string, body: object) =>
    as(who).post(`/issues/${key}/links`, body);
  const links = async (key: string, who: Person = jan): Promise<IssueLink[]> =>
    issueLinksSchema.parse((await as(who).get(`/issues/${key}/links`).expect(200)).body).items;
  const stored = (id: string) =>
    one(
      sql<{
        kind: string;
        from_issue_id: string;
        to_issue_id: string;
        created_by: string;
        removed_at: Date | null;
        removed_by: string | null;
      }>`select kind, from_issue_id, to_issue_id, created_by, removed_at, removed_by from issue_link where id = ${id}::uuid`,
    );
  const live = async (a: string, b: string) =>
    rows(sql<{ id: string }>`select id from issue_link where removed_at is null
      and least(from_issue_id, to_issue_id) = least(${a}::uuid, ${b}::uuid)
      and greatest(from_issue_id, to_issue_id) = greatest(${a}::uuid, ${b}::uuid)`);
  const eventsOf = (linkId: string) =>
    rows(sql<{
      issue_id: string;
      project_id: string;
      kind: string;
      request_id: string;
      actor_id: string;
      via: string;
      client_name: string | null;
      field_key: string | null;
      old_value: unknown;
      new_value: unknown;
      old_display: string | null;
      new_display: string | null;
      meta: unknown;
    }>`select issue_id, project_id, kind, request_id, actor_id, via, client_name, field_key, old_value, new_value, old_display, new_display, meta
      from issue_event where link_id = ${linkId}::uuid order by id`);
  const projectOf = async (issueId: string) =>
    (
      await one(
        sql<{ project_id: string }>`select project_id from issue where id = ${issueId}::uuid`,
      )
    ).project_id;
  const configVersion = async (key: string) =>
    (await as(f.anna).get(`/projects/${key}/settings`).expect(200)).body.project
      .configVersion as number;

  beforeAll(async () => {
    f = await startFleet();
    jan = await signInAs(f.app, 'jan@example.com', 'Jan S.');
    for (const [key, name] of [
      ['DSP', 'Dispatch'],
      ['DPF', 'Depot floor'],
      ['ARC', 'Dispatch archive'],
    ])
      await as(f.anna).post('/projects', { key, name, template: 'simple' }).expect(201);
  });
  afterAll(() => f?.app.close());

  describe('each wording', () => {
    // The design's table under "Data": the wording said from the request's issue, the row stored one way.
    it.each([
      ['blocks', 'blocks', 'this', 'blocked_by'],
      ['blocked_by', 'blocks', 'other', 'blocks'],
      ['duplicates', 'duplicates', 'this', 'duplicated_by'],
      ['duplicated_by', 'duplicates', 'other', 'duplicates'],
      ['relates', 'relates', 'this', 'relates'],
    ] as const)(
      '%s stores kind %s from %s end, and reads %s from the other issue',
      async (wording, kind, from, back) => {
        const a = await issue('DSP', `Route sheet prints twice (${wording})`);
        const b = await issue('DPF', `Depot printer drops a page (${wording})`);
        const answer = await link(jan, a.key, { as: wording, other: b.key.toLowerCase() }).expect(
          201,
        );
        const made = issueLinkSchema.parse(answer.body);
        expect(made).toMatchObject({ as: wording, issue: { id: b.id, key: b.key } });
        expect(answer.headers['cache-control']).toBe('no-store');
        expect(await stored(made.id)).toMatchObject({
          kind,
          from_issue_id: from === 'this' ? a.id : b.id,
          to_issue_id: from === 'this' ? b.id : a.id,
          created_by: jan.userId,
          removed_at: null,
          removed_by: null,
        });
        expect(await links(a.key)).toEqual([made]);
        expect((await links(b.key)).map((l) => [l.id, l.as, l.issue.key])).toEqual([
          [made.id, back, a.key],
        ]);
      },
    );
  });

  it('writes two events, one on each issue, with one request, the caller, its channel, the link and no value', async () => {
    const a = await issue('DSP', 'Cold store door alarm');
    const b = await issue('DPF', 'Door sensor battery');
    const made = issueLinkSchema.parse(
      (await link(jan, a.key, { as: 'blocked_by', other: b.key }).expect(201)).body,
    );
    const events = await eventsOf(made.id);
    expect(events.map((e) => `${e.issue_id} ${e.project_id} ${e.kind}`).sort()).toEqual(
      [
        `${a.id} ${await projectOf(a.id)} link_added`,
        `${b.id} ${await projectOf(b.id)} link_added`,
      ].sort(),
    );
    for (const event of events)
      expect(event).toMatchObject({
        request_id: events[0]?.request_id,
        actor_id: jan.userId,
        via: 'web',
        client_name: null,
        field_key: null,
        old_value: null,
        new_value: null,
        old_display: null,
        new_display: null,
        meta: {},
      });
    // A repeat writes nothing.
    await link(jan, a.key, { as: 'blocked_by', other: b.key }).expect(200);
    await link(jan, b.key, { as: 'blocks', other: a.key }).expect(200);
    expect(await eventsOf(made.id)).toHaveLength(2);
  });

  it('keeps one live link a pair: the same link again answers it, another wording 409 with the wording from the request’s side', async () => {
    const a = await issue('DSP', 'Pallet labels print blank');
    const b = await issue('DSP', 'Label printer out of ribbon');
    const made = issueLinkSchema.parse(
      (await link(jan, a.key, { as: 'blocks', other: b.key }).expect(201)).body,
    );
    const again = await link(f.anna, a.key, { as: 'blocks', other: b.key }).expect(200);
    expect(issueLinkSchema.parse(again.body)).toEqual(made);
    // The same link said from the other end.
    expect(
      issueLinkSchema.parse(
        (await link(jan, b.key, { as: 'blocked_by', other: a.key }).expect(200)).body,
      ),
    ).toMatchObject({ id: made.id, as: 'blocked_by', issue: { key: a.key } });
    for (const [from, wording, other, existing] of [
      [a.key, 'relates', b.key, 'blocks'],
      [a.key, 'duplicates', b.key, 'blocks'],
      [a.key, 'blocked_by', b.key, 'blocks'],
      [b.key, 'relates', a.key, 'blocked_by'],
      [b.key, 'duplicated_by', a.key, 'blocked_by'],
      // The direct loop: the pair is linked already.
      [b.key, 'blocks', a.key, 'blocked_by'],
    ] as const)
      await link(jan, from, { as: wording, other }).expect(409).expect({
        statusCode: 409,
        code: 'already_linked',
        message: 'These issues are already linked.',
        as: existing,
      });
    expect(await live(a.id, b.id)).toEqual([{ id: made.id }]);
  });

  it('refuses a link of an issue to itself after the visibility checks, and a malformed other from the body schema', async () => {
    const a = await issue('DSP', 'Van check sheet');
    for (const other of [a.key, ` ${a.key.toLowerCase()} `])
      await link(jan, a.key, { as: 'relates', other })
        .expect(422)
        .expect({
          statusCode: 422,
          code: 'validation_failed',
          message: 'Some fields are not valid.',
          fields: { other: 'self' },
        });
    for (const body of [
      { as: 'relates', other: 'dsp 1' },
      { as: 'relates', other: 'DSP-0' },
      { as: 'clones', other: 'DSP-1' },
      { as: 'relates', other: 'DSP-1', extra: true },
      { as: 'relates' },
    ]) {
      const answer = await link(jan, a.key, body).expect(422);
      expect(answer.body.code).toBe('validation_failed');
    }
  });

  // A delivers link needs an idea at one end (Ideas design, "The delivers link", rule 1; its cases are in ideas-delivers.e2e-spec.ts): between two delivery issues it is refused.
  it('makes no delivers link between two issues of delivery projects, from either end: 422, nothing written', async () => {
    const a = await issue('DSP', 'Driver app works offline in tunnels');
    const b = await issue('DSP', 'Stop sheet keeps the last signal');
    for (const as of ['delivers', 'delivered_by'])
      await link(f.anna, a.key, { as, other: b.key })
        .expect(422)
        .expect({
          statusCode: 422,
          code: 'validation_failed',
          message: 'Some fields are not valid.',
          fields: { other: 'not_idea' },
        });
    expect(await live(a.id, b.id)).toEqual([]);
  });
  it('removes a link, whoever made it: two link_removed events, the row stamped, a repeat 204 with nothing written', async () => {
    const a = await issue('DSP', 'Tyre check log');
    const b = await issue('DPF', 'Tyre supplier call');
    const made = issueLinkSchema.parse(
      (await link(f.anna, a.key, { as: 'relates', other: b.key }).expect(201)).body,
    );
    const answer = await as(jan).delete(`/issues/${b.key}/links/${made.id}`).expect(204);
    expect(answer.headers['cache-control']).toBe('no-store');
    expect(await stored(made.id)).toMatchObject({
      removed_at: expect.any(Date),
      removed_by: jan.userId,
    });
    const removed = (await eventsOf(made.id)).filter((e) => e.kind === 'link_removed');
    expect(removed.map((e) => e.issue_id).sort()).toEqual([a.id, b.id].sort());
    expect(new Set(removed.map((e) => e.request_id)).size).toBe(1);
    expect(await links(a.key)).toEqual([]);
    await as(jan).delete(`/issues/${a.key}/links/${made.id}`).expect(204);
    expect(await eventsOf(made.id)).toHaveLength(4);
    // Undo is a plain link again: a new row, its own events.
    const back = issueLinkSchema.parse(
      (await link(jan, a.key, { as: 'relates', other: b.key }).expect(201)).body,
    );
    expect(back.id).not.toBe(made.id);
    // The old id now answers with the live link, so a page holding it does not drop a true row.
    await as(jan).delete(`/issues/${a.key}/links/${made.id}`).expect(409).expect({
      statusCode: 409,
      code: 'link_replaced',
      message: 'These issues were linked again meanwhile.',
      link: back,
    });
    expect(await live(a.id, b.id)).toEqual([{ id: back.id }]);
  });

  it('answers a made-up, malformed or foreign link id 404 link_not_found, and a missing issue 404 issue_not_found', async () => {
    const a = await issue('DSP', 'Shift summary email');
    const b = await issue('DSP', 'Shift summary template');
    const c = await issue('DSP', 'Shift rota export');
    const bc = await seedLink(b.id, c.id, 'relates', f.anna.userId);
    const LINK_NOT_FOUND = { statusCode: 404, code: 'link_not_found', message: 'Link not found' };
    for (const id of [await uuidv7(), 'not-a-link', bc])
      await as(jan).delete(`/issues/${a.key}/links/${id}`).expect(404, LINK_NOT_FOUND);
    expect(await live(b.id, c.id)).toEqual([{ id: bc }]);
    await as(jan)
      .delete(`/issues/DSP-9999/links/${bc}`)
      .expect(404, { statusCode: 404, code: 'issue_not_found', message: 'Issue not found' });
  });

  it('changes neither issue: version and updated_at stay, and a description save with the version read before succeeds', async () => {
    const a = issueSchema.parse(
      (
        await as(jan)
          .post('/projects/DSP/issues', { title: 'Night shift handover sheet' })
          .expect(201)
      ).body,
    );
    const b = issueSchema.parse(
      (
        await as(jan)
          .post('/projects/DPF/issues', { title: 'Bay lights on the night shift' })
          .expect(201)
      ).body,
    );
    const stamp = (id: string) =>
      one(
        sql<{
          version: number;
          updated_at: Date;
        }>`select version, updated_at from issue where id = ${id}::uuid`,
      );
    const before = [await stamp(a.id), await stamp(b.id)];
    const made = issueLinkSchema.parse(
      (await link(jan, a.key, { as: 'blocked_by', other: b.key }).expect(201)).body,
    );
    await as(jan).delete(`/issues/${a.key}/links/${made.id}`).expect(204);
    await link(jan, b.key, { as: 'duplicates', other: a.key }).expect(201);
    expect([await stamp(a.id), await stamp(b.id)]).toEqual(before);
    await as(jan)
      .patch(`/issues/${a.key}`, { description: 'Handover at 22:00.', version: a.version })
      .expect(200);
    await as(jan)
      .patch(`/issues/${b.key}`, { description: 'Bay 4 first.', version: b.version })
      .expect(200);
  });

  it('lists the links of an archived project, refuses new ones and removes, and answers a retried link its 200', async () => {
    const a = await issue('DSP', 'Gate barrier sensor');
    const b = await issue('ARC', 'Old gate log');
    const c = await issue('ARC', 'Old gate keys');
    const made = issueLinkSchema.parse(
      (await link(jan, a.key, { as: 'blocked_by', other: b.key }).expect(201)).body,
    );
    await as(f.anna)
      .post('/projects/ARC/archive', { version: await configVersion('ARC') })
      .expect(200);
    try {
      expect((await links(a.key)).map((l) => l.id)).toEqual([made.id]);
      expect((await links(b.key)).map((l) => l.id)).toEqual([made.id]);
      // The retry of a link that committed just before the archive gets its answer (plan decision 9).
      expect(
        issueLinkSchema.parse(
          (await link(jan, a.key, { as: 'blocked_by', other: b.key }).expect(200)).body,
        ),
      ).toEqual(made);
      // Another wording on that pair is told it is linked, before the archive.
      await link(jan, a.key, { as: 'relates', other: b.key })
        .expect(409)
        .expect((r) => {
          expect(r.body.code).toBe('already_linked');
        });
      const ARCHIVED = {
        statusCode: 409,
        code: 'project_archived',
        message: 'This project is archived.',
      };
      await link(jan, a.key, { as: 'relates', other: c.key }).expect(409, ARCHIVED);
      await link(jan, c.key, { as: 'relates', other: a.key }).expect(409, ARCHIVED);
      await as(jan).delete(`/issues/${a.key}/links/${made.id}`).expect(409, ARCHIVED);
      expect(await eventsOf(made.id)).toHaveLength(2);
    } finally {
      await as(f.anna)
        .post('/projects/ARC/unarchive', { version: await configVersion('ARC') })
        .expect(200);
    }
  });

  describe('removeBetween, by pair', () => {
    it('removes the live link of two visible issues, and answers removed: false when they are not linked', async () => {
      const a = await issue('DSP', 'Depot keys handover');
      const b = await issue('DPF', 'Depot key cabinet');
      const service = f.app.get(LinkService);
      expect(await service.removeBetween(await sessionAccess(jan.userId), a.key, b.key)).toEqual({
        removed: false,
      });
      const made = issueLinkSchema.parse(
        (await link(jan, a.key, { as: 'duplicates', other: b.key }).expect(201)).body,
      );
      const fromB = (await links(b.key))[0];
      expect(fromB).toMatchObject({ id: made.id, as: 'duplicated_by' });
      const access = await sessionAccess(jan.userId);
      expect(await service.removeBetween(access, b.key, a.key)).toEqual({
        removed: true,
        was: fromB,
      });
      expect(await stored(made.id)).toMatchObject({ removed_by: jan.userId });
      const events = await rows(
        sql<{
          kind: string;
        }>`select kind from issue_event where request_id = ${access.caller.requestId}::uuid`,
      );
      expect(events.map((e) => e.kind)).toEqual(['link_removed', 'link_removed']);
      // A retry after a lost answer is a no-op.
      expect(await service.removeBetween(await sessionAccess(jan.userId), b.key, a.key)).toEqual({
        removed: false,
      });
      expect(await eventsOf(made.id)).toHaveLength(4);
    });
  });
});
