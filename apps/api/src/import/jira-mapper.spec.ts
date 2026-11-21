import { FLEET } from '../../test/support/fake-jira.js';
import {
  accountsOf,
  accountsOfRun,
  jiraTime,
  type MapContext,
  type Mapped,
  mapIssue,
  type ProjectShape,
  UNKNOWN_ACCOUNT,
  UNKNOWN_NAME,
} from './jira-mapper.js';
import { jiraHistorySchema, type JiraIssue, jiraIssueSchema } from './jira-types.js';

const ANNA = '712020:0f6a1c9e-3b1d-4c2a-9a51-anna00000001';
const PIOTR = '712020:2a8b7c66-4d3e-4f1a-9b0c-piot00000002';
const JAN = '712020:9d3e4f55-1c2b-4a6d-8e7f-jans00000003';
const TOM = '712020:5c7e2b10-8a44-4e0f-b3d2-tomr00000004';
const BOT = '557058:f0000000-0000-4000-8000-automation01';
const SHAPE: ProjectShape = {
  key: 'FLT',
  types: [
    { id: 'ty-task', name: 'Task', level: 'standard' },
    { id: 'ty-bug', name: 'Bug', level: 'standard' },
    { id: 'ty-epic', name: 'Epic', level: 'epic' },
  ],
  statuses: [
    { id: 'st-todo', name: 'To do', category: 'todo', resolutions: [] },
    { id: 'st-reopened', name: 'Reopened', category: 'todo', resolutions: [] },
    { id: 'st-progress', name: 'In progress', category: 'in_progress', resolutions: [] },
    { id: 'st-review', name: 'Code review', category: 'in_progress', resolutions: [] },
    { id: 'st-done', name: 'Done', category: 'done', resolutions: [] },
    {
      id: 'st-closed',
      name: 'Closed',
      category: 'done',
      resolutions: ['Duplicate', "Won't do", 'No repro'],
    },
  ],
};
const PEOPLE = new Map([
  [ANNA, 'u-anna'],
  [PIOTR, 'u-piotr'],
  [JAN, 'u-jan'],
  [TOM, 'u-tom'],
  [BOT, 'u-bot'],
  [UNKNOWN_ACCOUNT, 'u-unknown'],
]);
const CONTEXT: MapContext = {
  source: 'jira:jira.example.net',
  project: SHAPE,
  people: PEOPLE,
  sizeField: 'customfield_10016',
};
const issueOf = (key: string) => {
  const raw = FLEET.issues.find((i) => i.key === key);
  if (!raw) throw new Error(key);
  return {
    issue: jiraIssueSchema.parse(raw),
    histories: (FLEET.changelogs[raw.id] ?? []).map((h) => jiraHistorySchema.parse(h)),
  };
};
const mapped = (key: string, context = CONTEXT): Mapped => {
  const { issue, histories } = issueOf(key);
  const result = mapIssue(issue, histories, context);
  if ('skipped' in result) throw new Error(`${key} was skipped`);
  return result;
};

describe('jiraTime', () => {
  it('reads any offset as UTC, keeps milliseconds, and refuses what does not parse', () => {
    expect(jiraTime('2026-03-02T09:14:05.123+0000')).toBe('2026-03-02T09:14:05.123Z');
    expect(jiraTime('2026-02-24T10:00:00.000+0100')).toBe('2026-02-24T09:00:00.000Z');
    expect(jiraTime('2026-02-24T10:00:00.000-0530')).toBe('2026-02-24T15:30:00.000Z');
    expect(jiraTime('2026-02-24T10:00:00.000Z')).toBe('2026-02-24T10:00:00.000Z');
    expect(jiraTime('yesterday')).toBeNull();
  });
  it('refuses a time that does not exist instead of moving it to another day', () => {
    for (const text of [
      '2026-02-30T00:00:00.000+0000',
      '2026-02-29T00:00:00.000+0000',
      '2026-13-01T00:00:00.000+0000',
      '2026-03-01T24:00:00.000+0000',
      '2026-03-01T10:60:00.000+0000',
      '2026-03-01T10:00:60.000+0000',
    ])
      expect(jiraTime(text), text).toBeNull();
    expect(jiraTime('2028-02-29T23:59:59.999-0100')).toBe('2028-03-01T00:59:59.999Z');
  });
});

describe('accountsOf', () => {
  it('collects every account by id, marks apps, and names a missing author', () => {
    const { issue, histories } = issueOf('FLT-5');
    expect(accountsOf(issue, histories)).toEqual(
      new Map([
        [ANNA, { name: 'Anna K.', app: false }],
        [BOT, { name: 'Automation for Jira', app: true }],
        [UNKNOWN_ACCOUNT, { name: UNKNOWN_NAME, app: false }],
      ]),
    );
  });
  it('takes accounts from assignee items too, with the name they had then', () => {
    const { issue, histories } = issueOf('FLT-7');
    expect([...accountsOf(issue, histories).keys()].sort()).toEqual([ANNA, JAN, PIOTR, TOM].sort());
  });
  it('names the unknown account for an issue with neither reporter nor creator', () => {
    const { issue } = issueOf('FLT-1');
    expect(
      accountsOf({ ...issue, fields: { ...issue.fields, reporter: null } }, []).get(
        UNKNOWN_ACCOUNT,
      ),
    ).toEqual({ name: UNKNOWN_NAME, app: false });
  });
  it('prefers the name an account has now to the name an item gave it then', () => {
    const { issue, histories } = issueOf('FLT-2');
    const renamed = histories.map((h) => ({
      ...h,
      items: h.items.map((i) => (i.field === 'assignee' ? { ...i, toString: 'Tom Old-Name' } : i)),
    }));
    expect(accountsOf(issue, renamed).get(TOM)?.name).toBe('Tom R.');
  });
  // Decision 16's two passes hold over the whole run: an early issue naming Tom only by an old assignee item must not give him that old name (review finding).
  it('prefers a user object anywhere in the run to an assignee item of an earlier issue', () => {
    const first = issueOf('FLT-1');
    const old = jiraHistorySchema.parse({
      id: '19001',
      author: null,
      created: '2026-02-24T10:00:00.000+0000',
      items: [
        {
          field: 'assignee',
          fieldtype: 'jira',
          fieldId: 'assignee',
          from: null,
          fromString: null,
          to: TOM,
          toString: 'Tom Rogers',
        },
      ],
    });
    const run = [{ issue: first.issue, histories: [old] }, issueOf('FLT-2')];
    expect(accountsOfRun(run).get(TOM)).toEqual({ name: 'Tom R.', app: false });
    expect(accountsOfRun(run).get(UNKNOWN_ACCOUNT)).toEqual({ name: UNKNOWN_NAME, app: false });
  });
});

describe('mapIssue', () => {
  it('maps FLT-7 to the issue as it is now, with its original times and people', () => {
    expect(mapped('FLT-7').issue).toEqual({
      externalId: '10042',
      number: 7,
      title: 'Sync berth schedule from Harbour every 15 minutes',
      description: expect.stringMatching(/^## Why\n\nBerth times in Fleet are \*\*often stale\*\*/),
      typeId: 'ty-task',
      statusId: 'st-done',
      resolution: null, // "Done" is not on the list of Done, which has none
      resolvedAt: '2026-03-09T16:40:12.004Z',
      priority: 'high',
      labels: ['backend', 'harbour-sync'],
      size: null, // 3 story points: decision 14
      reporterId: 'u-anna',
      assigneeId: 'u-tom',
      createdAt: '2026-03-02T09:14:05.123Z',
      updatedAt: '2026-03-09T16:40:12.004Z',
    });
  });

  it('writes one event per item it has a home for, oldest first, one request per Jira change', () => {
    const { events } = mapped('FLT-7');
    expect(events.map((e) => [e.request, e.externalId, e.kind, e.field])).toEqual([
      ['10042:created', '10042:created', 'created', null],
      ['10201', '10201:0', 'transitioned', 'status'],
      ['10201', '10201:1', 'field_changed', 'assignee'],
      ['10202', '10202:0', 'field_changed', 'description'],
      ['10202', '10202:1', 'field_changed', 'size'],
      ['10203', '10203:0', 'field_changed', 'labels'],
      ['10203', '10203:1', 'field_changed', 'priority'],
      ['10204', '10204:0', 'field_changed', 'title'], // 10204:1 is Sprint: no home
      ['10205', '10205:0', 'field_changed', 'assignee'],
      ['10206', '10206:0', 'transitioned', 'status'],
      ['10206', '10206:1', 'field_changed', 'resolution'],
    ]);
    expect(events[0]).toEqual({
      externalId: '10042:created',
      request: '10042:created',
      occurredAt: '2026-03-02T09:14:05.123Z',
      actorId: 'u-anna',
      kind: 'created',
      field: null,
      oldValue: null,
      newValue: null,
      oldDisplay: null,
      newDisplay: null,
      meta: {},
    });
    expect(events.find((e) => e.externalId === '10201:0')).toMatchObject({
      occurredAt: '2026-03-02T09:30:00.500Z',
      actorId: 'u-anna',
      oldValue: 'st-todo',
      newValue: 'st-progress',
      oldDisplay: 'To do',
      newDisplay: 'In progress',
    });
    expect(events.find((e) => e.externalId === '10201:1')).toMatchObject({
      oldValue: null,
      newValue: 'u-piotr',
      oldDisplay: null,
      newDisplay: null,
    });
    expect(events.find((e) => e.externalId === '10203:0')).toMatchObject({
      oldValue: ['backend'],
      newValue: ['backend', 'harbour-sync'],
      oldDisplay: 'backend',
      newDisplay: 'backend, harbour-sync',
    });
    expect(events.find((e) => e.externalId === '10203:1')).toMatchObject({
      oldValue: 'medium',
      newValue: 'high',
      oldDisplay: 'medium',
      newDisplay: 'high',
    });
    expect(events.find((e) => e.externalId === '10204:0')).toMatchObject({
      actorId: 'u-jan',
      oldValue: 'Sync berth schedule from Harbour',
      newDisplay: 'Sync berth schedule from Harbour every 15 minutes',
    });
  });

  it('keeps what it cannot map as display text, and says so', () => {
    const { events, findings } = mapped('FLT-7');
    expect(events.find((e) => e.externalId === '10202:0')).toMatchObject({
      oldValue: 'Berth times are often stale.',
      oldDisplay: null,
      newDisplay: null,
      meta: { format: 'jira_text' },
    });
    expect(events.find((e) => e.externalId === '10202:1')).toMatchObject({
      oldValue: null,
      newValue: null,
      oldDisplay: null,
      newDisplay: '3',
    });
    expect(events.find((e) => e.externalId === '10206:1')).toMatchObject({
      oldValue: null,
      newValue: null,
      oldDisplay: null,
      newDisplay: 'Done',
    });
    expect(findings).toEqual(
      expect.arrayContaining([
        { kind: 'unmapped', field: 'resolution', value: 'Done' },
        { kind: 'unmapped', field: 'size', value: '3' },
        { kind: 'display_only', field: 'size' },
        { kind: 'display_only', field: 'resolution' },
        { kind: 'description_text' },
        { kind: 'ignored_field', field: 'Sprint' },
      ]),
    );
  });

  it('never stores a name, an email or an account id in meta', () => {
    for (const key of ['FLT-1', 'FLT-2', 'FLT-3', 'FLT-5', 'FLT-7'])
      for (const event of mapped(key).events) {
        const text = JSON.stringify(event.meta);
        for (const forbidden of ['Anna', 'Piotr', 'Jan', 'Tom', '@', '712020', '557058'])
          expect(text, key).not.toContain(forbidden);
      }
  });

  it('falls back to the first status of the category and the first standard type, and keeps the Jira name in history', () => {
    const { issue, events, findings } = mapped('FLT-3');
    expect(issue).toMatchObject({
      typeId: 'ty-task',
      statusId: 'st-progress',
      priority: 'highest',
      assigneeId: 'u-jan',
      labels: ['harbour', 'planning'],
    });
    expect(events.find((e) => e.externalId === '10102:0')).toMatchObject({
      kind: 'transitioned',
      oldValue: 'st-todo',
      newValue: null,
      oldDisplay: 'To do',
      newDisplay: 'Blocked',
    });
    expect(events.map((e) => e.externalId)).toEqual(['10003:created', '10102:0', '10102:2']); // 10102:1 is Rank
    // A type is an id field of history(): the unmapped side is display text only, never Jira's id or name as a value.
    expect(events.find((e) => e.externalId === '10102:2')).toEqual(
      expect.objectContaining({
        kind: 'field_changed',
        field: 'type',
        oldValue: 'ty-task',
        newValue: null,
        oldDisplay: 'Task',
        newDisplay: 'Story',
      }),
    );
    expect(findings).toEqual(
      expect.arrayContaining([
        { kind: 'unmapped', field: 'status', value: 'Blocked' },
        { kind: 'unmapped', field: 'type', value: 'Story' },
        { kind: 'display_only', field: 'type' },
        { kind: 'ignored_field', field: 'Rank' },
        { kind: 'parent_skipped' },
      ]),
    );
  });

  it('credits the creation to the creator and the issue to the reporter', () => {
    const { issue, events } = mapped('FLT-2');
    expect(issue.reporterId).toBe('u-piotr');
    expect(events[0]).toMatchObject({ kind: 'created', actorId: 'u-anna' });
    const { issue: raw, histories } = issueOf('FLT-1');
    expect(
      mapIssue({ ...raw, fields: { ...raw.fields, reporter: null } }, histories, CONTEXT),
    ).toMatchObject({ issue: { reporterId: 'u-unknown' }, events: [{ actorId: 'u-unknown' }] });
  });

  it('never leaves an issue in a status with resolutions without one of them', () => {
    const { issue, histories } = issueOf('FLT-5');
    const closed = (resolution: JiraIssue['fields']['resolution']) =>
      mapIssue({ ...issue, fields: { ...issue.fields, resolution } }, histories, CONTEXT);
    expect(closed({ name: 'Fixed' })).toMatchObject({
      issue: { statusId: 'st-done', resolution: null, resolvedAt: '2026-03-01T15:00:00.000Z' },
      findings: expect.arrayContaining([
        { kind: 'unmapped', field: 'resolution', value: 'Fixed' },
        { kind: 'unmapped', field: 'status', value: 'Closed' },
      ]),
    });
    expect(closed(null)).toMatchObject({
      issue: { statusId: 'st-done', resolution: null },
      findings: expect.arrayContaining([
        { kind: 'unmapped', field: 'resolution', value: '(none)' },
      ]),
    });
    const noPlainDone = {
      ...CONTEXT,
      project: { ...SHAPE, statuses: SHAPE.statuses.filter((s) => s.id !== 'st-done') },
    };
    expect(
      mapIssue(
        { ...issue, fields: { ...issue.fields, resolution: { name: 'Fixed' } } },
        histories,
        noPlainDone,
      ),
    ).toEqual({ skipped: [{ kind: 'skipped_issue', value: 'FLT-5' }] });
  });

  it('removes what PostgreSQL cannot store, and cuts by code points', () => {
    const { issue, histories } = issueOf('FLT-7');
    const odd = histories.map((h) =>
      h.id === '10204'
        ? {
            ...h,
            items: h.items.map((i) =>
              i.field === 'summary' ? { ...i, toString: 'Sync\u0000 berths \ud800' } : i,
            ),
          }
        : h,
    );
    const result = mapIssue(
      { ...issue, fields: { ...issue.fields, summary: `${'🚢'.repeat(300)}\u0000` } },
      odd,
      CONTEXT,
    ) as Mapped;
    expect(result.issue.title).toBe('🚢'.repeat(255));
    expect(result.events.find((e) => e.externalId === '10204:0')).toMatchObject({
      newValue: 'Sync berths �',
      newDisplay: 'Sync berths �',
    });
    expect(JSON.stringify(result)).not.toContain('\\u0000');
    expect(result.findings).toEqual(expect.arrayContaining([{ kind: 'cut', field: 'title' }]));
  });

  it('maps a resolution on the status list in its own spelling, and an unknown priority to medium', () => {
    const { issue, events, findings } = mapped('FLT-5');
    expect(issue).toMatchObject({
      typeId: 'ty-epic',
      statusId: 'st-closed',
      resolution: "Won't do",
      resolvedAt: '2026-03-01T15:00:00.000Z',
      priority: 'medium',
    });
    expect(events.find((e) => e.externalId === '10103:0')).toMatchObject({
      actorId: 'u-bot',
      oldValue: 'medium',
      newValue: null,
      newDisplay: 'Critical',
    });
    expect(events.find((e) => e.externalId === '10104:1')).toMatchObject({
      actorId: 'u-unknown',
      newValue: "Won't do",
      newDisplay: "Won't do",
    });
    expect(findings).toEqual(
      expect.arrayContaining([
        { kind: 'unmapped', field: 'priority', value: 'Critical' },
        { kind: 'missing_author' },
      ]),
    );
  });

  it('notices when the changelog does not land on the current value', () => {
    expect(mapped('FLT-2').findings).toContainEqual({ kind: 'replay_mismatch', field: 'priority' }); // the changelog ends at Low, Jira says High
    expect(mapped('FLT-7').findings.filter((f) => f.kind === 'replay_mismatch')).toEqual([]);
  });

  it('reads a creation time in another offset as UTC', () => {
    expect(mapped('FLT-2').issue.createdAt).toBe('2026-02-24T09:00:00.000Z');
  });

  it('maps a size option, and only XS to XL', () => {
    const { issue, histories } = issueOf('FLT-1');
    const withSize = (value: unknown) =>
      mapIssue(
        { ...issue, fields: { ...issue.fields, customfield_10016: value } },
        histories,
        CONTEXT,
      );
    expect(withSize({ id: '1', value: 'm' })).toMatchObject({ issue: { size: 'M' } });
    expect(withSize({ id: '1', value: 'XXL' })).toMatchObject({
      issue: { size: null },
      findings: expect.arrayContaining([{ kind: 'unmapped', field: 'size', value: 'XXL' }]),
    });
    expect(
      mapIssue(
        { ...issue, fields: { ...issue.fields, customfield_10016: { id: '1', value: 'S' } } },
        histories,
        { ...CONTEXT, sizeField: null },
      ),
    ).toMatchObject({ issue: { size: null } });
  });

  it('cuts a title and labels to the limits, and says so', () => {
    const { issue, histories } = issueOf('FLT-1');
    const result = mapIssue(
      {
        ...issue,
        fields: {
          ...issue.fields,
          summary: ` ${'x'.repeat(300)} `,
          labels: ['y'.repeat(51), ...Array.from({ length: 25 }, (_, i) => `l${i}`)],
        },
      },
      histories,
      CONTEXT,
    );
    expect(result).toMatchObject({
      issue: {
        title: 'x'.repeat(255),
        labels: ['y'.repeat(50), ...Array.from({ length: 19 }, (_, i) => `l${i}`)],
      },
    });
    expect((result as Mapped).findings).toEqual(
      expect.arrayContaining([
        { kind: 'cut', field: 'title' },
        { kind: 'cut', field: 'labels' },
      ]),
    );
  });

  it('reads a labels item with a null side as no labels', () => {
    const { issue, histories } = issueOf('FLT-7');
    const fromNothing = histories.map((h) => ({
      ...h,
      items: h.items.map((i) => (i.field === 'labels' ? { ...i, fromString: null } : i)),
    }));
    expect(
      (mapIssue(issue, fromNothing, CONTEXT) as Mapped).events.find(
        (e) => e.externalId === '10203:0',
      ),
    ).toMatchObject({ oldValue: [], oldDisplay: '' });
  });

  it('names unknown rich text nodes', () => {
    expect(mapped('FLT-1')).toMatchObject({
      issue: { description: 'List every berth with its ETA.\n\nkept as text' },
      findings: expect.arrayContaining([{ kind: 'unknown_adf_node', value: 'futureWidget' }]),
    });
  });

  it('skips an issue of another project, or one whose time does not parse', () => {
    const { issue, histories } = issueOf('FLT-1');
    expect(mapIssue({ ...issue, key: 'HRB-1' }, histories, CONTEXT)).toEqual({
      skipped: [{ kind: 'skipped_issue', value: 'HRB-1' }],
    });
    expect(
      mapIssue({ ...issue, fields: { ...issue.fields, created: 'never' } }, histories, CONTEXT),
    ).toEqual({ skipped: [{ kind: 'skipped_issue', value: 'FLT-1' }] });
  });

  it('reads a field or a category named like an Object property as unknown', () => {
    const { issue, histories } = issueOf('FLT-1');
    const odd = [
      {
        id: '10900',
        author: null,
        created: '2026-02-23T09:00:00.000+0000',
        items: [
          {
            field: 'constructor',
            fieldtype: 'custom',
            fieldId: 'constructor',
            from: null,
            fromString: null,
            to: null,
            toString: 'x',
          },
        ],
      },
    ].map((h) => jiraHistorySchema.parse(h));
    const result = mapIssue(
      {
        ...issue,
        fields: {
          ...issue.fields,
          status: { name: 'Parked', statusCategory: { key: 'toString' } },
        },
      },
      [...histories, ...odd],
      CONTEXT,
    ) as Mapped;
    expect(result.issue.statusId).toBe('st-todo');
    expect(result.findings).toContainEqual({ kind: 'ignored_field', field: 'constructor' });
    expect(result.findings.filter((f) => f.kind === 'replay_mismatch')).toEqual([]);
  });

  it('reads a size field only as a field of the issue, and a null parent as none', () => {
    const { issue, histories } = issueOf('FLT-1');
    const result = mapIssue({ ...issue, fields: { ...issue.fields, parent: null } }, histories, {
      ...CONTEXT,
      sizeField: 'constructor',
    }) as Mapped;
    expect(result.issue.size).toBeNull();
    expect(
      result.findings.filter(
        (f) => f.kind === 'parent_skipped' || ('field' in f && f.field === 'size'),
      ),
    ).toEqual([]);
    expect(
      jiraIssueSchema.parse({
        ...FLEET.issues[0],
        fields: { ...FLEET.issues[0]?.fields, parent: null },
      }).fields.parent,
    ).toBeNull();
  });

  it('keeps history labels as Jira listed them, only cleaned', () => {
    const { issue, histories } = issueOf('FLT-7');
    const many = histories.map((h) => ({
      ...h,
      items: h.items.map((i) =>
        i.field === 'labels' ? { ...i, toString: `a a ${'z'.repeat(60)} b\u0000` } : i,
      ),
    }));
    expect(
      (mapIssue(issue, many, CONTEXT) as Mapped).events.find((e) => e.externalId === '10203:0'),
    ).toMatchObject({
      newValue: ['a', 'a', 'z'.repeat(60), 'b'],
      newDisplay: `a, a, ${'z'.repeat(60)}, b`,
    });
  });

  // One history of FLT-1 (created 2026-02-23T08:00:00.000+0000), its items as Jira may write them.
  const historyOf = (id: string, created: string, items: Record<string, unknown>[]) =>
    jiraHistorySchema.parse({ id, author: null, created, items });
  const item = (fields: Record<string, unknown>) => ({
    field: null,
    fieldtype: 'jira',
    fieldId: null,
    from: null,
    fromString: null,
    to: null,
    toString: null,
    ...fields,
  });

  it('says when a change is older than the issue, and when two changes share a millisecond', () => {
    const { issue } = issueOf('FLT-1');
    const priority = item({ fieldId: 'priority', fromString: 'Medium', toString: 'High' });
    const result = mapIssue(
      issue,
      [
        historyOf('10901', '2026-02-23T07:59:59.999+0000', [priority]),
        historyOf('10902', '2026-02-24T08:00:00.000+0000', [priority]),
        historyOf('10903', '2026-02-24T09:00:00.000+0100', [priority]),
      ],
      CONTEXT,
    ) as Mapped;
    expect(result.findings.filter((f) => f.kind === 'before_created')).toHaveLength(1);
    expect(result.findings.filter((f) => f.kind === 'same_instant')).toHaveLength(1);
  });

  it('skips an issue one of whose changes has a time that does not parse', () => {
    const { issue, histories } = issueOf('FLT-7');
    const broken = histories.map((h, i) => (i === 2 ? { ...h, created: 'last week' } : h));
    expect(mapIssue(issue, broken, CONTEXT)).toEqual({
      skipped: [{ kind: 'skipped_issue', value: 'FLT-7' }],
    });
  });

  it('reads an item without a field id by its field name in lower case', () => {
    const { issue } = issueOf('FLT-1');
    const result = mapIssue(
      issue,
      [
        historyOf('10904', '2026-02-24T08:00:00.000+0000', [
          item({ field: 'Priority', fromString: 'Medium', toString: 'High' }),
        ]),
      ],
      CONTEXT,
    ) as Mapped;
    expect(result.events.at(-1)).toMatchObject({
      field: 'priority',
      oldValue: 'medium',
      newValue: 'high',
    });
  });

  it('reads an empty side of an item as none, never as an account or a value', () => {
    const { issue } = issueOf('FLT-1');
    const histories = [
      historyOf('10905', '2026-02-24T08:00:00.000+0000', [
        item({ fieldId: 'assignee', from: '', fromString: '', to: TOM, toString: 'Tom R.' }),
        item({ fieldId: 'priority', fromString: '', toString: 'High' }),
      ]),
    ];
    expect([...accountsOf(issue, histories).keys()]).not.toContain('');
    const result = mapIssue(issue, histories, CONTEXT) as Mapped;
    expect(result.events.slice(-2)).toMatchObject([
      { field: 'assignee', oldValue: null, newValue: 'u-tom' },
      { field: 'priority', oldValue: null, oldDisplay: null, newValue: 'high' },
    ]);
    expect(result.findings).not.toContainEqual({ kind: 'display_only', field: 'priority' });
  });

  it('keeps a long description whole and says so, and says when it cleaned one', () => {
    const { issue, histories } = issueOf('FLT-1');
    const described = (text: string) =>
      mapIssue(
        {
          ...issue,
          fields: {
            ...issue.fields,
            description: {
              type: 'doc',
              content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
            },
          },
        },
        histories,
        CONTEXT,
      ) as Mapped;
    const long = described('x'.repeat(50_001));
    expect(long.issue.description).toHaveLength(50_001);
    expect(long.findings).toContainEqual({ kind: 'long_description' });
    expect(described('x'.repeat(50_000)).findings).not.toContainEqual({
      kind: 'long_description',
    });
    const cleaned = described('a\u0000b');
    expect(cleaned.issue.description).toBe('ab');
    expect(cleaned.findings).toContainEqual({ kind: 'cut', field: 'description' });
  });

  it('counts every value it mapped, per field', () => {
    const counts = (field: string) =>
      mapped('FLT-7').findings.filter((f) => f.kind === 'mapped' && f.field === field).length;
    expect([counts('status'), counts('priority'), counts('type')]).toEqual([5, 3, 1]); // status: the issue, 10201 from/to, 10206 from/to; priority: the issue, 10203 from/to
  });
});
