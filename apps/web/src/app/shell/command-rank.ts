/** The command menu's ranking (design 2026-11-24, "Ranking while typing" and "What an empty query shows"), pure so its specs need no DOM. */

export type GroupId =
  | 'subject'
  | 'project'
  | 'issues'
  | 'recent'
  | 'pages'
  | 'projects'
  | 'workspace'
  | 'general'
  /** The guide's pages (help prototype): added by the menu after the ranking, last. */
  | 'help';
export type Marks = readonly (readonly [number, number])[];

export interface RankRow {
  id: string;
  kind: 'action' | 'page' | 'project' | 'issue' | 'general';
  group: GroupId;
  /** Its place in the empty list; ties keep it. */
  order: number;
  /** The label plus its sub ("Board in Depot floor"). */
  text: string;
  /** A project's key. */
  altText?: string;
  synonyms?: readonly string[];
  /** Typed-only by phrase: End the sprint, Sign out, Use the Auto theme. */
  phrases?: readonly string[];
  /** Never in the empty list. */
  typedOnly?: boolean;
  /** The current project's verbs and pages. */
  ofCurrentProject: boolean;
  /** The current project's own project row (−40). */
  ownProjectRow?: boolean;
  /** +40. */
  newIssue?: boolean;
  /** The page you are on. */
  current?: boolean;
  /** Never selected. */
  locked?: boolean;
  /** An issue row (a recent, the server's, or the lookup's): scored by `scoreIssue` alone. */
  issue?: IssueRankInput;
  /** The row of an exact key typed, before or after its lookup answered. */
  lookup?: true;
}
export interface IssueRankInput {
  key: string;
  title: string;
  open: boolean;
  recent: boolean;
  inCurrentProject: boolean;
}
/** `keyMarks`: the letters matched in `altText` (a project's key), when that was the better match. */
export interface Ranked {
  row: RankRow;
  score: number;
  marks: Marks;
  keyMarks?: Marks;
}

const KIND_BONUS: Record<RankRow['kind'], number> = {
  project: 60,
  page: 45,
  action: 25,
  issue: 0,
  general: 0,
};
/** The most rows of a group shown while typing; groups not named are never capped (actions). The Issues group's 7 are kept by `steady`, which knows the rows already shown. */
const CAP: Partial<Record<GroupId, number>> = { pages: 5, projects: 5 };
export const ISSUES_SHOWN = 7;
const PHRASE_SCORE = 150;
/** A query that is one of a row's whole phrases ("delete issue"): above any label match with every bonus (300 + 60 + 20 + 40), so the verb typed in full is row 1 even where a label starts the same words ("Deleted issues in Settings"). */
const WHOLE_PHRASE_SCORE = 450;
const EXACT_KEY = 10_000;
/** The title tiers of an issue, from the label tiers: starts, word start, inside (every word at a word start counts as inside). */
const TITLE_SCORE: Record<number, number> = { 300: 260, 230: 200, 180: 110, 120: 110 };
const ISSUE_MIN = 2;
const PHRASE_MIN = 3;
const SYNONYM_MIN = 2;

/** Trimmed, runs of spaces made single, lower case, at most 100 characters (the search API's limit). */
export function normaliseQuery(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').toLowerCase().slice(0, 100);
}

const wordChar = /[\p{L}\p{N}]/u;

/** Where `query` starts a word of `text` (lower case both), from `from` on; -1 when nowhere. */
function wordStart(text: string, query: string, from = 0): number {
  for (let at = text.indexOf(query, from); at >= 0; at = text.indexOf(query, at + 1))
    if (at === 0 || !wordChar.test(text[at - 1] ?? '')) return at;
  return -1;
}

/** The four label tiers (300, 230, 180, 120) and the synonym tier (90, from 2 characters, only when the label misses); null when nothing matches. `query` is normalised. */
export function scoreText(
  query: string,
  text: string,
  synonyms: readonly string[] = [],
): { score: number; marks: Marks } | null {
  if (!query) return null;
  const label = text.toLowerCase();
  const span = (at: number, length = query.length) => [at, at + length] as const;
  if (label.startsWith(query)) return { score: 300, marks: [span(0)] };
  const start = wordStart(label, query);
  if (start > 0) return { score: 230, marks: [span(start)] };
  const words = query.split(' ');
  if (words.length > 1) {
    const starts = words.map((word) => wordStart(label, word));
    if (starts.every((at) => at >= 0))
      return { score: 180, marks: starts.map((at, n) => span(at, words[n]?.length)) };
  }
  const inside = label.indexOf(query);
  if (inside >= 0) return { score: 120, marks: [span(inside)] };
  if (
    query.length >= SYNONYM_MIN &&
    synonyms.some((synonym) => synonym.toLowerCase().startsWith(query))
  )
    return { score: 90, marks: [] };
  return null;
}

/** What a query says about keys: a whole key (`[A-Z][A-Z0-9]{1,9}-[1-9][0-9]*`, any case) upper-cased in `key`; a key prefix ("dpf-") with `key` null; a bare number of 1 to 6 digits read as a key of the current project. Null otherwise, and for a bare number with no current project. Any case. */
export function parseKey(query: string, projectKey: string | null): { key: string | null } | null {
  const key = /^([a-z][a-z0-9]{1,9})-([1-9][0-9]*)?$/i.exec(query);
  if (key) return { key: key[2] ? query.toUpperCase() : null };
  if (projectKey !== null && /^[1-9][0-9]{0,5}$/.test(query))
    return { key: `${projectKey}-${query}` };
  return null;
}

/** Exact key (or a bare number read as one) 10,000; key prefix 520 − 4 × the key's length, from 2 characters; title 260 / 200 / 110 from 2 characters; then +18 open, +45 recent, +8 current project. A bare number marks only its digits. Null when nothing matches. `query` is normalised, `exact` is `parseKey`'s key. */
export function scoreIssue(
  query: string,
  issue: IssueRankInput,
  exact: string | null,
): { score: number; marks: Marks; keyMarks: Marks } | null {
  const terms = (issue.open ? 18 : 0) + (issue.recent ? 45 : 0) + (issue.inCurrentProject ? 8 : 0);
  const key = issue.key.toLowerCase();
  if (issue.key === exact) {
    const from = key.startsWith(query) ? 0 : key.length - query.length;
    return { score: EXACT_KEY + terms, marks: [], keyMarks: [[from, key.length]] };
  }
  if (query.length < ISSUE_MIN) return null;
  if (key.startsWith(query))
    return { score: 520 - 4 * key.length + terms, marks: [], keyMarks: [[0, query.length]] };
  const title = scoreText(query, issue.title);
  if (!title || title.score === 90) return null;
  return { score: (TITLE_SCORE[title.score] ?? 0) + terms, marks: title.marks, keyMarks: [] };
}

/** Whether row 1 may be selected while a title search is on its way ("No fast Enter away from the project"): the lookup row, a recent issue or an issue of the current project (never another project's search row, which a match of this project may still land above), a row of the issue on screen or of the current project, or a project whose whole key is the query. */
export function selectableWhilePending(row: RankRow, query: string): boolean {
  return (
    row.lookup === true ||
    (row.issue !== undefined && (row.issue.inCurrentProject || row.issue.recent)) ||
    row.ofCurrentProject ||
    (row.kind === 'project' && row.altText?.toLowerCase() === normaliseQuery(query))
  );
}

function scoreRow(query: string, row: RankRow, exact: string | null): Ranked | null {
  if (row.issue) {
    const found = scoreIssue(query, row.issue, exact);
    return found && { row, ...found };
  }
  if (row.phrases) {
    const phrases = row.phrases.map((phrase) => phrase.toLowerCase());
    const found = query.length >= PHRASE_MIN && phrases.some((phrase) => phrase.startsWith(query));
    if (!found) return null;
    return { row, score: phrases.includes(query) ? WHOLE_PHRASE_SCORE : PHRASE_SCORE, marks: [] };
  }
  const byText = scoreText(query, row.text, row.synonyms);
  const byKey = row.altText === undefined ? null : scoreText(query, row.altText);
  const best = byKey && (!byText || byKey.score > byText.score) ? byKey : byText;
  if (!best) return null;
  const score =
    best.score +
    KIND_BONUS[row.kind] +
    (row.ofCurrentProject ? 20 : 0) +
    (row.newIssue ? 40 : 0) -
    (row.ownProjectRow ? 40 : 0);
  return best === byKey && byKey !== byText
    ? { row, score, marks: [], keyMarks: best.marks }
    : { row, score, marks: best.marks };
}

/** While typing, the workspace pages join the Pages group and recent issues the Issues group. */
const typingGroup = (row: RankRow): GroupId =>
  row.group === 'workspace' ? 'pages' : row.group === 'recent' ? 'issues' : row.group;

/** The Issues group's order: an exact key first, then the current project's issues, then the others, each by score (the scored list is already in score order, and the sort is stable). */
const currentFirst = (a: Ranked, b: Ranked) =>
  Number(b.score >= EXACT_KEY) - Number(a.score >= EXACT_KEY) ||
  Number(b.row.issue?.inCurrentProject ?? false) - Number(a.row.issue?.inCurrentProject ?? false);

/** Rows grouped by their group, in the order each group first appears in `ranked`. */
function grouped(ranked: Ranked[], groupOf: (row: RankRow) => GroupId) {
  const groups = new Map<GroupId, Ranked[]>();
  for (const each of ranked) {
    const id = groupOf(each.row);
    groups.set(id, [...(groups.get(id) ?? []), each]);
  }
  return [...groups].map(([group, rows]) => ({ group, rows }));
}

/** Rows that match, scored with the kind, current-project, New issue and own-project terms, in groups ordered by their best row with General last; the empty query gives the empty list in its fixed order with typed-only rows left out. Row 1 of an empty query is the first row of this result that is not locked. While typing, the workspace pages join the Pages group and recent issues the Issues group, whose order puts `exact` (`parseKey`'s key) first, then the current project's issues. */
export function rank(
  query: string,
  rows: readonly RankRow[],
  exact: string | null = null,
): { group: GroupId; rows: Ranked[] }[] {
  const byOrder = (a: Ranked, b: Ranked) => a.row.order - b.row.order;
  const normal = normaliseQuery(query);
  if (!normal)
    return grouped(
      rows
        .filter((row) => !row.typedOnly)
        .map((row) => ({ row, score: 0, marks: [] }))
        .sort(byOrder),
      (row) => row.group,
    );
  const scored = rows
    .map((row) => scoreRow(normal, row, exact))
    .filter((ranked): ranked is Ranked => ranked !== null)
    .sort((a, b) => b.score - a.score || byOrder(a, b));
  const groups = grouped(scored, typingGroup).map(({ group, rows }) => ({
    group,
    rows: (group === 'issues' ? [...rows].sort(currentFirst) : rows).slice(
      0,
      CAP[group] ?? rows.length,
    ),
  }));
  return [
    ...groups.filter((group) => group.group !== 'general'),
    ...groups.filter((group) => group.group === 'general'),
  ];
}

export type RankedGroups = ReturnType<typeof rank>;

/** The list as shown for one query ("Rows never move under a fast Enter"): `before` is the list shown for the same query, or null for a new one. Groups already shown keep their order, a late group goes after them and before General, and the Issues rows already shown keep their places, late ones joining below, at most 7 in all. */
export function steady(before: RankedGroups | null, now: RankedGroups): RankedGroups {
  const fresh = new Map(now.map((group) => [group.group, group]));
  const kept = (before ?? []).map((group) => group.group).filter((id) => fresh.has(id));
  const order = [...kept, ...now.map((group) => group.group).filter((id) => !kept.includes(id))];
  const shown =
    before?.find((group) => group.group === 'issues')?.rows.map(({ row }) => row.id) ?? [];
  const place = ({ row }: Ranked) => {
    const at = shown.indexOf(row.id);
    return at < 0 ? shown.length : at;
  };
  return [...order.filter((id) => id !== 'general'), ...order.filter((id) => id === 'general')].map(
    (id) => {
      const group = fresh.get(id) ?? { group: id, rows: [] };
      if (id !== 'issues') return group;
      return {
        group: id,
        rows: [...group.rows].sort((a, b) => place(a) - place(b)).slice(0, ISSUES_SHOWN),
      };
    },
  );
}
