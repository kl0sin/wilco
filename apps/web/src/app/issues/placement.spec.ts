import type { IssueListItem } from '@wilco/contracts';
import {
  applyPlace,
  groupOf,
  inBacklog,
  isDone,
  menuMoves,
  movable,
  orderRefusal,
  undoReason,
  placeForDrop,
  placeForStep,
  samePlace,
  type ListId,
} from './placement';
import { backlogItem, HANDOVER, OFFLINE } from './testing';

const list = (...keys: string[]): IssueListItem[] => keys.map((key) => backlogItem(key));
const keysOf = (items: readonly IssueListItem[] | undefined) =>
  (items ?? []).map((item) => item.key);

describe('the lists of the grouped backlog', () => {
  it("names an epic's group by its key and the issues with no epic as one more group, all of them the backlog, none a sprint", () => {
    expect(groupOf(OFFLINE)).toBe('epic:FLT-180');
    expect(groupOf(null)).toBe('epic:none');
    expect([inBacklog('backlog'), inBacklog('epic:FLT-180'), inBacklog('epic:none')]).toEqual([
      true,
      true,
      true,
    ]);
    expect(inBacklog(14)).toBe(false);
  });
});

describe('placeForDrop', () => {
  it('puts a dropped issue after the one above the gap, before the first, or at the top of an empty list', () => {
    const rest = list('FLT-1', 'FLT-2', 'FLT-3');
    expect(placeForDrop(rest, 2)).toEqual({ after: 'FLT-2' });
    expect(placeForDrop(rest, 0)).toEqual({ before: 'FLT-1' });
    expect(placeForDrop(rest, 3)).toEqual({ after: 'FLT-3' });
    expect(placeForDrop([], 0)).toEqual({ at: 'top' });
  });
});

describe('placeForStep', () => {
  it('moves one place up or down within the list, and nowhere past its ends', () => {
    const items = list('FLT-1', 'FLT-2', 'FLT-3');
    expect(placeForStep(items, 'FLT-2', -1)).toEqual({ before: 'FLT-1' });
    expect(placeForStep(items, 'FLT-2', 1)).toEqual({ after: 'FLT-3' });
    expect(placeForStep(items, 'FLT-1', -1)).toBeNull();
    expect(placeForStep(items, 'FLT-3', 1)).toBeNull();
    expect(placeForStep(items, 'FLT-9', 1)).toBeNull();
    expect(placeForStep(list('FLT-1'), 'FLT-1', 1)).toBeNull();
  });
});

describe('applyPlace', () => {
  const lists = new Map<ListId, IssueListItem[]>([
    ['backlog', list('FLT-1', 'FLT-2', 'FLT-3')],
    [14, list('FLT-4', 'FLT-5')],
    [15, []],
  ]);
  it('moves a block next to its anchor in the order sent, leaving every other list as it was', () => {
    const next = applyPlace(lists, ['FLT-3', 'FLT-1'], 14, { after: 'FLT-4' });
    expect(keysOf(next.get('backlog'))).toEqual(['FLT-2']);
    expect(keysOf(next.get(14))).toEqual(['FLT-4', 'FLT-3', 'FLT-1', 'FLT-5']);
    expect(keysOf(next.get(15))).toEqual([]);
  });
  it('puts issues at the top or the bottom of a list, and into an empty one', () => {
    expect(keysOf(applyPlace(lists, ['FLT-5'], 'backlog', { at: 'top' }).get('backlog'))).toEqual([
      'FLT-5',
      'FLT-1',
      'FLT-2',
      'FLT-3',
    ]);
    expect(keysOf(applyPlace(lists, ['FLT-1'], 14, { at: 'bottom' }).get(14))).toEqual([
      'FLT-4',
      'FLT-5',
      'FLT-1',
    ]);
    expect(keysOf(applyPlace(lists, ['FLT-2'], 15, { at: 'top' }).get(15))).toEqual(['FLT-2']);
  });
  it('reorders within one list, before and after an anchor', () => {
    expect(
      keysOf(applyPlace(lists, ['FLT-3'], 'backlog', { before: 'FLT-1' }).get('backlog')),
    ).toEqual(['FLT-3', 'FLT-1', 'FLT-2']);
    expect(
      keysOf(applyPlace(lists, ['FLT-1'], 'backlog', { after: 'FLT-2' }).get('backlog')),
    ).toEqual(['FLT-2', 'FLT-1', 'FLT-3']);
  });
  it('keeps the order of a move without a place, and lands an unknown anchor at the end', () => {
    expect(keysOf(applyPlace(lists, ['FLT-2'], 14, {}).get(14))).toEqual([
      'FLT-4',
      'FLT-5',
      'FLT-2',
    ]);
    expect(keysOf(applyPlace(lists, ['FLT-2'], 14, { before: 'FLT-99' }).get(14))).toEqual([
      'FLT-4',
      'FLT-5',
      'FLT-2',
    ]);
  });
  it('takes a block out of sight when its place lies past the loaded rows of a list with more pages', () => {
    const paged = (place: Parameters<typeof applyPlace>[3]) =>
      applyPlace(lists, ['FLT-1'], 14, place, false);
    expect([keysOf(paged({ at: 'bottom' }).get(14)), keysOf(paged({}).get(14))]).toEqual([
      ['FLT-4', 'FLT-5'],
      ['FLT-4', 'FLT-5'],
    ]);
    expect(keysOf(paged({ after: 'FLT-99' }).get(14))).toEqual(['FLT-4', 'FLT-5']);
    expect(keysOf(paged({ at: 'bottom' }).get('backlog'))).toEqual(['FLT-2', 'FLT-3']);
    // A place among the loaded rows, or the top, is known.
    expect(keysOf(paged({ at: 'top' }).get(14))).toEqual(['FLT-1', 'FLT-4', 'FLT-5']);
    expect(keysOf(paged({ after: 'FLT-4' }).get(14))).toEqual(['FLT-4', 'FLT-1', 'FLT-5']);
  });
  it('creates the target list when it is not there yet', () => {
    expect(keysOf(applyPlace(lists, ['FLT-1'], 16, { at: 'top' }).get(16))).toEqual(['FLT-1']);
  });
  it("keeps a sprint's done rows at its foot, where the server lists them, when a row goes to its bottom", () => {
    const sprint = new Map<ListId, IssueListItem[]>([
      ['backlog', list('FLT-1')],
      [14, [backlogItem('FLT-4'), backlogItem('FLT-6', { done: true })]],
    ]);
    expect(keysOf(applyPlace(sprint, ['FLT-1'], 14, { at: 'bottom' }).get(14))).toEqual([
      'FLT-4',
      'FLT-1',
      'FLT-6',
    ]);
  });

  it("gives the rows moving into a group that group's epic, or none, and leaves every other row as it was", () => {
    const groups = new Map<ListId, IssueListItem[]>([
      [
        'epic:FLT-180',
        [backlogItem('FLT-1', { parent: OFFLINE }), backlogItem('FLT-2', { parent: OFFLINE })],
      ],
      ['epic:FLT-212', [backlogItem('FLT-3', { parent: HANDOVER })]],
      ['epic:none', list('FLT-4')],
    ]);
    const joined = applyPlace(
      groups,
      ['FLT-1'],
      'epic:FLT-212',
      { before: 'FLT-3' },
      true,
      HANDOVER,
    );
    expect(keysOf(joined.get('epic:FLT-212'))).toEqual(['FLT-1', 'FLT-3']);
    expect(joined.get('epic:FLT-212')?.map((item) => item.parent?.key)).toEqual([
      'FLT-212',
      'FLT-212',
    ]);
    expect(joined.get('epic:FLT-180')?.map((item) => item.parent?.key)).toEqual(['FLT-180']);
    const left = applyPlace(groups, ['FLT-2'], 'epic:none', { after: 'FLT-4' }, true, null);
    expect(keysOf(left.get('epic:none'))).toEqual(['FLT-4', 'FLT-2']);
    expect(left.get('epic:none')?.[1]?.parent).toBeNull();
    // A join that keeps its place, into a group whose loaded rows do not say where: out of sight until the group is read.
    const kept = applyPlace(groups, ['FLT-4'], 'epic:FLT-180', {}, false, OFFLINE);
    expect([keysOf(kept.get('epic:FLT-180')), keysOf(kept.get('epic:none'))]).toEqual([
      ['FLT-1', 'FLT-2'],
      [],
    ]);
  });

  it('changes nothing it was given', () => {
    applyPlace(lists, ['FLT-1'], 15, { at: 'top' });
    expect(keysOf(lists.get('backlog'))).toEqual(['FLT-1', 'FLT-2', 'FLT-3']);
    expect(keysOf(lists.get(15))).toEqual([]);
  });
});

describe('isDone and movable', () => {
  it('knows a done issue by its status category, and leaves it out of the open part', () => {
    const sprint = [backlogItem('FLT-4'), backlogItem('FLT-6', { done: true })];
    expect(sprint.map(isDone)).toEqual([false, true]);
    expect(keysOf(movable(sprint))).toEqual(['FLT-4']);
  });
});

describe('menuMoves', () => {
  const sprints = [{ number: 14 }, { number: 15 }];
  it("offers one place up and down, the row's list ends, then every other list: a sprint at its bottom, the backlog at its top", () => {
    expect(menuMoves('backlog', list('FLT-1', 'FLT-2', 'FLT-3'), 'FLT-2', sprints)).toEqual([
      { kind: 'up', to: 'backlog', place: { before: 'FLT-1' } },
      { kind: 'down', to: 'backlog', place: { after: 'FLT-3' } },
      { kind: 'top', to: 'backlog', place: { at: 'top' } },
      { kind: 'bottom', to: 'backlog', place: { at: 'bottom' } },
      { kind: 'list', to: 14, place: { at: 'bottom' } },
      { kind: 'list', to: 15, place: { at: 'bottom' } },
    ]);
    expect(menuMoves(14, list('FLT-4'), 'FLT-4', sprints)).toEqual([
      { kind: 'list', to: 15, place: { at: 'bottom' } },
      { kind: 'list', to: 'backlog', place: { at: 'top' } },
    ]);
  });
  it('offers no step past the ends of the first and the last row', () => {
    const items = list('FLT-1', 'FLT-2', 'FLT-3');
    expect(menuMoves('backlog', items, 'FLT-1', []).map((move) => move.kind)).toEqual([
      'down',
      'bottom',
    ]);
    expect(menuMoves('backlog', items, 'FLT-3', []).map((move) => move.kind)).toEqual([
      'up',
      'top',
    ]);
  });
  it('offers nothing for a done row or a key the list does not hold, and works on the open part of a sprint only (decision 38)', () => {
    const sprint = [
      backlogItem('FLT-4'),
      backlogItem('FLT-5'),
      backlogItem('FLT-6', { done: true }),
    ];
    expect(menuMoves(14, sprint, 'FLT-6', sprints)).toEqual([]);
    expect(menuMoves(14, sprint, 'FLT-9', sprints)).toEqual([]);
    expect(menuMoves(14, sprint, 'FLT-5', sprints).map((move) => move.kind)).toEqual([
      'up',
      'top',
      'list',
      'list',
    ]);
    expect(placeForStep(movable(sprint), 'FLT-5', 1)).toBeNull();
    expect(placeForDrop(movable(sprint), 2)).toEqual({ after: 'FLT-5' });
  });
});

describe('menuMoves of the grouped backlog', () => {
  const sprints = [{ number: 14 }, { number: 15 }];
  const groups = ['epic:FLT-180', 'epic:FLT-212', 'epic:none'] as const;
  it('offers a step and the top inside the group, the sprints, then every other epic and "No epic" last, each keeping the place', () => {
    const rows = [
      backlogItem('FLT-1', { parent: OFFLINE }),
      backlogItem('FLT-2', { parent: OFFLINE }),
      backlogItem('FLT-3', { parent: OFFLINE }),
    ];
    expect(menuMoves('epic:FLT-180', rows, 'FLT-2', sprints, groups)).toEqual([
      { kind: 'up', to: 'epic:FLT-180', place: { before: 'FLT-1' } },
      { kind: 'down', to: 'epic:FLT-180', place: { after: 'FLT-3' } },
      { kind: 'top', to: 'epic:FLT-180', place: { before: 'FLT-1' } },
      { kind: 'list', to: 14, place: { at: 'bottom' } },
      { kind: 'list', to: 15, place: { at: 'bottom' } },
      { kind: 'list', to: 'epic:FLT-212', place: {} },
      { kind: 'list', to: 'epic:none', place: {} },
    ]);
    expect(menuMoves('epic:none', list('FLT-4'), 'FLT-4', [], groups)).toEqual([
      { kind: 'list', to: 'epic:FLT-180', place: {} },
      { kind: 'list', to: 'epic:FLT-212', place: {} },
    ]);
  });
  it("sends a sprint's row back to the top of the backlog, in its own epic's group", () => {
    expect(
      menuMoves(15, [backlogItem('FLT-5', { parent: HANDOVER })], 'FLT-5', sprints, groups),
    ).toEqual([
      { kind: 'list', to: 14, place: { at: 'bottom' } },
      { kind: 'list', to: 'epic:FLT-212', place: { at: 'top' } },
    ]);
    expect(menuMoves(15, list('FLT-5'), 'FLT-5', sprints, groups).at(-1)).toEqual({
      kind: 'list',
      to: 'epic:none',
      place: { at: 'top' },
    });
  });
});

describe('samePlace', () => {
  it('knows a block that already sits at its place, so nothing is sent', () => {
    const items = list('FLT-1', 'FLT-2', 'FLT-3');
    expect(samePlace(items, ['FLT-2'], { after: 'FLT-1' })).toBe(true);
    expect(samePlace(items, ['FLT-2'], { before: 'FLT-3' })).toBe(true);
    expect(samePlace(items, ['FLT-1'], { at: 'top' })).toBe(true);
    expect(samePlace(items, ['FLT-3'], { at: 'bottom' })).toBe(true);
    expect(samePlace(items, ['FLT-2', 'FLT-3'], { after: 'FLT-1' })).toBe(true);
    expect(samePlace(items, ['FLT-2'], {})).toBe(true);
  });
  it('knows a place the block does not hold yet', () => {
    const items = list('FLT-1', 'FLT-2', 'FLT-3');
    expect(samePlace(items, ['FLT-2'], { after: 'FLT-3' })).toBe(false);
    expect(samePlace(items, ['FLT-2'], { at: 'top' })).toBe(false);
    expect(samePlace(items, ['FLT-3', 'FLT-2'], { after: 'FLT-1' })).toBe(false);
    expect(samePlace(items, ['FLT-9'], { at: 'top' })).toBe(false);
  });
});

describe('under a filter', () => {
  const sprints = [{ number: 14 }, { number: 15 }];
  const groups = ['epic:FLT-180', 'epic:FLT-212', 'epic:none'] as const;
  const offline = (...keys: string[]) => keys.map((key) => backlogItem(key, { parent: OFFLINE }));
  const kinds = (moves: readonly { kind: string }[]) => moves.map((move) => move.kind);

  it('offers To the top and To the bottom in One list and a sprint for every open row, the first and the last shown too', () => {
    const items = list('FLT-1', 'FLT-2', 'FLT-3');
    expect(menuMoves('backlog', items, 'FLT-1', [], undefined, true)).toEqual([
      { kind: 'down', to: 'backlog', place: { after: 'FLT-2' } },
      { kind: 'top', to: 'backlog', place: { at: 'top' } },
      { kind: 'bottom', to: 'backlog', place: { at: 'bottom' } },
    ]);
    expect(kinds(menuMoves('backlog', items, 'FLT-3', [], undefined, true))).toEqual([
      'up',
      'top',
      'bottom',
    ]);
    expect(kinds(menuMoves(14, list('FLT-4'), 'FLT-4', sprints, undefined, true))).toEqual([
      'top',
      'bottom',
      'list',
      'list',
    ]);
    // A done row still has no move.
    expect(
      menuMoves(14, [backlogItem('FLT-6', { done: true })], 'FLT-6', sprints, undefined, true),
    ).toEqual([]);
  });

  it('offers a group’s first-row item only from the third row shown, before the first shown row', () => {
    const rows = offline('FLT-1', 'FLT-2', 'FLT-3');
    const tops = (key: string) =>
      menuMoves('epic:FLT-180', rows, key, sprints, groups, true).filter(
        (move) => move.kind === 'top',
      );
    expect(tops('FLT-1')).toEqual([]);
    expect(tops('FLT-2')).toEqual([]);
    expect(tops('FLT-3')).toEqual([
      { kind: 'top', to: 'epic:FLT-180', place: { before: 'FLT-1' } },
    ]);
    // No bottom of a group, filtered or not, and the other lists as unfiltered.
    expect(menuMoves('epic:FLT-180', rows, 'FLT-2', sprints, groups, true)).toEqual([
      { kind: 'up', to: 'epic:FLT-180', place: { before: 'FLT-1' } },
      { kind: 'down', to: 'epic:FLT-180', place: { after: 'FLT-3' } },
      { kind: 'list', to: 14, place: { at: 'bottom' } },
      { kind: 'list', to: 15, place: { at: 'bottom' } },
      { kind: 'list', to: 'epic:FLT-212', place: {} },
      { kind: 'list', to: 'epic:none', place: {} },
    ]);
  });

  it('never takes To the top or To the bottom for a place the block already holds, and still knows a shown neighbour', () => {
    const items = list('FLT-1', 'FLT-2', 'FLT-3');
    expect(samePlace(items, ['FLT-1'], { at: 'top' }, true)).toBe(false);
    expect(samePlace(items, ['FLT-3'], { at: 'bottom' }, true)).toBe(false);
    expect(samePlace(items, ['FLT-2'], { after: 'FLT-1' }, true)).toBe(true);
    expect(samePlace(items, ['FLT-2'], { before: 'FLT-3' }, true)).toBe(true);
    expect(samePlace(items, ['FLT-2'], {}, true)).toBe(true);
  });

  it('drops into a list showing no open row at the end Move to uses: a sprint’s bottom, the backlog’s top, a group keeping its place', () => {
    expect(placeForDrop([], 0, true, 15)).toEqual({ at: 'bottom' });
    expect(placeForDrop([], 0, true, 'backlog')).toEqual({ at: 'top' });
    expect(placeForDrop([], 0, true, 'epic:FLT-180')).toEqual({});
    // Unfiltered, the top as today; between rows, the same anchors either way.
    expect(placeForDrop([], 0, false, 15)).toEqual({ at: 'top' });
    const rest = list('FLT-1', 'FLT-2');
    expect(placeForDrop(rest, 1, true, 15)).toEqual({ after: 'FLT-1' });
    expect(placeForDrop(rest, 0, true, 15)).toEqual({ before: 'FLT-1' });
  });
});

describe('orderRefusal', () => {
  const refused = (status: number, code = 'x') => orderRefusal({ status, error: { code } });

  it('reads a refused order the same way for the backlog and the issue page', () => {
    expect(refused(409, 'project_archived')).toBe('archived');
    expect(refused(403)).toBe('forbidden');
    expect(refused(404)).toBe('forbidden');
    expect(refused(409, 'sprint_ended')).toBe('gone');
    expect(refused(422, 'validation_failed')).toBe('gone');
    expect(refused(500)).toBe('not_saved');
    expect(refused(0, 'network')).toBe('not_saved');
  });
});

describe('undoReason', () => {
  const refused = (status: number, code = 'x', message = code) =>
    undoReason({ status, error: { code, message } });

  it('reads an Undo the server refused by its code first, the same for the board and the backlog', () => {
    expect(refused(409, 'moved_meanwhile').reason).toBe('moved');
    expect(refused(409, 'changed_meanwhile').reason).toBe('edited');
    expect(refused(409, 'place_changed').reason).toBe('place');
    expect(refused(422, 'transition_not_allowed').reason).toBe('not_allowed');
    expect(refused(422, 'resolution_invalid').reason).toBe('resolution_invalid');
    expect(refused(422, 'resolution_required').reason).toBe('resolution_required');
    expect(refused(409, 'sprint_ended', 'Sprint 14 has ended.')).toEqual({
      reason: 'sprint_ended',
      sprint: 'Sprint 14 has ended.',
    });
    // A tab left open across the sprints switch: the server's sentence, as it said it (sprints switch review M3).
    expect(
      refused(
        409,
        'sprints_off',
        'Yard check does not use sprints. A project Admin turns them on in Settings.',
      ),
    ).toEqual({
      reason: 'sprints_off',
      sprint: 'Yard check does not use sprints. A project Admin turns them on in Settings.',
    });
    // The epic an Undo would put the issue back in was deleted or turned standard: the server's sentence names it.
    expect(refused(409, 'epic_gone', 'DSP-193 was deleted or is no longer an epic.')).toEqual({
      reason: 'epic_gone',
      epic: 'DSP-193 was deleted or is no longer an epic.',
    });
    expect(refused(409, 'project_archived').reason).toBe('archived');
    // A 404 of the issue or of the move is "no longer there"; of the project, a right that went.
    expect(refused(404, 'issue_not_found').reason).toBe('gone');
    expect(refused(404, 'move_not_found').reason).toBe('gone');
    expect(refused(404, 'project_not_found').reason).toBe('forbidden');
    expect(refused(403, 'forbidden').reason).toBe('forbidden');
    expect(refused(0, 'nothing_written').reason).toBe('unchanged');
    expect(refused(500, 'internal').reason).toBe('not_saved');
    expect(refused(0, 'offline').reason).toBe('not_saved');
    expect(refused(409, 'constructor').reason).toBe('not_saved');
  });
});
