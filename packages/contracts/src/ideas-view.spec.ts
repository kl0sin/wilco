import { describe, expect, it } from 'vitest';
import type { BoardField, BoardView, IdeaRow, Status } from './index.js';
import { groupIdeas, ideaMatches, shareOf, sortIdeas, viewFallback } from './index.js';

// A board of invented ideas, each one built from a few facts, so every filter, sort and grouping below is checked against a table it can be read from.
const id = (n: number) => `019aa0c0-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const person = (n: number, name: string) => ({ id: id(0x100 + n), name, image: null });
const ANNA = person(1, 'Anna K.');
const PIOTR = person(2, 'Piotr');
const JAN = person(4, 'Jan S.');
const OLEK = person(6, 'Olek B.');

const status = (n: number, name: string, category: Status['category']): Status => ({
  id: id(0x200 + n),
  name,
  category,
  color: 'st-todo',
  resolutions: [],
});
const NEW = status(1, 'New, waiting to be looked at', 'todo');
const WORKED_OUT = status(2, 'Being worked out', 'todo');
const BUILT = status(3, 'Being built', 'in_progress');
const SHIPPED = status(4, 'Shipped', 'done');
const NOT_DOING = status(5, 'Not doing', 'done');
const STATUSES = [NEW, WORKED_OUT, BUILT, SHIPPED, NOT_DOING];

const option = (n: number, label: string, retired = false) => ({
  id: id(0x300 + n),
  label,
  color: 'st-todo' as const,
  retired,
});
const field = (
  n: number,
  name: string,
  type: BoardField['type'],
  extra: Partial<BoardField> = {},
): BoardField => ({
  id: id(0x400 + n),
  name,
  type,
  options: [],
  version: 1,
  retiredAt: null,
  look: null,
  role: null,
  optionRoles: {},
  shared: false,
  sharedWith: [],
  ...extra,
});
const NOW = option(1, 'Now');
const NEXT = option(2, 'Next');
const LATER = option(3, 'Later');
const SOMEDAY = option(4, 'Someday', true);
const HORIZON = field(1, 'Horizon', 'select', {
  role: 'horizon',
  options: [NOW, NEXT, SOMEDAY, LATER],
  optionRoles: { [NOW.id]: 'now', [NEXT.id]: 'next', [LATER.id]: 'later' },
});
const LEVELS = ['Very low', 'Low', 'Medium', 'High', 'Very high'].map((label, i) =>
  option(10 + i, label),
);
const IMPACT = field(2, 'Impact', 'select', { role: 'impact', look: 'scale', options: LEVELS });
const DRIVER_APP = option(20, 'Driver app');
const BILLING = option(21, 'Billing');
const AREA = field(3, 'Area', 'select', { role: 'area', options: [DRIVER_APP, BILLING] });
const PHARMA = option(30, 'Pharma');
const GROCERY = option(31, 'Grocery');
const SEGMENTS = field(4, 'Customer segments', 'multi_select', {
  role: 'segments',
  options: [PHARMA, GROCERY],
});
const SPONSOR = field(5, 'Sponsor', 'user');
const TARGET = field(6, 'Target', 'date', { role: 'target' });
const GOAL = field(7, 'Goal', 'text', { role: 'goal' });
const BUDGET = field(8, 'Budget', 'number');
const GONE = field(9, 'Region', 'select', { retiredAt: '2026-11-20T10:00:00.000Z' });
const FIELDS = [HORIZON, IMPACT, AREA, SEGMENTS, SPONSOR, TARGET, GOAL, BUDGET, GONE];
const NAMES = new Map([ANNA, PIOTR, JAN, OLEK].map((p) => [p.id, p.name]));

type Facts = {
  title: string;
  pitch?: string;
  status?: Status;
  owner?: typeof ANNA | null;
  health?: 'on_track' | 'at_risk' | 'off_track' | null;
  updateAt?: string;
  updatedAt?: string;
  share?: { attached: boolean; done: number; inProgress: number };
  values?: Record<string, string | number | string[]>;
};
let made = 0;
const row = (facts: Facts): IdeaRow => {
  made += 1;
  return {
    key: `IDEA-${made}`,
    title: facts.title,
    pitch: facts.pitch ?? '',
    status: facts.status ?? NEW,
    owner: facts.owner === undefined ? null : facts.owner,
    raisedBy: OLEK,
    customValues: facts.values ?? {},
    latestUpdate:
      facts.health == null
        ? null
        : {
            id: id(0x500 + made),
            health: facts.health,
            body: '',
            author: JAN,
            occurredAt: facts.updateAt ?? '2026-11-24T10:00:00.000Z',
            editedAt: null,
          },
    doneWords: null,
    delivery: {
      attached: facts.share?.attached ?? false,
      empty: false,
      done: facts.share?.done ?? 0,
      inProgress: facts.share?.inProgress ?? 0,
      doneWeekAgo: 0,
    },
    lastCommentAt: null,
    updatedAt: facts.updatedAt ?? '2026-11-20T10:00:00.000Z',
    createdAt: '2026-11-13T09:00:00.000Z',
    version: 1,
  };
};

// In the board's own order (rank).
const SIGNAL = row({
  title: 'Drivers can work a whole shift without signal',
  pitch: 'The driver app keeps the stops and sends them when signal is back.',
  status: BUILT,
  owner: JAN,
  health: 'on_track',
  updateAt: '2026-11-24T10:00:00.000Z',
  updatedAt: '2026-11-26T10:00:00.000Z',
  share: { attached: true, done: 37, inProgress: 20 },
  values: {
    [HORIZON.id]: NOW.id,
    [IMPACT.id]: LEVELS[4]!.id,
    [AREA.id]: DRIVER_APP.id,
    [SEGMENTS.id]: [PHARMA.id, GROCERY.id],
    [SPONSOR.id]: PIOTR.id,
    [TARGET.id]: '2027-01-29',
    [GOAL.id]: 'Fewer calls to dispatch',
    [BUDGET.id]: 40,
  },
});
const WINDOW = row({
  title: 'Customers see a live arrival window',
  status: WORKED_OUT,
  owner: ANNA,
  health: 'at_risk',
  updateAt: '2026-11-25T10:00:00.000Z',
  share: { attached: true, done: 0, inProgress: 10 },
  values: {
    [HORIZON.id]: NEXT.id,
    [IMPACT.id]: LEVELS[3]!.id,
    [AREA.id]: BILLING.id,
    [SEGMENTS.id]: [GROCERY.id],
    [SPONSOR.id]: ANNA.id,
    [TARGET.id]: '2026-12-15',
    [BUDGET.id]: 120,
  },
});
const INVOICES = row({
  title: 'Invoices split by depot',
  pitch: 'Finance asked for it in October.',
  status: NEW,
  owner: null,
  health: 'off_track',
  updateAt: '2026-11-23T10:00:00.000Z',
  share: { attached: true, done: 0, inProgress: 0 },
  values: {
    [HORIZON.id]: SOMEDAY.id,
    [IMPACT.id]: LEVELS[0]!.id,
    [GOAL.id]: 'Close the month faster',
  },
});
const SUMMARY = row({
  title: 'Weekly delivery summary for each customer',
  status: NEW,
  owner: PIOTR,
  values: { [HORIZON.id]: LATER.id },
});
const LOOSE = row({ title: 'A depot floor map on the scanner', status: WORKED_OUT, owner: ANNA });
const SHIPPED_ONE = row({
  title: 'Photo proof of delivery',
  status: SHIPPED,
  owner: JAN,
  share: { attached: true, done: 100, inProgress: 0 },
  values: { [HORIZON.id]: NOW.id },
});
const DECLINED = row({ title: 'Drone drops in rural areas', status: NOT_DOING, owner: OLEK });
const BOARD = [SIGNAL, WINDOW, INVOICES, SUMMARY, LOOSE, SHIPPED_ONE, DECLINED];
const keys = (rows: readonly IdeaRow[]) => rows.map((r) => r.title);
const match = (filters: Parameters<typeof ideaMatches>[1]) =>
  keys(BOARD.filter((r) => ideaMatches(r, filters, FIELDS)));

describe('ideaMatches', () => {
  it('matches everything with no filter', () => {
    expect(match({})).toEqual(keys(BOARD));
  });
  it('finds text in the title or the pitch, in any case', () => {
    expect(match({ text: 'SIGNAL' })).toEqual([SIGNAL.title]);
    expect(match({ text: 'finance' })).toEqual([INVOICES.title]);
  });
  it('filters by health, none being no update yet, OR within', () => {
    expect(match({ health: ['at_risk', 'off_track'] })).toEqual([WINDOW.title, INVOICES.title]);
    expect(match({ health: ['none'] })).toEqual(keys([SUMMARY, LOOSE, SHIPPED_ONE, DECLINED]));
  });
  it('filters by owner and by nobody', () => {
    expect(match({ owner: [ANNA.id, 'none'] })).toEqual(keys([WINDOW, INVOICES, LOOSE]));
  });
  it('filters by stage name', () => {
    expect(match({ stage: ['Being worked out'] })).toEqual(keys([WINDOW, LOOSE]));
  });
  it('filters by a select field, its retired option and none', () => {
    expect(match({ fields: { [HORIZON.id]: [SOMEDAY.id, 'none'] } })).toEqual(
      keys([INVOICES, LOOSE, DECLINED]),
    );
  });
  it('filters a multi-select field by any of its options', () => {
    expect(match({ fields: { [SEGMENTS.id]: [GROCERY.id] } })).toEqual(keys([SIGNAL, WINDOW]));
    expect(match({ fields: { [SEGMENTS.id]: [PHARMA.id] } })).toEqual([SIGNAL.title]);
  });
  it('filters a person field by id and none', () => {
    expect(match({ fields: { [SPONSOR.id]: [ANNA.id] } })).toEqual([WINDOW.title]);
    expect(match({ fields: { [SPONSOR.id]: ['none'] } })).toHaveLength(BOARD.length - 2);
  });
  it('ANDs across filters', () => {
    expect(match({ owner: [ANNA.id], stage: ['Being worked out'], health: ['none'] })).toEqual([
      LOOSE.title,
    ]);
    expect(match({ text: 'signal', health: ['at_risk'] })).toEqual([]);
  });
  it('treats an empty list of values as no filter', () => {
    expect(match({ health: [], fields: { [AREA.id]: [] } })).toEqual(keys(BOARD));
  });
});

describe('sortIdeas', () => {
  const sorted = (sort: string, rows: readonly IdeaRow[] = BOARD) =>
    keys(sortIdeas(rows, sort, FIELDS, NAMES));
  it('keeps the board’s order for our order and for a sort it does not know', () => {
    expect(sorted('rank')).toEqual(keys(BOARD));
    expect(sorted('field:nope')).toEqual(keys(BOARD));
  });
  it('sorts by health worst first, no update last', () => {
    expect(sorted('health')).toEqual(
      keys([INVOICES, WINDOW, SIGNAL, SUMMARY, LOOSE, SHIPPED_ONE, DECLINED]),
    );
  });
  it('sorts by delivery furthest first: done, then in progress, then attached, then nothing', () => {
    expect(sorted('delivery')).toEqual(
      keys([SHIPPED_ONE, SIGNAL, WINDOW, INVOICES, SUMMARY, LOOSE, DECLINED]),
    );
  });
  it('sorts by the latest update newest first, none last', () => {
    expect(sorted('update')).toEqual(
      keys([WINDOW, SIGNAL, INVOICES, SUMMARY, LOOSE, SHIPPED_ONE, DECLINED]),
    );
  });
  it('sorts by title and by updated, newest first', () => {
    expect(sorted('title')).toEqual(
      keys([LOOSE, WINDOW, SIGNAL, DECLINED, INVOICES, SHIPPED_ONE, SUMMARY]),
    );
    expect(sorted('updated')[0]).toBe(SIGNAL.title);
  });
  it('sorts a scale highest first, and lowest first reversed, empty last both ways', () => {
    expect(sorted(`field:${IMPACT.id}`)).toEqual(
      keys([SIGNAL, WINDOW, INVOICES, SUMMARY, LOOSE, SHIPPED_ONE, DECLINED]),
    );
    expect(sorted(`field:${IMPACT.id}:reverse`)).toEqual(
      keys([INVOICES, WINDOW, SIGNAL, SUMMARY, LOOSE, SHIPPED_ONE, DECLINED]),
    );
  });
  it('sorts a select in its options’ order, a retired option where it is stored', () => {
    expect(sorted(`field:${HORIZON.id}`)).toEqual(
      keys([SIGNAL, SHIPPED_ONE, WINDOW, INVOICES, SUMMARY, LOOSE, DECLINED]),
    );
  });
  it('sorts a date soonest first, a number highest first, text A to Z, a person by name', () => {
    expect(sorted(`field:${TARGET.id}`).slice(0, 2)).toEqual(keys([WINDOW, SIGNAL]));
    expect(sorted(`field:${TARGET.id}:reverse`).slice(0, 2)).toEqual(keys([SIGNAL, WINDOW]));
    expect(sorted(`field:${BUDGET.id}`).slice(0, 2)).toEqual(keys([WINDOW, SIGNAL]));
    expect(sorted(`field:${GOAL.id}`).slice(0, 2)).toEqual(keys([INVOICES, SIGNAL]));
    expect(sorted(`field:${SPONSOR.id}`).slice(0, 2)).toEqual(keys([WINDOW, SIGNAL]));
    expect(sorted(`field:${SPONSOR.id}`).slice(2)).toEqual(
      keys([INVOICES, SUMMARY, LOOSE, SHIPPED_ONE, DECLINED]),
    );
  });
  it('never changes the rows it was given', () => {
    const copy = [...BOARD];
    sortIdeas(copy, 'title', FIELDS, NAMES);
    expect(copy).toEqual(BOARD);
  });
});

describe('groupIdeas', () => {
  const grouped = (group: string, rows: readonly IdeaRow[] = BOARD) =>
    groupIdeas(rows, group, FIELDS, STATUSES, NAMES).map((g) => ({
      key: g.key,
      name: g.name,
      sentence: g.sentence,
      done: g.done,
      items: keys(g.items),
    }));
  it('groups by the horizon: options in order, a retired one held after them, Not placed, then the done ideas', () => {
    expect(grouped(`field:${HORIZON.id}`)).toEqual([
      { key: NOW.id, name: 'Now', sentence: 'now', done: false, items: [SIGNAL.title] },
      { key: NEXT.id, name: 'Next', sentence: 'next', done: false, items: [WINDOW.title] },
      { key: LATER.id, name: 'Later', sentence: 'later', done: false, items: [SUMMARY.title] },
      { key: SOMEDAY.id, name: 'Someday', sentence: null, done: false, items: [INVOICES.title] },
      {
        key: 'none',
        name: 'Not placed',
        sentence: 'not_placed',
        done: false,
        items: [LOOSE.title],
      },
      {
        key: 'shipped',
        name: 'Shipped',
        sentence: 'shipped',
        done: true,
        items: [SHIPPED_ONE.title],
      },
      {
        key: 'not_doing',
        name: 'Not doing',
        sentence: 'not_doing',
        done: true,
        items: [DECLINED.title],
      },
    ]);
  });
  it('finds the sentences by option role, so a renamed option keeps its sentence, and an added one has none', () => {
    const renamed = {
      ...HORIZON,
      options: [{ ...NOW, label: 'This quarter' }, option(5, 'Urgent'), NEXT, LATER],
    };
    const groups = groupIdeas(BOARD, `field:${HORIZON.id}`, [renamed], STATUSES, NAMES);
    expect(groups[0]).toMatchObject({ name: 'This quarter', sentence: 'now' });
    expect(groups.map((g) => g.name)).not.toContain('Urgent'); // an empty group is not drawn
  });
  it('names the empty group of another field “No <field>”', () => {
    expect(grouped(`field:${AREA.id}`).map((g) => [g.name, g.items.length])).toEqual([
      ['Driver app', 1],
      ['Billing', 1],
      ['No area', 3],
      ['Shipped', 1],
      ['Not doing', 1],
    ]);
  });
  it('groups by stage: the open statuses in order with their sentences, the done ones last', () => {
    expect(grouped('stage').map((g) => [g.name, g.sentence, g.items])).toEqual([
      ['New, waiting to be looked at', 'stage_new', [INVOICES.title, SUMMARY.title]],
      ['Being worked out', 'stage_worked_out', [WINDOW.title, LOOSE.title]],
      ['Being built', 'stage_built', [SIGNAL.title]],
      ['Shipped', 'shipped', [SHIPPED_ONE.title]],
      ['Not doing', 'not_doing', [DECLINED.title]],
    ]);
  });
  it('gives a renamed stage no sentence', () => {
    const statuses = [{ ...NEW, name: 'Inbox' }, WORKED_OUT, BUILT, SHIPPED, NOT_DOING];
    expect(groupIdeas(BOARD, 'stage', FIELDS, statuses, NAMES)[0]).toMatchObject({
      name: 'Inbox',
      sentence: null,
    });
  });
  it('groups by health worst first, No update yet last', () => {
    expect(grouped('health').map((g) => [g.key, g.name, g.items.length])).toEqual([
      ['off_track', 'Off track', 1],
      ['at_risk', 'At risk', 1],
      ['on_track', 'On track', 1],
      ['none', 'No update yet', 2],
      ['shipped', 'Shipped', 1],
      ['not_doing', 'Not doing', 1],
    ]);
  });
  it('groups by owner A to Z, Nobody last', () => {
    expect(grouped('owner').map((g) => [g.name, g.items])).toEqual([
      ['Anna K.', [WINDOW.title, LOOSE.title]],
      ['Jan S.', [SIGNAL.title]],
      ['Piotr', [SUMMARY.title]],
      ['Nobody', [INVOICES.title]],
      ['Shipped', [SHIPPED_ONE.title]],
      ['Not doing', [DECLINED.title]],
    ]);
  });
  it('groups by a person field A to Z, “No <field>” last', () => {
    expect(grouped(`field:${SPONSOR.id}`).map((g) => [g.name, g.items.length])).toEqual([
      ['Anna K.', 1],
      ['Piotr', 1],
      ['No sponsor', 3],
      ['Shipped', 1],
      ['Not doing', 1],
    ]);
  });
  it('puts every open idea in one group with none, the done ones still last', () => {
    expect(grouped('none').map((g) => [g.key, g.items.length])).toEqual([
      ['all', 5],
      ['shipped', 1],
      ['not_doing', 1],
    ]);
  });
  it('falls back to stage for a group it cannot draw: a multi-select, text, retired or unknown field', () => {
    for (const group of [`field:${SEGMENTS.id}`, `field:${GOAL.id}`, `field:${GONE.id}`, 'field:x'])
      expect(
        grouped(group).map((g) => g.name),
        group,
      ).toEqual(grouped('stage').map((g) => g.name));
  });
  it('keeps the order of the rows it was given inside each group', () => {
    const reversed = [...BOARD].reverse();
    expect(grouped('owner', reversed)[0]!.items).toEqual([LOOSE.title, WINDOW.title]);
  });
  it('draws no group for nothing', () => {
    expect(grouped('stage', [])).toEqual([]);
  });
});

describe('viewFallback', () => {
  const board: BoardView = { columns: ['health'], group: `field:${HORIZON.id}`, sort: 'rank' };
  it('keeps a view whose every id is shown', () => {
    const view: BoardView = {
      columns: ['health', 'update', `field:${IMPACT.id}`],
      group: `field:${AREA.id}`,
      sort: `field:${IMPACT.id}:reverse`,
    };
    expect(viewFallback(view, FIELDS, board)).toEqual(view);
  });
  it('skips columns of fields not shown, without rewriting the rest', () => {
    expect(
      viewFallback(
        {
          columns: ['health', `field:${GONE.id}`, `field:${id(0x999)}`, 'owner'],
          group: 'stage',
          sort: 'rank',
        },
        FIELDS,
        board,
      ).columns,
    ).toEqual(['health', 'owner']);
  });
  it("falls back to the board's group, else stage, for a group it cannot draw", () => {
    expect(
      viewFallback({ columns: [], group: `field:${GONE.id}`, sort: 'rank' }, FIELDS, board).group,
    ).toBe(`field:${HORIZON.id}`);
    expect(
      viewFallback({ columns: [], group: `field:${SEGMENTS.id}`, sort: 'rank' }, FIELDS, {
        ...board,
        group: `field:${GONE.id}`,
      }).group,
    ).toBe('stage');
    expect(viewFallback({ columns: [], group: 'owner', sort: 'rank' }, FIELDS, board).group).toBe(
      'owner',
    );
  });
  it('falls back to our order for a sort on a field not shown or a word it does not know', () => {
    for (const sort of [
      `field:${GONE.id}`,
      `field:${GONE.id}:reverse`,
      'stars',
      `field:${IMPACT.id}:up`,
    ])
      expect(viewFallback({ columns: [], group: 'stage', sort }, FIELDS, board).sort, sort).toBe(
        'rank',
      );
    for (const sort of ['health', 'delivery', 'update', 'title', 'updated', `field:${TARGET.id}`])
      expect(viewFallback({ columns: [], group: 'stage', sort }, FIELDS, board).sort, sort).toBe(
        sort,
      );
  });
});

describe('shareOf', () => {
  it('is null with no issues', () => {
    expect(shareOf({ todo: 0, inProgress: 0, done: 0 })).toBeNull();
  });
  it('floors, and never says 0 % of a share above zero', () => {
    expect(shareOf({ todo: 999, inProgress: 0, done: 1 })).toEqual({ done: 1, inProgress: 0 });
    expect(shareOf({ todo: 1, inProgress: 1, done: 1 })).toEqual({ done: 33, inProgress: 33 });
  });
  it('says 100 % only when every issue is done', () => {
    expect(shareOf({ todo: 1, inProgress: 0, done: 999 })).toEqual({ done: 99, inProgress: 0 });
    expect(shareOf({ todo: 0, inProgress: 0, done: 3 })).toEqual({ done: 100, inProgress: 0 });
  });
});
