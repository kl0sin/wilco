import { describe, expect, it } from 'vitest';
import {
  TYPE_ICONS,
  createProjectSchema,
  getProjectSchemaOutput,
  projectDetailSchema,
  projectListItemSchema,
  projectSchema,
  templateNameSchema,
  visibilitySchema,
} from './index.js';

const FLT = { key: 'FLT', name: 'Fleet', template: 'simple' } as const;
const ITEM = {
  id: '019aa0c0-0000-7000-8000-000000000100',
  key: 'FLT',
  name: 'Fleet',
  description: 'Field crew app and offline sync',
  assignedToMe: 3,
  activity: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 0, 5],
  lastChangeAt: '2026-11-20T14:35:00.000Z',
  recentActors: [{ id: '019aa0c0-0000-7000-8000-000000000001', name: 'Anna K.', image: null }],
  visibility: 'organisation',
  kind: 'delivery',
  archivedAt: null,
  sprints: true,
  role: 'Member',
};
const DETAIL = {
  id: ITEM.id,
  key: 'FLT',
  name: 'Fleet',
  description: null,
  visibility: 'private',
  kind: 'delivery',
  archivedAt: null,
  sprints: false,
  role: 'Viewer',
  types: [],
  statuses: [],
  transitions: [],
  fields: [],
  configVersion: 1,
};

describe('projects', () => {
  it('trims a description and keeps it to 200 characters', () => {
    expect(createProjectSchema.parse({ ...FLT, description: '  Field crew app ' })).toEqual({
      ...FLT,
      description: 'Field crew app',
    });
    expect(createProjectSchema.parse(FLT)).toEqual(FLT);
    expect(createProjectSchema.parse({ ...FLT, description: '   ' }).description).toBe('');
    expect(createProjectSchema.safeParse({ ...FLT, description: 'x'.repeat(200) }).success).toBe(
      true,
    );
    expect(
      createProjectSchema.safeParse({ ...FLT, description: 'x'.repeat(201) }).error?.issues[0]
        ?.code,
    ).toBe('too_big');
  });
  it('reads a list item with a capped count, fourteen days and three people at most', () => {
    expect(projectListItemSchema.parse(ITEM)).toEqual(ITEM);
    // No project total: a count of every open issue is not part of the item.
    expect(projectListItemSchema.parse({ ...ITEM, openIssueCount: 3 })).toEqual(ITEM);
    for (const wrong of [
      { assignedToMe: 101 },
      { assignedToMe: -1 },
      { activity: ITEM.activity.slice(1) },
      { activity: [...ITEM.activity, 0] },
      { activity: [-1, ...ITEM.activity.slice(1)] },
      { lastChangeAt: 'yesterday' },
      { recentActors: Array.from({ length: 4 }, () => ITEM.recentActors[0]) },
      { recentActors: [{ ...ITEM.recentActors[0], email: 'anna@example.com' }] },
      { visibility: 'secret' },
      { role: 'Owner' },
      { visibility: undefined },
      { role: undefined },
      { kind: undefined },
      { kind: 'service' },
    ])
      expect(
        projectListItemSchema.safeParse({ ...ITEM, ...wrong }).success,
        JSON.stringify(wrong),
      ).toBe(false);
    expect(
      projectListItemSchema.parse({
        ...ITEM,
        description: null,
        lastChangeAt: null,
        recentActors: [],
      }).lastChangeAt,
    ).toBeNull();
  });
  it('takes a missing visibility at creation and refuses one it does not know', () => {
    expect(createProjectSchema.parse(FLT).visibility).toBeUndefined();
    expect(createProjectSchema.parse({ ...FLT, visibility: 'private' }).visibility).toBe('private');
    expect(
      createProjectSchema.safeParse({ ...FLT, visibility: 'secret' }).error?.issues[0]?.code,
    ).toBe('invalid_value');
  });
  it('knows three visibilities, the third for a board everyone reads and its members change', () => {
    expect(visibilitySchema.options).toEqual(['organisation', 'organisation_read', 'private']);
    expect(createProjectSchema.parse({ ...FLT, visibility: 'organisation_read' }).visibility).toBe(
      'organisation_read',
    );
  });
  it('knows the Ideas template and the idea glyph', () => {
    expect(templateNameSchema.options).toEqual(['software', 'simple', 'ideas']);
    expect(createProjectSchema.parse({ ...FLT, template: 'ideas' }).template).toBe('ideas');
    expect(TYPE_ICONS).toEqual(['task', 'bug', 'epic', 'idea']);
  });
  it('says what a project is for: delivery, or the Ideas board', () => {
    const {
      assignedToMe: _a,
      activity: _b,
      lastChangeAt: _c,
      recentActors: _d,
      role: _e,
      ...project
    } = ITEM;
    expect(projectSchema.parse({ ...project, kind: 'ideas' }).kind).toBe('ideas');
    expect(projectSchema.safeParse({ ...project, kind: undefined }).success).toBe(false);
    expect(projectDetailSchema.parse({ ...DETAIL, kind: 'ideas' }).kind).toBe('ideas');
  });
  it("reads a project's detail with the caller's role and the visibility", () => {
    expect(projectDetailSchema.parse(DETAIL)).toEqual(DETAIL);
    for (const wrong of [{ role: 'Owner' }, { role: undefined }, { visibility: undefined }])
      expect(
        projectDetailSchema.safeParse({ ...DETAIL, ...wrong }).success,
        JSON.stringify(wrong),
      ).toBe(false);
  });
  it("gives an assistant a project's schema without the caller's role", () => {
    const { role: _role, configVersion: _version, ...rest } = DETAIL;
    expect(getProjectSchemaOutput.parse({ ...DETAIL, sprints: [], usesSprints: false })).toEqual({
      ...rest,
      sprints: [],
      usesSprints: false,
    });
  });
  it('parses a project detail with its fields and configuration version', () => {
    const customer = {
      id: '019aa0c0-0000-7000-8000-000000000200',
      name: 'Customer',
      type: 'select',
      options: [
        {
          id: '019aa0c0-0000-7000-8000-000000000201',
          label: 'Northwind',
          color: 'st-review',
          retired: false,
        },
        {
          id: '019aa0c0-0000-7000-8000-000000000202',
          label: 'Fabrikam',
          color: 'st-todo',
          retired: true,
        },
      ],
      required: false,
      typeIds: null,
    };
    const detail = {
      ...DETAIL,
      archivedAt: '2026-11-20T14:35:00.000Z',
      fields: [customer],
      configVersion: 4,
    };
    expect(projectDetailSchema.parse(detail)).toEqual(detail);
    for (const wrong of [
      { configVersion: 0 },
      { configVersion: undefined },
      { fields: undefined },
      { archivedAt: undefined },
      { fields: [{ ...customer, type: 'rating' }] },
      { fields: [{ ...customer, options: [{ ...customer.options[0], color: '#00f' }] }] },
    ])
      expect(
        projectDetailSchema.safeParse({ ...detail, ...wrong }).success,
        JSON.stringify(wrong),
      ).toBe(false);
  });
});
