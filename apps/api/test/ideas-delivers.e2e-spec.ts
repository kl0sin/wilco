import type { Client } from '@modelcontextprotocol/client';
import {
  getIssueOutput,
  type Issue,
  issueLinkSchema,
  issueLinksSchema,
  issueSchema,
} from '@wilco/contracts';
import { sql } from 'kysely';
import { signInAs } from './support/auth.js';
import { auditRows, rows } from './support/db.js';
import { type Fleet, startFleet } from './support/fleet.js';
import { client, type Person } from './support/http.js';
import { deliveryIssue, putIdea, startBoard, startDelivery } from './support/ideas.js';
import { callTool, mcpClient, tokenFor } from './support/mcp.js';

// The delivers link (Ideas design, "The delivers link", rules 1 to 5; plan task 1.5) through the routes. Anna K. is the Owner; Piotr an organisation Member put on the board; Jan S. an organisation Member off the board, who changes every issue of Dispatch (DSP) and Depot floor (DPF). Yard (YRD) is read by everyone and changed by nobody but Anna; Harbour (HRB) is private to Anna.
describe('the delivers link', () => {
  let f: Fleet;
  let jan: Person;
  const mcps: Client[] = [];
  const as = (who: Person) => client(f.app, who);
  const connect = async (who: Person, scope: 'issues:read' | 'issues:write' = 'issues:write') => {
    const mcp = await mcpClient(f.app, (await tokenFor(f.app, who, { scope })).secret, 'modern');
    mcps.push(mcp);
    return mcp;
  };
  const errorCode = (answer: { structured: Record<string, unknown> | undefined }) =>
    (answer.structured?.['error'] as { code?: string } | undefined)?.code;
  const link = (who: Person, key: string, body: object) =>
    as(who).post(`/issues/${key}/links`, body);
  const issueOf = async (key: string, who: Person = f.anna): Promise<Issue> =>
    issueSchema.parse((await as(who).get(`/issues/${key}`).expect(200)).body);
  const deliversOf = async (key: string, who: Person = f.anna) =>
    (await issueOf(key, who)).delivers;
  const liveDelivers = (issueId: string) =>
    rows(
      sql<{
        to_issue_id: string;
      }>`select to_issue_id from issue_link where kind = 'delivers' and removed_at is null and from_issue_id = ${issueId}::uuid order by created_at`,
    );
  const configVersion = async (key: string) =>
    (await as(f.anna).get(`/projects/${key}/settings`).expect(200)).body.project
      .configVersion as number;
  const refusedAs = (other: string) => ({
    statusCode: 422,
    code: 'validation_failed',
    message: 'Some fields are not valid.',
    fields: { other },
  });

  beforeAll(async () => {
    f = await startFleet();
    jan = await signInAs(f.app, 'jan@example.com', 'Jan S.');
    await startBoard(f);
    await as(f.anna)
      .put(`/projects/IDEA/members/${f.piotr.userId}`, { role: 'Member' })
      .expect(200);
    await startDelivery(f, 'DSP', 'Dispatch');
    await startDelivery(f, 'DPF', 'Depot floor');
    await startDelivery(f, 'YRD', 'Yard', 'organisation_read');
    await startDelivery(f, 'HRB', 'Harbour', 'private');
  });
  afterAll(async () => {
    for (const mcp of mcps) await mcp.close();
    await f?.app.close();
  });

  it('stores both wordings as one delivers row from the work to the idea, read back from either end, and answers a repeat from either end', async () => {
    const idea = await putIdea(f, 'Drivers can work a whole shift without signal');
    const epic = await deliveryIssue(f, 'DSP', 'Driver app works offline in tunnels', {
      epic: true,
    });
    const made = issueLinkSchema.parse(
      (await link(f.piotr, epic.key, { as: 'delivers', other: idea.key }).expect(201)).body,
    );
    expect(made).toMatchObject({ as: 'delivers', issue: { key: idea.key } });
    expect(
      await rows(
        sql`select kind, from_issue_id, to_issue_id from issue_link where id = ${made.id}::uuid`,
      ),
    ).toEqual([{ kind: 'delivers', from_issue_id: epic.id, to_issue_id: idea.id }]);
    const fromIdea = issueLinksSchema.parse(
      (await as(f.piotr).get(`/issues/${idea.key}/links`).expect(200)).body,
    ).items;
    expect(fromIdea.map((l) => [l.id, l.as, l.issue.key])).toEqual([
      [made.id, 'delivered_by', epic.key],
    ]);
    await link(f.piotr, epic.key, { as: 'delivers', other: idea.key }).expect(200);
    expect(
      (await link(f.anna, idea.key, { as: 'delivered_by', other: epic.key }).expect(200)).body.id,
    ).toBe(made.id);
    // The work names its idea; the idea and an unlinked issue name none.
    expect(await deliversOf(epic.key, jan)).toEqual({ key: idea.key, title: idea.title });
    expect(await deliversOf(idea.key)).toBeNull();
    // Attached from the idea's side, as the page attaches.
    const other = await deliveryIssue(f, 'DPF', 'Scanner keeps the day’s reads offline');
    expect(await deliversOf(other.key)).toBeNull();
    await link(f.anna, idea.key, { as: 'delivered_by', other: other.key }).expect(201);
    expect(await deliversOf(other.key)).toEqual({ key: idea.key, title: idea.title });
    expect(await liveDelivers(other.id)).toEqual([{ to_issue_id: idea.id }]);
  });

  it('refuses work that is an idea and an end that is not, with both wordings from both ends, and writes nothing (rule 1)', async () => {
    const [a, b] = [await putIdea(f, 'Weekly delivery summary'), await putIdea(f, 'Live ETA')];
    const [task, other] = [
      await deliveryIssue(f, 'DSP', 'Stop sheet keeps the last signal'),
      await deliveryIssue(f, 'DPF', 'Dock doors report their state'),
    ];
    for (const [key, wording, otherKey, code] of [
      // The idea's end is not an idea.
      [task.key, 'delivers', other.key, 'not_idea'],
      [other.key, 'delivered_by', task.key, 'not_idea'],
      [task.key, 'delivered_by', a.key, 'not_idea'],
      [a.key, 'delivers', task.key, 'not_idea'],
      // The work's end is an idea.
      [a.key, 'delivers', b.key, 'is_idea'],
      [b.key, 'delivered_by', a.key, 'is_idea'],
    ] as const)
      await link(f.anna, key, { as: wording, other: otherKey }).expect(422).expect(refusedAs(code));
    expect(
      await rows(
        sql`select 1 from issue_link where kind = 'delivers' and (from_issue_id = any(${[a.id, b.id, task.id, other.id]}::uuid[]) or to_issue_id = any(${[a.id, b.id, task.id, other.id]}::uuid[]))`,
      ),
    ).toEqual([]);
  });

  it('refuses a second live idea for the same work with 409 delivers_another naming the first, from either end (rule 2)', async () => {
    const first = await putIdea(f, 'Customers see a live arrival window');
    const second = await putIdea(f, 'Drivers get the next stop by voice');
    const epic = await deliveryIssue(f, 'DSP', 'Arrival window service', { epic: true });
    await link(f.anna, first.key, { as: 'delivered_by', other: epic.key }).expect(201);
    const refusal = {
      statusCode: 409,
      code: 'delivers_another',
      message: 'This work already delivers another idea.',
      idea: { key: first.key, title: first.title },
    };
    await link(f.anna, epic.key, { as: 'delivers', other: second.key }).expect(409).expect(refusal);
    await link(f.piotr, second.key, { as: 'delivered_by', other: epic.key })
      .expect(409)
      .expect(refusal);
    expect(await liveDelivers(epic.id)).toEqual([{ to_issue_id: first.id }]);
    // Once it is detached, the other idea takes it.
    const [made] = issueLinksSchema.parse(
      (await as(f.anna).get(`/issues/${epic.key}/links`).expect(200)).body,
    ).items;
    await as(f.anna).delete(`/issues/${epic.key}/links/${made?.id}`).expect(204);
    await link(f.anna, epic.key, { as: 'delivers', other: second.key }).expect(201);
    expect(await deliversOf(epic.key)).toEqual({ key: second.key, title: second.title });
  });

  it('refuses an issue whose epic delivers another idea, allows the epic’s own idea, and leaves a child of an attached epic with no idea of its own (rule 3)', async () => {
    const built = await putIdea(f, 'Depot floor knows every pallet’s place');
    const other = await putIdea(f, 'Forklift drivers see their next pallet');
    const epic = await deliveryIssue(f, 'DPF', 'Pallet places', { epic: true });
    const child = await deliveryIssue(f, 'DPF', 'Scan the bay label', { parent: epic.id });
    await link(f.anna, epic.key, { as: 'delivers', other: built.key }).expect(201);
    expect(await deliversOf(child.key)).toBeNull();
    for (const [key, wording, otherKey] of [
      [child.key, 'delivers', other.key],
      [other.key, 'delivered_by', child.key],
    ] as const)
      await link(f.anna, key, { as: wording, other: otherKey })
        .expect(422)
        .expect({
          ...refusedAs('epic_delivers'),
          idea: { key: built.key, title: built.title },
        });
    expect(await liveDelivers(child.id)).toEqual([]);
    // To the idea its epic already delivers: allowed, and then it is its own.
    await link(f.anna, child.key, { as: 'delivers', other: built.key }).expect(201);
    expect(await deliversOf(child.key)).toEqual({ key: built.key, title: built.title });
  });

  it('accepts a later parent change that puts work of one idea into an epic of another', async () => {
    const first = await putIdea(f, 'Return labels print at the door');
    const second = await putIdea(f, 'Returns booked by the customer');
    const epic = await deliveryIssue(f, 'DSP', 'Return labels', { epic: true });
    const task = await deliveryIssue(f, 'DSP', 'Label printer in the van');
    await link(f.anna, epic.key, { as: 'delivers', other: first.key }).expect(201);
    await link(f.anna, task.key, { as: 'delivers', other: second.key }).expect(201);
    await as(f.anna)
      .post('/projects/DSP/order', { keys: [task.key], parent: epic.key })
      .expect(200);
    expect((await issueOf(task.key)).parent?.key).toBe(epic.key);
    expect(await deliversOf(task.key)).toEqual({ key: second.key, title: second.title });
  });

  it('needs update on both ends: refuses a person off the board with 403, recorded, and a hidden end with the made-up key’s 404', async () => {
    const idea = await putIdea(f, 'Shift handover in the app');
    const task = await deliveryIssue(f, 'DSP', 'Handover note on the last stop');
    const before = (await auditRows('issue_linked')).length;
    for (const [key, wording, otherKey] of [
      [task.key, 'delivers', idea.key],
      [idea.key, 'delivered_by', task.key],
    ] as const)
      await link(jan, key, { as: wording, other: otherKey })
        .expect(403)
        .expect({ statusCode: 403, code: 'forbidden', message: 'You are not allowed to do this.' });
    // Piotr is on the board and reads Yard, but may not change its issues.
    const yard = await deliveryIssue(f, 'YRD', 'Yard gate opens for booked vans');
    await link(f.piotr, idea.key, { as: 'delivered_by', other: yard.key }).expect(403);
    expect(
      (await auditRows('issue_linked'))
        .slice(before)
        .map((e) => [e.actor_id, e.outcome, (e.details as { as: string }).as]),
    ).toEqual([
      [jan.userId, 'denied', 'delivers'],
      [jan.userId, 'denied', 'delivered_by'],
      [f.piotr.userId, 'denied', 'delivered_by'],
    ]);
    const harbour = await deliveryIssue(f, 'HRB', 'Harbour crane schedule');
    const hidden = await link(f.piotr, idea.key, { as: 'delivered_by', other: harbour.key });
    const madeUp = await link(f.piotr, idea.key, { as: 'delivered_by', other: 'HRB-999' });
    expect([hidden.status, hidden.text]).toEqual([madeUp.status, madeUp.text]);
    expect(hidden.body.code).toBe('issue_not_found');
    expect(await liveDelivers(task.id)).toEqual([]);
  });

  it('keeps work of an archived project delivering, lets the idea’s side detach it with update on the idea alone, and refuses attaching it (rule 5)', async () => {
    const idea = await putIdea(f, 'Booked vans skip the yard queue');
    const [kept, later] = [
      await deliveryIssue(f, 'YRD', 'Number plate camera at the gate'),
      await deliveryIssue(f, 'YRD', 'Booking list on the gate tablet'),
    ];
    const made = issueLinkSchema.parse(
      (await link(f.anna, idea.key, { as: 'delivered_by', other: kept.key }).expect(201)).body,
    );
    await as(f.anna)
      .post('/projects/YRD/archive', { version: await configVersion('YRD') })
      .expect(200);
    try {
      expect(await deliversOf(kept.key, f.piotr)).toEqual({ key: idea.key, title: idea.title });
      await link(f.anna, idea.key, { as: 'delivered_by', other: later.key }).expect(409).expect({
        statusCode: 409,
        code: 'project_archived',
        message: 'This project is archived.',
      });
      // Jan reads both and may change neither: refused, recorded.
      await as(jan).delete(`/issues/${idea.key}/links/${made.id}`).expect(403);
      // From the idea's side only: named from Yard's issue, the link is the links' rule's, both ends changed (Piotr may not change Yard's issue) and neither archived, over REST and MCP alike.
      await as(f.piotr).delete(`/issues/${kept.key}/links/${made.id}`).expect(403);
      await as(f.anna).delete(`/issues/${kept.key}/links/${made.id}`).expect(409).expect({
        statusCode: 409,
        code: 'project_archived',
        message: 'This project is archived.',
      });
      for (const [who, code] of [
        [f.piotr, 'forbidden'],
        [f.anna, 'project_archived'],
      ] as const) {
        const answer = await callTool(await connect(who), 'unlink_issues', {
          key: kept.key,
          other: idea.key,
        });
        expect([answer.isError, errorCode(answer)]).toEqual([true, code]);
      }
      expect(await liveDelivers(kept.id)).toEqual([{ to_issue_id: idea.id }]);
      // Piotr may change the idea and not Yard's issue.
      await as(f.piotr).delete(`/issues/${idea.key}/links/${made.id}`).expect(204);
      expect(await liveDelivers(kept.id)).toEqual([]);
      expect(await deliversOf(kept.key)).toBeNull();
      expect(
        await rows(sql`select kind from issue_event where link_id = ${made.id}::uuid order by id`),
      ).toEqual([
        { kind: 'link_added' },
        { kind: 'link_added' },
        { kind: 'link_removed' },
        { kind: 'link_removed' },
      ]);
    } finally {
      await as(f.anna)
        .post('/projects/YRD/unarchive', { version: await configVersion('YRD') })
        .expect(200);
    }
  });

  it('lists an inert link nowhere: not in either end’s links, not in MCP get_issue, until the newer link goes (rule 4)', async () => {
    const first = await putIdea(f, 'Drivers see the next stop’s gate code');
    const second = await putIdea(f, 'Gate codes kept by the depot');
    const epic = await deliveryIssue(f, 'DSP', 'Gate codes on the stop card', { epic: true });
    const older = issueLinkSchema.parse(
      (await link(f.anna, first.key, { as: 'delivered_by', other: epic.key }).expect(201)).body,
    );
    // The first idea deleted, the epic attached to the second, the first restored: its link is live and inert.
    await as(f.anna).delete(`/issues/${first.key}`).expect(204);
    const newer = issueLinkSchema.parse(
      (await link(f.anna, second.key, { as: 'delivered_by', other: epic.key }).expect(201)).body,
    );
    await as(f.anna).post(`/issues/${first.key}/restore`, {}).expect(200);
    expect((await liveDelivers(epic.id)).map((l) => l.to_issue_id)).toEqual([first.id, second.id]);
    const linksOf = async (key: string) =>
      issueLinksSchema
        .parse((await as(f.piotr).get(`/issues/${key}/links`).expect(200)).body)
        .items.map((l) => [l.id, l.as, l.issue.key]);
    const mcpLinksOf = async (key: string) => {
      const answer = await callTool(await connect(f.piotr, 'issues:read'), 'get_issue', { key });
      expect(answer.isError).toBe(false);
      // MCP's links carry no link id: each by how it links and the other end's key.
      return getIssueOutput.shape.links
        .parse(answer.structured?.['links'])
        .map((l) => [l.as, l.issue.key]);
    };
    expect(await linksOf(epic.key)).toEqual([[newer.id, 'delivers', second.key]]);
    expect(await linksOf(first.key)).toEqual([]);
    expect(await linksOf(second.key)).toEqual([[newer.id, 'delivered_by', epic.key]]);
    expect(await mcpLinksOf(epic.key)).toEqual([['delivers', second.key]]);
    expect(await mcpLinksOf(first.key)).toEqual([]);
    expect(await deliversOf(epic.key)).toEqual({ key: second.key, title: second.title });
    // The pair's link is still the pair's: a repeat attach answers rule 2, and the inert link is removed by the pair as before.
    await link(f.anna, first.key, { as: 'delivered_by', other: epic.key })
      .expect(409)
      .expect((answer) => expect(answer.body.code).toBe('delivers_another'));
    // The newer link removed: the older counts again and is listed again.
    await as(f.anna).delete(`/issues/${second.key}/links/${newer.id}`).expect(204);
    expect(await linksOf(epic.key)).toEqual([[older.id, 'delivers', first.key]]);
    expect(await linksOf(first.key)).toEqual([[older.id, 'delivered_by', epic.key]]);
    expect(await mcpLinksOf(first.key)).toEqual([['delivered_by', epic.key]]);
    // Made inert again, and removed by the pair over MCP, as an inert link always could be.
    await as(f.anna).delete(`/issues/${first.key}`).expect(204);
    await link(f.anna, second.key, { as: 'delivered_by', other: epic.key }).expect(201);
    await as(f.anna).post(`/issues/${first.key}/restore`, {}).expect(200);
    expect(await linksOf(first.key)).toEqual([]);
    const unlinked = await callTool(await connect(f.anna), 'unlink_issues', {
      key: first.key,
      other: epic.key,
    });
    expect([unlinked.isError, unlinked.structured?.['removed']]).toEqual([false, true]);
    expect((await liveDelivers(epic.id)).map((l) => l.to_issue_id)).toEqual([second.id]);
  });

  it('refuses every link change on the ideas of an archived board', async () => {
    const idea = await putIdea(f, 'Fuel cards linked to the van');
    const [kept, later] = [
      await deliveryIssue(f, 'DSP', 'Fuel card reader in the van'),
      await deliveryIssue(f, 'DSP', 'Fuel receipts by photo'),
    ];
    const made = issueLinkSchema.parse(
      (await link(f.anna, kept.key, { as: 'delivers', other: idea.key }).expect(201)).body,
    );
    await as(f.anna)
      .post('/projects/IDEA/archive', { version: await configVersion('IDEA') })
      .expect(200);
    try {
      await link(f.anna, later.key, { as: 'delivers', other: idea.key }).expect(409);
      await as(f.anna).delete(`/issues/${idea.key}/links/${made.id}`).expect(409);
      await as(f.anna).delete(`/issues/${kept.key}/links/${made.id}`).expect(409);
      expect(await liveDelivers(kept.id)).toEqual([{ to_issue_id: idea.id }]);
    } finally {
      await as(f.anna)
        .post('/projects/IDEA/unarchive', { version: await configVersion('IDEA') })
        .expect(200);
    }
  });
});
