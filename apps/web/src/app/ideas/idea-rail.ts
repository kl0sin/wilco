import type { CustomValue, FieldRole, IdeasBoard } from '@wilco/contracts';

/** One row of an idea's Details, in the design's order by role (ideas design, "The web: the idea's page", Details). The issue page's rail draws them; a field row names a field the project shows. */
export type IdeaRailRow =
  | 'health'
  | 'stage'
  | 'owner'
  | 'raised'
  | 'key'
  | { field: string; readOnly: boolean; scale?: boolean; shared?: boolean };

/** Details' role groups, hairline to hairline, Health, Stage, Owner and Raised by in their places; Key closes. */
export const ROLE_GROUPS: readonly (readonly (
  FieldRole | 'health' | 'stage' | 'owner' | 'raised'
)[])[] = [
  ['health', 'stage', 'horizon', 'owner', 'raised'],
  ['impact', 'effort', 'category', 'confidence'],
  ['goal', 'area', 'segments', 'customers'],
  ['start', 'target'],
];

export const empty = (value: CustomValue | null | undefined) =>
  value === null || value === undefined || value === '' || (Array.isArray(value) && !value.length);

const rank = (order: readonly string[], id: string) => {
  const at = order.indexOf(id);
  return at < 0 ? order.length : at;
};

/** Details' rows (ideas design, "Details"): the role groups in their order, a role field left out when the project does not show it, any further board field after them in the board's view's order, Key last; for a reader (`onBoard` false), and for a row nobody may change (Horizon on a done idea), no empty field. Without the board, the built-in rows and Key. `railLeft`: how many groups stand in the left column on a sheet 640 to 960 wide, who and what when it shows a row. Its own file, outside the idea's lazy chunk, so the loading skeleton counts the same rows before the idea is read (`ideaShapeOf`). */
export function ideaRail(
  board: Pick<IdeasBoard, 'fields' | 'view'> | null | undefined,
  values: Readonly<Record<string, CustomValue>>,
  onBoard: boolean,
  done: boolean,
): { rail: IdeaRailRow[][]; railLeft: number } {
  if (!board) return { rail: [['health', 'stage', 'owner', 'raised'], ['key']], railLeft: 1 };
  const roles = new Map(
    board.fields.flatMap((field) => (field.role ? [[field.role, field] as const] : [])),
  );
  // A scale (Impact, Effort) is drawn as its ticks with the word, as the list's rows draw it.
  const scale = (id: string) =>
    board.fields.some((field) => field.id === id && field.look === 'scale');
  // A field set up in another project too: its options are changed there, not in Columns › Options.
  const shared = (id: string) => board.fields.some((field) => field.id === id && field.shared);
  const shown = (id: string, readOnly = false): IdeaRailRow[] =>
    (onBoard && !readOnly) || !empty(values[id])
      ? [
          {
            field: id,
            readOnly,
            ...(scale(id) ? { scale: true } : {}),
            ...(shared(id) ? { shared: true } : {}),
          },
        ]
      : [];
  const used = new Set<string>();
  const groups = ROLE_GROUPS.map((group) =>
    group.flatMap((role): IdeaRailRow[] => {
      if (role === 'health' || role === 'stage' || role === 'owner' || role === 'raised')
        return [role];
      const field = roles.get(role);
      if (!field) return [];
      used.add(field.id);
      return shown(field.id, role === 'horizon' && done);
    }),
  );
  const order = board.view.columns
    .filter((column) => column.startsWith('field:'))
    .map((column) => column.slice('field:'.length));
  const further = board.fields
    .filter((field) => !used.has(field.id))
    .sort((a, b) => rank(order, a.id) - rank(order, b.id))
    .flatMap((field) => shown(field.id));
  return {
    rail: [...groups, further, ['key' as const]].filter((group) => group.length > 0),
    // Who (never empty: Health, Stage, Owner, Raised by) and what, when it shows a row.
    railLeft: groups.slice(0, 2).filter((group) => group.length > 0).length,
  };
}
