import type { BoardField } from '@wilco/contracts';
import { ideaRail, type IdeaRailRow } from './idea-rail';
import { IDEA_FIELDS, ideasBoard } from './testing';

const F = IDEA_FIELDS;
const names = (rail: IdeaRailRow[][]) =>
  rail.map((group) =>
    group.map((row) =>
      typeof row === 'string'
        ? row
        : (Object.values(F).find((field) => field.id === row.field)?.name ?? row.field),
    ),
  );

describe('ideaRail', () => {
  it('counts Details by role for a person on the board: every field the board shows, in five groups, Key last; who and what on the left', () => {
    const { rail, railLeft } = ideaRail(ideasBoard(), {}, true, false);
    expect(names(rail)).toEqual([
      ['health', 'stage', 'Horizon', 'owner', 'raised'],
      ['Impact', 'Effort', 'Category', 'Confidence'],
      ['Goal', 'Area', 'Customer segments', 'Customers'],
      ['Start', 'Target'],
      ['key'],
    ]);
    expect(railLeft).toBe(2);
    expect(rail[1]![0]).toEqual({ field: F.impact.id, readOnly: false, scale: true });
  });

  it('for a reader, only the fields with a value; a done idea’s empty Horizon for everyone', () => {
    const values = { [F.impact.id]: F.impact.options[0]!.id, [F.goal.id]: 'Fewer calls' };
    expect(names(ideaRail(ideasBoard(), values, false, false).rail)).toEqual([
      ['health', 'stage', 'owner', 'raised'],
      ['Impact'],
      ['Goal'],
      ['key'],
    ]);
    expect(ideaRail(ideasBoard(), {}, false, false).railLeft).toBe(1);
    expect(names(ideaRail(ideasBoard(), {}, true, true).rail)[0]).toEqual([
      'health',
      'stage',
      'owner',
      'raised',
    ]);
  });

  it('puts a field added from the board after the role groups, in the view’s order, and keeps the built-in rows without a board', () => {
    const extra = (n: number, name: string) =>
      ({ ...F.goal, id: `extra-${n}`, name, role: null }) as BoardField;
    const board = ideasBoard({ fields: [...Object.values(F), extra(1, 'Cost'), extra(2, 'Risk')] });
    board.view = { ...board.view, columns: [...board.view.columns, 'field:extra-2' as const] };
    const { rail } = ideaRail(board, {}, true, false);
    expect(names(rail).at(-2)).toEqual(['extra-2', 'extra-1']);
    expect(ideaRail(null, {}, true, false)).toEqual({
      rail: [['health', 'stage', 'owner', 'raised'], ['key']],
      railLeft: 1,
    });
  });
});
