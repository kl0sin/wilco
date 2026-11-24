/** The command menu's ranking (design 2026-11-24, "Ranking while typing" and "What an empty query shows"), pure so its specs need no DOM. */

export type GroupId =
  'subject' | 'project' | 'issues' | 'recent' | 'pages' | 'projects' | 'workspace' | 'general';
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
/** The most rows of a group shown while typing; groups not named are never capped (actions). */
const CAP: Partial<Record<GroupId, number>> = { pages: 5, projects: 5, issues: 7 };
const PHRASE_SCORE = 150;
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

function scoreRow(query: string, row: RankRow): Ranked | null {
  if (row.phrases) {
    const found =
      query.length >= PHRASE_MIN &&
      row.phrases.some((phrase) => phrase.toLowerCase().startsWith(query));
    return found ? { row, score: PHRASE_SCORE, marks: [] } : null;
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

/** Rows grouped by their group, in the order each group first appears in `ranked`. */
function grouped(ranked: Ranked[], groupOf: (row: RankRow) => GroupId) {
  const groups = new Map<GroupId, Ranked[]>();
  for (const each of ranked) {
    const id = groupOf(each.row);
    groups.set(id, [...(groups.get(id) ?? []), each]);
  }
  return [...groups].map(([group, rows]) => ({ group, rows }));
}

/** Rows that match, scored with the kind, current-project, New issue and own-project terms, in groups ordered by their best row with General last; the empty query gives the empty list in its fixed order with typed-only rows left out. Row 1 of an empty query is the first row of this result that is not locked. While typing, the workspace pages join the Pages group. */
export function rank(
  query: string,
  rows: readonly RankRow[],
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
    .map((row) => scoreRow(normal, row))
    .filter((ranked): ranked is Ranked => ranked !== null)
    .sort((a, b) => b.score - a.score || byOrder(a, b));
  const groups = grouped(scored, (row) => (row.group === 'workspace' ? 'pages' : row.group)).map(
    ({ group, rows }) => ({ group, rows: rows.slice(0, CAP[group] ?? rows.length) }),
  );
  return [
    ...groups.filter((group) => group.group !== 'general'),
    ...groups.filter((group) => group.group === 'general'),
  ];
}
