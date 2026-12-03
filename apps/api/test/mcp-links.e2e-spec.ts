import type { Client } from '@modelcontextprotocol/client';
import { getIssueOutput } from '@wilco/contracts';
import { sql } from 'kysely';
import { signInAs } from './support/auth.js';
import { rows } from './support/db.js';
import { type Fleet, startFleet } from './support/fleet.js';
import { client, type Person } from './support/http.js';
import { putIdea, startBoard } from './support/ideas.js';
import { seedIssue, seedLink, setDone } from './support/links.js';
import { callTool, mcpClient, tokenFor } from './support/mcp.js';

// Links over MCP (links plan, task 1.8): parity with /api/v1, what a token may do, the hints, and that get_issue, the brief, get_issue_history and get_board name nothing hidden. Dispatch (DSP) and Depot floor (DPF) are organisation projects, Harbour (HRB) is private with Jan S. as its Member, and Yard (YRD) is private with Piotr as its Viewer.
describe('links over MCP', () => {
  let f: Fleet;
  let jan: Person;
  let piotr: Client; // Piotr's issues:write token, an organisation Member
  let anna: Client; // Anna's issues:write token, the Owner
  let annaInDsp: Client; // Anna's issues:write token limited to Dispatch
  let reader: Client; // Anna's issues:read token
  const as = (who: Person) => client(f.app, who);
  const issue = (key: string, title: string) => seedIssue(key, title, f.anna.userId);
  const linkEvents = (linkId: string) =>
    rows(
      sql<{
        kind: string;
        via: string;
        client_name: string | null;
        actor_id: string;
        request_id: string;
      }>`select kind, via, client_name, actor_id, request_id from issue_event where link_id = ${linkId}::uuid order by id`,
    );
  const liveLink = async (a: string, b: string) =>
    (
      await rows(sql<{ id: string }>`
        select l.id from issue_link l
        where l.removed_at is null
          and least(l.from_issue_id, l.to_issue_id) = least(${a}::uuid, ${b}::uuid)
          and greatest(l.from_issue_id, l.to_issue_id) = greatest(${a}::uuid, ${b}::uuid)`)
    )[0]?.id;
  const audited = () =>
    rows(sql`select 1 from audit_log where action in ('issue_linked', 'issue_unlinked')`);
  const brief = async (mcp: Client, key: string) => {
    const { contents } = await mcp.readResource({ uri: `wilco://issues/${key}/brief` });
    return contents[0] && 'text' in contents[0] ? contents[0].text : '';
  };
  // What a REST answer and a tool answer have in common: the outcome, and the error's code and body.
  const restOutcome = (status: number, body: Record<string, unknown>) =>
    status === 201
      ? 'created'
      : status === 200
        ? 'repeated'
        : status === 204
          ? 'removed'
          : { code: body['code'], message: body['message'] };
  const toolOutcome = (result: Awaited<ReturnType<typeof callTool>>) => {
    const s = result.structured ?? {};
    if (result.isError) {
      const error = s['error'] as Record<string, unknown>;
      return { code: error['code'], message: error['message'] };
    }
    if ('created' in s) return s['created'] ? 'created' : 'repeated';
    return s['removed'] ? 'removed' : 'not linked';
  };

  beforeAll(async () => {
    f = await startFleet();
    jan = await signInAs(f.app, 'jan@example.com', 'Jan S.');
    for (const [key, name, visibility] of [
      ['DSP', 'Dispatch', 'organisation'],
      ['DPF', 'Depot floor', 'organisation'],
      ['HRB', 'Harbour', 'private'],
      ['YRD', 'Yard', 'private'],
    ])
      await as(f.anna).post('/projects', { key, name, template: 'simple', visibility }).expect(201);
    await as(f.anna).put(`/projects/HRB/members/${jan.userId}`, { role: 'Member' }).expect(200);
    await as(f.anna).put(`/projects/YRD/members/${f.piotr.userId}`, { role: 'Viewer' }).expect(200);
    await as(f.piotr).get('/projects/HRB').expect(404);
    const dsp = (await as(f.anna).get('/projects/DSP').expect(200)).body as { id: string };
    piotr = await mcpClient(
      f.app,
      (await tokenFor(f.app, f.piotr, { scope: 'issues:write' })).secret,
      'modern',
    );
    anna = await mcpClient(
      f.app,
      (await tokenFor(f.app, f.anna, { scope: 'issues:write' })).secret,
      'modern',
    );
    annaInDsp = await mcpClient(
      f.app,
      (await tokenFor(f.app, f.anna, { scope: 'issues:write', projectIds: [dsp.id] })).secret,
      'legacy',
    );
    reader = await mcpClient(
      f.app,
      (await tokenFor(f.app, f.anna, { scope: 'issues:read' })).secret,
      'legacy',
    );
  });
  afterAll(async () => {
    for (const mcp of [piotr, anna, annaInDsp, reader]) await mcp?.close();
    await f?.app.close();
  });

  it("gives Piotr's session over /api/v1 and his token over MCP the same outcomes and events", async () => {
    type Step = 'link' | 'repeat' | 'remove' | 'viewer' | 'hidden';
    const steps: Step[] = ['link', 'repeat', 'remove', 'viewer', 'hidden'];
    const run = async (over: 'rest' | 'mcp') => {
      const a = await issue('DSP', `Crew app loses the route (${over})`);
      const b = await issue('DPF', `Scanner drops reads (${over})`);
      const watched = await issue('YRD', `Gate camera (${over})`);
      const hidden = await issue('HRB', `Berth plan (${over})`);
      const outcomes: unknown[] = [];
      for (const step of steps) {
        const other = step === 'viewer' ? watched : step === 'hidden' ? hidden : b;
        if (over === 'rest') {
          const response =
            step === 'remove'
              ? await as(f.piotr).delete(`/issues/${a.key}/links/${await liveLink(a.id, b.id)}`)
              : await as(f.piotr).post(`/issues/${a.key}/links`, {
                  as: 'blocked_by',
                  other: other.key,
                });
          outcomes.push(restOutcome(response.status, response.body as Record<string, unknown>));
        } else {
          outcomes.push(
            toolOutcome(
              step === 'remove'
                ? await callTool(piotr, 'unlink_issues', { key: a.key, other: b.key })
                : await callTool(piotr, 'link_issues', {
                    key: a.key,
                    as: 'blocked_by',
                    other: other.key,
                  }),
            ),
          );
        }
      }
      const [{ id: linkId } = { id: '' }] = await rows(
        sql<{ id: string }>`select id from issue_link where to_issue_id = ${a.id}::uuid`,
      );
      return {
        outcomes,
        events: await linkEvents(linkId),
        viewerLinks: await liveLink(a.id, watched.id),
      };
    };
    const rest = await run('rest');
    const mcp = await run('mcp');
    expect(rest.outcomes).toEqual([
      'created',
      'repeated',
      'removed',
      { code: 'forbidden', message: expect.any(String) },
      { code: 'issue_not_found', message: 'Issue not found' },
    ]);
    expect(mcp.outcomes).toEqual(rest.outcomes);
    const shape = (events: typeof rest.events) =>
      events.map(({ kind, actor_id }) => ({ kind, actor_id }));
    expect(shape(mcp.events)).toEqual(shape(rest.events));
    expect(shape(rest.events)).toEqual([
      { kind: 'link_added', actor_id: f.piotr.userId },
      { kind: 'link_added', actor_id: f.piotr.userId },
      { kind: 'link_removed', actor_id: f.piotr.userId },
      { kind: 'link_removed', actor_id: f.piotr.userId },
    ]);
    expect(rest.events.map(({ via, client_name }) => [via, client_name])).toEqual(
      Array(4).fill(['web', null]),
    );
    expect(mcp.events.map(({ via, client_name }) => [via, client_name])).toEqual(
      Array(4).fill(['mcp', 'wilco-e2e']),
    );
    // One request a command: both ends share it.
    expect(new Set(mcp.events.map((e) => e.request_id)).size).toBe(2);
    expect([rest.viewerLinks, mcp.viewerLinks]).toEqual([undefined, undefined]);
  });

  it("answers an outsider's token one text and one body for a hidden, a deleted and a made-up other, linked or not, and records nothing", async () => {
    const visible = await issue('DSP', 'Cold store door alarm');
    const hidden = await issue('HRB', 'Crane schedule for the morning');
    const linkedHidden = await issue('HRB', 'Pilot boat roster');
    await seedLink(visible.id, linkedHidden.id, 'blocks', f.anna.userId);
    const gone = await issue('DSP', 'Old tablet stand');
    await as(f.anna).delete(`/issues/${gone.key}`).expect(204);
    const before = (await audited()).length;
    const answers = { link: [] as unknown[], unlink: [] as unknown[] };
    for (const other of [
      hidden.key,
      linkedHidden.key,
      gone.key,
      'HRB-9999',
      'DSP-9999',
      'NOPE-1',
    ]) {
      const linked = await callTool(piotr, 'link_issues', {
        key: visible.key,
        as: 'relates',
        other,
      });
      const unlinked = await callTool(piotr, 'unlink_issues', { key: visible.key, other });
      answers.link.push([linked.isError, linked.text, linked.structured]);
      answers.unlink.push([unlinked.isError, unlinked.text, unlinked.structured]);
    }
    expect(answers.link).toEqual(
      Array(6).fill([
        true,
        'Issue not found. Check the key, or call search_issues.',
        { error: { code: 'issue_not_found', message: 'Issue not found' } },
      ]),
    );
    expect(answers.unlink).toEqual(
      Array(6).fill([
        true,
        'Link not found. Check the keys, or call get_issue for its links.',
        { error: { code: 'link_not_found', message: 'Link not found' } },
      ]),
    );
    expect((await audited()).length).toBe(before);
    expect(await liveLink(visible.id, linkedHidden.id)).toEqual(expect.any(String));
  });

  it('leaves links to a project outside the token’s limit out of get_issue, the brief, get_issue_history and get_board', async () => {
    const card = await issue('DSP', 'Driver list sorts by first name');
    const near = await issue('DSP', 'Shift notes lose their line breaks');
    const far = await issue('DPF', 'Forklift charger trips');
    await as(f.anna)
      .post(`/issues/${card.key}/links`, { as: 'blocked_by', other: near.key })
      .expect(201);
    await as(f.anna)
      .post(`/issues/${card.key}/links`, { as: 'blocked_by', other: far.key })
      .expect(201);
    const read = async (mcp: Client) => {
      const got = await callTool(mcp, 'get_issue', { key: card.key });
      const history = await callTool(mcp, 'get_issue_history', { key: card.key });
      const board = await callTool(mcp, 'get_board', { project: 'DSP', scope: 'open' });
      const cards = (
        board.structured as {
          columns: { cards: { key: string; blockedBy: { key: string }[] }[] }[];
        }
      ).columns.flatMap((column) => column.cards);
      return {
        links: (got.structured as { links: { issue: { key: string } }[] }).links.map(
          (link) => link.issue.key,
        ),
        text: got.text,
        brief: await brief(mcp, card.key),
        history: history.text,
        historyItems: (history.structured as { items: unknown[] }).items.length,
        blockedBy: cards.find((c) => c.key === card.key)?.blockedBy.map((b) => b.key),
        boardText: board.text,
      };
    };
    const whole = await read(anna);
    const limited = await read(annaInDsp);
    expect([whole.links, whole.blockedBy, whole.historyItems]).toEqual([
      [near.key, far.key],
      [near.key, far.key],
      2,
    ]);
    expect([limited.links, limited.blockedBy, limited.historyItems]).toEqual([
      [near.key],
      [near.key],
      1,
    ]);
    for (const text of [limited.text, limited.brief, limited.history, limited.boardText]) {
      expect(text).not.toContain(far.key);
      expect(text).not.toContain('Forklift charger trips');
    }
    expect(limited.history).toContain(`linked this issue: blocked by ${near.key}`);
    // The board's text is the same whatever blocks a card.
    expect(limited.boardText).toBe(whole.boardText);
    // Writing across the limit: the other end is an issue that does not exist for the token, and nothing is recorded.
    const before = (await audited()).length;
    const madeUp = async (other: string) => [
      await callTool(annaInDsp, 'link_issues', { key: card.key, as: 'relates', other }),
      await callTool(annaInDsp, 'unlink_issues', { key: card.key, other }),
    ];
    expect(await madeUp(far.key)).toEqual(await madeUp('DPF-9999'));
    expect((await madeUp(far.key)).map((answer) => answer.structured)).toEqual([
      {
        error: {
          code: 'issue_not_found',
          message: "Issue not found, or outside this token's projects.",
        },
      },
      { error: { code: 'link_not_found', message: 'Link not found' } },
    ]);
    const fromFar = await callTool(annaInDsp, 'link_issues', {
      key: far.key,
      as: 'blocks',
      other: card.key,
    });
    expect(fromFar.structured).toEqual({
      error: {
        code: 'issue_not_found',
        message: "Issue not found, or outside this token's projects.",
      },
    });
    expect(await liveLink(card.id, far.id)).toEqual(expect.any(String));
    expect((await audited()).length).toBe(before);
  });

  it('names links in get_issue and open blockers in the brief, with nothing hidden, and words them in get_issue_history', async () => {
    const card = await issue('DSP', 'Keep the active route when the app goes to the background');
    const open = await issue('DSP', 'Route cache drops on restart');
    const done = await issue('DPF', 'Depot Wi-Fi map');
    const blocked = await issue('DSP', 'Crew app shows stale stops');
    const hidden = await issue('HRB', 'Berth plan for the night shift');
    await as(f.anna)
      .post(`/issues/${card.key}/links`, { as: 'blocked_by', other: open.key })
      .expect(201);
    await as(f.anna)
      .post(`/issues/${card.key}/links`, { as: 'blocked_by', other: done.key })
      .expect(201);
    await as(f.anna)
      .post(`/issues/${card.key}/links`, { as: 'blocks', other: blocked.key })
      .expect(201);
    await as(f.anna)
      .post(`/issues/${card.key}/links`, { as: 'blocked_by', other: hidden.key })
      .expect(201);
    await setDone(done.id);
    const got = await callTool(piotr, 'get_issue', { key: card.key });
    const links = getIssueOutput.shape.links.parse((got.structured as { links: unknown }).links);
    expect(links.map((link) => [link.as, link.issue.key])).toEqual([
      ['blocked_by', open.key],
      ['blocked_by', done.key],
      ['blocks', blocked.key],
    ]);
    expect(got.text.split('\n')).toEqual(
      expect.arrayContaining([
        'Links:',
        `Blocked by: ${open.key} Route cache drops on restart (To do)`,
        `Blocked by: ${done.key} Depot Wi-Fi map (Done)`,
        `Blocks: ${blocked.key} Crew app shows stale stops (To do)`,
      ]),
    );
    const text = await brief(piotr, card.key);
    expect(text.split('\n')).toEqual(
      expect.arrayContaining([
        'Blocked by:',
        `${open.key} Route cache drops on restart (To do, unassigned)`,
        'Other links:',
        `Blocked by: ${done.key} Depot Wi-Fi map (Done)`,
      ]),
    );
    const history = (await callTool(piotr, 'get_issue_history', { key: card.key })).text;
    expect(history).toContain(`linked this issue: blocks ${blocked.key}`);
    for (const shown of [got.text, text, history, JSON.stringify(got.structured)]) {
      expect(shown).not.toContain(hidden.key);
      expect(shown).not.toContain('Berth plan');
    }
    // An issue whose only link is hidden says it has none, and its brief names no link at all.
    const alone = await issue('DSP', 'Tablet mount rattles');
    await as(f.anna)
      .post(`/issues/${alone.key}/links`, { as: 'relates', other: hidden.key })
      .expect(201);
    const bare = await callTool(piotr, 'get_issue', { key: alone.key });
    expect(bare.text.split('\n')).toContain('No links.');
    expect((bare.structured as { links: unknown[] }).links).toEqual([]);
    expect(await brief(piotr, alone.key)).not.toMatch(/Blocked by:|Other links:|No links\./);
  });

  it('links and unlinks with its sentences, answers a repeat and an unlinked pair without an error, and gives the link hints', async () => {
    const a = await issue('DSP', 'Print queue stalls');
    const b = await issue('DPF', 'Label printer offline');
    const c = await issue('DSP', 'Spare toner order');
    const made = await callTool(anna, 'link_issues', {
      key: a.key.toLowerCase(),
      as: 'blocked_by',
      other: b.key,
    });
    expect([made.text, (made.structured as { created: boolean }).created]).toEqual([
      `${a.key} is now blocked by ${b.key}.`,
      true,
    ]);
    const again = await callTool(anna, 'link_issues', { key: b.key, as: 'blocks', other: a.key });
    expect([again.text, (again.structured as { created: boolean }).created]).toEqual([
      `Already linked: ${b.key} blocks ${a.key}.`,
      false,
    ]);
    const other = await callTool(anna, 'link_issues', { key: a.key, as: 'relates', other: b.key });
    expect([other.isError, other.text, other.structured]).toEqual([
      true,
      'These issues are already linked. Call unlink_issues first to change how they are linked.',
      {
        error: {
          code: 'already_linked',
          message: 'These issues are already linked.',
          as: 'blocked_by',
        },
      },
    ]);
    await callTool(anna, 'link_issues', { key: c.key, as: 'blocked_by', other: a.key });
    const loop = await callTool(anna, 'link_issues', { key: c.key, as: 'blocks', other: b.key });
    expect([loop.isError, loop.text, loop.structured]).toEqual([
      true,
      'This link would make a loop of blockers. The chain of blockers in path already leads back; link the other way or not at all.',
      {
        error: {
          code: 'link_loop',
          message: 'This link would make a loop of blockers.',
          path: [b.key, a.key, c.key],
        },
      },
    ]);
    const removed = await callTool(anna, 'unlink_issues', { key: a.key, other: b.key });
    expect([removed.text, removed.structured]).toEqual([
      `${a.key} is no longer blocked by ${b.key}.`,
      { removed: true },
    ]);
    const none = await callTool(anna, 'unlink_issues', { key: a.key, other: b.key });
    expect([none.isError, none.text, none.structured]).toEqual([
      false,
      `${a.key} and ${b.key} are not linked.`,
      { removed: false },
    ]);
  });

  // The delivers link over MCP (Ideas design, "MCP"; plan task 1.5): link_issues takes the two wordings, refuses as REST refuses with the same idea, and get_issue names a work's idea only to a reader of the board.
  describe('the delivers link', () => {
    let ideas: { first: { key: string; title: string }; second: { key: string; title: string } };
    beforeAll(async () => {
      await startBoard(f);
      const named = async (title: string) => {
        const { key } = await putIdea(f, title);
        return { key, title };
      };
      ideas = {
        first: await named('Customers see a live arrival window'),
        second: await named('Drivers get the next stop by voice'),
      };
    });

    it('links both wordings with their sentences, and answers rule 1 and rule 2 as REST does, the idea included', async () => {
      const work = await issue('DSP', 'Arrival window service');
      const made = await callTool(anna, 'link_issues', {
        key: work.key,
        as: 'delivers',
        other: ideas.first.key,
      });
      expect([made.isError, made.text]).toEqual([
        false,
        `${work.key} now delivers the idea ${ideas.first.key}.`,
      ]);
      const again = await callTool(anna, 'link_issues', {
        key: ideas.first.key,
        as: 'delivered_by',
        other: work.key,
      });
      expect(again.text).toBe(`Already linked: ${ideas.first.key} is delivered by ${work.key}.`);
      const refusals = [
        { key: work.key, as: 'delivers', other: ideas.second.key },
        { key: work.key, as: 'delivered_by', other: ideas.second.key },
      ];
      for (const args of refusals) {
        const rest = await as(f.anna).post(`/issues/${args.key}/links`, {
          as: args.as,
          other: args.other,
        });
        const tool = await callTool(anna, 'link_issues', args);
        const { statusCode: _, ...body } = rest.body as Record<string, unknown>;
        expect(tool.isError).toBe(true);
        expect(tool.structured).toEqual({ error: body });
      }
      const another = await callTool(anna, 'link_issues', refusals[0]);
      expect(another.text).toBe(
        `This work already delivers another idea. It delivers ${ideas.first.key} now; call unlink_issues on that pair first.`,
      );
      expect(another.structured).toEqual({
        error: {
          code: 'delivers_another',
          message: 'This work already delivers another idea.',
          idea: ideas.first,
        },
      });
      const unlinked = await callTool(anna, 'unlink_issues', {
        key: work.key,
        other: ideas.first.key,
      });
      expect(unlinked.text).toBe(`${work.key} no longer delivers the idea ${ideas.first.key}.`);
    });

    it('names the idea in get_issue for a reader of the board, and to a token limited away from it nothing, also in the answer of an edit', async () => {
      const work = await issue('DSP', 'Next stop read aloud');
      await as(f.anna)
        .post(`/issues/${ideas.second.key}/links`, { as: 'delivered_by', other: work.key })
        .expect(201);
      const delivers = async (mcp: Client) =>
        (
          (await callTool(mcp, 'get_issue', { key: work.key })).structured as {
            issue: { delivers: unknown };
          }
        ).issue.delivers;
      expect(await delivers(anna)).toEqual(ideas.second);
      expect(await delivers(piotr)).toEqual(ideas.second);
      expect(await delivers(annaInDsp)).toBeNull();
      const { version } = (await as(f.anna).get(`/issues/${work.key}`).expect(200)).body as {
        version: number;
      };
      const edited = await callTool(annaInDsp, 'update_issue', {
        key: work.key,
        version,
        title: 'Next stop read aloud in the cab',
      });
      expect((edited.structured as { issue: { delivers: unknown } }).issue.delivers).toBeNull();
      expect(JSON.stringify(edited.structured)).not.toContain(ideas.second.key);
    });
  });

  it('offers a read token neither tool, and refuses its owner nothing it reads', async () => {
    const names = (await reader.listTools()).tools.map((tool) => tool.name);
    expect(names).not.toContain('link_issues');
    expect(names).not.toContain('unlink_issues');
    const card = await issue('DSP', 'Van keys sign-out sheet');
    const other = await issue('DPF', 'Key cabinet lock');
    await as(f.anna)
      .post(`/issues/${card.key}/links`, { as: 'relates', other: other.key })
      .expect(201);
    const got = await callTool(reader, 'get_issue', { key: card.key });
    expect(
      (got.structured as { links: { issue: { key: string } }[] }).links.map((l) => l.issue.key),
    ).toEqual([other.key]);
  });
});
