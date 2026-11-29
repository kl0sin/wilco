import type { ProjectDetail } from '@wilco/contracts';
import {
  applyMove,
  cardMoves,
  cardsIn,
  columnEdge,
  dropPlace,
  laneBeside,
  lanesOf,
  moveOnBoard,
  nextChanged,
  stepAcross,
  targetsOf,
  undoOf,
  visualOrder,
  walkFrom,
  walkLanes,
  walkTo,
  windowDays,
} from './board';
import { BOARD, boardCard, FLEET, status } from './testing';

const keys = (cards: readonly { key: string }[]) => cards.map((card) => card.key);
// Fleet's software template, with In QA reachable from Ready for QA only.
const NARROW: ProjectDetail = {
  ...FLEET,
  transitions: FLEET.transitions
    .filter((t) => t.toStatusId !== status('In QA').id)
    .concat({
      id: 'tq',
      name: 'In QA',
      fromStatusId: status('Ready for QA').id,
      toStatusId: status('In QA').id,
    }),
};

describe('lanesOf', () => {
  it('makes the open statuses columns in their order and the done ones the panel', () => {
    const { open, done } = lanesOf(FLEET);
    expect(open.map((s) => s.name)).toEqual([
      'To do',
      'Reopened',
      'In progress',
      'Code review',
      'Ready for QA',
      'In QA',
    ]);
    expect(done.map((s) => s.name)).toEqual(['Done', 'Closed']);
  });
});

describe('targetsOf and stepAcross', () => {
  it('allows every other status in the template, and only what the workflow says once narrowed', () => {
    expect(targetsOf(FLEET, status('Reopened').id).has(status('In QA').id)).toBe(true);
    expect(targetsOf(FLEET, status('Reopened').id).has(status('Reopened').id)).toBe(false);
    expect(targetsOf(NARROW, status('Reopened').id).has(status('In QA').id)).toBe(false);
  });

  it('steps to the nearest allowed column, skipping refused ones, into the panel after the last column', () => {
    const card = boardCard('FLT-449', { status: status('Ready for QA') });
    expect(stepAcross(NARROW, card, 1)?.name).toBe('In QA');
    expect(stepAcross(NARROW, boardCard('FLT-1', { status: status('Code review') }), 1)?.name).toBe(
      'Ready for QA',
    );
    expect(stepAcross(NARROW, boardCard('FLT-2', { status: status('In QA') }), 1)?.name).toBe(
      'Done',
    );
    expect(stepAcross(NARROW, boardCard('FLT-3', { status: status('Closed') }), 1)).toBeNull();
    expect(stepAcross(NARROW, boardCard('FLT-4', { status: status('To do') }), -1)).toBeNull();
    // Leftwards from Done, In QA refuses (it is reached from Ready for QA only), so the step skips it.
    expect(stepAcross(NARROW, boardCard('FLT-5', { status: status('Done') }), -1)?.name).toBe(
      'Ready for QA',
    );
  });
});

describe('dropPlace and columnEdge', () => {
  const column = [boardCard('FLT-1'), boardCard('FLT-2'), boardCard('FLT-3')];

  it("names the card above the gap or the first card as part A's placeForDrop does, and no place in an empty column", () => {
    expect(dropPlace(column, 2)).toEqual({ after: 'FLT-2' });
    expect(dropPlace(column, 0)).toEqual({ before: 'FLT-1' });
    expect(dropPlace(column, 3)).toEqual({ after: 'FLT-3' });
    expect(dropPlace([], 0)).toEqual({});
  });

  it('anchors the top on the first card and the bottom on the last only when nothing is left to load, and nothing at an end already', () => {
    expect(columnEdge(column, 'FLT-2', 'top', false)).toEqual({ before: 'FLT-1' });
    expect(columnEdge(column, 'FLT-2', 'bottom', true)).toEqual({ after: 'FLT-3' });
    expect(columnEdge(column, 'FLT-2', 'bottom', false)).toBeNull();
    expect(columnEdge(column, 'FLT-1', 'top', true)).toBeNull();
    expect(columnEdge(column, 'FLT-3', 'bottom', true)).toBeNull();
  });
});

describe('applyMove', () => {
  it('moves a card into its new column next to its anchor, keeps the rest, and ticks today', () => {
    const cards = [
      boardCard('FLT-1'),
      boardCard('FLT-2', { status: status('Code review') }),
      boardCard('FLT-3', { status: status('Code review') }),
    ];
    const next = applyMove(cards, 'FLT-1', status('Code review'), { after: 'FLT-2' }, '2026-11-23');
    expect(keys(cardsIn(next, status('Code review').id))).toEqual(['FLT-2', 'FLT-1', 'FLT-3']);
    expect(next.find((c) => c.key === 'FLT-1')?.ticks).toContain('2026-11-23');
    expect(keys(cardsIn(cards, status('To do').id))).toEqual(['FLT-1']);
  });

  it('keeps the rank place when no anchor is sent, and ticks a day once', () => {
    const cards = [
      boardCard('FLT-1', { status: status('Code review') }),
      boardCard('FLT-2', { ticks: ['2026-11-23'] }),
      boardCard('FLT-3', { status: status('Code review') }),
    ];
    const next = applyMove(cards, 'FLT-2', status('Code review'), {}, '2026-11-23');
    expect(keys(next)).toEqual(['FLT-1', 'FLT-2', 'FLT-3']);
    expect(next[1]?.ticks).toEqual(['2026-11-23']);
  });

  it('keeps a card in place when its anchor is not loaded, and leaves the cards alone for a key it does not hold', () => {
    const cards = [boardCard('FLT-1'), boardCard('FLT-2')];
    expect(
      keys(applyMove(cards, 'FLT-1', status('To do'), { after: 'FLT-9' }, '2026-11-23')),
    ).toEqual(['FLT-1', 'FLT-2']);
    expect(applyMove(cards, 'FLT-7', status('Done'), {}, '2026-11-23')).toEqual(cards);
  });
});

describe('moveOnBoard', () => {
  const board = {
    ...BOARD,
    cards: [boardCard('FLT-1'), boardCard('FLT-2', { status: status('Code review') })],
    done: [boardCard('FLT-3', { status: status('Closed'), resolution: 'Duplicate' })],
  };

  it('moves an open card into the panel with its resolution, and a done one back without it', () => {
    const closed = moveOnBoard(board, 'FLT-1', status('Closed'), {}, "Won't do");
    expect(keys(closed.cards)).toEqual(['FLT-2']);
    expect(closed.done.map((card) => [card.key, card.resolution])).toEqual([
      ['FLT-3', 'Duplicate'],
      ['FLT-1', "Won't do"],
    ]);
    const reopened = moveOnBoard(board, 'FLT-3', status('Reopened'), {});
    expect(keys(reopened.done)).toEqual([]);
    expect(reopened.cards.find((card) => card.key === 'FLT-3')?.resolution).toBeNull();
  });

  it('shows a card back from the panel after the card it followed when that is known (an Undo), else at the end', () => {
    const closed = moveOnBoard(board, 'FLT-1', status('Done'), {});
    expect(keys(moveOnBoard(closed, 'FLT-1', status('To do'), {}, undefined, null).cards)).toEqual([
      'FLT-1',
      'FLT-2',
    ]);
    expect(
      keys(moveOnBoard(board, 'FLT-3', status('To do'), {}, undefined, 'FLT-1').cards),
    ).toEqual(['FLT-1', 'FLT-3', 'FLT-2']);
    // A card it followed that is no longer shown: the end, until the next load sorts it.
    expect(
      keys(moveOnBoard(board, 'FLT-3', status('To do'), {}, undefined, 'FLT-9').cards),
    ).toEqual(['FLT-1', 'FLT-2', 'FLT-3']);
  });

  it('puts a card back after the card it followed within the same list too (an Undo of a move between columns or within one)', () => {
    expect(
      keys(moveOnBoard(board, 'FLT-1', status('To do'), {}, undefined, 'FLT-2').cards),
    ).toEqual(['FLT-2', 'FLT-1']);
    expect(keys(moveOnBoard(board, 'FLT-2', status('To do'), {}, undefined, null).cards)).toEqual([
      'FLT-2',
      'FLT-1',
    ]);
    expect(
      moveOnBoard(board, 'FLT-2', status('To do'), {}, undefined, null).cards[0]?.status,
    ).toEqual(status('To do'));
  });

  it('places a card next to its anchor in its column, and takes it off the board for the backlog', () => {
    expect(
      keys(moveOnBoard(board, 'FLT-1', status('Code review'), { before: 'FLT-2' }).cards),
    ).toEqual(['FLT-1', 'FLT-2']);
    expect(keys(moveOnBoard(board, 'FLT-1', null, {}).cards)).toEqual(['FLT-2']);
    expect(moveOnBoard(board, 'FLT-9', status('Done'), {})).toBe(board);
  });
});

describe('laneBeside', () => {
  it('names the next lane in a direction, the panel after the last column, and none past an end', () => {
    expect(laneBeside(FLEET, status('Reopened').id, -1)?.name).toBe('To do');
    expect(laneBeside(FLEET, status('In QA').id, 1)?.name).toBe('Done');
    expect(laneBeside(FLEET, status('To do').id, -1)).toBeNull();
    expect(laneBeside(FLEET, status('Closed').id, 1)).toBeNull();
  });
});

describe('nextChanged', () => {
  it('finds the next changed card after the focused one in column order, wrapping once', () => {
    const order = [
      boardCard('FLT-1', { changed: true }),
      boardCard('FLT-2'),
      boardCard('FLT-3', { changed: true }),
    ];
    expect(nextChanged(order, null)?.key).toBe('FLT-1');
    expect(nextChanged(order, 'FLT-1')?.key).toBe('FLT-3');
    expect(nextChanged(order, 'FLT-3')?.key).toBe('FLT-1');
    expect(nextChanged([boardCard('FLT-2')], null)).toBeNull();
  });

  it('orders column by column, then the panel', () => {
    const board = {
      cards: [boardCard('FLT-1', { status: status('Code review') }), boardCard('FLT-2')],
      done: [boardCard('FLT-3', { status: status('Done') })],
    };
    expect(keys(visualOrder(FLEET, board))).toEqual(['FLT-2', 'FLT-1', 'FLT-3']);
  });
});

describe('cardMoves', () => {
  const column = [boardCard('FLT-1'), boardCard('FLT-2'), boardCard('FLT-3')];

  it('offers the allowed statuses in order, then the steps and edges that move the card, the backlog on the Scrum view, and the copy line', () => {
    const entries = cardMoves(FLEET, 'sprint', column[1]!, column, true);
    expect(
      entries
        .filter((e) => e.kind === 'status')
        .map((e) => (e.kind === 'status' ? e.status.name : '')),
    ).toEqual([
      'Reopened',
      'In progress',
      'Code review',
      'Ready for QA',
      'In QA',
      'Done',
      'Closed',
    ]);
    expect(entries.filter((e) => e.kind !== 'status')).toEqual([
      { kind: 'up', place: { before: 'FLT-1' } },
      { kind: 'down', place: { after: 'FLT-3' } },
      { kind: 'top', place: { before: 'FLT-1' } },
      { kind: 'bottom', place: { after: 'FLT-3' } },
      { kind: 'backlog' },
      { kind: 'copy' },
    ]);
  });

  it('offers no step past an end, no bottom while cards are left to load, no backlog on the Kanban view, and for a done card its statuses only', () => {
    const others = (entries: { kind: string }[]) =>
      entries.map((e) => e.kind).filter((k) => k !== 'status');
    expect(others(cardMoves(FLEET, 'open', column[0]!, column, true))).toEqual([
      'down',
      'bottom',
      'copy',
    ]);
    expect(others(cardMoves(FLEET, 'open', column[0]!, column, false))).toEqual(['down', 'copy']);
    const done = boardCard('FLT-9', { status: status('Closed') });
    const doneMoves = cardMoves(FLEET, 'sprint', done, [done], true);
    expect(doneMoves.map((e) => e.kind).every((k) => k === 'status')).toBe(true);
    expect(doneMoves.some((e) => e.kind === 'status' && e.status.name === 'Reopened')).toBe(true);
    expect(
      cardMoves(NARROW, 'open', boardCard('FLT-4', { status: status('Reopened') }), [], true).some(
        (e) => e.kind === 'status' && e.status.name === 'In QA',
      ),
    ).toBe(false);
  });
});

describe('windowDays', () => {
  it("is the sprint's working days on the Scrum view and the last 14 days on the Kanban view", () => {
    const sprint = {
      number: 14,
      name: 'Sprint 14',
      goal: '',
      startDate: '2026-11-16',
      endDate: '2026-11-26',
    };
    expect(windowDays({ scope: 'sprint', today: '2026-11-23', sprint })).toEqual([
      '2026-11-16',
      '2026-11-17',
      '2026-11-18',
      '2026-11-19',
      '2026-11-20',
      '2026-11-23',
      '2026-11-24',
      '2026-11-25',
      '2026-11-26',
    ]);
    const open = windowDays({ scope: 'open', today: '2026-11-20', sprint: null });
    expect(open).toHaveLength(14);
    expect([open[0], open.at(-1)]).toEqual(['2026-11-07', '2026-11-20']);
    // The Kanban view keeps its 14 days while a sprint runs (the answer carries the sprint on both scopes).
    expect(windowDays({ scope: 'open', today: '2026-11-23', sprint })).toHaveLength(14);
  });
});

describe('undoOf', () => {
  const reopened = BOARD.cards.find((card) => card.key === 'FLT-450')!;
  it('offers Undo after every drop and keeps where the card was: the card before it in the one order, and the one above it in its column', () => {
    expect(undoOf(FLEET, BOARD, reopened, status('Ready for QA'))).toEqual({
      key: 'FLT-450',
      from: status('Ready for QA'),
      to: status('Reopened'),
      resolution: null,
      after: 'FLT-449',
      above: 'FLT-449',
    });
    // Within its column, next to a card: the place goes back, the status stays.
    expect(undoOf(FLEET, BOARD, reopened, status('Reopened'))?.to).toEqual(status('Reopened'));
    // The first card of its column: nothing above it, and the card of another column before it in the order.
    const first = BOARD.cards.find((card) => card.key === 'FLT-449')!;
    expect(undoOf(FLEET, BOARD, first, status('In progress'))).toMatchObject({
      after: 'FLT-508',
      above: null,
    });
  });
  it('keeps the resolution a done card had, and its place among the panel’s rows', () => {
    const closed = BOARD.done.find((card) => card.key === 'FLT-517')!;
    expect(undoOf(FLEET, BOARD, closed, status('Reopened'))).toEqual({
      key: 'FLT-517',
      from: status('Reopened'),
      to: status('Closed'),
      resolution: "Won't do",
      after: 'FLT-516',
      above: 'FLT-516',
    });
  });
  it('offers nothing where the workflow does not lead back', () => {
    const oneWay: ProjectDetail = {
      ...FLEET,
      transitions: FLEET.transitions.filter((t) => t.toStatusId !== status('Reopened').id),
    };
    expect(undoOf(oneWay, BOARD, reopened, status('Ready for QA'))).toBeNull();
    // Within the column there is no way back to ask for.
    expect(undoOf(oneWay, BOARD, reopened, status('Reopened'))?.to).toEqual(status('Reopened'));
  });
});

// Issue preview plan, task 3.2: the modal's walk on the board, J and K down and up the lane, ← → across.
describe('the preview’s walk on the board (issue preview design, "Walking")', () => {
  const board = {
    cards: [
      boardCard('FLT-1'),
      boardCard('FLT-2'),
      boardCard('FLT-3'),
      boardCard('FLT-4', { status: status('Code review') }),
    ],
    done: [boardCard('FLT-5', { status: status('Done') })],
  };
  const lanes = walkLanes(FLEET, board, true);
  const keysAt = (at: { lane: number; index: number } | null) =>
    at ? lanes[at.lane]!.keys[at.index] : null;

  it('takes the open lanes with their cards as drawn, and the done panel last only when it is shown', () => {
    const shown = lanes.filter((lane) => lane.keys.length);
    expect([
      shown.map((lane) => lane.keys),
      lanes.at(-1)?.status,
      walkLanes(FLEET, board, false).some((lane) => lane.status === null),
    ]).toEqual([[['FLT-1', 'FLT-2', 'FLT-3'], ['FLT-4'], ['FLT-5']], null, false]);
  });

  it('walks down and up the lane, stops at its edges, and crosses to the same place in the next lane with cards or its last', () => {
    const from = walkFrom(lanes, 'FLT-3', null)!;
    expect([
      keysAt(walkTo(lanes, from, 'up')),
      walkTo(lanes, from, 'down'),
      keysAt(walkTo(lanes, from, 'right')),
      keysAt(walkTo(lanes, walkFrom(lanes, 'FLT-4', null)!, 'right')),
      walkTo(lanes, walkFrom(lanes, 'FLT-1', null)!, 'left'),
      walkTo(lanes, walkFrom(lanes, 'FLT-5', null)!, 'right'),
    ]).toEqual(['FLT-2', null, 'FLT-4', 'FLT-5', null, null]);
    const wide = [
      { status: null, keys: ['FLT-1', 'FLT-2'] },
      { status: null, keys: ['FLT-3', 'FLT-4', 'FLT-5'] },
    ];
    expect(walkTo(wide, { lane: 0, index: 1 }, 'right')).toEqual({ lane: 1, index: 1 });
  });

  it('keeps a card that left the board in its place, so J and K go on from its neighbours', () => {
    const after = walkLanes(
      FLEET,
      { ...board, cards: board.cards.filter((c) => c.key !== 'FLT-2') },
      true,
    );
    const gone = walkFrom(after, 'FLT-2', walkFrom(lanes, 'FLT-2', null))!;
    expect([
      gone.gone,
      after[gone.lane]!.keys[walkTo(after, gone, 'down')!.index],
      after[gone.lane]!.keys[walkTo(after, gone, 'up')!.index],
    ]).toEqual([true, 'FLT-3', 'FLT-1']);
  });
});
