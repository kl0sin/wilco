import type { Client } from '@modelcontextprotocol/client';
import { boardSchema, issueLinkSchema, issueLinksSchema, issueSchema } from '@wilco/contracts';
import { sql } from 'kysely';
import { LinkService } from '../src/issues/link.service.js';
import { rows } from './support/db.js';
import { type Fleet, startFleet } from './support/fleet.js';
import { client, type Person } from './support/http.js';
import { deliveryIssue, putIdea, startBoard, startDelivery } from './support/ideas.js';
import { seedIssue } from './support/links.js';
import { callTool, mcpClient, tokenFor } from './support/mcp.js';

// A deleted end through the real commands (links design, "Permissions and visibility", deleted issues; plan decision 2): DELETE /issues/:key hides the link from every read of the other issue, leaves the link row as it is, and POST /issues/:key/restore brings it all back unchanged. Anna K. (the Owner) deletes and restores; Piotr, an organisation Member, reads Dispatch (DSP) and Depot floor (DPF).
describe('links to a deleted issue', () => {
  let f: Fleet;
  let piotr: Client; // Piotr's issues:write token
  const as = (who: Person) => client(f.app, who);
  const issue = (key: string, title: string) => seedIssue(key, title, f.anna.userId);
  const brief = async (key: string) => {
    const { contents } = await piotr.readResource({ uri: `wilco://issues/${key}/brief` });
    return contents[0] && 'text' in contents[0] ? contents[0].text : '';
  };
  // Everything Piotr can read about `key` that a link could show: REST, the board card's blockers, and MCP.
  const reads = async (key: string) => {
    const card = boardSchema
      .parse((await as(f.piotr).get('/projects/DSP/board?scope=open').expect(200)).body)
      .cards.find((c) => c.key === key);
    return {
      links: (await as(f.piotr).get(`/issues/${key}/links`).expect(200)).text,
      history: (await as(f.piotr).get(`/issues/${key}/history`).expect(200)).text,
      activity: (await as(f.piotr).get(`/issues/${key}/activity`).expect(200)).text,
      blockedBy: JSON.stringify(card?.blockedBy),
      getIssue: (await callTool(piotr, 'get_issue', { key })).text.replace(/^Updated: .*$/m, ''),
      historyTool: (await callTool(piotr, 'get_issue_history', { key })).text,
      brief: (await brief(key)).replace(/^Updated: .*$/m, ''),
    };
  };
  const linkRow = (id: string) =>
    rows(
      sql<{
        removed_at: string | null;
        events: string;
      }>`select l.removed_at, (select count(*) from issue_event e where e.link_id = l.id)::text as events from issue_link l where l.id = ${id}::uuid`,
    );

  beforeAll(async () => {
    f = await startFleet();
    for (const [key, name] of [
      ['DSP', 'Dispatch'],
      ['DPF', 'Depot floor'],
    ])
      await as(f.anna).post('/projects', { key, name, template: 'simple' }).expect(201);
    piotr = await mcpClient(
      f.app,
      (await tokenFor(f.app, f.piotr, { scope: 'issues:write' })).secret,
      'modern',
    );
  });
  afterAll(async () => {
    await piotr?.close();
    await f?.app.close();
  });

  it('hides the link from every read of the other issue while its end is deleted, and a restore brings it back unchanged', async () => {
    const card = await issue('DSP', 'Crew app loses the route');
    const blocker = await issue('DPF', 'Scanner drops reads at the loading bay');
    const noLink = await reads(card.key);
    const { id } = issueLinkSchema.parse(
      (
        await as(f.anna)
          .post(`/issues/${card.key}/links`, { as: 'blocked_by', other: blocker.key })
          .expect(201)
      ).body,
    );
    const linked = await reads(card.key);
    expect(JSON.parse(linked.blockedBy)).toEqual([expect.objectContaining({ key: blocker.key })]);
    expect(linked.getIssue).toContain(`Blocked by: ${blocker.key}`);
    await as(f.anna).delete(`/issues/${blocker.key}`).expect(204);
    // The row is untouched, and deleting wrote no link event.
    expect(await linkRow(id)).toEqual([{ removed_at: null, events: '2' }]);
    const deleted = await reads(card.key);
    expect(deleted).toEqual(noLink);
    for (const text of Object.values(deleted)) {
      expect(text).not.toContain(blocker.key);
      expect(text).not.toContain('Scanner drops reads');
    }
    await as(f.anna).post(`/issues/${blocker.key}/restore`).expect(200);
    expect(await reads(card.key)).toEqual(linked);
    expect(await linkRow(id)).toEqual([{ removed_at: null, events: '2' }]);
  });

  it('answers a link to or from a deleted issue, and an unlink naming it, as a made-up key, by REST and MCP', async () => {
    const live = await issue('DSP', 'Driver list sorts by first name');
    const gone = await issue('DPF', 'Forklift charger trips');
    await as(f.anna).delete(`/issues/${gone.key}`).expect(204);
    const answers = [];
    for (const other of [gone.key, 'DPF-9999']) {
      answers.push([
        (await as(f.piotr).post(`/issues/${live.key}/links`, { as: 'relates', other })).text,
        (await as(f.piotr).post(`/issues/${other}/links`, { as: 'relates', other: live.key })).text,
        (await as(f.piotr).get(`/issues/${other}/links`)).text,
        (await callTool(piotr, 'link_issues', { key: live.key, as: 'relates', other })).text,
        (await callTool(piotr, 'unlink_issues', { key: live.key, other })).text,
      ]);
    }
    expect(answers[0]).toEqual(answers[1]);
    expect(answers[0]?.[0]).toBe(
      JSON.stringify({ statusCode: 404, code: 'issue_not_found', message: 'Issue not found' }),
    );
  });

  it('answers a remove of a link whose other end is deleted as a made-up id, keeps it live, and removes it after the restore', async () => {
    const card = await issue('DSP', 'Shift notes lose their line breaks');
    const other = await issue('DPF', 'Depot Wi-Fi map');
    const { id } = issueLinkSchema.parse(
      (
        await as(f.anna)
          .post(`/issues/${card.key}/links`, { as: 'relates', other: other.key })
          .expect(201)
      ).body,
    );
    await as(f.anna).delete(`/issues/${other.key}`).expect(204);
    const hidden = await as(f.anna).delete(`/issues/${card.key}/links/${id}`);
    const madeUp = await as(f.anna).delete(
      `/issues/${card.key}/links/019aa0c0-0000-7000-8000-00000000dead`,
    );
    expect([hidden.status, hidden.text]).toEqual([madeUp.status, madeUp.text]);
    expect(madeUp.body).toEqual({
      statusCode: 404,
      code: 'link_not_found',
      message: 'Link not found',
    });
    expect(await linkRow(id)).toEqual([{ removed_at: null, events: '2' }]);
    await as(f.anna).post(`/issues/${other.key}/restore`).expect(200);
    await as(f.anna).delete(`/issues/${card.key}/links/${id}`).expect(204);
    expect(await linkRow(id)).toEqual([{ removed_at: expect.any(Date), events: '4' }]);
  });

  it('lets a loop close through a deleted issue, and stands that loop once the issue is restored', async () => {
    const a = await issue('DSP', 'Route sheet prints twice');
    const b = await issue('DSP', 'Printer driver update');
    const c = await issue('DSP', 'Print server restart window');
    await as(f.anna).post(`/issues/${a.key}/links`, { as: 'blocks', other: b.key }).expect(201);
    await as(f.anna).post(`/issues/${b.key}/links`, { as: 'blocks', other: c.key }).expect(201);
    await as(f.anna).delete(`/issues/${b.key}`).expect(204);
    await as(f.anna).post(`/issues/${c.key}/links`, { as: 'blocks', other: a.key }).expect(201);
    await as(f.anna).post(`/issues/${b.key}/restore`).expect(200);
    for (const key of [a.key, b.key, c.key])
      expect(
        issueLinksSchema.parse((await as(f.piotr).get(`/issues/${key}/links`).expect(200)).body)
          .items,
      ).toHaveLength(2);
    const cards = boardSchema.parse(
      (await as(f.piotr).get('/projects/DSP/board?scope=open').expect(200)).body,
    ).cards;
    expect(
      [a.key, b.key, c.key].map((key) => cards.find((card) => card.key === key)?.blockedBy.length),
    ).toEqual([1, 1, 1]);
  });

  // The delivers link across a deleted and restored idea (Ideas design, "The delivers link", rules 2 and 4), through DELETE /issues/:key and /restore.
  describe('a deleted idea', () => {
    const deliversOf = async (key: string) =>
      issueSchema.parse((await as(f.anna).get(`/issues/${key}`).expect(200)).body).delivers;

    beforeAll(async () => {
      await startBoard(f);
      await startDelivery(f, 'SHP', 'Shipping');
    });

    it('frees its work for another idea, is restored without a refusal, and then the newest link counts until it is removed', async () => {
      const first = await putIdea(f, 'Customers see a live arrival window');
      const second = await putIdea(f, 'Drivers get the next stop by voice');
      const epic = await deliveryIssue(f, 'SHP', 'Arrival window service', { epic: true });
      const child = await deliveryIssue(f, 'SHP', 'Window shown in the text message', {
        parent: epic.id,
      });
      const old = issueLinkSchema.parse(
        (
          await as(f.anna)
            .post(`/issues/${epic.key}/links`, { as: 'delivers', other: first.key })
            .expect(201)
        ).body,
      );
      await as(f.anna).delete(`/issues/${first.key}`).expect(204);
      expect(await deliversOf(epic.key)).toBeNull();
      // Neither rule names the deleted idea: the epic and its child may go elsewhere.
      await as(f.anna)
        .post(`/issues/${child.key}/links`, { as: 'delivers', other: second.key })
        .expect(201);
      const [childLink] = issueLinksSchema.parse(
        (await as(f.anna).get(`/issues/${child.key}/links`).expect(200)).body,
      ).items;
      await as(f.anna).delete(`/issues/${child.key}/links/${childLink?.id}`).expect(204);
      const newer = issueLinkSchema.parse(
        (
          await as(f.anna)
            .post(`/issues/${epic.key}/links`, { as: 'delivers', other: second.key })
            .expect(201)
        ).body,
      );
      expect(await deliversOf(epic.key)).toEqual({ key: second.key, title: second.title });
      // The link to the deleted idea cannot be removed meanwhile.
      await as(f.anna).delete(`/issues/${epic.key}/links/${old.id}`).expect(404);
      await as(f.anna).post(`/issues/${first.key}/restore`).expect(200);
      expect(await linkRow(old.id)).toEqual([{ removed_at: null, events: '2' }]);
      // Two live links to live ideas: the newest counts, in delivers and in rule 2.
      expect(await deliversOf(epic.key)).toEqual({ key: second.key, title: second.title });
      await as(f.anna)
        .post(`/issues/${epic.key}/links`, { as: 'delivers', other: first.key })
        .expect(409)
        .expect({
          statusCode: 409,
          code: 'delivers_another',
          message: 'This work already delivers another idea.',
          idea: { key: second.key, title: second.title },
        });
      await as(f.anna)
        .post(`/issues/${child.key}/links`, { as: 'delivers', other: first.key })
        .expect(422);
      await as(f.anna).delete(`/issues/${epic.key}/links/${newer.id}`).expect(204);
      expect(await deliversOf(epic.key)).toEqual({ key: first.key, title: first.title });
      await as(f.anna)
        .post(`/issues/${epic.key}/links`, { as: 'delivers', other: first.key })
        .expect(200);
    });
  });

  // A delete takes the project and the issue FOR NO KEY UPDATE and a link only FOR KEY SHARE, so neither waits for the other (a link never makes an issue save wait). A delete that commits while a link or an unlink is under way is answered as if it had come first: the other end's 404, nothing written.
  describe('a delete that commits while a link command runs', () => {
    afterEach(() => vi.restoreAllMocks());
    // The once implementation is used up when it runs, so the spy's call inside it reaches the real drawLink.
    const deleteFirst = (key: string) => {
      const spy = vi.spyOn(LinkService.prototype, 'drawLink');
      spy.mockImplementationOnce(async function (
        this: LinkService,
        ...args: Parameters<LinkService['drawLink']>
      ) {
        await as(f.anna).delete(`/issues/${key}`).expect(204);
        return spy.apply(this, args);
      });
    };
    const written = (a: string, b: string) =>
      rows(sql`
        select 1 from issue_link where from_issue_id in (${a}::uuid, ${b}::uuid) and to_issue_id in (${a}::uuid, ${b}::uuid) and removed_at is null
        union all select 1 from issue_event where issue_id in (${a}::uuid, ${b}::uuid) and link_id is not null`);

    it.each(['relates', 'blocked_by'] as const)(
      'answers a %s link whose other end was deleted meanwhile with the made-up key’s 404, and writes nothing',
      async (wording) => {
        const card = await issue('DSP', `Night route printout (${wording})`);
        const other = await issue('DPF', `Dock door sensor (${wording})`);
        deleteFirst(other.key);
        const answer = await as(f.piotr).post(`/issues/${card.key}/links`, {
          as: wording,
          other: other.key,
        });
        expect([answer.status, answer.body]).toEqual([
          404,
          { statusCode: 404, code: 'issue_not_found', message: 'Issue not found' },
        ]);
        expect(await written(card.id, other.id)).toEqual([]);
      },
    );

    it('answers a repeat whose other end was deleted meanwhile with the 404, and leaves the link as it was', async () => {
      const card = await issue('DSP', 'Van keys sign-out sheet');
      const other = await issue('DPF', 'Key cabinet lock');
      await as(f.anna)
        .post(`/issues/${card.key}/links`, { as: 'relates', other: other.key })
        .expect(201);
      deleteFirst(other.key);
      const answer = await as(f.piotr).post(`/issues/${card.key}/links`, {
        as: 'relates',
        other: other.key,
      });
      expect([answer.status, answer.body.code]).toEqual([404, 'issue_not_found']);
      expect(await written(card.id, other.id)).toHaveLength(3);
    });

    it('answers an unlink whose other end was deleted meanwhile with link_not_found, and leaves the link live', async () => {
      const card = await issue('DSP', 'Fuel card reader');
      const other = await issue('DPF', 'Pump four display');
      await as(f.anna)
        .post(`/issues/${card.key}/links`, { as: 'relates', other: other.key })
        .expect(201);
      deleteFirst(other.key);
      const answer = await callTool(piotr, 'unlink_issues', { key: card.key, other: other.key });
      expect([answer.isError, answer.structured]).toEqual([
        true,
        { error: { code: 'link_not_found', message: 'Link not found' } },
      ]);
      expect(await written(card.id, other.id)).toHaveLength(3);
    });
  });
});
