import {
  FILTER_TEXT,
  FILTER_VALUE,
  FILTER_VALUES_CAP,
  type IssueListItem,
  type PersonRef,
  type Priority,
  prioritySchema,
  SPRINT_NUMBER,
} from '@wilco/contracts';

/** The issue list's filters as the URL holds them (milestone 6 decision 42): names for status and type, `me`, `none` or an id for assignee, epics' keys or `none` (epics design, one key `epic` from the address to the service), and at most one sprint, `backlog` (not in a sprint) or a sprint's number, as the API takes it. */
export interface Filters {
  readonly text: string | null;
  readonly status: readonly string[];
  readonly type: readonly string[];
  readonly assignee: readonly string[];
  readonly priority: readonly Priority[];
  readonly label: readonly string[];
  readonly epic: readonly string[];
  readonly sprint: readonly string[];
  /** `['1']`: customers' requests only (Customer Service design, "From customers"); one value at most, as the sprint. */
  readonly customer: readonly string[];
}
export type FilterKey = Exclude<keyof Filters, 'text'>;
/** The URL's key order, text first (decision 42). */
export const FILTER_KEYS: readonly FilterKey[] = [
  'status',
  'type',
  'assignee',
  'priority',
  'label',
  'epic',
  'sprint',
  'customer',
];
export const NO_FILTERS: Filters = {
  text: null,
  status: [],
  type: [],
  assignee: [],
  priority: [],
  label: [],
  epic: [],
  sprint: [],
  customer: [],
};

/** What a list says when the filters leave it empty: the issue list's sentence, the same string in the backlog's lists, groups and sprints (filters design, call 8). */
export const NOTHING_MATCHES = $localize`Nothing matches these filters.`;

const LEVEL: Readonly<Record<string, number>> = Object.fromEntries(
  prioritySchema.options.map((priority, index) => [priority, index]),
);
const codePoints = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
/** Values match whatever their case (decision 42). */
export const folded = (value: string) => value.toLowerCase();
/** A person's name from the people already loaded (null until they are), or null when they are not among them. */
export const nameIn = (people: readonly PersonRef[] | null, id: string): string | null =>
  people?.find((person) => person.id === id)?.name ?? null;
const byFolded = (a: string, b: string) => codePoints(folded(a), folded(b));
/** The order inside a key, computed from the URL alone, so a rename never reorders a link: priority by level, assignee `me`, `none`, then ids, the rest by lower-cased code points. */
const ORDER: Record<FilterKey, (a: string, b: string) => number> = {
  status: byFolded,
  type: byFolded,
  label: byFolded,
  // `none` first, then the epics by their number (one project, so one prefix).
  epic: (a, b) => {
    const number = (v: string) => (v === 'none' ? 0 : Number(v.slice(v.lastIndexOf('-') + 1)));
    return number(a) - number(b) || codePoints(a, b);
  },
  sprint: (a, b) => (a === 'backlog' ? 0 : Number(a)) - (b === 'backlog' ? 0 : Number(b)),
  priority: (a, b) => (LEVEL[a] ?? 0) - (LEVEL[b] ?? 0),
  customer: codePoints,
  assignee: (a, b) => {
    const rank = (v: string) => (v === 'me' ? 0 : v === 'none' ? 1 : 2);
    return rank(a) - rank(b) || codePoints(a, b);
  },
};

/** A value of the address as its schema gives it, or null when malformed. The sprint is checked here, by the API's own pattern, because the API takes one sprint and not a repeated key. */
function valueOf(key: FilterKey, raw: string): string | null {
  if (key === 'sprint') {
    const value = raw.trim();
    return value === 'backlog' || SPRINT_NUMBER.test(value) ? value : null;
  }
  const parsed = FILTER_VALUE[key].safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/** Something with repeated query keys, as Angular's `ParamMap` is. */
export interface QueryValues {
  getAll(name: string): string[];
}

/** The canonical filters of a URL, leniently: a malformed value is dropped, values are trimmed by their schema, deduplicated case-insensitively, sorted by ORDER and capped at FILTER_VALUES_CAP per key (one sprint: the backlog before a number, the lowest number first). A well-formed value that names nothing is kept (its pill says "(not found)"). Unknown keys are ignored. */
export function parseFilters(params: QueryValues): Filters {
  const values = (key: FilterKey): string[] => {
    const kept = new Map<string, string>();
    for (const raw of params.getAll(key)) {
      const value = valueOf(key, raw);
      if (value !== null && !kept.has(folded(value))) kept.set(folded(value), value);
    }
    return [...kept.values()]
      .sort(ORDER[key])
      .slice(0, key === 'sprint' || key === 'customer' ? 1 : FILTER_VALUES_CAP);
  };
  const text = FILTER_TEXT.safeParse(params.getAll('text')[0] ?? '');
  return {
    text: text.success ? text.data : null,
    status: values('status'),
    type: values('type'),
    assignee: values('assignee'),
    priority: values('priority') as Priority[],
    label: values('label'),
    epic: values('epic'),
    sprint: values('sprint'),
    customer: values('customer'),
  };
}

/** The query parameters of the filters, in the canonical key order, defaults left out: what `router.navigate([], { queryParams })` writes (Angular keeps the insertion order and drops a null key, checked for milestone 6 Task 15). */
export function filterParams(filters: Filters): Record<string, string | string[] | null> {
  const params: Record<string, string | string[] | null> = { text: filters.text };
  for (const key of FILTER_KEYS) params[key] = filters[key].length > 0 ? [...filters[key]] : null;
  return params;
}

/** The filters as `[key, value]` pairs in the canonical order: the issues request's query, and what an address must hold to be canonical. */
export function filterPairs(filters: Filters): [string, string][] {
  return Object.entries(filterParams(filters)).flatMap(([key, value]) =>
    value === null ? [] : [value].flat().map((each): [string, string] => [key, each]),
  );
}

/** The filters as the address will hold them once written (each key sorted, deduplicated and capped by `parseFilters`): what comes back after a navigation. */
export function canonicalFilters(filters: Filters): Filters {
  const pairs = filterPairs(filters);
  return parseFilters({
    getAll: (name) => pairs.filter(([key]) => key === name).map(([, value]) => value),
  });
}

/** One string per filter set, to tell whether two URLs ask for the same list. */
export const filtersKey = (filters: Filters): string => JSON.stringify(filterParams(filters));

export const hasFilters = (filters: Filters): boolean =>
  filters.text !== null || FILTER_KEYS.some((key) => filters[key].length > 0);

/** Whether an issue the page just created belongs in the filtered list, on the fields a new issue has (labels are empty on create, so a label filter never matches; the dialog places it in its sprint after the create, so under a sprint filter the page reads the list again instead). The epic filter takes standard issues only: a key matches the issue's epic, `none` an issue with none; an epic matches neither. Mirrors IssueService.search: change both. */
export function matches(issue: IssueListItem, filters: Filters, me: string | null): boolean {
  const any = (wanted: readonly string[], value: string) =>
    wanted.length === 0 || wanted.some((w) => folded(w) === folded(value));
  const assignee = issue.assignee?.id ?? null;
  const text = filters.text === null ? null : folded(filters.text);
  return (
    any(filters.status, issue.status.name) &&
    any(filters.type, issue.type.name) &&
    (filters.priority.length === 0 || filters.priority.includes(issue.priority)) &&
    filters.label.length === 0 &&
    filters.sprint.length === 0 &&
    (filters.customer.length === 0 || !!issue.customer) &&
    (filters.epic.length === 0 ||
      (issue.type.level === 'standard' &&
        filters.epic.some((e) =>
          e === 'none' ? issue.parent === null : folded(e) === folded(issue.parent?.key ?? ''),
        ))) &&
    (filters.assignee.length === 0 ||
      filters.assignee.some((a) =>
        a === 'none' ? assignee === null : (a === 'me' ? me : a) === assignee,
      )) &&
    (text === null || folded(issue.title).includes(text) || folded(issue.key).startsWith(text))
  );
}

/** The key of the one epic the filters ask for when nothing else is asked for (the Showing line then draws its tag), else null. */
export function oneEpic(filters: Filters): string | null {
  const [only, ...rest] = filters.epic;
  const alone =
    filters.text === null && FILTER_KEYS.every((key) => key === 'epic' || !filters[key].length);
  return alone && only !== undefined && only !== 'none' && !rest.length ? only : null;
}

/** The result summary line (decision 47): what the list shows, never a total, always one whole sentence (filters mockup frame 01 says "Showing all issues." without filters). A filter set of one value in one key, or the text alone, gets its own sentence, and the epic key alone names its epics, several joined (epics design, "The web: the board and the issue list"); anything more says "matching your filters", because a sentence put together from clauses cannot be translated whole. `nameOf` gives a person's name from the people already loaded, `epicOf` an epic's name from the epics already loaded, each null when unknown. */
export function summary(
  filters: Filters,
  nameOf: (id: string) => string | null,
  epicOf: (key: string) => string | null = () => null,
): string {
  if (!hasFilters(filters)) return $localize`Showing all issues.`;
  const keys = FILTER_KEYS.filter((key) => filters[key].length > 0);
  if (filters.text !== null)
    return keys.length === 0
      ? $localize`Showing issues matching “${filters.text}:text:”.`
      : $localize`Showing issues matching your filters.`;
  const [only] = keys;
  if (keys.length === 1 && only === 'customer')
    return $localize`Showing issues raised by customers.`;
  if (keys.length === 1 && only === 'epic') {
    if (filters.epic.length === 1 && filters.epic[0] === 'none')
      return $localize`Showing issues without an epic.`;
    const names = filters.epic.map((key) => (key === 'none' ? null : epicOf(key)));
    if (names.every((name) => name !== null))
      return $localize`Showing the issues of ${names.join(', ')}:name:.`;
  }
  const [value] = only === undefined ? [] : filters[only];
  if (keys.length === 1 && value !== undefined && filters[only as FilterKey].length === 1) {
    if (only === 'label') return $localize`Showing issues labelled ${value}:label:.`;
    if (only === 'assignee') {
      if (value === 'me') return $localize`Showing issues assigned to you.`;
      if (value === 'none') return $localize`Showing issues nobody is assigned to.`;
      const name = nameOf(value);
      if (name !== null) return $localize`Showing issues assigned to ${name}:name:.`;
    }
  }
  return $localize`Showing issues matching your filters.`;
}

/** What the page knows exists, to tell a value that names nothing (views design, "The saved query"): null while a list is not read, so nothing of it counts as gone. */
export interface Known {
  readonly statuses: readonly string[];
  readonly types: readonly string[];
  readonly labels: readonly string[] | null;
  /** The epics' keys, only once every epic is read. */
  readonly epics: readonly string[] | null;
  readonly people: readonly string[] | null;
}
export type GoneKey = 'status' | 'type' | 'label' | 'epic' | 'assignee';
export interface Gone {
  readonly key: GoneKey;
  readonly value: string;
}

/** The values of the filters that name something that no longer exists (a deleted status, type, label, epic or person), as the filter bar marks them "(not found)". */
export function goneValues(filters: Filters, known: Known): readonly Gone[] {
  const has = (names: readonly string[] | null, value: string) =>
    names === null || names.some((name) => folded(name) === folded(value));
  const lists: Record<GoneKey, readonly string[] | null> = {
    status: known.statuses,
    type: known.types,
    label: known.labels,
    epic: known.epics === null ? null : [...known.epics, 'none'],
    assignee: known.people === null ? null : [...known.people, 'me', 'none'],
  };
  return (Object.keys(lists) as GoneKey[]).flatMap((key) =>
    filters[key].filter((value) => !has(lists[key], value)).map((value) => ({ key, value })),
  );
}

/** The filters without the values that no longer exist: what "Drop what no longer exists" saves. */
export function withoutGone(filters: Filters, gone: readonly Gone[]): Filters {
  const out: Record<string, unknown> = { ...filters };
  for (const { key, value } of gone)
    out[key] = (out[key] as readonly string[]).filter((each) => each !== value);
  return out as unknown as Filters;
}

/** The Showing line with a view open whose filters name something gone: one whole sentence, never a count. */
export function goneSummary(filters: Filters, gone: readonly Gone[]): string {
  const values = FILTER_KEYS.reduce((sum, key) => sum + filters[key].length, 0);
  const [only] = gone;
  if (gone.length === 1 && values === 1 && only && filters.text === null) {
    const value = only.value;
    if (only.key === 'label')
      return $localize`Showing issues labelled ${value}:label:, which no longer exists.`;
    if (only.key === 'status')
      return $localize`Showing issues in the status ${value}:status:, which no longer exists.`;
    if (only.key === 'type')
      return $localize`Showing issues of the type ${value}:type:, which no longer exists.`;
    if (only.key === 'epic')
      return $localize`Showing the issues of ${value}:epic:, which no longer exists.`;
    return $localize`Showing issues assigned to someone who no longer exists.`;
  }
  return $localize`Showing issues matching your filters. Some of them name something that no longer exists.`;
}

/** The filters as a view keeps them, in the address's order: never the text; on the board its scope after them. */
export function viewQueryOf(filters: Filters, scope: string | null = null): string {
  const pairs = filterPairs({ ...filters, text: null });
  if (scope !== null) pairs.push(['scope', scope]);
  return new URLSearchParams(pairs).toString();
}
