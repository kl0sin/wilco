import { describe, expect, it } from 'vitest';
import * as z from 'zod/mini';
import {
  blockerSchema,
  boardCardSchema,
  createLinkSchema,
  getIssueOutput,
  historyChangeSchema,
  issueLinkSchema,
  issueLinksSchema,
  linkAsSchema,
  linkIssuesInput,
  linkIssuesOutput,
  unlinkIssuesInput,
  unlinkIssuesOutput,
} from './index.js';
import { linkAsSchema as linkAsOfIssues } from './issues.js';
import { linkAsSchema as linkAsOfLinks } from './links.js';

const ANNA = { id: '019aa0c0-0000-7000-8000-000000000001', name: 'Anna K.', image: null };
const IN_PROGRESS = {
  id: '019aa0c0-0000-7000-8000-0000000000a2',
  name: 'In progress',
  category: 'in_progress',
  color: 'st-progress',
  resolutions: [],
} as const;
const TASK = {
  id: '019aa0c0-0000-7000-8000-0000000000b1',
  name: 'Task',
  icon: 'task',
  level: 'standard',
} as const;
const DSP_212 = {
  id: '019aa0c0-0000-7000-8000-0000000000d2',
  key: 'DSP-212',
  title: 'Keep the active route when the app goes to the background',
  type: TASK,
  status: IN_PROGRESS,
  assignee: ANNA,
};
const WORDINGS = [
  'blocked_by',
  'blocks',
  'duplicates',
  'duplicated_by',
  'relates',
  'delivers',
  'delivered_by',
] as const;

describe('linkAsSchema', () => {
  it('is the same schema from issues.ts and links.ts, with the seven wordings, delivers and delivered_by among them', () => {
    expect(linkAsOfLinks).toBe(linkAsOfIssues);
    expect(linkAsSchema).toBe(linkAsOfIssues);
    for (const as of WORDINGS) expect(z.parse(linkAsSchema, as)).toBe(as);
    expect(z.safeParse(linkAsSchema, 'clones').success).toBe(false);
  });
});

describe('createLinkSchema', () => {
  it('trims and upper-cases the other key, for every wording', () => {
    for (const as of WORDINGS)
      expect(z.parse(createLinkSchema, { as, other: '  dpf-41 ' })).toEqual({
        as,
        other: 'DPF-41',
      });
  });
  it.each([
    ['a key with a space', { as: 'blocks', other: 'dsp 1' }],
    ['a key numbered 0', { as: 'blocks', other: 'DSP-0' }],
    ['an unknown wording', { as: 'clones', other: 'DSP-1' }],
    ['no wording', { other: 'DSP-1' }],
    ['an extra key', { as: 'blocks', other: 'DSP-1', kind: 'blocks' }],
  ])('refuses %s', (_, body) => {
    expect(z.safeParse(createLinkSchema, body).success).toBe(false);
  });
});

describe('issueLinkSchema', () => {
  it('round-trips a link of each wording, the other end drawn as a list row', () => {
    for (const as of WORDINGS) {
      const link = { id: '019aa0c0-0000-7000-8000-0000000000f1', as, issue: DSP_212 };
      expect(z.parse(issueLinkSchema, link)).toEqual(link);
    }
    const links = {
      items: [{ id: '019aa0c0-0000-7000-8000-0000000000f1', as: 'relates', issue: DSP_212 }],
    };
    expect(z.parse(issueLinksSchema, links)).toEqual(links);
  });
  it('keeps only the list row fields it names of the other end', () => {
    const parsed = z.parse(issueLinkSchema, {
      id: '019aa0c0-0000-7000-8000-0000000000f1',
      as: 'blocks',
      issue: { ...DSP_212, priority: 'high', labels: ['depot'] },
    });
    expect(Object.keys(parsed.issue).sort()).toEqual([
      'assignee',
      'id',
      'key',
      'status',
      'title',
      'type',
    ]);
  });
});

describe('historyChangeSchema', () => {
  const none = { field: null, oldId: null, newId: null, oldDisplay: null, newDisplay: null };
  it('round-trips both link kinds with their link', () => {
    for (const kind of ['link_added', 'link_removed'] as const) {
      const change = {
        kind,
        ...none,
        link: { as: 'blocked_by', issue: { key: 'DSP-212', title: DSP_212.title } },
      };
      expect(z.parse(historyChangeSchema, change)).toEqual(change);
    }
  });
  it('still parses the three old kinds without a link', () => {
    for (const kind of ['created', 'field_changed', 'transitioned'] as const)
      expect(z.parse(historyChangeSchema, { kind, ...none })).toEqual({ kind, ...none });
  });
});

describe('boardCardSchema', () => {
  const card = {
    ...DSP_212,
    key: 'DSP-214',
    id: '019aa0c0-0000-7000-8000-0000000000d4',
    priority: 'medium',
    labels: [],
    size: null,
    updatedAt: '2026-11-26T09:00:00.000Z',
    parent: null,
    sprint: null,
    epicColor: null,
    resolution: null,
    lastChange: null,
    ticks: [],
    changed: false,
    stuck: null,
  };
  it('reads a card with no blocker and one with two, and refuses one without the list', () => {
    expect(z.parse(boardCardSchema, { ...card, blockedBy: [] }).blockedBy).toEqual([]);
    const two = [
      { key: 'DSP-212', title: DSP_212.title, status: IN_PROGRESS, assignee: ANNA },
      { key: 'DPF-41', title: 'Scanner drops reads', status: IN_PROGRESS, assignee: null },
    ];
    expect(z.parse(boardCardSchema, { ...card, blockedBy: two }).blockedBy).toEqual(two);
    expect(z.safeParse(boardCardSchema, card).success).toBe(false);
  });
  it('draws a blocker with its key, title, status and assignee only', () => {
    expect(Object.keys(z.parse(blockerSchema, { ...DSP_212, priority: 'high' })).sort()).toEqual([
      'assignee',
      'key',
      'status',
      'title',
    ]);
  });
});

describe('the link tools', () => {
  const issue = {
    ...DSP_212,
    projectKey: 'DSP',
    description: '',
    resolution: null,
    reporter: ANNA,
    priority: 'medium',
    labels: [],
    size: null,
    parentId: null,
    parent: null,
    epicColor: null,
    children: null,
    sprint: null,
    version: 1,
    createdVia: 'web',
    createdAt: '2026-11-26T09:00:00.000Z',
    updatedAt: '2026-11-26T09:00:00.000Z',
    resolvedAt: null,
    transitions: [],
    customValues: {},
    projectKind: 'delivery',
    delivers: null,
  };
  const link = { id: '019aa0c0-0000-7000-8000-0000000000f1', as: 'blocks', issue: DSP_212 };
  it('get_issue answers the links with the issue, lean: no link or row id, a status by name and category', () => {
    const output = { issue, descriptionNextCursor: null, links: [link], idea: null };
    const parsed = z.parse(getIssueOutput, output);
    expect(parsed.links).toEqual([
      {
        as: 'blocks',
        issue: {
          key: 'DSP-212',
          title: DSP_212.title,
          status: { name: 'In progress', category: 'in_progress' },
          assignee: { id: ANNA.id, name: ANNA.name },
        },
      },
    ]);
    expect(parsed.issue).not.toHaveProperty('id');
    expect(
      z.safeParse(getIssueOutput, { issue, descriptionNextCursor: null, idea: null }).success,
    ).toBe(false);
  });
  it('link_issues and unlink_issues take keys in any case and answer what they did', () => {
    expect(
      z.parse(linkIssuesInput, { key: 'dsp-214', as: 'blocked_by', other: ' dpf-41' }),
    ).toEqual({ key: 'DSP-214', as: 'blocked_by', other: 'DPF-41' });
    expect(z.safeParse(linkIssuesInput, { key: 'DSP-214', other: 'DPF-41' }).success).toBe(false);
    expect(z.parse(unlinkIssuesInput, { key: 'dsp-214', other: 'dpf-41' })).toEqual({
      key: 'DSP-214',
      other: 'DPF-41',
    });
    expect(
      z.safeParse(unlinkIssuesInput, { key: 'DSP-214', other: 'DPF-41', as: 'blocks' }).success,
    ).toBe(false);
    expect(z.parse(linkIssuesOutput, { link, created: true })).toEqual({ link, created: true });
    expect(z.parse(unlinkIssuesOutput, { removed: false })).toEqual({ removed: false });
  });
});
