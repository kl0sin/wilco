import type { Client } from '@modelcontextprotocol/client';
import {
  getBoardOutput,
  type Issue,
  issueSchema,
  orderPlacedSchema,
  setParentOutput,
} from '@wilco/contracts';
import { sql } from 'kysely';
import { auditRows, eventRows, one } from './support/db.js';
import { createIssue, type Fleet, startFleet } from './support/fleet.js';
import { client } from './support/http.js';
import { callTool, mcpClient, tokenFor } from './support/mcp.js';

// Epics design, "MCP and personal tokens"; plan task 1.8. Piotr, a Member of FLT, is the one caller of both channels, so REST and MCP can be compared row by row.
describe('epics over MCP', () => {
  let f: Fleet;
  let mcp: Client;
  let reader: Client;
  let driver: Issue, depot: Issue;
  const DRIVER = 'Driver app works offline in tunnels and car parks';
  const piotr = () => client(f.app, f.piotr);
  const task = (title: string) => createIssue(f, { title });
  const parentRows = async (id: string) =>
    (await eventRows(id))
      .filter((event) => event.field_key === 'parent')
      .map(({ actor_id, old_value, new_value, old_display, new_display, meta }) => ({
        actor_id,
        old_value,
        new_value,
        old_display,
        new_display,
        meta,
      }));
  const fieldsOf = (structured: Record<string, unknown> | undefined) =>
    (structured?.error as { fields?: object } | undefined)?.fields;
  const parentIdOf = async (id: string) =>
    (
      await one(
        sql<{ parent_id: string | null }>`select parent_id from issue where id = ${id}::uuid`,
      )
    ).parent_id;

  beforeAll(async () => {
    f = await startFleet();
    driver = await createIssue(f, { title: DRIVER, typeId: f.type('Epic').id });
    depot = await createIssue(f, { title: 'Depot handover', typeId: f.type('Epic').id });
    mcp = await mcpClient(
      f.app,
      (await tokenFor(f.app, f.piotr, { scope: 'issues:write' })).secret,
      'modern',
    );
    reader = await mcpClient(f.app, (await tokenFor(f.app, f.piotr)).secret, 'modern');
  });
  afterAll(async () => {
    await mcp?.close();
    await reader?.close();
    await f?.app.close();
  });

  it('offers set_parent to a write token only', async () => {
    const names = async (on: Client) => (await on.listTools()).tools.map((tool) => tool.name);
    expect(await names(mcp)).toContain('set_parent');
    expect(await names(reader)).not.toContain('set_parent');
    const set = (await mcp.listTools()).tools.find((tool) => tool.name === 'set_parent');
    expect(set?.description).toMatch(/only an epic of the same project/i);
    expect(set?.description).toMatch(/keep their place/i);
  });

  it('set_parent writes what /order writes for one caller: one key, a block, and taking out', async () => {
    const [restOne, mcpOne] = [await task('Offline queue'), await task('Offline tiles')];
    const rest = orderPlacedSchema.parse(
      (
        await piotr()
          .post('/projects/FLT/order', { keys: [restOne.key], parent: driver.key })
          .expect(200)
      ).body,
    );
    const viaMcp = await callTool(mcp, 'set_parent', { keys: [mcpOne.key], parent: driver.key });
    expect(viaMcp.isError).toBe(false);
    const ref = { key: driver.key, title: DRIVER, color: driver.epicColor };
    expect(rest.issues).toEqual([{ key: restOne.key, sprint: null, parent: ref }]);
    expect(setParentOutput.parse(viaMcp.structured).issues).toEqual([
      { key: mcpOne.key, sprint: null, parent: ref },
    ]);
    expect(viaMcp.text).toBe(`${mcpOne.key}: in ${driver.key} ${DRIVER}`);
    expect(await parentRows(mcpOne.id)).toEqual(await parentRows(restOne.id));
    const [row] = (await eventRows(mcpOne.id)).filter((event) => event.field_key === 'parent');
    expect(row).toMatchObject({ via: 'mcp', client_name: 'wilco-e2e', actor_id: f.piotr.userId });

    // A block, into another epic; then out of it. Ranks and sprints are kept.
    const restBlock = [await task('Handover sheet'), await task('Handover keys')];
    const mcpBlock = [await task('Handover badges'), await task('Handover lockers')];
    const ranks = async (issues: Issue[]) =>
      Promise.all(
        issues.map(
          async ({ id }) =>
            (await one(sql<{ rank: string }>`select rank from issue where id = ${id}::uuid`)).rank,
        ),
      );
    const before = await ranks([...restBlock, ...mcpBlock]);
    await piotr()
      .post('/projects/FLT/order', { keys: restBlock.map((i) => i.key), parent: depot.key })
      .expect(200);
    const block = await callTool(mcp, 'set_parent', {
      keys: mcpBlock.map((i) => i.key),
      parent: depot.key,
    });
    expect(block.text.split('\n')).toEqual(
      mcpBlock.map((i) => `${i.key}: in ${depot.key} Depot handover`),
    );
    for (const [n, issue] of mcpBlock.entries())
      expect(await parentRows(issue.id)).toEqual(await parentRows(restBlock[n]?.id ?? ''));
    await piotr()
      .post('/projects/FLT/order', { keys: [restBlock[0]?.key], parent: null })
      .expect(200);
    const out = await callTool(mcp, 'set_parent', { keys: [mcpBlock[0]?.key], parent: null });
    expect(out.text).toBe(`${mcpBlock[0]?.key}: no epic`);
    expect(await parentRows(mcpBlock[0]?.id ?? '')).toEqual(
      await parentRows(restBlock[0]?.id ?? ''),
    );
    expect(await ranks([...restBlock, ...mcpBlock])).toEqual(before);
    // A repeat writes nothing on either channel.
    const rows = (await parentRows(mcpBlock[1]?.id ?? '')).length;
    await callTool(mcp, 'set_parent', { keys: [mcpBlock[1]?.key], parent: depot.key });
    expect(await parentRows(mcpBlock[1]?.id ?? '')).toHaveLength(rows);
  });

  it('set_parent refuses what /order refuses, with the same field and reason, writing nothing', async () => {
    const issue = await task('Billing exports in CSV');
    const anna = client(f.app, f.anna);
    await anna.post('/projects', { key: 'HRB', name: 'Harbour', template: 'software' }).expect(201);
    const harbour = (await anna.get('/projects/HRB').expect(200)).body as {
      types: { id: string; level: string }[];
    };
    const berths = (
      await anna
        .post('/projects/HRB/issues', {
          title: 'Berth plans',
          typeId: harbour.types.find((type) => type.level === 'epic')?.id,
        })
        .expect(201)
    ).body as Issue;
    for (const body of [
      { keys: [issue.key], parent: 'FLT-999' }, // missing
      { keys: [issue.key], parent: berths.key }, // another project
      { keys: [issue.key], parent: issue.key }, // standard
      { keys: [driver.key], parent: depot.key }, // an epic as a child
      { keys: [driver.key], parent: null },
    ]) {
      const rest = (await piotr().post('/projects/FLT/order', body).expect(422)).body as {
        fields: object;
      };
      const viaMcp = await callTool(mcp, 'set_parent', body);
      expect(viaMcp.isError).toBe(true);
      expect(fieldsOf(viaMcp.structured)).toEqual(rest.fields);
    }
    expect(await parentRows(issue.id)).toEqual([]);
    expect(await parentIdOf(driver.id)).toBeNull();
  });

  it('create_issue takes parent, checked as REST checks parentId', async () => {
    const made = await callTool(mcp, 'create_issue', {
      project: 'FLT',
      title: 'Retry banner',
      parent: driver.key.toLowerCase(),
    });
    expect(made.isError).toBe(false);
    // The structured answer names the epic by key and title, the colour and ids left out.
    const { key } = (made.structured as { issue: { key: string; parent: unknown } }).issue;
    expect((made.structured as { issue: { parent: unknown } }).issue.parent).toEqual({
      key: driver.key,
      title: DRIVER,
    });
    const issue = issueSchema.parse((await piotr().get(`/issues/${key}`).expect(200)).body);
    expect([issue.parentId, issue.parent?.key]).toEqual([driver.id, driver.key]);
    expect(made.text).toContain(`Epic: ${driver.key} ${DRIVER}`);
    // The same caller over REST names the same epic by id: the same parent, and only the created row.
    const rest = issueSchema.parse(
      (
        await piotr()
          .post('/projects/FLT/issues', { title: 'Retry toast', parentId: driver.id })
          .expect(201)
      ).body,
    );
    expect(rest.parent).toEqual(issue.parent);
    expect(await parentRows(issue.id)).toEqual([]);

    const refusal = async (fields: object) => {
      const viaMcp = await callTool(mcp, 'create_issue', { project: 'FLT', title: 'x', ...fields });
      expect(viaMcp.isError).toBe(true);
      return fieldsOf(viaMcp.structured);
    };
    const restRefusal = async (body: object) =>
      (
        (
          await piotr()
            .post('/projects/FLT/issues', { title: 'x', ...body })
            .expect(422)
        ).body as {
          fields: { parentId?: string };
        }
      ).fields;
    const loose = await task('Loose task');
    expect(await refusal({ parent: 'FLT-999' })).toEqual({ parent: 'unknown' });
    expect(await restRefusal({ parentId: '019aa0c0-0000-7000-8000-0000000000fe' })).toEqual({
      parentId: 'unknown',
    });
    // An epic of another project is as unknown as a missing one, whether Piotr may see it or not.
    expect(await refusal({ parent: 'HRB-1' })).toEqual({ parent: 'unknown' });
    expect(await refusal({ parent: 'NOPE-1' })).toEqual({ parent: 'unknown' });
    expect(await refusal({ parent: loose.key })).toEqual({ parent: 'not_epic' });
    expect(await restRefusal({ parentId: loose.id })).toEqual({ parentId: 'not_epic' });
    expect(await refusal({ parent: driver.key, type: 'Epic' })).toEqual({ parent: 'epic' });
    expect(await restRefusal({ parentId: driver.id, typeId: f.type('Epic').id })).toEqual({
      parentId: 'epic',
    });
  });

  it('a token of a Viewer is refused every write of a parent, recorded once, as over REST', async () => {
    const anna = client(f.app, f.anna);
    // Private, so Piotr's role in it is the project's alone.
    await anna
      .post('/projects', {
        key: 'DPF',
        name: 'Depot floor',
        template: 'software',
        visibility: 'private',
      })
      .expect(201);
    const types = (
      (await anna.get('/projects/DPF').expect(200)).body as {
        types: { id: string; level: string }[];
      }
    ).types;
    await anna
      .post('/projects/DPF/issues', {
        title: 'Floor plan',
        typeId: types.find((type) => type.level === 'epic')?.id,
      })
      .expect(201);
    await anna.post('/projects/DPF/issues', { title: 'Forklift bay' }).expect(201);
    await anna.put(`/projects/DPF/members/${f.piotr.userId}`, { role: 'Viewer' }).expect(200);
    const denied = async (action: string, run: () => Promise<unknown>) => {
      const before = (await auditRows(action)).length;
      await run();
      const after = (await auditRows(action)).slice(before);
      expect(after).toHaveLength(1);
      expect(after[0]).toMatchObject({ outcome: 'denied', actor_id: f.piotr.userId });
    };
    await denied('issue_updated', async () => {
      const result = await callTool(mcp, 'set_parent', { keys: ['DPF-2'], parent: 'DPF-1' });
      expect([
        result.isError,
        (result.structured?.error as { code?: string } | undefined)?.code,
      ]).toEqual([true, 'forbidden']);
    });
    await denied('issue_updated', () =>
      piotr()
        .post('/projects/DPF/order', { keys: ['DPF-2'], parent: 'DPF-1' })
        .expect(403),
    );
    // The ability before the fields: an unknown parent is still a recorded 403.
    await denied('issue_created', async () => {
      const result = await callTool(mcp, 'create_issue', {
        project: 'DPF',
        title: 'x',
        parent: 'DPF-999',
      });
      expect((result.structured?.error as { code?: string } | undefined)?.code).toBe('forbidden');
    });
  });

  it('reads the epic: get_issue of a child and of an epic, search_issues with none, get_board and the history', async () => {
    const child = await task('Tunnel sync retries');
    await callTool(mcp, 'set_parent', { keys: [child.key], parent: driver.key });
    const got = await callTool(reader, 'get_issue', { key: child.key });
    expect(got.text.split('\n')).toContain(`Epic: ${driver.key} ${DRIVER}`);
    expect((got.structured as { issue: Issue }).issue.parent?.key).toBe(driver.key);
    const epic = await callTool(reader, 'get_issue', { key: driver.key });
    const lines = epic.text.split('\n');
    expect(lines.some((line) => line.startsWith('Colour:'))).toBe(false);
    expect(lines.find((line) => line.startsWith('Issues:'))).toMatch(
      /^Issues: \d+ done, \d+ in progress, \d+ to do$/,
    );
    expect(lines.some((line) => line.startsWith('Epic:'))).toBe(false);
    expect((epic.structured as { issue: Issue }).issue).toMatchObject({
      children: { done: 0, inProgress: 0 },
    });
    expect((epic.structured as { issue: Issue }).issue).not.toHaveProperty('epicColor');

    const loose = await task('No epic here');
    const none = await callTool(reader, 'search_issues', { project: 'FLT', parent: 'none' });
    const noneKeys = ((none.structured?.issues ?? []) as { key: string }[]).map((item) => item.key);
    expect(noneKeys).toContain(loose.key);
    expect(noneKeys).not.toContain(child.key);
    expect(noneKeys).not.toContain(driver.key);
    const inDriver = await callTool(reader, 'search_issues', { parent: driver.key });
    expect(
      (
        (inDriver.structured?.issues ?? []) as { key: string; parent: { key: string } | null }[]
      ).find((item) => item.key === child.key)?.parent?.key,
    ).toBe(driver.key);

    const board = await callTool(reader, 'get_board', { project: 'FLT', scope: 'open' });
    const cards = getBoardOutput.parse(board.structured).columns.flatMap((column) => column.cards);
    expect(cards.find((card) => card.key === child.key)?.epic).toBe(driver.key);
    expect(cards.find((card) => card.key === driver.key)?.epic).toBeNull();
    expect(board.text).toContain(`${child.key} · Tunnel sync retries · - · - · in ${driver.key}`);

    await callTool(mcp, 'set_parent', { keys: [child.key], parent: depot.key });
    await callTool(mcp, 'set_parent', { keys: [child.key], parent: null });
    const history = (await callTool(reader, 'get_issue_history', { key: child.key })).text;
    expect(history).toMatch(
      new RegExp(`Piotr, over MCP \\(wilco-e2e\\): took this out of ${depot.key}$`, 'm'),
    );
    expect(history).toMatch(
      new RegExp(
        `Piotr, over MCP \\(wilco-e2e\\): moved this from ${driver.key} to ${depot.key}$`,
        'm',
      ),
    );
    expect(history).toMatch(
      new RegExp(`Piotr, over MCP \\(wilco-e2e\\): set the epic to ${driver.key}$`, 'm'),
    );
  });

  it('answers a hidden project, a Viewer of an open project and an archived project as REST does', async () => {
    const anna = client(f.app, f.anna);
    // Three projects of Anna's, each with an epic (-1) and two tasks (-2, -3).
    const project = async (key: string, visibility: string) => {
      await anna
        .post('/projects', { key, name: `Depot ${key}`, template: 'software', visibility })
        .expect(201);
      const { types } = (await anna.get(`/projects/${key}`).expect(200)).body as {
        types: { id: string; level: string }[];
      };
      const epicType = types.find((type) => type.level === 'epic')?.id;
      await anna
        .post(`/projects/${key}/issues`, { title: 'Yard plan', typeId: epicType })
        .expect(201);
      for (const title of ['Gate 1', 'Gate 2'])
        await anna.post(`/projects/${key}/issues`, { title }).expect(201);
    };
    const codeOf = (result: { structured: Record<string, unknown> | undefined }) =>
      (result.structured?.error as { code?: string } | undefined)?.code;
    const counts = async () => [
      (await auditRows()).length,
      (await one(sql<{ n: number }>`select count(*)::int as n from issue_event`)).n,
    ];

    // Hidden: its epic is as unknown to create_issue as a missing key, and set_parent finds no project, as /order does; nothing is recorded or written.
    await project('SEC', 'private');
    const before = await counts();
    const asMissing = await callTool(mcp, 'create_issue', {
      project: 'FLT',
      title: 'x',
      parent: 'FLT-999',
    });
    const asHidden = await callTool(mcp, 'create_issue', {
      project: 'FLT',
      title: 'x',
      parent: 'SEC-1',
    });
    expect(asHidden.structured).toEqual(asMissing.structured);
    const rest = await piotr()
      .post('/projects/SEC/order', { keys: ['SEC-2'], parent: 'SEC-1' })
      .expect(404);
    const viaMcp = await callTool(mcp, 'set_parent', { keys: ['SEC-2'], parent: 'SEC-1' });
    expect([viaMcp.isError, codeOf(viaMcp)]).toEqual([true, (rest.body as { code: string }).code]);
    expect(await counts()).toEqual(before);

    // A Viewer of a project the organisation reads: both channels answer alike, whatever his organisation role allows.
    await project('ORG', 'organisation');
    await anna.put(`/projects/ORG/members/${f.piotr.userId}`, { role: 'Viewer' }).expect(200);
    const restAnswer = await piotr().post('/projects/ORG/order', {
      keys: ['ORG-2'],
      parent: 'ORG-1',
    });
    const mcpAnswer = await callTool(mcp, 'set_parent', { keys: ['ORG-3'], parent: 'ORG-1' });
    expect(mcpAnswer.isError).toBe(restAnswer.status !== 200);
    if (mcpAnswer.isError)
      expect(codeOf(mcpAnswer)).toBe((restAnswer.body as { code: string }).code);

    // Archived: 409 on both.
    await project('ARC', 'organisation');
    const { configVersion } = (await anna.get('/projects/ARC').expect(200)).body as {
      configVersion: number;
    };
    await anna.post('/projects/ARC/archive', { version: configVersion }).expect(200);
    const archived = await piotr()
      .post('/projects/ARC/order', { keys: ['ARC-2'], parent: 'ARC-1' })
      .expect(409);
    const viaMcpArchived = await callTool(mcp, 'set_parent', { keys: ['ARC-2'], parent: 'ARC-1' });
    expect([viaMcpArchived.isError, codeOf(viaMcpArchived)]).toEqual([
      true,
      (archived.body as { code: string }).code,
    ]);
  });

  it('update_issue takes neither a parent nor a colour', async () => {
    const issue = await task('Stop sheet header');
    for (const extra of [{ parent: driver.key }, { epicColor: 'plum' }]) {
      const result = await callTool(mcp, 'update_issue', {
        key: issue.key,
        version: issue.version,
        ...extra,
      });
      expect(result.isError).toBe(true);
    }
    expect(await parentIdOf(issue.id)).toBeNull();
    const epicNow = issueSchema.parse(
      (await piotr().get(`/issues/${driver.key}`).expect(200)).body,
    );
    const result = await callTool(mcp, 'update_issue', {
      key: driver.key,
      version: epicNow.version,
      epicColor: 'plum',
    });
    expect(result.isError).toBe(true);
    expect(
      issueSchema.parse((await piotr().get(`/issues/${driver.key}`).expect(200)).body).epicColor,
    ).toBe(driver.epicColor);
  });
});
