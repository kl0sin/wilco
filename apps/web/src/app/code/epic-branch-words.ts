import type {
  CodeActor,
  CodePullRequestState,
  CodeEpicBranch,
  CodeEpicPart,
  CodeEpicRepository,
  CodeEpicRow,
  PersonRef,
} from '@wilco/contracts';
import { relativeTime, sentenceTime } from '../ui/format/relative-time';
import { names } from './code-words';

// The epic's branch in words (design 2026-12-18-wilco-epic-branch, "What the person sees"; prototype H5): the API answers data, these build every word and the share. Times only through `relativeTime` and `sentenceTime`.

/** "dispatch-team/dispatch-web" as the page names it: "dispatch-web". */
export const shortRepository = (fullName: string): string =>
  fullName.slice(fullName.indexOf('/') + 1);

/** A line that starts with the app's relative words ("yesterday by Piotr") stands alone: its first letter capitalised. */
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const ago = (iso: string, now: Date, locale: string) => relativeTime(new Date(iso), now, locale);

/* ===== The share ===== */

export type SharePart = 'main' | 'branch' | 'rest';

export const SHARE_LABEL: Readonly<Record<SharePart, string>> = {
  main: $localize`in main`,
  branch: $localize`only in the branch`,
  rest: $localize`not in yet`,
};

export interface EpicShare {
  /** Floored percentages; a part above zero is at least 1. */
  main: number;
  branch: number;
  rest: number;
  /** The parts above zero, in order, as the line draws them. */
  parts: readonly { part: SharePart; percent: number }[];
  /** "44% in main · 22% only in the branch · 33% not in yet", what a screen reader hears. */
  words: string;
}

type Place = 'main' | 'branch' | 'not';
const RANK: Readonly<Record<Place, number>> = { not: 0, branch: 1, main: 2 };

function placeOf(part: CodeEpicPart): Place {
  if (part.standing === 'skipped') return 'main';
  if (part.standing === 'in' || part.standing === 'pushed') return part.inMain ? 'main' : 'branch';
  return 'not';
}

/** Where each counted child stands: by its least advanced repository among those where it has a part; no part anywhere is not in yet. A done child with nothing in any of the epic's repositories needed no code and is not counted. */
function places(b: CodeEpicBranch): Place[] {
  const parts = b.repositories.flatMap((r) => r.parts);
  return b.children.flatMap((child) => {
    const mine = parts.filter((one) => one.key === child.key);
    if (!mine.length) return child.done ? [] : ['not' as const];
    return [mine.map(placeOf).reduce((a, c) => (RANK[c] < RANK[a] ? c : a))];
  });
}

/** The head's share line (design, "The head"): in main, only in the branch, not in yet, as the epic's share rounds (`floor(100 × part / n)`, a part above zero at least 1 %); null with no counted child. */
export function epicShare(b: CodeEpicBranch): EpicShare | null {
  const at = places(b);
  if (!at.length) return null;
  const percent = (place: Place) => {
    const count = at.filter((one) => one === place).length;
    return count ? Math.max(1, Math.floor((100 * count) / at.length)) : 0;
  };
  const share = { main: percent('main'), branch: percent('branch'), rest: percent('not') };
  const parts = (['main', 'branch', 'rest'] as const)
    .map((part) => ({ part, percent: share[part] }))
    .filter((one) => one.percent > 0);
  return {
    ...share,
    parts,
    words: parts.map((one) => `${one.percent}% ${SHARE_LABEL[one.part]}`).join(' · '),
  };
}

/** Every counted child is in main. */
const allInMain = (b: CodeEpicBranch) => {
  const at = places(b);
  return at.length > 0 && at.every((one) => one === 'main');
};

/* ===== Where the branch stands against main ===== */

const waiting = (actors: readonly CodeActor[], locale: string) => names(actors, locale);

/** The page's head (design, "The head"): "#N into main · opened 2 hours ago · waiting for Anna K.’s review", "#N into main · draft, opened yesterday", "Last into main: #N merged 22 hours ago by Piotr", "No pull request into main yet". */
export function headState(r: CodeEpicRepository, now: Date, locale = 'en-US'): string {
  const into = r.intoMain;
  if (into) {
    const opened = ago(into.openedAt, now, locale);
    const n = into.number;
    if (into.state === 'draft')
      return $localize`#${n}:number: into main · draft, opened ${opened}:ago:`;
    return into.waitingFor.length
      ? $localize`#${n}:number: into main · opened ${opened}:ago: · waiting for ${waiting(into.waitingFor, locale)}:names:’s review`
      : $localize`#${n}:number: into main · opened ${opened}:ago:`;
  }
  const last = r.merges[0];
  if (!last) return $localize`No pull request into main yet`;
  const when = ago(last.mergedAt, now, locale);
  return last.mergedBy
    ? $localize`Last into main: #${last.number}:number: merged ${when}:ago: by ${last.mergedBy.name}:name:`
    : $localize`Last into main: #${last.number}:number: merged ${when}:ago:`;
}

/** The epic page's row (design, "The epic page: one row"): "#N into main, open", "#N into main, draft", "Last into main: #N yesterday" ("… on 16 Dec"), "Not into main yet". From the row the issue's code carries, or the page's read. */
export function rowState(
  r: Pick<CodeEpicRow['repositories'][number], 'intoMain' | 'merges'>,
  now: Date,
  locale = 'en-US',
): string {
  const into = r.intoMain;
  if (into)
    return into.state === 'draft'
      ? $localize`#${into.number}:number: into main, draft`
      : $localize`#${into.number}:number: into main, open`;
  const last = r.merges[0];
  if (!last) return $localize`Not into main yet`;
  const { words, on } = sentenceTime(new Date(last.mergedAt), now, locale);
  return on
    ? $localize`Last into main: #${last.number}:number: on ${words}:day:`
    : $localize`Last into main: #${last.number}:number: ${words}:ago:`;
}

/* ===== Needs action ===== */

export type NeedsKind =
  'into-main' | 'open' | 'draft' | 'branch' | 'closed' | 'outside' | 'no-code';

/** One row of Needs action. `words` is the bold lead ("Waits for Tom R.’s review", "Draft", "No code yet:"); `detail` what follows it ("nothing names it", "last commit 21 hours ago"); `branchName` in mono for a branch; `number` the pull request's ("#N" after the words; the key column for the branch's own). `who` is the child's assignee, the person who must act, drawn with a face; null with `person` true is "nobody assigned". A reviewer is a GitHub person and is only named in `words`. */
export interface NeedsRow {
  kind: NeedsKind;
  /** The pull request's state, for its glyph (the branch's own and the children's); null for a branch or no code. */
  state: CodePullRequestState | null;
  key: string | null;
  number: number | null;
  title: string;
  words: string;
  detail: string | null;
  branchName: string | null;
  person: boolean;
  who: PersonRef | null;
}

/** A part of Needs action: one per repository when there are two (`repository`, its short name, is its heading), and with two, a last part with `repository` null for the children no code names ("No code in any repository"). With one repository a single part, `repository` null. `closing`: the line under the rows: `ready` "✓ Ready to go into main: nothing holds #`readyNumber` back.", `all-in` "✓ Everything is in main. Nothing needs action.", `none` "Nothing needs action." (or "Nothing needs action here." in a repository's part). */
export interface NeedsPart {
  repository: string | null;
  rows: NeedsRow[];
  closing: 'ready' | 'all-in' | 'none' | null;
  readyNumber: number | null;
}

const ORDER: Readonly<Record<NeedsKind, number>> = {
  'into-main': 0,
  open: 1,
  draft: 2,
  branch: 3,
  closed: 4,
  outside: 5,
  'no-code': 6,
};

/** Where a child's code outside the epic's branch is: "#N into develop" (", open", ", draft", ", closed without merging"), or "a3f9c1e on main, no pull request". */
function outsideWords(part: CodeEpicPart): string {
  const where = part.branchName ?? '';
  const pr = part.pullRequest;
  if (!pr)
    return $localize`${part.commit?.sha.slice(0, 7) ?? ''}:sha: on ${where}:branch:, no pull request`;
  const n = pr.number;
  switch (pr.state) {
    case 'open':
      return $localize`#${n}:number: into ${where}:branch:, open`;
    case 'draft':
      return $localize`#${n}:number: into ${where}:branch:, draft`;
    case 'closed':
      return $localize`#${n}:number: into ${where}:branch:, closed without merging`;
    default:
      return $localize`#${n}:number: into ${where}:branch:`;
  }
}

const waitsWords = (actors: readonly CodeActor[], locale: string) =>
  actors.length
    ? $localize`Waits for ${waiting(actors, locale)}:names:’s review`
    : $localize`Open, no reviewer asked`;

function repositoryRows(
  r: CodeEpicRepository,
  b: CodeEpicBranch,
  now: Date,
  locale: string,
): NeedsRow[] {
  const rows: NeedsRow[] = [];
  const base = { detail: null, branchName: null, person: false, who: null };
  if (r.intoMain)
    rows.push({
      ...base,
      kind: 'into-main',
      state: r.intoMain.state,
      key: null,
      number: r.intoMain.number,
      title: $localize`The epic’s branch into main`,
      words:
        r.intoMain.state === 'draft' ? $localize`Draft` : waitsWords(r.intoMain.waitingFor, locale),
    });
  for (const child of b.children) {
    const part = r.parts.find((one) => one.key === child.key);
    if (!part) continue;
    const row = {
      ...base,
      key: child.key,
      title: child.title,
      number: part.pullRequest?.number ?? null,
      state: part.pullRequest?.state ?? null,
    };
    const who = { person: true, who: child.assignee };
    if (part.standing === 'way' && part.pullRequest?.state === 'draft')
      rows.push({ ...row, ...who, kind: 'draft', words: $localize`Draft` });
    else if (part.standing === 'way')
      rows.push({
        ...row,
        kind: 'open',
        words: waitsWords(part.pullRequest?.waitingFor ?? [], locale),
      });
    else if (part.standing === 'branch')
      rows.push({
        ...row,
        ...who,
        kind: 'branch',
        number: null,
        state: null,
        words: $localize`Has a branch, no pull request yet`,
        branchName: part.branchName,
        detail: $localize`last commit ${ago(part.at, now, locale)}:ago:`,
      });
    else if (part.standing === 'closed')
      rows.push({ ...row, ...who, kind: 'closed', words: $localize`Closed without merging` });
    else if (part.standing === 'outside')
      rows.push({
        ...row,
        ...who,
        kind: 'outside',
        number: null,
        words: $localize`Code outside the epic’s branch`,
        detail: outsideWords(part),
      });
  }
  return rows.sort((a, c) => ORDER[a.kind] - ORDER[c.kind]);
}

/** Needs action (design, "Needs action"): the branch's own pull request into main first, then open, draft, has a branch, closed without merging, code outside the epic's branch, no code yet. A child that skipped the branch is never a row: nobody can act on it. "Ready to go into main" and "Everything is in main" only while no counted child is left with neither a part nor a row (one whose code is only in a repository without the epic's branch): the page never says nothing holds the branch back beside a share that says something is not in yet. */
export function needs(b: CodeEpicBranch, now: Date, locale = 'en-US'): NeedsPart[] {
  const noCode: NeedsRow[] = b.children
    .filter((child) => !child.done && !child.named)
    .map((child) => ({
      kind: 'no-code',
      state: null,
      key: child.key,
      number: null,
      title: child.title,
      words: $localize`No code yet:`,
      detail: $localize`nothing names it`,
      branchName: null,
      person: true,
      who: child.assignee,
    }));
  const each = b.repositories.map((r) => ({ r, rows: repositoryRows(r, b, now, locale) }));
  const parted = new Set(b.repositories.flatMap((r) => r.parts.map((p) => p.key)));
  const unseen = b.children.some((child) => !child.done && child.named && !parted.has(child.key));
  const childRows = (rows: NeedsRow[]) => rows.filter((row) => row.kind !== 'into-main').length;
  const ready = (r: CodeEpicRepository, rows: NeedsRow[]) =>
    r.intoMain && !childRows(rows) && !unseen ? r.intoMain.number : null;
  const nothing: NeedsPart = {
    repository: null,
    rows: [],
    closing: allInMain(b) && !unseen ? 'all-in' : 'none',
    readyNumber: null,
  };
  if (each.length === 1) {
    const { r, rows } = each[0]!;
    const all = [...rows, ...noCode];
    if (!all.length) return [nothing];
    const number = ready(r, all);
    return [{ repository: null, rows: all, closing: number ? 'ready' : null, readyNumber: number }];
  }
  if (!noCode.length && each.every((one) => !one.rows.length)) return [nothing];
  const parts: NeedsPart[] = each.map(({ r, rows }) => {
    const number = ready(r, rows);
    return {
      repository: shortRepository(r.repository),
      rows,
      closing: !rows.length ? 'none' : number ? 'ready' : null,
      readyNumber: number,
    };
  });
  if (noCode.length)
    parts.push({ repository: null, rows: noCode, closing: null, readyNumber: null });
  return parts;
}

/* ===== History, newest first ===== */

export interface StretchRow {
  key: string;
  title: string;
  /** "#N into the branch yesterday", "#N into the branch on 16 Dec", "Pushed to the branch, no pull request", "Skipped the epic’s branch". */
  state: string;
  /** The short SHA of a commit pushed to the branch, drawn in a mono chip after `state`. */
  sha: string | null;
  /** A child that went straight into main: its state in bold, its dot on `main`. */
  skip: boolean;
  /** `in`: a merged pull request into the branch; `pushed`: a commit pushed to it; `skip`. */
  kind: 'in' | 'pushed' | 'skip';
}

/** A headed part of History: `branch` (what is only in the branch, newest), `merge` (a merge into main and what it took), `skip` (a child straight into main), `start` (where the branch started). `pending` on `branch`: the branch's own pull request into main is open (its join is drawn dashed). */
export interface Stretch {
  kind: 'branch' | 'merge' | 'skip' | 'start';
  head: string;
  sub: string | null;
  pending: boolean;
  rows: StretchRow[];
}

const titleOf = (b: CodeEpicBranch, key: string) =>
  b.children.find((child) => child.key === key)?.title ?? '';

const byNewest = (a: { at: string }, c: { at: string }) => c.at.localeCompare(a.at);

function stretchRow(part: CodeEpicPart, b: CodeEpicBranch, now: Date, locale: string): StretchRow {
  const row = { key: part.key, title: titleOf(b, part.key), sha: null, skip: false };
  if (part.standing === 'pushed')
    return {
      ...row,
      kind: 'pushed',
      state: $localize`Pushed to the branch, no pull request`,
      sha: part.commit?.sha.slice(0, 7) ?? null,
    };
  const n = part.pullRequest?.number ?? 0;
  const { words, on } = sentenceTime(new Date(part.at), now, locale);
  return {
    ...row,
    kind: 'in',
    state: on
      ? $localize`#${n}:number: into the branch on ${words}:day:`
      : $localize`#${n}:number: into the branch ${words}:ago:`,
  };
}

const byWhom = (when: string, by: CodeActor | null) =>
  capital(by ? $localize`${when}:ago: by ${by.name}:name:` : when);

/** One repository's History (design, "History, newest first"): what is only in the branch, each merge into main with what it took, each child that went straight into main on its own, newest first by time; last where the branch started. Open and draft pull requests are not in it (they are in Needs action). */
export function stretches(
  r: CodeEpicRepository,
  b: CodeEpicBranch,
  now: Date,
  locale = 'en-US',
): Stretch[] {
  const known = new Set(b.children.map((child) => child.key));
  const landed = r.parts
    .filter((one) => known.has(one.key) && (one.standing === 'in' || one.standing === 'pushed'))
    .sort(byNewest);
  const out: Stretch[] = [];
  const newer = landed.filter((one) => one.inMain === null);
  if (newer.length || r.intoMain) {
    const last = r.merges[0];
    out.push({
      kind: 'branch',
      head: r.intoMain
        ? $localize`In the branch, waiting to go into main with #${r.intoMain.number}:number:`
        : last
          ? $localize`Since #${last.number}:number:, not in main yet`
          : $localize`In the branch, not in main yet`,
      sub: null,
      pending: !!r.intoMain,
      rows: newer.map((one) => stretchRow(one, b, now, locale)),
    });
  }
  const dated: { at: string; stretch: Stretch }[] = r.merges.map((merge) => ({
    at: merge.mergedAt,
    stretch: {
      kind: 'merge',
      head: $localize`Into main with #${merge.number}:number:`,
      sub: byWhom(ago(merge.mergedAt, now, locale), merge.mergedBy),
      pending: false,
      rows: landed
        .filter((one) => one.inMain === merge.number)
        .map((one) => stretchRow(one, b, now, locale)),
    },
  }));
  for (const skip of r.parts.filter((one) => known.has(one.key) && one.standing === 'skipped'))
    dated.push({
      at: skip.at,
      stretch: {
        kind: 'skip',
        head: $localize`Straight into main with #${skip.pullRequest?.number ?? 0}:number:`,
        sub: byWhom(ago(skip.at, now, locale), skip.pullRequest?.mergedBy ?? null),
        pending: false,
        rows: [
          {
            key: skip.key,
            title: titleOf(b, skip.key),
            state: $localize`Skipped the epic’s branch`,
            sha: null,
            skip: true,
            kind: 'skip',
          },
        ],
      },
    });
  out.push(...dated.sort(byNewest).map((one) => one.stretch));
  const started = r.startedAt ? capital(ago(r.startedAt, now, locale)) : null;
  const deleted = !r.deleted
    ? null
    : r.merges.length
      ? $localize`deleted after the last merge`
      : $localize`deleted`;
  out.push({
    kind: 'start',
    head: $localize`Branch started from main`,
    sub:
      started && deleted ? `${started} · ${deleted}` : (started ?? (deleted && capital(deleted))),
    pending: false,
    rows: [],
  });
  return out;
}

/* ===== Commits that name no issue ===== */

/** "in main with #N" or "only in the branch". */
export const looseWhere = (c: { inMain: number | null }): string =>
  c.inMain ? $localize`in main with #${c.inMain}:number:` : $localize`only in the branch`;
