import type { IdeaHealth } from './comments.js';
import type { BoardField, BoardView, IdeaRow } from './ideas.js';
import type { ChildCounts } from './issues.js';
import type { Status } from './projects.js';

// How the Ideas board filters, sorts and groups its one read (Ideas design, "The web: the list"): pure functions, shared by the web's list and Briefing and by MCP's list_ideas, so they never disagree. Type imports only: no zod reaches a chunk through this file.

/** A share done and in progress, in whole percent: floored, a share above zero never 0 %, and so 100 % only when every issue is done. Null with no issues. */
export interface Share {
  done: number;
  inProgress: number;
}

export function shareOf({ todo, inProgress, done }: ChildCounts): Share | null {
  const all = todo + inProgress + done;
  if (!all) return null;
  const percent = (part: number) => (part ? Math.max(1, Math.floor((100 * part) / all)) : 0);
  return { done: percent(done), inProgress: percent(inProgress) };
}

/** The list's filters, as the address holds them: OR within one, AND across them. `none` is no value (no update, nobody, an empty field). */
export interface IdeaFilters {
  text?: string;
  health?: readonly (IdeaHealth | 'none')[];
  owner?: readonly string[]; // person ids or 'none'
  stage?: readonly string[]; // status names
  fields?: Readonly<Record<string, readonly string[]>>; // field id to option ids, person ids or 'none'
}

/** Person ids to names, for a person field's groups and sort (a row carries the id alone). */
export type PersonNames = ReadonlyMap<string, string>;

const shown = (fields: readonly BoardField[]) => fields.filter((f) => f.retiredAt === null);
const fieldOf = (fields: readonly BoardField[], id: string) =>
  shown(fields).find((f) => f.id === id);
const isEmpty = (value: unknown) =>
  value === undefined ||
  value === null ||
  value === '' ||
  (Array.isArray(value) && value.length === 0);

export function ideaMatches(
  row: IdeaRow,
  filters: IdeaFilters,
  _fields: readonly BoardField[],
): boolean {
  const any = (wanted: readonly string[] | undefined, have: readonly string[]) =>
    !wanted?.length || wanted.some((w) => have.includes(w));
  const text = filters.text?.trim().toLowerCase();
  if (text && !`${row.title}\n${row.pitch}`.toLowerCase().includes(text)) return false;
  if (!any(filters.health, [row.latestUpdate?.health ?? 'none'])) return false;
  if (!any(filters.owner, [row.owner?.id ?? 'none'])) return false;
  if (!any(filters.stage, [row.status.name])) return false;
  for (const [id, wanted] of Object.entries(filters.fields ?? {})) {
    const value = row.customValues[id];
    const have = isEmpty(value) ? ['none'] : [value as never].flat().map(String);
    if (!any(wanted, have)) return false;
  }
  return true;
}

const HEALTH_ORDER: Readonly<Record<IdeaHealth, number>> = {
  off_track: 0,
  at_risk: 1,
  on_track: 2,
};
// Ascending with empty values last, whatever the direction.
type Key = number | string | null;
const byKey = (direction: 1 | -1) => (a: Key, b: Key) => {
  if (a === null || b === null) return a === null ? (b === null ? 0 : 1) : -1;
  if (typeof a === 'number' && typeof b === 'number') return direction * (a - b);
  return direction * String(a).localeCompare(String(b), 'en', { sensitivity: 'base' });
};

/** The field and direction a `field:<uuid>[:reverse]` sort names, or null for a sort that names no shown field. */
function fieldSort(sort: string, fields: readonly BoardField[]) {
  const match = /^field:([0-9a-f-]{36})(:reverse)?$/.exec(sort);
  const field = match ? fieldOf(fields, match[1]!) : undefined;
  return field ? { field, reverse: match![2] !== undefined } : null;
}

/** The sort key of a field's value, ascending in the field's natural direction (a scale and a number are highest first, so their key is negated). */
function fieldKey(field: BoardField, value: unknown, names: PersonNames): Key {
  if (isEmpty(value)) return null;
  const position = (id: unknown) => field.options.findIndex((o) => o.id === id);
  switch (field.type) {
    case 'select':
      if (position(value) < 0) return null; // an option the field no longer has reads as empty
      return field.look === 'scale' ? -position(value) : position(value);
    case 'multi_select':
      return Math.min(...(value as string[]).map(position));
    case 'number':
      return -(value as number);
    case 'checkbox':
      return value ? 0 : 1;
    case 'user':
      return names.get(value as string) ?? String(value);
    default:
      return String(value); // text, and a date as YYYY-MM-DD: soonest first
  }
}

/** The rows in the sort's order inside the board's own (rank), which breaks every tie: a new array, the rows given are left as they are. An unknown sort is our order. */
export function sortIdeas(
  rows: readonly IdeaRow[],
  sort: string,
  fields: readonly BoardField[],
  names: PersonNames = new Map(),
): IdeaRow[] {
  const keyed = (key: (row: IdeaRow) => Key, direction: 1 | -1 = 1) => {
    const compare = byKey(direction);
    return rows
      .map((row, index) => ({ row, index, key: key(row) }))
      .sort((a, b) => compare(a.key, b.key) || a.index - b.index)
      .map(({ row }) => row);
  };
  switch (sort) {
    case 'health':
      return keyed((r) => (r.latestUpdate ? HEALTH_ORDER[r.latestUpdate.health] : null));
    case 'delivery':
      // Furthest first: the done share, then in progress, then attached; nothing attached last.
      return keyed((r) =>
        r.delivery.attached ? -(r.delivery.done * 10_000 + r.delivery.inProgress * 100 + 1) : null,
      );
    case 'update':
      return keyed((r) => r.latestUpdate?.occurredAt ?? null, -1);
    case 'title':
      return keyed((r) => r.title);
    case 'updated':
      return keyed((r) => r.updatedAt, -1);
  }
  const named = fieldSort(sort, fields);
  if (!named) return [...rows];
  return keyed(
    (r) => fieldKey(named.field, r.customValues[named.field.id], names),
    named.reverse ? -1 : 1,
  );
}

/** The sentence a group carries, by role, never by label; the web words each in its own language, MCP in GROUP_SENTENCES. */
export type GroupSentence =
  | 'now'
  | 'next'
  | 'later'
  | 'not_placed'
  | 'shipped'
  | 'not_doing'
  | 'stage_new'
  | 'stage_worked_out'
  | 'stage_built';
export const GROUP_SENTENCES: Readonly<Record<GroupSentence, string>> = {
  now: 'Being built, or about to be',
  next: 'Agreed, starting after what is now',
  later: 'Worth doing, not planned yet',
  not_placed: 'Waiting for a place on a horizon',
  shipped: 'Delivered lately',
  not_doing: 'Decided against, with the reason',
  stage_new: 'Nobody has placed these yet',
  stage_worked_out: 'Talking to customers before anyone builds',
  stage_built: 'The work is under way in the delivery projects',
};
// The template's stages, by their template names: a renamed stage has its name alone (Ideas design, "Groups").
const STAGE_SENTENCES: Readonly<Record<string, GroupSentence>> = {
  'New, waiting to be looked at': 'stage_new',
  'Being worked out': 'stage_worked_out',
  'Being built': 'stage_built',
};

/** One group of the list. `key`: an option, status or person id, a health, or one of 'none', 'all', 'shipped', 'not_doing'. `name` is the option's, status's or person's name, or the built-in name in English for the others. */
export interface IdeaGroup {
  key: string;
  name: string;
  sentence: GroupSentence | null;
  done: boolean;
  items: IdeaRow[];
}

const groupable = (field: BoardField | undefined) =>
  field !== undefined && (field.type === 'select' || field.type === 'user');

/** The rows in their groups, in the order of the rows given inside each; the done ideas always last, as Shipped (the first done status) and Not doing (the others); an empty group is not drawn. A group the board cannot draw (a field not shown, or not a select or person field) is by stage. */
export function groupIdeas(
  rows: readonly IdeaRow[],
  group: string,
  fields: readonly BoardField[],
  statuses: readonly Status[],
  names: PersonNames = new Map(),
): IdeaGroup[] {
  const open = rows.filter((r) => r.status.category !== 'done');
  const doneRows = rows.filter((r) => r.status.category === 'done');
  const shippedId = statuses.find((s) => s.category === 'done')?.id;
  const groups: IdeaGroup[] = [];
  const add = (key: string, name: string, sentence: GroupSentence | null, items: IdeaRow[]) =>
    groups.push({ key, name, sentence, done: false, items });
  const field = group.startsWith('field:') ? fieldOf(fields, group.slice(6)) : undefined;

  if (groupable(field) && field) {
    const value = (r: IdeaRow) => r.customValues[field.id];
    if (field.type === 'select') {
      const held = new Set(open.map(value));
      const known = new Set(field.options.map((o) => o.id));
      const roles = field.optionRoles;
      for (const o of [
        ...field.options.filter((o) => !o.retired),
        ...field.options.filter((o) => o.retired && held.has(o.id)),
      ])
        add(
          o.id,
          o.label,
          roles[o.id] ?? null,
          open.filter((r) => value(r) === o.id),
        );
      add(
        'none',
        field.role === 'horizon' ? 'Not placed' : `No ${field.name.toLowerCase()}`,
        field.role === 'horizon' ? 'not_placed' : null,
        open.filter((r) => !known.has(value(r) as string)),
      );
    } else {
      const people = [...new Set(open.map(value).filter((v) => !isEmpty(v)) as string[])];
      const nameOf = (id: string) => names.get(id) ?? id;
      people.sort((a, b) => byKey(1)(nameOf(a), nameOf(b)));
      for (const id of people)
        add(
          id,
          nameOf(id),
          null,
          open.filter((r) => value(r) === id),
        );
      add(
        'none',
        `No ${field.name.toLowerCase()}`,
        null,
        open.filter((r) => isEmpty(value(r))),
      );
    }
  } else if (group === 'owner') {
    const owners = new Map(open.flatMap((r) => (r.owner ? [[r.owner.id, r.owner.name]] : [])));
    for (const [id, name] of [...owners].sort((a, b) => byKey(1)(a[1], b[1])))
      add(
        id,
        name,
        null,
        open.filter((r) => r.owner?.id === id),
      );
    add(
      'none',
      'Nobody',
      null,
      open.filter((r) => !r.owner),
    );
  } else if (group === 'health') {
    for (const [key, name] of [
      ['off_track', 'Off track'],
      ['at_risk', 'At risk'],
      ['on_track', 'On track'],
    ] as const)
      add(
        key,
        name,
        null,
        open.filter((r) => r.latestUpdate?.health === key),
      );
    add(
      'none',
      'No update yet',
      null,
      open.filter((r) => !r.latestUpdate),
    );
  } else if (group === 'none') {
    add('all', '', null, open);
  } else {
    for (const s of statuses.filter((s) => s.category !== 'done'))
      add(
        s.id,
        s.name,
        STAGE_SENTENCES[s.name] ?? null,
        open.filter((r) => r.status.id === s.id),
      );
  }
  groups.push(
    {
      key: 'shipped',
      name: 'Shipped',
      sentence: 'shipped',
      done: true,
      items: doneRows.filter((r) => r.status.id === shippedId),
    },
    {
      key: 'not_doing',
      name: 'Not doing',
      sentence: 'not_doing',
      done: true,
      items: doneRows.filter((r) => r.status.id !== shippedId),
    },
  );
  return groups.filter((g) => g.items.length > 0);
}

const BUILT_IN_GROUPS: ReadonlySet<string> = new Set(['stage', 'owner', 'health', 'none']);
const BUILT_IN_SORTS: ReadonlySet<string> = new Set([
  'rank',
  'health',
  'delivery',
  'update',
  'title',
  'updated',
]);
const fieldIdOf = (id: string) => (id.startsWith('field:') ? id.slice(6) : null);

/** A stored view as the list draws it (Ideas design, "A stored view never breaks the list"): columns of fields not shown skipped; a group it cannot draw falls back to the board's, else stage; a sort on a field not shown, or a word it does not know, to our order. Nothing else changes, so a field shown again comes back. */
export function viewFallback(
  view: BoardView,
  fields: readonly BoardField[],
  board: BoardView,
): BoardView {
  const drawable = (group: string) => {
    const id = fieldIdOf(group);
    return id === null ? BUILT_IN_GROUPS.has(group) : groupable(fieldOf(fields, id));
  };
  return {
    columns: view.columns.filter((c) => {
      const id = fieldIdOf(c);
      return id === null || fieldOf(fields, id) !== undefined;
    }),
    group: drawable(view.group) ? view.group : drawable(board.group) ? board.group : 'stage',
    sort: BUILT_IN_SORTS.has(view.sort) || fieldSort(view.sort, fields) ? view.sort : 'rank',
  };
}
