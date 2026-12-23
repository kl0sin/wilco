import type { Client } from '@modelcontextprotocol/client';
import {
  type CustomField,
  customFieldSchema,
  type Issue,
  projectDetailSchema,
} from '@wilco/contracts';
import { auditRows, eventRows } from './support/db.js';
import { type Fleet, startFleet } from './support/fleet.js';
import { client } from './support/http.js';
import { startBoard } from './support/ideas.js';
import { callTool, mcpClient, tokenFor } from './support/mcp.js';

// Custom values and delete over MCP (MCP fields and delete design): create_issue and update_issue take `fields` by name and go through the web's one write path; delete_issue deletes as the web's Delete does. Anna K. is the Owner, Piotr a Member.
describe('custom values and delete over MCP', () => {
  let f: Fleet;
  let anna: Client;
  let piotr: Client;
  let customer: CustomField; // select, required for Bug alone
  let platforms: CustomField; // multi-select
  let reviewer: CustomField; // person
  const as = () => client(f.app, f.anna);
  const issueOf = (result: { structured?: Record<string, unknown> | undefined }) =>
    (result.structured as { issue: Issue }).issue;
  const idOf = async (key: string) =>
    (await as().get(`/issues/${key}`).expect(200)).body.id as string;
  const define = async (body: object) =>
    customFieldSchema.parse((await as().post('/fields', body).expect(201)).body);
  const switchOn = async (field: CustomField, body: object = {}) =>
    as()
      .put(`/projects/FLT/fields/${field.id}`, {
        version: await f.version(),
        enabled: true,
        required: false,
        typeIds: null,
        ...body,
      })
      .expect(200);

  beforeAll(async () => {
    f = await startFleet();
    customer = await define({
      name: 'Customer',
      type: 'select',
      options: [
        { label: 'Northwind', color: 'st-review' },
        { label: 'Contoso', color: 'st-inqa' },
        { label: 'Old depot', color: 'st-todo' },
      ],
    });
    platforms = await define({
      name: 'Platforms',
      type: 'multi_select',
      options: [
        { label: 'iOS', color: 'st-todo' },
        { label: 'Android', color: 'st-progress' },
      ],
    });
    reviewer = await define({ name: 'Reviewer', type: 'user' });
    const due = await define({ name: 'Due', type: 'date' });
    const hours = await define({ name: 'Estimate hours', type: 'number' });
    const note = await define({ name: 'Release note', type: 'text' });
    const design = await define({ name: 'Needs design', type: 'checkbox' });
    await switchOn(customer, { required: true, typeIds: [f.type('Bug').id] });
    for (const field of [platforms, reviewer, due, hours, note, design]) await switchOn(field);
    // A retired option: Old depot.
    customer = customFieldSchema.parse(
      (
        await as()
          .patch(`/fields/${customer.id}`, {
            version: customer.version,
            options: customer.options.map(({ id, label, color }) => ({
              id,
              label,
              color,
              retired: label === 'Old depot',
            })),
          })
          .expect(200)
      ).body,
    );
    anna = await mcpClient(
      f.app,
      (await tokenFor(f.app, f.anna, { scope: 'issues:write' })).secret,
      'modern',
    );
    piotr = await mcpClient(
      f.app,
      (await tokenFor(f.app, f.piotr, { scope: 'issues:write' })).secret,
      'modern',
    );
  });
  afterAll(async () => {
    await anna?.close();
    await piotr?.close();
    await f?.app.close();
  });

  describe('fields', () => {
    it('sets every kind on create, by name in any case, as words in the answer, with no row beyond created', async () => {
      const made = await callTool(anna, 'create_issue', {
        project: 'FLT',
        title: 'Route list loses its place',
        type: 'Bug',
        fields: {
          customer: 'northwind',
          Platforms: ['iOS', 'android'],
          Reviewer: 'piotr@example.com',
          Due: '2026-12-20',
          'Estimate hours': 6.5,
          'Release note': 'Keeps the place.',
          'Needs design': true,
        },
      });
      expect(made.isError).toBe(false);
      expect(issueOf(made).customValues).toEqual({
        Customer: 'Northwind',
        Platforms: 'iOS, Android',
        Reviewer: 'Piotr',
        Due: '2026-12-20',
        'Estimate hours': '6.5',
        'Release note': 'Keeps the place.',
        'Needs design': 'yes',
      });
      expect(made.text).toContain('Customer: Northwind');
      const id = await idOf(issueOf(made).key);
      expect((await eventRows(id)).map((row) => row.kind)).toEqual(['created']);
      // REST reads the same values back, by id.
      const rest = (
        await as()
          .get(`/issues/${issueOf(made).key}`)
          .expect(200)
      ).body;
      expect(rest.customValues[reviewer.id]).toBe(f.piotr.userId);
      expect(rest.customValues[platforms.id]).toHaveLength(2);
    });

    it('takes an id from find_users in upper case as that person, for a person field and an assignee', async () => {
      const upper = f.piotr.userId.toUpperCase();
      const made = await callTool(anna, 'create_issue', {
        project: 'FLT',
        title: 'Dock door sensor drops out',
        type: 'Task',
        assignee: upper,
        fields: { Reviewer: upper },
      });
      expect(made.isError).toBe(false);
      expect(issueOf(made).customValues).toEqual({ Reviewer: 'Piotr' });
      expect(issueOf(made).assignee).toEqual({ id: f.piotr.userId, name: 'Piotr' });
      const changed = await callTool(anna, 'update_issue', {
        key: issueOf(made).key,
        version: issueOf(made).version,
        fields: { Reviewer: f.anna.userId.toUpperCase() },
      });
      expect(changed.isError).toBe(false);
      const rest = (
        await as()
          .get(`/issues/${issueOf(made).key}`)
          .expect(200)
      ).body;
      expect(rest.customValues[reviewer.id]).toBe(f.anna.userId);
      const found = await callTool(anna, 'search_issues', { project: 'FLT', assignee: upper });
      expect(found.isError).toBe(false);
      expect(found.text).toContain(issueOf(made).key);
    });

    it('changes and clears on update, one history row each, and names the fields it changed', async () => {
      const issue = issueOf(
        await callTool(anna, 'create_issue', {
          project: 'FLT',
          title: 'Depot gate camera',
          fields: { Platforms: 'iOS', Reviewer: 'Me' },
        }),
      );
      // "me" in any case, as assignee takes it.
      expect(issue.customValues.Reviewer).toBe('Anna K.');
      const updated = await callTool(anna, 'update_issue', {
        key: issue.key,
        version: issue.version,
        priority: 'high',
        fields: { platforms: null, REVIEWER: 'Piotr', 'Release note': 'Camera back.' },
      });
      expect(updated.text).toBe(
        `Updated ${issue.key} to version 2: priority, Platforms, Reviewer, Release note.`,
      );
      expect(issueOf(updated).customValues).toEqual({
        Reviewer: 'Piotr',
        'Release note': 'Camera back.',
      });
      const rows = (await eventRows(await idOf(issue.key))).slice(1);
      expect(rows.map((row) => row.field_key)).toEqual([
        'priority',
        platforms.id,
        reviewer.id,
        expect.any(String),
      ]);
      expect(new Set(rows.map((row) => row.via))).toEqual(new Set(['mcp']));
    });

    it('refuses a wrong name or value with what it takes, and writes nothing', async () => {
      const issue = issueOf(
        await callTool(anna, 'create_issue', { project: 'FLT', title: 'Yard map', type: 'Bug' }),
      );
      const before = (await eventRows()).length;
      const said = async (args: object) => {
        const result = await callTool(anna, 'update_issue', {
          key: issue.key,
          version: issue.version,
          ...args,
        });
        expect(result.isError).toBe(true);
        return result.text;
      };
      expect(await said({ fields: { Cost: 3 } })).toBe(
        'Fleet has no field "Cost" for the type Bug. Its fields there: Customer, Platforms, Reviewer, Due, Estimate hours, Release note, Needs design.',
      );
      expect(await said({ fields: { Customer: 'Soon' } })).toBe(
        '"Soon" is not an option of Customer. Customer takes one of: Northwind, Contoso.',
      );
      // A retired option the issue does not hold: the service refuses, the words name the live ones.
      expect(await said({ fields: { Customer: 'Old depot' } })).toBe(
        'Customer takes one of: Northwind, Contoso.',
      );
      expect(await said({ fields: { 'Estimate hours': 'six', Due: '2026-02-30' } })).toBe(
        'Due takes a date as YYYY-MM-DD. Estimate hours takes a number.',
      );
      expect(await said({ fields: { customer: 'Contoso', Customer: 'Northwind' } })).toBe(
        'Customer is named twice.',
      );
      // A built-in field refused with a custom one: both are said, the custom field's own sentence first.
      expect(
        await said({
          assignee: '019aa0c0-0000-7000-8000-0000000000ff',
          fields: { Due: '2026-02-30' },
        }),
      ).toBe('Due takes a date as YYYY-MM-DD. Also not valid: assignee.');
      // Each field is named once in the words; the structured answer still names them all.
      const mixed = await callTool(anna, 'update_issue', {
        key: issue.key,
        version: issue.version,
        assignee: '019aa0c0-0000-7000-8000-0000000000ff',
        fields: { Due: '2026-02-30' },
      });
      expect(Object.keys((mixed.structured as { error: { fields: object } }).error.fields)).toEqual(
        ['assignee', 'fields.Due'],
      );
      expect(await said({ fields: { Reviewer: 'Nobody Here' } })).toMatch(
        /^No one named "Nobody Here" can be chosen here\./,
      );
      // Clearing a required field.
      const set = issueOf(
        await callTool(anna, 'update_issue', {
          key: issue.key,
          version: issue.version,
          fields: { Customer: 'Contoso' },
        }),
      );
      const before2 = (await eventRows()).length;
      expect(before2).toBe(before + 1);
      const cleared = await callTool(anna, 'update_issue', {
        key: issue.key,
        version: set.version,
        fields: { Customer: null },
      });
      expect(cleared.text).toBe('Customer is required on this issue and cannot be cleared.');
      // Customer is shown for Bug alone.
      expect(
        (
          await callTool(anna, 'create_issue', {
            project: 'FLT',
            title: 'x',
            fields: { Customer: 'Contoso' },
          })
        ).text,
      ).toBe(
        'Fleet has no field "Customer" for the type Task. Its fields there: Platforms, Reviewer, Due, Estimate hours, Release note, Needs design.',
      );
      expect((await eventRows()).length).toBe(before2);
    });

    it('clears with blank text whatever the kind, a multi-select and a select included', async () => {
      const issue = issueOf(
        await callTool(anna, 'create_issue', {
          project: 'FLT',
          title: 'Gate log',
          type: 'Bug',
          fields: { Customer: 'Contoso', Platforms: ['iOS'], 'Release note': 'Gate log back.' },
        }),
      );
      const cleared = await callTool(anna, 'update_issue', {
        key: issue.key,
        version: issue.version,
        fields: { Platforms: '', 'Release note': '   ' },
      });
      expect(cleared.isError).toBe(false);
      expect(issueOf(cleared).customValues).toEqual({ Customer: 'Contoso' });
      // A required select sent as blank is a clear, refused as one.
      const blank = await callTool(anna, 'update_issue', {
        key: issue.key,
        version: issueOf(cleared).version,
        fields: { Customer: '  ' },
      });
      expect(blank.text).toBe('Customer is required on this issue and cannot be cleared.');
    });

    it('names a person who cannot read the project', async () => {
      await as()
        .post('/projects', {
          key: 'DPF',
          name: 'Depot floor',
          template: 'software',
          visibility: 'private',
        })
        .expect(201);
      const config = (await as().get('/projects/DPF/settings').expect(200)).body.project
        .configVersion as number;
      await as()
        .put(`/projects/DPF/fields/${reviewer.id}`, {
          version: config,
          enabled: true,
          required: false,
          typeIds: null,
        })
        .expect(200);
      const refused = await callTool(anna, 'create_issue', {
        project: 'DPF',
        title: 'Forklift bay lights',
        fields: { Reviewer: 'Piotr' },
      });
      expect(refused.text).toBe('Piotr cannot read Depot floor.');
    });

    it('takes the live option of a label a retired one shares', async () => {
      const now = customFieldSchema.parse(
        (await as().get('/fields').expect(200)).body.find((x: CustomField) => x.id === customer.id),
      );
      await as()
        .patch(`/fields/${customer.id}`, {
          version: now.version,
          options: [
            ...now.options.map(({ id, label, color, retired }) => ({ id, label, color, retired })),
            { label: 'Old depot', color: 'st-done', retired: false },
          ],
        })
        .expect(200);
      const made = await callTool(anna, 'create_issue', {
        project: 'FLT',
        title: 'Old depot scanner',
        type: 'Bug',
        fields: { Customer: 'old depot' },
      });
      expect(made.isError).toBe(false);
      expect(issueOf(made).customValues).toEqual({ Customer: 'Old depot' });
    });

    it('keeps the retired option the issue holds when two retired ones share its label, and says when every option is retired', async () => {
      // North gate retired, then a second North gate: the issue takes it, and it is retired too.
      let yard = await define({
        name: 'Yard gate',
        type: 'select',
        options: [{ label: 'North gate', color: 'st-todo' }],
      });
      await switchOn(yard);
      const patch = async (options: object[]) =>
        (yard = customFieldSchema.parse(
          (await as().patch(`/fields/${yard.id}`, { version: yard.version, options }).expect(200))
            .body,
        ));
      const [first] = yard.options;
      if (!first) throw new Error('Yard gate has no option.');
      await patch([
        { id: first.id, label: 'North gate', color: 'st-todo', retired: true },
        { label: 'North gate', color: 'st-done', retired: false },
      ]);
      const made = issueOf(
        await callTool(anna, 'create_issue', {
          project: 'FLT',
          title: 'Gate scanner',
          fields: { 'Yard gate': 'North gate' },
        }),
      );
      await patch(
        yard.options.map(({ id, label, color }) => ({ id, label, color, retired: true })),
      );
      const kept = await callTool(anna, 'update_issue', {
        key: made.key,
        version: made.version,
        title: 'Gate scanner at night',
        fields: { 'Yard gate': 'North gate' },
      });
      expect([kept.isError, kept.text.split('\n')[0]]).toEqual([
        false,
        `Updated ${made.key} to version ${made.version + 1}: title, Yard gate.`,
      ]);
      expect(issueOf(kept).customValues['Yard gate']).toBe('North gate (retired)');
      const none = await callTool(anna, 'create_issue', {
        project: 'FLT',
        title: 'Gate light',
        fields: { 'Yard gate': 'South gate' },
      });
      expect(none.text).toBe(
        'Every option of Yard gate is retired. An Owner or Admin can restore one or add one in the app.',
      );
    });

    it("sets an idea's Horizon, Impact, Effort and Area, and get_project_schema lists them with their options", async () => {
      await startBoard(f);
      const schema = await callTool(anna, 'get_project_schema', { project: 'IDEA' });
      expect(schema.text).toContain('Horizon (select: Now, Next, Later; for Idea)');
      expect(schema.text).toContain('Area (select; for Idea)');
      // Area starts with no options.
      const none = await callTool(anna, 'create_issue', {
        project: 'IDEA',
        title: 'Live tracking for the yard',
        fields: { Area: 'Depot floor' },
      });
      expect(none.text).toBe('Area has no options yet. Add them in the app first.');
      const ideas = projectDetailSchema.parse((await as().get('/projects/IDEA').expect(200)).body);
      const area = ideas.fields.find((field) => field.name === 'Area');
      if (!area) throw new Error('The board has no Area.');
      const field = customFieldSchema.parse(
        (await as().get('/fields').expect(200)).body.find((x: CustomField) => x.id === area.id),
      );
      await as()
        .patch(`/ideas/fields/${area.id}`, {
          version: field.version,
          options: [{ label: 'Depot floor', color: 'st-todo', retired: false }],
        })
        .expect(200);
      const idea = await callTool(anna, 'create_issue', {
        project: 'IDEA',
        title: 'Live tracking for the yard',
        fields: { Horizon: 'Next', Impact: 'High', Effort: 'low', Area: 'Depot floor' },
      });
      expect(idea.isError).toBe(false);
      expect(issueOf(idea).customValues).toMatchObject({
        Horizon: 'Next',
        Impact: 'High',
        Effort: 'Low',
        Area: 'Depot floor',
      });
      const later = await callTool(anna, 'update_issue', {
        key: issueOf(idea).key,
        version: issueOf(idea).version,
        fields: { Horizon: 'Now', Effort: null },
      });
      expect(issueOf(later).customValues).toMatchObject({ Horizon: 'Now', Impact: 'High' });
      expect(issueOf(later).customValues).not.toHaveProperty('Effort');
    });
  });

  describe('delete_issue', () => {
    it("deletes as the web's Delete, refuses a stale version, answers a repeat alike, and an Admin restores it", async () => {
      const issue = issueOf(
        await callTool(anna, 'create_issue', { project: 'FLT', title: 'Made twice' }),
      );
      const id = await idOf(issue.key);
      const stale = await callTool(anna, 'delete_issue', { key: issue.key, version: 2 });
      expect(stale.structured).toMatchObject({
        error: { code: 'version_conflict', version: 1 },
      });
      const gone = await callTool(anna, 'delete_issue', {
        key: issue.key.toLowerCase(),
        version: 1,
      });
      expect(gone).toEqual({
        isError: false,
        text: `Deleted ${issue.key}. A project Admin can restore it in Settings › Deleted issues.`,
        structured: { key: issue.key, deleted: true },
      });
      const again = await callTool(anna, 'delete_issue', { key: issue.key, version: 1 });
      expect(again.isError).toBe(false);
      expect((await eventRows(id)).map((row) => [row.kind, row.via])).toEqual([
        ['created', 'mcp'],
        ['deleted', 'mcp'],
      ]);
      expect((await callTool(anna, 'get_issue', { key: issue.key })).structured).toMatchObject({
        error: { code: 'issue_not_found' },
      });
      // Restorable in Settings › Deleted issues, as any deleted issue.
      const list = (await as().get('/projects/FLT/deleted-issues').expect(200)).body;
      expect(list.items[0]).toMatchObject({ key: issue.key, restorable: true });
      await as().post(`/issues/${issue.key}/restore`).expect(200);
    });

    it('lets a Member delete where a binding makes them Admin, and refuses them elsewhere with one denied entry', async () => {
      await as()
        .post('/projects', { key: 'DSP', name: 'Dispatch', template: 'software' })
        .expect(201);
      await as().put(`/projects/DSP/members/${f.piotr.userId}`, { role: 'Admin' }).expect(200);
      const theirs = issueOf(
        await callTool(anna, 'create_issue', { project: 'DSP', title: 'Stop list twice' }),
      );
      const gone = await callTool(piotr, 'delete_issue', { key: theirs.key, version: 1 });
      expect([gone.isError, gone.structured]).toEqual([false, { key: theirs.key, deleted: true }]);
      const elsewhere = issueOf(
        await callTool(anna, 'create_issue', { project: 'FLT', title: 'Not theirs' }),
      );
      const before = (await auditRows()).length;
      const refused = await callTool(piotr, 'delete_issue', { key: elsewhere.key, version: 1 });
      expect(refused.structured).toMatchObject({ error: { code: 'forbidden' } });
      expect(
        (await auditRows()).slice(before).map((e) => [e.action, e.outcome, e.details]),
      ).toEqual([['issue_deleted', 'denied', { key: elsewhere.key }]]);
    });

    it('refuses a Member as REST refuses, with the same audit entry, and writes nothing', async () => {
      const issue = issueOf(
        await callTool(anna, 'create_issue', { project: 'FLT', title: 'Ramp lights flicker' }),
      );
      const id = await idOf(issue.key);
      const before = (await auditRows()).length;
      const refused = await callTool(piotr, 'delete_issue', { key: issue.key, version: 1 });
      expect(refused.isError).toBe(true);
      expect(refused.structured).toMatchObject({ error: { code: 'forbidden' } });
      expect(refused.text).toBe(
        "Only the project's Admins can delete its issues. Your token or your role does not allow this.",
      );
      expect(
        (await auditRows()).slice(before).map((e) => [e.action, e.outcome, e.target_id, e.details]),
      ).toEqual([['issue_deleted', 'denied', id, { key: issue.key }]]);
      expect((await eventRows(id)).map((row) => row.kind)).toEqual(['created']);
    });

    it('is not offered to a read token', async () => {
      const read = await mcpClient(
        f.app,
        (await tokenFor(f.app, f.anna, { scope: 'issues:read' })).secret,
        'modern',
      );
      try {
        const { tools } = await read.listTools();
        expect(tools.map((tool) => tool.name)).not.toContain('delete_issue');
      } finally {
        await read.close();
      }
    });
  });
});
