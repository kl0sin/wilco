import { describe, expect, it } from 'vitest';
import * as z from 'zod/mini';
import {
  EPIC_COLORS,
  childCountsSchema,
  createIssueSchema,
  deletedIssueItemSchema,
  deletedIssueListSchema,
  deletedIssueSchema,
  epicColorSchema,
  epicListSchema,
  epicRefSchema,
  historyChangeSchema,
  issueListItemSchema,
  issueSchema,
  updateIssueSchema,
} from './issues.js';

const EPIC = '019aa0c0-0000-7000-8000-0000000000e1';
const DRIVER_APP = {
  key: 'DSP-180',
  title: 'Driver app works offline in tunnels and car parks',
  color: 'violet',
};
const TODO = {
  id: '019aa0c0-0000-7000-8000-000000000001',
  name: 'To do',
  category: 'todo',
  color: 'gray',
  resolutions: [],
};
const ROW = {
  id: '019aa0c0-0000-7000-8000-0000000000a1',
  key: 'DSP-221',
  title: 'Stop sheet keeps the last signal in a tunnel',
  type: {
    id: '019aa0c0-0000-7000-8000-0000000000b1',
    name: 'Task',
    icon: 'task',
    level: 'standard',
  },
  status: TODO,
  assignee: null,
  priority: 'medium',
  labels: [],
  size: null,
  updatedAt: '2026-11-26T09:00:00.000Z',
};
const ISSUE = {
  ...ROW,
  projectKey: 'DSP',
  description: '',
  resolution: null,
  reporter: { id: '019aa0c0-0000-7000-8000-0000000000c1', name: 'Anna K.', image: null },
  parentId: EPIC,
  sprint: null,
  version: 1,
  createdVia: 'web',
  createdAt: '2026-11-26T09:00:00.000Z',
  resolvedAt: null,
  transitions: [],
  customValues: {},
  projectKind: 'delivery',
  delivers: null,
};

describe('the epic colours', () => {
  it('are the five, in the order they are given', () => {
    expect(EPIC_COLORS).toEqual(['indigo', 'violet', 'plum', 'olive', 'moss']);
    for (const color of EPIC_COLORS) expect(z.parse(epicColorSchema, color)).toBe(color);
  });
  it.each(['orange', 'Indigo', '#5A4DCB', ''])('refuses %j', (color) => {
    expect(z.safeParse(epicColorSchema, color).success).toBe(false);
    expect(z.safeParse(epicRefSchema, { ...DRIVER_APP, color }).success).toBe(false);
  });
});

describe('epicRefSchema', () => {
  it('names an epic by its key, title and colour', () => {
    expect(z.parse(epicRefSchema, DRIVER_APP)).toEqual(DRIVER_APP);
  });
  it.each([
    ['a lower-case key', { ...DRIVER_APP, key: 'dsp-180' }],
    ['no colour', { key: 'DSP-180', title: 'Depot handover' }],
    ['no title', { key: 'DSP-180', color: 'moss' }],
  ])('refuses %s', (_name, ref) => {
    expect(z.safeParse(epicRefSchema, ref).success).toBe(false);
  });
});

describe('an issue and its epic', () => {
  it('answers a standard issue with its epic and no colour or counts', () => {
    const issue = { ...ISSUE, parent: DRIVER_APP, epicColor: null, children: null };
    expect(z.parse(issueSchema, issue)).toEqual(issue);
  });
  it('answers an epic with its colour and its children by category', () => {
    const children = { todo: 12, inProgress: 6, done: 12 };
    const epic = { ...ISSUE, parentId: null, parent: null, epicColor: 'violet', children };
    expect(z.parse(issueSchema, epic)).toEqual(epic);
    expect(z.safeParse(childCountsSchema, { todo: 1, inProgress: 0 }).success).toBe(false);
  });
  it.each(['parent', 'epicColor', 'children'] as const)(
    'needs %s, null when there is none',
    (field) => {
      const full = { ...ISSUE, parent: null, epicColor: null, children: null };
      const { [field]: _left, ...without } = full;
      expect(z.safeParse(issueSchema, without).success).toBe(false);
    },
  );
  it('gives a list row its epic, its sprint and its own colour', () => {
    const row = {
      ...ROW,
      parent: DRIVER_APP,
      sprint: { number: 14, name: 'Route stability' },
      epicColor: null,
    };
    expect(z.parse(issueListItemSchema, row)).toEqual(row);
    expect(z.safeParse(issueListItemSchema, { ...row, parent: undefined }).success).toBe(false);
    expect(z.safeParse(issueListItemSchema, { ...row, epicColor: undefined }).success).toBe(false);
  });
});

describe('an issue and the idea it delivers', () => {
  it('names the kind of its project and the idea its own link builds, or null', () => {
    const delivering = { ...ISSUE, parent: null, epicColor: null, children: null };
    expect(z.parse(issueSchema, delivering)).toEqual(delivering);
    const epic = {
      ...delivering,
      delivers: { key: 'IDEA-3', title: 'Drivers can work a whole shift without signal' },
    };
    expect(z.parse(issueSchema, epic)).toEqual(epic);
    const idea = { ...delivering, key: 'IDEA-3', projectKey: 'IDEA', projectKind: 'ideas' };
    expect(z.parse(issueSchema, idea)).toEqual(idea);
    for (const wrong of [
      { projectKind: undefined },
      { projectKind: 'service' },
      { delivers: undefined },
      { delivers: { key: 'idea-3', title: 'x' } },
    ])
      expect(
        z.safeParse(issueSchema, { ...delivering, ...wrong }).success,
        JSON.stringify(wrong),
      ).toBe(false);
  });
});

describe('writing an epic', () => {
  it('creates an issue in an epic by its id', () => {
    expect(
      z.parse(createIssueSchema, { title: 'Offline queue', parentId: EPIC.toUpperCase() }),
    ).toEqual({
      title: 'Offline queue',
      parentId: EPIC,
    });
    expect(
      z.safeParse(createIssueSchema, { title: 'Offline queue', parentId: 'DSP-180' }).success,
    ).toBe(false);
  });
  it('never changes a parent through an update, which may change the colour', () => {
    expect(z.safeParse(updateIssueSchema, { version: 3, parentId: EPIC }).success).toBe(false);
    expect(z.parse(updateIssueSchema, { version: 3, epicColor: 'moss' })).toEqual({
      version: 3,
      epicColor: 'moss',
    });
    expect(z.safeParse(updateIssueSchema, { version: 3, epicColor: 'orange' }).success).toBe(false);
  });
});

describe('a parent change in history', () => {
  const change = {
    kind: 'field_changed',
    field: 'parent',
    oldId: null,
    newId: EPIC,
    oldDisplay: null,
    newDisplay: 'DSP-180',
  };
  it('names the epics as they are now, or leaves them out', () => {
    const named = { ...change, oldEpic: null, newEpic: DRIVER_APP };
    expect(z.parse(historyChangeSchema, named)).toEqual(named);
    expect(z.parse(historyChangeSchema, change)).toEqual(change);
  });
});

describe('epicListSchema', () => {
  it('lists epics with their status and counts, and a cursor', () => {
    const list = {
      items: [{ ...DRIVER_APP, status: TODO, children: { todo: 3, inProgress: 1, done: 0 } }],
      nextCursor: null,
    };
    expect(z.parse(epicListSchema, list)).toEqual(list);
    expect(
      z.safeParse(epicListSchema, { items: [{ ...DRIVER_APP, status: TODO }], nextCursor: null })
        .success,
    ).toBe(false);
  });
});

// Deleted issues design, "Contracts": who deleted it and when, and whether a restore can go ahead now.
describe('a deleted issue', () => {
  const deleted = {
    at: '2026-11-27T08:00:00.000Z',
    by: { id: '019aa0c0-0000-7000-8000-0000000000c1', name: 'Anna K.', image: null },
  };
  it('reads as the issue with its deletion and whether it can be restored', () => {
    const issue = {
      ...ISSUE,
      parent: null,
      epicColor: null,
      children: null,
      deleted,
      restorable: true,
    };
    expect(z.parse(deletedIssueSchema, issue)).toEqual(issue);
    const { deleted: _gone, ...live } = issue;
    expect(z.safeParse(deletedIssueSchema, live).success).toBe(false);
    expect(z.safeParse(deletedIssueSchema, { ...issue, restorable: undefined }).success).toBe(
      false,
    );
  });
  it('lists rows with the type glyph, an epic’s colour and the deletion', () => {
    const item = {
      id: ROW.id,
      key: ROW.key,
      title: ROW.title,
      type: ROW.type,
      epicColor: 'violet',
      deleted,
      restorable: false,
    };
    const list = { items: [item], nextCursor: 'abc' };
    expect(z.parse(deletedIssueListSchema, list)).toEqual(list);
    const { epicColor: _left, ...uncoloured } = item;
    expect(z.safeParse(deletedIssueItemSchema, uncoloured).success).toBe(false);
  });
  it.each([
    ['no deleter', { at: deleted.at }],
    ['a deleter with an email', { ...deleted, by: { ...deleted.by, email: 'anna@example.com' } }],
    ['a time that is not one', { ...deleted, at: 'yesterday' }],
  ])('refuses a row with %s', (_name, deletion) => {
    const item = {
      id: ROW.id,
      key: ROW.key,
      title: ROW.title,
      type: ROW.type,
      epicColor: null,
      deleted: deletion,
      restorable: true,
    };
    expect(z.safeParse(deletedIssueItemSchema, item).success).toBe(false);
  });
});
