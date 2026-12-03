import { describe, expect, it } from 'vitest';
import * as z from 'zod/mini';
import {
  apiErrorSchema,
  boardFieldSchema,
  boardViewSchema,
  columnIdSchema,
  commentBodySchema,
  commentSchema,
  createBoardFieldSchema,
  deliveryItemSchema,
  fieldRoleSchema,
  getIssueOutput,
  ideaHealthSchema,
  ideaRowSchema,
  ideaShareSchema,
  ideaStateSchema,
  ideasBoardSchema,
  ideasPlacesSchema,
  listIdeasInput,
  listIdeasOutput,
  meSchema,
  postStatusUpdateInput,
  postStatusUpdateOutput,
  postUpdateSchema,
  putBoardViewSchema,
  shownViewSchema,
  statusUpdateSchema,
  statusUpdatesQuery,
  statusUpdatesSchema,
  updateBodySchema,
} from './index.js';

const OLEK = { id: '019aa0c0-0000-7000-8000-000000000006', name: 'Olek B.', image: null };
const JAN = { id: '019aa0c0-0000-7000-8000-000000000004', name: 'Jan S.', image: null };
const BEING_BUILT = {
  id: '019aa0c0-0000-7000-8000-0000000000a3',
  name: 'Being built',
  category: 'in_progress',
  color: 'st-progress',
  resolutions: [],
} as const;
const UPDATE = {
  id: '019aa0c0-0000-7000-8000-0000000000c3',
  issueKey: 'IDEA-3',
  author: JAN,
  occurredAt: '2026-11-24T10:12:00.000000Z',
  via: 'web',
  clientName: null,
  body: 'Tunnel test passed at the Northgate depot; car parks are next week.',
  version: 1,
  editedAt: null,
  deleted: null,
  health: 'on_track',
} as const;
const SHARE = { attached: true, empty: false, done: 37, inProgress: 20, doneWeekAgo: 27 };
const ROW = {
  key: 'IDEA-3',
  title: 'Drivers can work a whole shift without signal',
  pitch: "The driver app keeps the day's stops, photos and signatures.",
  status: BEING_BUILT,
  owner: JAN,
  raisedBy: OLEK,
  customValues: { '019aa0c0-0000-7000-8000-0000000000f1': '019aa0c0-0000-7000-8000-0000000000f9' },
  latestUpdate: {
    id: UPDATE.id,
    health: 'on_track',
    body: UPDATE.body,
    author: JAN,
    occurredAt: UPDATE.occurredAt,
    editedAt: null,
  },
  doneWords: null,
  delivery: SHARE,
  lastCommentAt: null,
  updatedAt: '2026-11-24T10:00:00.000Z',
  createdAt: '2026-11-13T09:00:00.000Z',
  version: 4,
} as const;
const FIELD = '019aa0c0-0000-7000-8000-0000000000f1';

describe('the health of an idea', () => {
  it('is one of the three, and every comment carries it, null on a plain comment', () => {
    for (const health of ['on_track', 'at_risk', 'off_track'])
      expect(z.parse(ideaHealthSchema, health)).toBe(health);
    expect(z.safeParse(ideaHealthSchema, 'green').success).toBe(false);
    const comment = { ...UPDATE, health: null };
    expect(z.parse(commentSchema, comment)).toEqual(comment);
    expect(z.safeParse(commentSchema, { ...comment, health: undefined }).success).toBe(false);
  });
});

describe('the body of a status update', () => {
  it("is plain text, trimmed, '' allowed for a health alone, at most 2,000 characters", () => {
    expect(z.parse(updateBodySchema, '  Car parks next week.\n ')).toBe('Car parks next week.');
    expect(z.parse(updateBodySchema, '')).toBe('');
    expect(z.parse(updateBodySchema, '   ')).toBe('');
    expect(z.safeParse(updateBodySchema, 'x'.repeat(2000)).success).toBe(true);
    expect(z.safeParse(updateBodySchema, 'x'.repeat(2001)).error?.issues[0]?.code).toBe('too_big');
    expect(z.safeParse(updateBodySchema, 'a\u0000b').error?.issues[0]?.code).toBe('invalid_format');
  });
  it("differs from a comment's: '' and 2,001 characters", () => {
    expect(z.safeParse(commentBodySchema, '').success).toBe(false);
    expect(z.safeParse(updateBodySchema, '').success).toBe(true);
    expect(z.safeParse(commentBodySchema, 'x'.repeat(2001)).success).toBe(true);
    expect(z.safeParse(updateBodySchema, 'x'.repeat(2001)).success).toBe(false);
  });
});

describe('a status update', () => {
  it('is a comment whose health is set', () => {
    expect(z.parse(statusUpdateSchema, UPDATE)).toEqual(UPDATE);
    expect(z.safeParse(statusUpdateSchema, { ...UPDATE, health: null }).success).toBe(false);
    const page = { items: [UPDATE], nextCursor: null };
    expect(z.parse(statusUpdatesSchema, page)).toEqual(page);
  });
  it("is posted with a health, a body that defaults to '' and an optional id, nothing else", () => {
    expect(z.parse(postUpdateSchema, { health: 'at_risk' })).toEqual({
      health: 'at_risk',
      body: '',
    });
    expect(
      z.parse(postUpdateSchema, {
        id: '019AA0C0-0000-7000-8000-0000000000C9',
        health: 'off_track',
        body: ' Scanners lose their pairing. ',
      }),
    ).toEqual({
      id: '019aa0c0-0000-7000-8000-0000000000c9',
      health: 'off_track',
      body: 'Scanners lose their pairing.',
    });
    expect(z.safeParse(postUpdateSchema, { body: 'No health' }).success).toBe(false);
    expect(
      z.safeParse(postUpdateSchema, { health: 'at_risk', body: 'x'.repeat(2001) }).success,
    ).toBe(false);
    expect(z.safeParse(postUpdateSchema, { health: 'at_risk', version: 1 }).success).toBe(false);
    // A v4 id is not one the server could order by.
    expect(
      z.safeParse(postUpdateSchema, {
        id: '019aa0c0-0000-4000-8000-0000000000c9',
        health: 'at_risk',
      }).success,
    ).toBe(false);
  });
});

describe('a page of status updates', () => {
  it('is asked for 20 at a time by default, 1 to 50, with a cursor', () => {
    expect(z.parse(statusUpdatesQuery, {})).toEqual({ limit: 20 });
    expect(z.parse(statusUpdatesQuery, { limit: '5', cursor: 'abc' })).toEqual({
      limit: 5,
      cursor: 'abc',
    });
    for (const query of [{ limit: '0' }, { limit: '51' }, { limit: '2.5' }, { show: 'comments' }])
      expect(z.safeParse(statusUpdatesQuery, query).success).toBe(false);
  });
});

describe('the share of an idea', () => {
  it('is whole percentages and flags, never counts', () => {
    expect(z.parse(ideaShareSchema, SHARE)).toEqual(SHARE);
    // Unknown keys are stripped, so a count never survives a parse.
    expect(z.parse(ideaShareSchema, { ...SHARE, todo: 3, done: 37 })).toEqual(SHARE);
    for (const wrong of [{ done: 101 }, { done: -1 }, { inProgress: 12.5 }, { attached: 1 }])
      expect(
        z.safeParse(ideaShareSchema, { ...SHARE, ...wrong }).success,
        JSON.stringify(wrong),
      ).toBe(false);
  });
});

describe('a row of the board', () => {
  it('round-trips, with a done idea’s words and no update', () => {
    expect(z.parse(ideaRowSchema, ROW)).toEqual(ROW);
    const shipped = {
      ...ROW,
      latestUpdate: null,
      doneWords: {
        note: 'Live for every driver since Monday.',
        by: JAN,
        at: '2026-11-20T08:00:00.000Z',
      },
    };
    expect(z.parse(ideaRowSchema, shipped)).toEqual(shipped);
    const declined = { ...shipped, doneWords: { ...shipped.doneWords, note: null } };
    expect(z.parse(ideaRowSchema, declined)).toEqual(declined);
  });
  it('carries only the latest update’s six parts', () => {
    const extra = { ...ROW, latestUpdate: { ...ROW.latestUpdate, version: 1, via: 'web' } };
    expect(z.parse(ideaRowSchema, extra)).toEqual(ROW);
  });
});

describe('the view of a board', () => {
  it('takes the built-in column ids and field:<uuid>, and refuses anything else', () => {
    for (const id of [
      'health',
      'update',
      'delivery',
      'owner',
      'stage',
      'raised',
      'comment',
      'updated',
      `field:${FIELD}`,
    ])
      expect(z.safeParse(columnIdSchema, id).success, id).toBe(true);
    for (const id of ['title', 'field:', 'field:area', `field:${FIELD}:reverse`, 'Health', ''])
      expect(z.safeParse(columnIdSchema, id).success, id).toBe(false);
  });
  it('holds at most 60 columns, a group and a sort', () => {
    const view = {
      columns: ['health', 'update', 'delivery', `field:${FIELD}`],
      group: `field:${FIELD}`,
      sort: 'rank',
    };
    expect(z.parse(boardViewSchema, view)).toEqual(view);
    expect(
      z.safeParse(boardViewSchema, { ...view, columns: Array.from({ length: 61 }, () => 'health') })
        .success,
    ).toBe(false);
    expect(z.safeParse(boardViewSchema, { ...view, columns: ['nope'] }).success).toBe(false);
  });
});

describe('a view as a person sends it', () => {
  const view = { columns: ['health', `field:${FIELD}`], group: 'stage', sort: 'rank' };
  it('takes the built-in groups and sorts, a field, and a field the other way', () => {
    for (const group of ['stage', 'owner', 'health', 'none', `field:${FIELD}`])
      expect(z.safeParse(putBoardViewSchema, { ...view, group }).success, group).toBe(true);
    for (const sort of [
      'rank',
      'health',
      'delivery',
      'update',
      'title',
      'updated',
      `field:${FIELD}`,
      `field:${FIELD}:reverse`,
    ])
      expect(z.safeParse(putBoardViewSchema, { ...view, sort }).success, sort).toBe(true);
  });
  it('refuses a malformed group, sort or column, and any other key', () => {
    for (const group of ['', 'Stage', 'horizon', 'field:', 'field:area', `field:${FIELD}:reverse`])
      expect(z.safeParse(putBoardViewSchema, { ...view, group }).success, group).toBe(false);
    for (const sort of ['', 'our order', 'rank:reverse', 'health:reverse', 'field:x:reverse'])
      expect(z.safeParse(putBoardViewSchema, { ...view, sort }).success, sort).toBe(false);
    expect(z.safeParse(putBoardViewSchema, { ...view, columns: ['title'] }).success).toBe(false);
    expect(z.safeParse(putBoardViewSchema, { ...view, mine: true }).success).toBe(false);
  });
  it('answers a person’s view with whether it is their own', () => {
    expect(z.parse(shownViewSchema, { ...view, mine: false })).toEqual({ ...view, mine: false });
  });
});

describe('a field of the board', () => {
  const horizon = {
    id: FIELD,
    name: 'Horizon',
    type: 'select',
    options: [
      {
        id: '019aa0c0-0000-7000-8000-0000000000f9',
        label: 'Now',
        color: 'st-progress',
        retired: false,
      },
    ],
    version: 1,
    retiredAt: null,
    look: null,
    role: 'horizon',
    optionRoles: { '019aa0c0-0000-7000-8000-0000000000f9': 'now' },
    shared: false,
    sharedWith: [],
  } as const;
  it('names its role, look, option roles and whether it is shared', () => {
    expect(z.parse(boardFieldSchema, horizon)).toEqual(horizon);
    const added = { ...horizon, role: null, optionRoles: {}, look: null };
    expect(z.parse(boardFieldSchema, added)).toEqual(added);
    expect(z.safeParse(boardFieldSchema, { ...horizon, look: 'stars' }).success).toBe(false);
    expect(z.safeParse(boardFieldSchema, { ...horizon, role: 'region' }).success).toBe(false);
    expect(
      z.safeParse(boardFieldSchema, { ...horizon, optionRoles: { [FIELD]: 'soon' } }).success,
    ).toBe(false);
  });
  it('has the eleven roles of the template', () => {
    expect(fieldRoleSchema.options).toEqual([
      'horizon',
      'impact',
      'effort',
      'category',
      'confidence',
      'area',
      'segments',
      'customers',
      'goal',
      'start',
      'target',
    ]);
  });
  it('is created from the board with six kinds, never a checkbox', () => {
    for (const type of ['text', 'number', 'date', 'select', 'multi_select', 'user'])
      expect(z.safeParse(createBoardFieldSchema, { name: 'Region', type }).success, type).toBe(
        true,
      );
    expect(z.safeParse(createBoardFieldSchema, { name: 'Region', type: 'checkbox' }).success).toBe(
      false,
    );
    expect(
      z.parse(createBoardFieldSchema, {
        name: ' Region ',
        type: 'select',
        options: [{ label: 'North', color: 'st-todo' }],
      }),
    ).toEqual({ name: 'Region', type: 'select', options: [{ label: 'North', color: 'st-todo' }] });
    expect(
      z.safeParse(createBoardFieldSchema, { name: 'Region', type: 'text', look: 'scale' }).success,
    ).toBe(false);
  });
  it('is read in the board with the project, who you are, the views and the rows', () => {
    const view = {
      columns: ['health', 'update', 'delivery'],
      group: `field:${FIELD}`,
      sort: 'rank',
    };
    const board = {
      project: { key: 'IDEA', name: 'Ideas', archived: false },
      you: { onBoard: true, admin: false },
      statuses: [BEING_BUILT],
      fields: [horizon],
      view: { ...view, mine: false },
      boardView: view,
      items: [ROW],
      truncated: false,
      people: [{ id: '019aa0c0-0000-7000-8000-000000000041', name: 'Piotr', image: null }],
    };
    expect(z.parse(ideasBoardSchema, board)).toEqual(board);
  });
});

describe('the delivery of an idea', () => {
  const visible = {
    visible: true,
    level: 'epic',
    issue: {
      id: '019aa0c0-0000-7000-8000-0000000000d1',
      key: 'DSP-180',
      title: 'Driver app works offline in tunnels and car parks',
      type: {
        id: '019aa0c0-0000-7000-8000-0000000000b3',
        name: 'Epic',
        icon: 'epic',
        level: 'epic',
      },
      status: BEING_BUILT,
      assignee: JAN,
      priority: 'high',
      labels: [],
      size: null,
      updatedAt: '2026-11-24T10:00:00.000Z',
      parent: null,
      sprint: null,
      epicColor: 'violet',
    },
    project: { key: 'DSP', name: 'Dispatch' },
    children: { todo: 3, inProgress: 1, done: 4 },
    linkId: '019aa0c0-0000-7000-8000-0000000000e9',
  } as const;
  const hidden = {
    visible: false,
    level: 'epic',
    title: 'Handheld scanners keep scanning without network',
  } as const;
  it('draws a visible item in full and a hidden epic by its title alone', () => {
    expect(z.parse(deliveryItemSchema, visible)).toEqual(visible);
    expect(z.parse(deliveryItemSchema, hidden)).toEqual(hidden);
    // Anything else of a hidden epic is dropped by the parse, never passed on.
    expect(
      z.parse(deliveryItemSchema, {
        ...hidden,
        key: 'DPF-40',
        project: { key: 'DPF' },
        children: { todo: 1 },
      }),
    ).toEqual(hidden);
    expect(z.safeParse(deliveryItemSchema, { ...hidden, level: 'standard' }).success).toBe(false);
  });
  it('is the state of one idea: its update, its done words, its share and its items', () => {
    const state = {
      latestUpdate: ROW.latestUpdate,
      doneWords: null,
      delivery: SHARE,
      items: [visible, hidden],
      otherHiddenWork: true,
    };
    expect(z.parse(ideaStateSchema, state)).toEqual(state);
  });
});

describe('the refusals of a delivers link', () => {
  it('name the idea by its key and title', () => {
    const body = {
      statusCode: 409,
      code: 'delivers_another',
      message: 'DSP-180 already delivers another idea.',
      idea: { key: 'IDEA-7', title: 'Customers see a live arrival window' },
    };
    expect(z.parse(apiErrorSchema, body)).toEqual(body);
  });
});

describe('the session', () => {
  it('names the Ideas board the caller reads, whether they are on it and whether it is archived, or null', () => {
    const me = {
      user: { ...OLEK, email: 'olek@example.com', avatar: null },
      organisationRole: 'Member',
      rules: [],
      ideasBoard: { key: 'IDEA', onBoard: true, archived: false },
      ideasBoards: [
        { key: 'IDEA', parentKey: null, name: 'Ideas', onBoard: true, archived: false },
        { key: 'DSPI', parentKey: 'DSP', name: 'Dispatch', onBoard: false, archived: false },
      ],
    };
    expect(z.parse(meSchema, me)).toEqual(me);
    expect(z.safeParse(meSchema, { ...me, ideasBoards: undefined }).success).toBe(false);
    expect(
      z.safeParse(meSchema, { ...me, ideasBoards: [{ key: 'DSPI', parentKey: 'DSP' }] }).success,
    ).toBe(false);
    expect(z.parse(meSchema, { ...me, ideasBoard: null }).ideasBoard).toBeNull();
    expect(z.safeParse(meSchema, { ...me, ideasBoard: undefined }).success).toBe(false);
    expect(z.safeParse(meSchema, { ...me, ideasBoard: { key: 'IDEA' } }).success).toBe(false);
  });
});

describe('the places of Ideas', () => {
  it('names each place, who reads it and its newest update, and the projects to start, with no count', () => {
    const places = {
      places: [
        { key: 'IDEA', parentKey: null, name: 'Ideas', readers: 'organisation', latest: null },
        {
          key: 'DSPI',
          parentKey: 'DSP',
          name: 'Dispatch',
          readers: 'project',
          latest: { by: JAN, at: '2026-11-30T09:12:00.000Z' },
        },
      ],
      startable: [{ key: 'DPF', name: 'Depot floor' }],
    };
    expect(z.parse(ideasPlacesSchema, places)).toEqual(places);
    expect(
      z.safeParse(ideasPlacesSchema, {
        ...places,
        places: [{ ...places.places[0], readers: 'everyone' }],
      }).success,
    ).toBe(false);
    expect(z.safeParse(ideasPlacesSchema, { places: places.places }).success).toBe(false);
  });
});

describe('the MCP tools of the board', () => {
  it('post_status_update takes a key in any case, a health, an optional text and id', () => {
    expect(z.parse(postStatusUpdateInput, { key: ' idea-3', health: 'at_risk' })).toEqual({
      key: 'IDEA-3',
      health: 'at_risk',
    });
    expect(
      z.parse(postStatusUpdateInput, {
        key: 'IDEA-3',
        health: 'on_track',
        text: ' Back on track. ',
      }),
    ).toEqual({ key: 'IDEA-3', health: 'on_track', text: 'Back on track.' });
    expect(
      z.safeParse(postStatusUpdateInput, {
        key: 'IDEA-3',
        health: 'on_track',
        text: 'x'.repeat(2001),
      }).success,
    ).toBe(false);
    expect(z.safeParse(postStatusUpdateInput, { key: 'IDEA-3' }).success).toBe(false);
  });
  it('list_ideas takes filters by name, a group and a sort, all optional', () => {
    expect(z.parse(listIdeasInput, {})).toEqual({});
    const input = {
      text: 'signal',
      health: ['at_risk', 'none'],
      owner: ['me', 'none'],
      stage: ['Being built'],
      fields: { Area: ['Driver app'], Horizon: ['Now', 'none'] },
      group: 'Area',
      sort: 'latest update',
    };
    expect(z.parse(listIdeasInput, input)).toEqual(input);
    expect(z.safeParse(listIdeasInput, { health: ['green'] }).success).toBe(false);
    expect(z.safeParse(listIdeasInput, { limit: 5 }).success).toBe(false);
  });
  it('post_status_update answers the update, as REST does', () => {
    expect(z.parse(postStatusUpdateOutput, { update: UPDATE, created: true })).toEqual({
      update: UPDATE,
      created: true,
    });
    expect(
      z.safeParse(postStatusUpdateOutput, { update: { ...UPDATE, health: null }, created: true })
        .success,
    ).toBe(false);
  });
  it('list_ideas answers groups of lean ideas with their state and share, and keeps no count or tally', () => {
    const group = { name: 'Now', sentence: 'Being built, or about to be', done: false };
    const answer = {
      groups: [
        {
          ...group,
          ideas: [{ ...ROW, customValues: { Customer: 'Rivermouth Freight' }, count: 3 }],
        },
      ],
      truncated: false,
      total: 12,
    };
    const parsed = z.parse(listIdeasOutput, answer);
    const person = ({ id, name }: { id: string; name: string }) => ({ id, name });
    const { createdAt: _created, ...kept } = ROW;
    expect(parsed).toEqual({
      groups: [
        {
          ...group,
          ideas: [
            {
              ...kept,
              status: { name: BEING_BUILT.name, category: BEING_BUILT.category },
              owner: person(JAN),
              raisedBy: person(OLEK),
              customValues: { Customer: 'Rivermouth Freight' },
              latestUpdate: { ...ROW.latestUpdate, author: person(JAN) },
            },
          ],
        },
      ],
      truncated: false,
    });
    expect(JSON.stringify(parsed)).not.toMatch(/count|total|tally|length/i);
  });
  it('get_issue answers the idea’s state, or null on any other issue', () => {
    const state = {
      latestUpdate: ROW.latestUpdate,
      doneWords: null,
      delivery: SHARE,
      items: [{ visible: false, level: 'epic', title: 'Handheld scanners keep scanning' }],
      otherHiddenWork: true,
    };
    const idea = getIssueOutput.shape.idea;
    expect(z.parse(idea, state)).toEqual({
      ...state,
      latestUpdate: { ...state.latestUpdate, author: { id: JAN.id, name: JAN.name } },
    });
    expect(z.parse(idea, null)).toBeNull();
  });
});
