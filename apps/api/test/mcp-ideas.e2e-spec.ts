import type { Client } from '@modelcontextprotocol/client';
import {
  getIssueOutput,
  groupIdeas,
  ideaMatches,
  ideasBoardSchema,
  type Issue,
  issueSchema,
  sortIdeas,
  statusUpdatesSchema,
} from '@wilco/contracts';
import { signInAs } from './support/auth.js';
import { type Fleet, startFleet } from './support/fleet.js';
import { client, type Person } from './support/http.js';
import { deliveryIssue, putIdea, startBoard, startDelivery } from './support/ideas.js';
import { callTool, mcpClient, tokenFor } from './support/mcp.js';

// The Ideas board over MCP (Ideas design, "MCP"; plan task 1.8): get_issue on an idea and on a delivery issue, post_status_update and list_ideas, each against its REST twin for the same caller. Anna K. is the Owner; Piotr is on the board; Jan S. reads it and is not on it. Dispatch (DSP) is a delivery project everyone works in.
describe('the Ideas board over MCP', () => {
  let f: Fleet;
  let jan: Person;
  let idea: Issue;
  let epic: Issue;
  const mcps: Client[] = [];
  const as = (who: Person) => client(f.app, who);
  const errorCode = (answer: { structured: Record<string, unknown> | undefined }) =>
    (answer.structured?.['error'] as { code?: string } | undefined)?.code;
  const connect = async (who: Person, scope: 'issues:read' | 'issues:write' = 'issues:write') => {
    const mcp = await mcpClient(f.app, (await tokenFor(f.app, who, { scope })).secret, 'modern');
    mcps.push(mcp);
    return mcp;
  };
  const board = async (who: Person) =>
    ideasBoardSchema.parse((await as(who).get('/ideas').expect(200)).body);
  const setField = async (key: string, field: string, option: string) => {
    const b = await board(f.anna);
    const found = b.fields.find((x) => x.name === field);
    const optionId = found?.options.find((o) => o.label === option)?.id;
    const issue = issueSchema.parse((await as(f.anna).get(`/issues/${key}`)).body);
    await as(f.anna)
      .patch(`/issues/${key}`, {
        version: issue.version,
        customValues: { [found?.id ?? '']: optionId },
      })
      .expect(200);
  };

  beforeAll(async () => {
    f = await startFleet();
    jan = await signInAs(f.app, 'jan@example.com', 'Jan S.');
    await startBoard(f);
    await as(f.anna)
      .put(`/projects/IDEA/members/${f.piotr.userId}`, { role: 'Member' })
      .expect(200);
    await startDelivery(f, 'DSP', 'Dispatch');
    idea = await putIdea(f, 'Drivers can work a whole shift without signal');
    epic = await deliveryIssue(f, 'DSP', 'Driver app works offline in tunnels and car parks', {
      epic: true,
    });
    const children = [
      await deliveryIssue(f, 'DSP', 'Stops kept offline', { parent: epic.id }),
      await deliveryIssue(f, 'DSP', 'Photos queued offline', { parent: epic.id }),
    ];
    const done = issueSchema.parse((await as(f.anna).get(`/issues/${children[0]?.key}`)).body);
    const project = (await as(f.anna).get('/projects/DSP')).body as {
      statuses: { id: string; name: string }[];
    };
    await as(f.anna)
      .post(`/issues/${done.key}/transition`, {
        version: done.version,
        toStatusId: project.statuses.find((s) => s.name === 'Done')?.id,
      })
      .expect(200);
    await as(f.piotr)
      .post(`/issues/${idea.key}/links`, { as: 'delivered_by', other: epic.key })
      .expect(201);
  });
  afterAll(async () => {
    for (const mcp of mcps) await mcp.close();
    await f?.app.close();
  });

  describe('get_issue', () => {
    it('on an idea says its health, its share and what delivers it, and answers the state REST answers', async () => {
      const mcp = await connect(f.piotr, 'issues:read');
      const quiet = await callTool(mcp, 'get_issue', { key: idea.key });
      expect(quiet.isError).toBe(false);
      expect(quiet.text).toContain('Health: no update yet.');
      await as(f.piotr)
        .post(`/issues/${idea.key}/updates`, {
          health: 'at_risk',
          body: 'Photos pile up in the car park.',
        })
        .expect(201);
      const answer = await callTool(mcp, 'get_issue', { key: idea.key });
      const day = new Date().toLocaleDateString('en-GB', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        timeZone: 'UTC',
      });
      expect(answer.text).toContain(
        `Health: At risk, Piotr on ${day}: Photos pile up in the car park.`,
      );
      expect(answer.text).toContain('Delivery: 50% done');
      expect(answer.text).toContain(
        `Delivered by:\n${epic.key} Driver app works offline in tunnels and car parks (epic, 50% done)`,
      );
      // The state REST answers, in the lean shape: no ids nothing takes, a type or status by name.
      expect(answer.structured?.['idea']).toEqual(
        getIssueOutput.shape.idea.parse(
          (await as(f.piotr).get(`/ideas/${idea.key}`).expect(200)).body,
        ),
      );
      expect(JSON.stringify(answer.structured)).not.toMatch(/"(linkId|image|color|icon)"/);
    });

    it('on an idea with nothing attached says so', async () => {
      const lone = await putIdea(f, 'Weekly delivery summary for each customer');
      const answer = await callTool(await connect(jan, 'issues:read'), 'get_issue', {
        key: lone.key,
      });
      expect(answer.text).toContain('Health: no update yet.');
      expect(answer.text).toContain('Delivery: Nothing attached yet.');
      expect(answer.text).not.toContain('Delivered by:');
    });

    it('on a delivery issue names the idea it delivers, and answers no idea state', async () => {
      const answer = await callTool(await connect(jan, 'issues:read'), 'get_issue', {
        key: epic.key,
      });
      expect(answer.text).toContain(`Delivers the idea ${idea.key} ${idea.title}`);
      expect(answer.structured?.['idea']).toBeNull();
      expect(answer.text).not.toContain('Health:');
    });
  });

  describe('post_status_update', () => {
    it('posts as REST posts, answers a repeat with the same id, and shows in the updates', async () => {
      const mcp = await connect(f.piotr);
      const id = '019aa0c0-0000-7000-8000-00000000a001';
      const posted = await callTool(mcp, 'post_status_update', {
        key: idea.key,
        health: 'on_track',
        text: 'Back on track after the tunnel test.',
        id,
      });
      expect(posted.isError).toBe(false);
      expect(posted.text).toBe(`Posted on ${idea.key}: On track.`);
      expect(posted.structured?.['update']).toMatchObject({
        id,
        issueKey: idea.key,
        health: 'on_track',
        body: 'Back on track after the tunnel test.',
        via: 'mcp',
        author: { id: f.piotr.userId },
      });
      const again = await callTool(mcp, 'post_status_update', {
        key: idea.key,
        health: 'on_track',
        text: 'Back on track after the tunnel test.',
        id,
      });
      expect(again.isError).toBe(false);
      expect(again.text).toBe(
        `Update ${id} on ${idea.key} already exists: your earlier call with this id posted it.`,
      );
      expect([posted.structured?.['created'], again.structured?.['created']]).toEqual([
        true,
        false,
      ]);
      const page = statusUpdatesSchema.parse(
        (await as(f.piotr).get(`/issues/${idea.key}/updates`).expect(200)).body,
      );
      expect(page.items[0]).toEqual(posted.structured?.['update']);
      // A health alone.
      const alone = await callTool(mcp, 'post_status_update', {
        key: idea.key,
        health: 'off_track',
      });
      expect(alone.text).toBe(`Posted on ${idea.key}: Off track.`);
      expect(alone.structured?.['update']).toMatchObject({ body: '', health: 'off_track' });
    });

    it('refuses as REST refuses: off the board, on an issue that is not an idea, an id used otherwise', async () => {
      const janMcp = await connect(jan);
      const viaMcp = await callTool(janMcp, 'post_status_update', {
        key: idea.key,
        health: 'at_risk',
      });
      const viaRest = await as(jan)
        .post(`/issues/${idea.key}/updates`, { health: 'at_risk' })
        .expect(403);
      expect(viaMcp.isError).toBe(true);
      expect(errorCode(viaMcp)).toBe(viaRest.body.code);
      const piotr = await connect(f.piotr);
      const notIdea = await callTool(piotr, 'post_status_update', {
        key: epic.key,
        health: 'at_risk',
      });
      const notIdeaRest = await as(f.piotr)
        .post(`/issues/${epic.key}/updates`, { health: 'at_risk' })
        .expect(422);
      expect(notIdea.structured?.['error']).toMatchObject({
        code: notIdeaRest.body.code,
        fields: notIdeaRest.body.fields,
      });
      const used = await callTool(piotr, 'post_status_update', {
        key: idea.key,
        health: 'at_risk',
        id: '019aa0c0-0000-7000-8000-00000000a001',
      });
      expect(errorCode(used)).toBe('id_conflict');
    });

    it('is not offered to a read token', async () => {
      const { tools } = await (await connect(f.piotr, 'issues:read')).listTools();
      const names = tools.map((tool) => tool.name);
      expect(names).toContain('list_ideas');
      expect(names).not.toContain('post_status_update');
    });
  });

  describe('list_ideas', () => {
    it('groups and sorts by the token owner’s view, as the web’s module does, with no count', async () => {
      const voice = await putIdea(f, 'Drivers get the next stop by voice');
      await setField(idea.key, 'Horizon', 'Now');
      await setField(voice.key, 'Horizon', 'Next');
      const mcp = await connect(jan, 'issues:read');
      const answer = await callTool(mcp, 'list_ideas', {});
      expect(answer.isError).toBe(false);
      const rest = await board(jan);
      const expected = groupIdeas(
        sortIdeas(rest.items, rest.view.sort, rest.fields),
        rest.view.group,
        rest.fields,
        rest.statuses,
      ).map((g) => ({ name: g.name, done: g.done, keys: g.items.map((i) => i.key) }));
      const groups = (answer.structured?.['groups'] ?? []) as {
        name: string;
        done: boolean;
        ideas: { key: string }[];
      }[];
      expect(
        groups.map((g) => ({ name: g.name, done: g.done, keys: g.ideas.map((i) => i.key) })),
      ).toEqual(expected);
      expect(groups.map((g) => g.name)).toEqual(['Now', 'Next', 'Not placed']);
      // A field's value by the field's name, in words, never two uuids.
      const row = (
        (answer.structured?.['groups'] ?? []) as {
          ideas: { key: string; customValues: object }[];
        }[]
      )
        .flatMap((g) => g.ideas)
        .find((i) => i.key === idea.key);
      expect(row?.customValues).toMatchObject({ Horizon: 'Now' });
      expect(answer.text).toContain(`Now\n${idea.key} ${idea.title}: Off track, 50% done`);
      expect(answer.text).not.toMatch(/\b\d+ (ideas?|issues?)\b/);
      expect(answer.structured?.['truncated']).toBe(false);
    });

    it('filters by names, OR within one and AND across them, and takes a group and a sort by name', async () => {
      const mcp = await connect(jan, 'issues:read');
      const answer = await callTool(mcp, 'list_ideas', {
        health: ['off_track', 'none'],
        fields: { Horizon: ['Now', 'none'] },
        group: 'stage',
        sort: 'title',
      });
      expect(answer.isError).toBe(false);
      const rest = await board(jan);
      const horizon = rest.fields.find((x) => x.name === 'Horizon');
      const now = horizon?.options.find((o) => o.label === 'Now')?.id ?? '';
      const filtered = rest.items.filter((row) =>
        ideaMatches(
          row,
          { health: ['off_track', 'none'], fields: { [horizon?.id ?? '']: [now, 'none'] } },
          rest.fields,
        ),
      );
      const expected = groupIdeas(
        sortIdeas(filtered, 'title', rest.fields),
        'stage',
        rest.fields,
        rest.statuses,
      );
      const groups = (answer.structured?.['groups'] ?? []) as {
        name: string;
        ideas: { key: string }[];
      }[];
      expect(groups.map((g) => [g.name, g.ideas.map((i) => i.key)])).toEqual(
        expected.map((g) => [g.name, g.items.map((i) => i.key)]),
      );
      expect(groups.flatMap((g) => g.ideas.map((i) => i.key))).not.toContain('IDEA-3');
    });

    it('takes "me" as the owner in any case', async () => {
      const mcp = await connect(jan, 'issues:read');
      const mine = await callTool(mcp, 'list_ideas', { owner: ['me'] });
      expect(mine.isError).toBe(false);
      for (const owner of ['Me', 'ME'])
        expect(await callTool(mcp, 'list_ideas', { owner: [owner] })).toEqual(mine);
    });

    it('takes "none" as the owner in any case', async () => {
      const mcp = await connect(jan, 'issues:read');
      const nobody = await callTool(mcp, 'list_ideas', { owner: ['none'] });
      expect(nobody.isError).toBe(false);
      for (const owner of ['None', 'NONE'])
        expect(await callTool(mcp, 'list_ideas', { owner: [owner] })).toEqual(nobody);
    });

    it('refuses a field, group or sort it does not know, naming the argument', async () => {
      const mcp = await connect(jan, 'issues:read');
      for (const [args, field] of [
        [{ fields: { Region: ['North'] } }, 'fields'],
        [{ fields: { Horizon: ['Someday'] } }, 'fields'],
        [{ group: 'Region' }, 'group'],
        [{ group: 'Goal' }, 'group'],
        [{ sort: 'Region' }, 'sort'],
        [{ stage: ['Somewhere'] }, 'stage'],
      ] as const) {
        const answer = await callTool(mcp, 'list_ideas', args);
        expect(answer.isError).toBe(true);
        expect(answer.structured?.['error']).toMatchObject({
          code: 'validation_failed',
          fields: { [field]: expect.any(String) },
        });
      }
    });

    it('answers ideas_board_not_found to a token limited away from the board', async () => {
      const dsp = (await as(f.anna).get('/projects/DSP')).body as { id: string };
      const mcp = await mcpClient(
        f.app,
        (await tokenFor(f.app, f.anna, { projectIds: [dsp.id] })).secret,
        'modern',
      );
      mcps.push(mcp);
      const answer = await callTool(mcp, 'list_ideas', {});
      expect(answer.isError).toBe(true);
      expect(errorCode(answer)).toBe('ideas_board_not_found');
      // Its get_issue on the epic says no idea: the board is not the token's to read.
      const epicAnswer = await callTool(mcp, 'get_issue', { key: epic.key });
      expect(epicAnswer.text).not.toContain('Delivers the idea');
    });

    it('lists a project’s own ideas with project, the organisation’s without, and list_projects names them as the project’s ideas', async () => {
      await as(f.anna).post('/projects/DSP/ideas').expect(201);
      await as(jan)
        .post('/projects/DSPI/issues', { title: 'Drivers swap rounds in the app' })
        .expect(201);
      const mcp = await connect(jan, 'issues:read');
      for (const project of ['DSP', 'DSPI', 'dspi']) {
        const answer = await callTool(mcp, 'list_ideas', { project });
        expect(answer.isError).toBe(false);
        expect(answer.text).toContain('DSPI-1 Drivers swap rounds in the app');
        expect(answer.text).not.toContain(idea.key);
      }
      const own = await callTool(mcp, 'list_ideas', {});
      expect(own.text).toContain(idea.key);
      expect(own.text).not.toContain('DSPI-1');
      expect(errorCode(await callTool(mcp, 'list_ideas', { project: 'NOPE' }))).toBe(
        'project_not_found',
      );
      expect(errorCode(await callTool(mcp, 'list_ideas', { project: 'FLT' }))).toBe(
        'ideas_board_not_found',
      );
      const projects = await callTool(mcp, 'list_projects', {});
      expect(projects.text).toContain("DSPI  Dispatch's ideas");
      expect(projects.text).toContain('DSP  Dispatch');
    });
  });
});
