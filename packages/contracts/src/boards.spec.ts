import { describe, expect, it } from 'vitest';
import * as z from 'zod/mini';
import {
  boardMovedSchema,
  boardMoveSchema,
  boardSchema,
  boardVisitSchema,
  lastChangeSchema,
  undoMoveSchema,
  undoneSchema,
} from './boards.js';
import {
  boardQuery,
  getBoardInput,
  getBoardOutput,
  moveIssuesToSprintOutput,
  startIssueInput,
} from './mcp.js';
import { orderPlacedSchema } from './sprints.js';

const TODO = '019aa0c0-0000-7000-8000-000000000001';
const REVIEW = '019aa0c0-0000-7000-8000-000000000002';

describe('boardMoveSchema', () => {
  it('takes a move across columns with or without a place, and a reorder within one', () => {
    expect(
      z.safeParse(boardMoveSchema, { key: 'FLT-1', fromStatusId: TODO, toStatusId: REVIEW })
        .success,
    ).toBe(true);
    expect(
      z.safeParse(boardMoveSchema, {
        key: 'FLT-1',
        fromStatusId: TODO,
        toStatusId: REVIEW,
        after: 'FLT-2',
        note: 'Ready to look at',
      }).success,
    ).toBe(true);
    expect(
      z.safeParse(boardMoveSchema, {
        key: 'FLT-1',
        fromStatusId: TODO,
        toStatusId: TODO,
        before: 'FLT-2',
      }).success,
    ).toBe(true);
  });
  it("takes the version a drop's Undo sends back", () => {
    expect(
      z.safeParse(boardMoveSchema, {
        key: 'FLT-1',
        fromStatusId: REVIEW,
        toStatusId: TODO,
        version: 3,
      }).success,
    ).toBe(true);
  });
  it.each([
    [
      'two places',
      { key: 'FLT-1', fromStatusId: TODO, toStatusId: REVIEW, before: 'FLT-2', after: 'FLT-3' },
    ],
    [
      'the card as its own neighbour',
      { key: 'FLT-1', fromStatusId: TODO, toStatusId: REVIEW, after: 'FLT-1' },
    ],
    [
      'a note on a reorder',
      { key: 'FLT-1', fromStatusId: TODO, toStatusId: TODO, after: 'FLT-2', note: 'x' },
    ],
    [
      'a resolution on a reorder',
      {
        key: 'FLT-1',
        fromStatusId: TODO,
        toStatusId: TODO,
        after: 'FLT-2',
        resolution: "Won't do",
      },
    ],
    ['a malformed key', { key: 'flt-1', fromStatusId: TODO, toStatusId: REVIEW }],
    ['a status that is not an id', { key: 'FLT-1', fromStatusId: 'To do', toStatusId: REVIEW }],
    ['no from status', { key: 'FLT-1', toStatusId: REVIEW }],
    ['a version of 0', { key: 'FLT-1', fromStatusId: TODO, toStatusId: REVIEW, version: 0 }],
    [
      'a 2001-character note',
      { key: 'FLT-1', fromStatusId: TODO, toStatusId: REVIEW, note: 'n'.repeat(2001) },
    ],
    [
      'nothing to move (same status, no place)',
      { key: 'FLT-1', fromStatusId: TODO, toStatusId: TODO },
    ],
  ])('refuses %s', (_name, body) => {
    expect(z.safeParse(boardMoveSchema, body).success).toBe(false);
  });
});

describe('boardSchema', () => {
  it('reads a Scrum board with a card, a closed card and the last visit', () => {
    const card = {
      id: '019aa0c0-0000-7000-8000-0000000000a1',
      key: 'FLT-449',
      title: 'Sync stalls when the device clock changes',
      type: {
        id: '019aa0c0-0000-7000-8000-0000000000b1',
        name: 'Bug',
        icon: 'bug',
        level: 'standard',
      },
      status: {
        id: REVIEW,
        name: 'Code review',
        category: 'in_progress',
        color: 'st-review',
        resolutions: [],
      },
      assignee: { id: '019aa0c0-0000-7000-8000-0000000000c1', name: 'Anna K.', image: null },
      priority: 'high',
      labels: ['tablet', 'Auth'],
      size: 'M',
      updatedAt: '2026-11-20T09:14:00.000Z',
      parent: null,
      sprint: null,
      epicColor: null,
      resolution: null,
      lastChange: {
        kind: 'transitioned',
        field: 'status',
        newDisplay: 'Code review',
        actor: null,
        via: 'web',
        clientName: null,
        at: '2026-11-20T09:14:00.000Z',
      },
      ticks: ['2026-11-16', '2026-11-20'],
      changed: true,
      stuck: { days: 4, usualDays: 1 },
      blockedBy: [],
    };
    const board = {
      scope: 'sprint',
      sprint: {
        number: 14,
        name: 'Sprint 14',
        goal: 'Crew app works offline on the depot Wi-Fi',
        startDate: '2026-11-16',
        endDate: '2026-11-26',
      },
      nextSprint: null,
      runsSprints: true,
      today: '2026-11-20',
      lastVisit: '2026-11-20T05:00:00.000Z',
      changedOutside: false,
      readAt: '2026-11-20T09:30:00.000Z',
      cards: [card],
      nextCursor: null,
      done: [
        {
          ...card,
          key: 'FLT-450',
          labels: [],
          resolution: "Won't do",
          changed: false,
          stuck: null,
        },
      ],
      doneMore: false,
    };
    expect(z.parse(boardSchema, board)).toEqual(board);
    // A card always says its labels, an empty list when it has none.
    const { labels: _labels, ...unlabelled } = card;
    expect(z.safeParse(boardSchema, { ...board, cards: [unlabelled] }).success).toBe(false);
  });
  it('takes any history kind as the last change, so a new kind never breaks the board', () => {
    expect(
      z.safeParse(lastChangeSchema, {
        kind: 'commented',
        field: null,
        newDisplay: null,
        actor: null,
        via: 'mcp',
        clientName: 'Claude Code',
        at: '2026-11-20T09:14:00.000Z',
      }).success,
    ).toBe(true);
  });
});

describe('boardVisitSchema', () => {
  it('takes the time the board was read, and nothing else', () => {
    expect(z.safeParse(boardVisitSchema, { readAt: '2026-11-20T09:30:00.000Z' }).success).toBe(
      true,
    );
    expect(z.safeParse(boardVisitSchema, {}).success).toBe(false);
    expect(z.safeParse(boardVisitSchema, { readAt: 'now' }).success).toBe(false);
    expect(
      z.safeParse(boardVisitSchema, { readAt: '2026-11-20T09:30:00.000Z', extra: 1 }).success,
    ).toBe(false);
    // PostgreSQL has no year 0000: refused by the contract, never a failed query.
    expect(z.safeParse(boardVisitSchema, { readAt: '0000-01-01T00:00:00Z' }).success).toBe(false);
  });
});

describe('the board in the MCP and query contracts', () => {
  it('takes the issue list filters without status, a scope and the visit it compares with', () => {
    expect(
      z.parse(boardQuery, {
        scope: 'open',
        type: 'Bug',
        assignee: ['me', 'none'],
        since: '2026-11-20T05:00:00.000Z',
      }),
    ).toMatchObject({ scope: 'open', type: ['Bug'], assignee: ['me', 'none'] });
    expect(z.safeParse(boardQuery, { status: 'Done' }).success).toBe(false);
    expect(z.safeParse(boardQuery, { scope: 'kanban' }).success).toBe(false);
    expect(z.safeParse(boardQuery, { since: 'yesterday' }).success).toBe(false);
    expect(z.safeParse(boardQuery, { since: '0000-01-01T00:00:00Z' }).success).toBe(false);
  });
  it('takes a project and a scope for get_board, and a key for the start tool', () => {
    expect(z.parse(getBoardInput, { project: ' flt ', scope: 'sprint' })).toEqual({
      project: 'FLT',
      scope: 'sprint',
    });
    expect(z.parse(startIssueInput, { key: 'flt-501' })).toEqual({ key: 'FLT-501' });
    expect(z.safeParse(startIssueInput, { key: 'FLT-501', assignee: 'me' }).success).toBe(false);
  });
  it('answers get_board with doneMore, the board’s own flag, in its structured output', () => {
    const board = {
      scope: 'open',
      sprint: null,
      columns: [],
      done: [],
      nextCursor: null,
      archived: false,
    };
    expect(z.parse(getBoardOutput, { ...board, doneMore: true }).doneMore).toBe(true);
    expect(z.safeParse(getBoardOutput, board).success).toBe(false);
  });
  it("answers get_board's cards with their open blockers, an empty list when there are none", () => {
    const toolCard = {
      key: 'DSP-214',
      title: 'Crew app shows stale stops',
      assignee: null,
      size: null,
      resolution: null,
      stuckDays: null,
      epic: null,
    };
    const blocker = {
      key: 'DPF-41',
      title: 'Scanner drops reads',
      status: {
        id: '00000000-0000-4000-8000-000000000001',
        name: 'In progress',
        category: 'in_progress',
        color: 'st-progress',
        resolutions: [],
      },
      assignee: null,
    };
    const board = (cards: object[]) => ({
      scope: 'open',
      sprint: null,
      columns: [{ status: 'To do', cards }],
      done: [],
      doneMore: false,
      nextCursor: null,
      archived: false,
    });
    expect(
      z.parse(getBoardOutput, board([{ ...toolCard, blockedBy: [blocker] }])).columns[0]?.cards[0]
        ?.blockedBy,
    ).toEqual([{ ...blocker, status: { name: 'In progress', category: 'in_progress' } }]);
    expect(z.safeParse(getBoardOutput, board([{ ...toolCard, blockedBy: [] }])).success).toBe(true);
    expect(z.safeParse(getBoardOutput, board([toolCard])).success).toBe(false);
  });
});

describe('Undo of a move', () => {
  const MOVE = '019aa0c0-0000-7000-8000-0000000000aa';
  it('takes only the key and the move it puts back', () => {
    expect(z.parse(undoMoveSchema, { key: 'FLT-1', move: MOVE })).toEqual({
      key: 'FLT-1',
      move: MOVE,
    });
    for (const extra of [
      { rank: 'a0' },
      { toStatusId: TODO },
      { resolution: 'Done' },
      { sprint: 3 },
      { version: 2 },
    ])
      expect(z.safeParse(undoMoveSchema, { key: 'FLT-1', move: MOVE, ...extra }).success).toBe(
        false,
      );
    expect(z.safeParse(undoMoveSchema, { key: 'FLT-1', move: 'last' }).success).toBe(false);
    expect(z.safeParse(undoMoveSchema, { key: 'flt 1', move: MOVE }).success).toBe(false);
  });
  it('names the move in a board move answer, or none', () => {
    const moved = {
      key: 'FLT-1',
      status: {
        id: REVIEW,
        name: 'Code review',
        category: 'in_progress',
        color: 'blue',
        resolutions: [],
      },
      resolution: null,
      lastChange: null,
      version: 2,
    };
    expect(z.safeParse(boardMovedSchema, { ...moved, move: MOVE }).success).toBe(true);
    expect(z.safeParse(boardMovedSchema, { ...moved, move: null }).success).toBe(true);
    expect(z.safeParse(boardMovedSchema, moved).success).toBe(false);
    expect(
      z.safeParse(undoneSchema, {
        ...moved,
        sprint: { number: 14, name: 'Sprint 14' },
        parent: null,
      }).success,
    ).toBe(true);
    expect(z.safeParse(undoneSchema, { ...moved, sprint: null, parent: null }).success).toBe(true);
  });
  it('answers an Undo with the epic it put back', () => {
    const undone = {
      key: 'DSP-273',
      status: {
        id: REVIEW,
        name: 'Code review',
        category: 'in_progress',
        color: 'blue',
        resolutions: [],
      },
      resolution: null,
      lastChange: null,
      version: 2,
      sprint: null,
    };
    const parent = { key: 'DSP-193', title: 'Billing export', color: 'plum' };
    expect(z.parse(undoneSchema, { ...undone, parent })).toEqual({ ...undone, parent });
    expect(z.safeParse(undoneSchema, undone).success).toBe(false);
  });
  it('names the move in an order answer, which the MCP output leaves out', () => {
    const placed = { issues: [{ key: 'FLT-1', sprint: null, parent: null }] };
    expect(z.parse(orderPlacedSchema, { ...placed, move: MOVE })).toEqual({
      ...placed,
      move: MOVE,
    });
    expect(z.safeParse(orderPlacedSchema, { ...placed, move: null }).success).toBe(true);
    expect(z.parse(moveIssuesToSprintOutput, { ...placed, move: MOVE })).toEqual(placed);
  });
});
