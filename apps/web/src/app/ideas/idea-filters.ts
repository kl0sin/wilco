import type { BoardField, IdeaFilters, IdeaHealth, IdeasBoard } from '@wilco/contracts';
import { HEALTH_WORDS } from './idea-words';

/** Something with repeated query keys, as Angular's `ParamMap` is. */
interface QueryValues {
  keys: readonly string[];
  getAll(name: string): string[];
}

const HEALTHS: readonly (IdeaHealth | 'none')[] = ['on_track', 'at_risk', 'off_track', 'none'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const FIELD_KEY = /^f-([0-9a-f-]{36})$/;
/** The field kinds a filter is offered for: one or several of a list, a person. */
const filterable = (field: BoardField) =>
  field.retiredAt === null &&
  (field.type === 'select' || field.type === 'multi_select' || field.type === 'user');
const unique = <T>(values: readonly T[]) => [...new Set(values)];

/**
 * The list's filters as the address holds them (ideas design, "Filters"): `text`, `health` (`on_track`, `at_risk`, `off_track`, `none`), `owner` (person ids, `none`), `stage` (status names) and `f-<field id>` (option ids, person ids, `none`), each a repeated key. Unknown keys and values are dropped, against the board once it has arrived; until then the address is read as it is, so a link keeps its filters while the board is on its way. The address itself is never rewritten.
 */
export function readFilters(params: QueryValues, board: IdeasBoard | null): IdeaFilters {
  const filters: { -readonly [K in keyof IdeaFilters]: IdeaFilters[K] } = {};
  const text = params.getAll('text')[0]?.trim();
  if (text) filters.text = text;
  const health = unique(params.getAll('health')).filter((value): value is IdeaHealth | 'none' =>
    HEALTHS.includes(value as IdeaHealth),
  );
  if (health.length) filters.health = health;
  const owner = unique(params.getAll('owner')).filter((v) => v === 'none' || UUID.test(v));
  if (owner.length) filters.owner = owner;
  const stage = unique(params.getAll('stage')).filter(
    (name) => !board || board.statuses.some((status) => status.name === name),
  );
  if (stage.length) filters.stage = stage;
  const fields: Record<string, string[]> = {};
  for (const key of params.keys) {
    const id = FIELD_KEY.exec(key)?.[1];
    if (!id) continue;
    const field = board?.fields.find((each) => each.id === id);
    if (board && (!field || !filterable(field))) continue;
    const values = unique(params.getAll(key)).filter((value) => {
      if (value === 'none' || !field) return true;
      if (field.type === 'user') return UUID.test(value);
      return field.options.some((each) => each.id === value);
    });
    if (values.length) fields[id] = values;
  }
  if (Object.keys(fields).length) filters.fields = fields;
  return filters;
}

/** The query parameters of the filters, every key of the list's named (null leaves it out): what `router.navigate([], { queryParams, queryParamsHandling: 'merge' })` writes. */
export function filterParams(
  filters: IdeaFilters,
  board: IdeasBoard | null = null,
): Record<string, string | string[] | null> {
  const list = (values: readonly string[] | undefined) => (values?.length ? [...values] : null);
  const params: Record<string, string | string[] | null> = {
    text: filters.text?.trim() || null,
    health: list(filters.health),
    owner: list(filters.owner),
    stage: list(filters.stage),
  };
  // A field filter cleared is written as null, so the merge takes it out of the address.
  for (const field of board?.fields ?? []) params[`f-${field.id}`] = null;
  for (const [id, values] of Object.entries(filters.fields ?? {})) params[`f-${id}`] = list(values);
  return params;
}

export function hasFilters(filters: IdeaFilters): boolean {
  return (
    !!filters.text ||
    !!filters.health?.length ||
    !!filters.owner?.length ||
    !!filters.stage?.length ||
    Object.values(filters.fields ?? {}).some((values) => values.length > 0)
  );
}

/** The list fields the bar holds as pills (ideas design, "Filters"): the shown ones in column order, then Area and Customer segments, three at most; a scale is not one of them (it waits under More), so the template's view gives Horizon, Area, Customer segments. */
export function barFields(board: IdeasBoard): BoardField[] {
  const list = board.fields.filter(
    (field) =>
      field.retiredAt === null &&
      field.look !== 'scale' &&
      (field.type === 'select' || field.type === 'multi_select'),
  );
  const shown = board.view.columns.flatMap((column) => {
    const field = list.find((each) => `field:${each.id}` === column);
    return field ? [field] : [];
  });
  const byRole = (['area', 'segments'] as const).flatMap((role) => {
    const field = list.find((each) => each.role === role);
    return field ? [field] : [];
  });
  return unique([...shown, ...byRole]).slice(0, 3);
}

/** A filter offered under More: Stage, or one of the board's other list or person fields. */
export interface MoreFilter {
  key: string;
  label: string;
  field: BoardField | null;
}

/** What More offers, in the board's field order after Stage: everything filterable the bar does not hold. */
export function moreFilters(board: IdeasBoard): MoreFilter[] {
  const bar = new Set(barFields(board).map((field) => field.id));
  return [
    { key: 'stage', label: $localize`Stage`, field: null },
    ...board.fields
      .filter((field) => filterable(field) && !bar.has(field.id))
      .map((field) => ({ key: `f-${field.id}`, label: field.name, field })),
  ];
}

/** The Showing line's sentence (ideas design, "The Showing line"; the prototype's words where the design is silent): one filter with one value is said in words, two or more are "your filters"; never a number. `names` names people by id. */
export function showingSentence(
  filters: IdeaFilters,
  board: IdeasBoard | null,
  names: ReadonlyMap<string, string>,
): string {
  type On = [key: string, values: readonly string[]];
  const all: On[] = [
    ['health', filters.health ?? []],
    ['owner', filters.owner ?? []],
    ['stage', filters.stage ?? []],
    ...Object.entries(filters.fields ?? {}),
  ];
  const on = all.filter(([, values]) => values.length > 0);
  const text = filters.text?.trim();
  if (!text && on.length === 0) return $localize`Showing all ideas.`;
  if (text && on.length === 0) return $localize`Showing ideas that mention “${text}:text:”.`;
  const mixed = $localize`Showing ideas by your filters.`;
  if (text || on.length > 1 || on[0]![1].length > 1) return mixed;
  const [key, [value]] = on[0]! as [string, [string]];
  if (key === 'health') {
    if (value === 'none') return $localize`Showing ideas with no update yet.`;
    const word = HEALTH_WORDS[value as IdeaHealth]().toLocaleLowerCase();
    return $localize`Showing ideas that are ${word}:health:.`;
  }
  if (key === 'owner') {
    if (value === 'none') return $localize`Showing the ideas nobody owns.`;
    const name = names.get(value);
    return name ? $localize`Showing the ideas ${name}:person: owns.` : mixed;
  }
  if (key === 'stage') return $localize`Showing ideas where the stage is ${value}:stage:.`;
  const field = board?.fields.find((each) => each.id === key);
  if (!field) return mixed;
  const fieldName = field.name.toLocaleLowerCase();
  if (value === 'none')
    return field.role === 'horizon'
      ? $localize`Showing ideas placed nowhere yet.`
      : $localize`Showing ideas with no ${fieldName}:field:.`;
  const label =
    field.type === 'user'
      ? names.get(value)
      : field.options.find((each) => each.id === value)?.label;
  if (!label) return mixed;
  if (field.role === 'horizon') return $localize`Showing ideas placed in ${label}:option:.`;
  if (field.role === 'area') return $localize`Showing ideas in ${label}:option:.`;
  if (field.role === 'segments') return $localize`Showing ideas for ${label}:option:.`;
  return $localize`Showing ideas where ${fieldName}:field: is ${label}:option:.`;
}
