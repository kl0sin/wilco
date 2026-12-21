import type {
  ForYouItem,
  ForYouStands,
  ForYouWork,
  ForYouWorkGroup,
  PersonRef,
  RequestMark,
  StatusCategory,
  Visibility,
} from '@wilco/contracts';
import { FOR_YOU_CAP } from './for-you-rows.js';

// The desk's rules (2026-12-21 For you home design, "Which group an issue is in", "The order within each group", "Where it stands", "The strip"): pure, over one row of facts per issue that desk-read.ts reads in the read's own snapshot, every visibility filter already applied in its SQL.

/** One issue's facts. `mine`: assigned to the reader. `since`: when it reached its status (its newest move, else its creation). `sprint`: its open sprint, none in a project with sprints off. `release`: its stored release, else the next release when it is in that one's fact set. `request`: the list rows' mark (its clock null once the request is not live). `customerTurn`: live, first replied, the team spoke last, the issue open. Only an open issue of mine has `blocker`, `review` and `built`: the newest readable open blocker, the newest open pull request of a used repository asking reviewers, an idea's newest open readable delivering work. */
export type DeskFact = {
  id: string;
  key: string;
  number: number;
  title: string;
  kind: 'issue' | 'idea';
  project: { id: string; key: string; name: string; visibility: Visibility };
  type: { name: string; icon: string };
  status: { name: string; color: string; category: StatusCategory };
  /** Its status is the first (lowest position, not retired) of its project's. */
  firstStage: boolean;
  priority: string;
  mine: boolean;
  resolvedAt: Date | null;
  since: Date;
  movedBack: { by: PersonRef; at: Date } | null;
  sprint: { id: string; name: string; startDate: string; endDate: string } | null;
  release: { id: string; name: string; target: string | null; shipped: boolean } | null;
  request: RequestMark | null;
  customerTurn: boolean;
  blocker: {
    key: string;
    status: string;
    assignee: PersonRef | null;
    more: boolean;
    project: { id: string; visibility: Visibility };
  } | null;
  review: { number: number; logins: string[]; repositoryIds: string[] } | null;
  built: {
    project: { id: string; name: string; visibility: Visibility };
    key: string;
    assignee: PersonRef | null;
    more: boolean;
  } | null;
  usesRepository: boolean;
  hasPullRequest: boolean;
};

export type DeskEntry = { fact: DeskFact; item: ForYouItem };

/** The group of an issue of my work: the first that holds. */
export function placeOf(fact: DeskFact): ForYouWorkGroup {
  if (fact.resolvedAt !== null) return 'done';
  if (fact.blocker !== null) return 'blocked';
  if (fact.review !== null || fact.customerTurn || fact.built !== null) return 'waiting';
  if (fact.status.category === 'in_progress') return 'progress';
  // An idea by its stage's place in its board's order, never by its name (call 6).
  if (fact.kind === 'idea' && fact.status.category === 'todo' && !fact.firstStage)
    return 'progress';
  return 'next';
}

const PRIORITIES = ['highest', 'high', 'medium', 'low', 'lowest'];
const DAY = 24 * 60 * 60 * 1000;
// The end of a day in UTC: a sprint's last day and a release's target hold until it is over.
const endOf = (day: string) => Date.parse(`${day}T00:00:00Z`) + DAY;

/** The nearest time an issue is held to: its open sprint's last day, its release's target, its request's due time; null when none holds it. */
function heldTo(fact: DeskFact): number | null {
  const times = [
    fact.sprint ? endOf(fact.sprint.endDate) : null,
    fact.release?.target && !fact.release.shipped ? endOf(fact.release.target) : null,
    fact.request?.clock?.kind === 'due' ? Date.parse(fact.request.clock.at) : null,
  ].filter((time): time is number => time !== null);
  return times.length === 0 ? null : Math.min(...times);
}

const newestFirst = (a: DeskEntry, b: DeskEntry) =>
  a.item.at < b.item.at ? 1 : a.item.at > b.item.at ? -1 : 0;

/** A group's order: Next by the nearest date held to (none after), then priority, then the last move; Done lately by when it was done; the rest by the last move, newest first. */
export function deskOrder(group: ForYouWorkGroup, rows: readonly DeskEntry[]): DeskEntry[] {
  const sorted = [...rows];
  if (group === 'done')
    return sorted.sort(
      (a, b) => (b.fact.resolvedAt?.getTime() ?? 0) - (a.fact.resolvedAt?.getTime() ?? 0),
    );
  if (group !== 'next')
    return sorted.sort((a, b) => newestFirst(a, b) || a.fact.number - b.fact.number);
  const rank = (entry: DeskEntry) => {
    const at = PRIORITIES.indexOf(entry.fact.priority);
    return at < 0 ? PRIORITIES.length : at;
  };
  return sorted.sort((a, b) => {
    const [x, y] = [heldTo(a.fact), heldTo(b.fact)];
    if (x !== y) return x === null ? 1 : y === null ? -1 : x - y;
    return rank(a) - rank(b) || newestFirst(a, b) || a.fact.number - b.fact.number;
  });
}

/** My work in its groups, each in its order and cut at FOR_YOU_CAP; `olderWork` when a group was cut. Delivery 2 filters and merges the entries before this call. */
export function workOf(entries: readonly DeskEntry[]): { work: ForYouWork; olderWork: boolean } {
  const groups: Record<ForYouWorkGroup, DeskEntry[]> = {
    progress: [],
    next: [],
    waiting: [],
    blocked: [],
    done: [],
  };
  for (const entry of entries) groups[placeOf(entry.fact)].push(entry);
  let olderWork = false;
  const cut = (group: ForYouWorkGroup) => {
    const ordered = deskOrder(group, groups[group]);
    if (ordered.length > FOR_YOU_CAP) olderWork = true;
    return ordered.slice(0, FOR_YOU_CAP).map((entry) => entry.item);
  };
  const work: ForYouWork = {
    progress: cut('progress'),
    next: cut('next'),
    waiting: cut('waiting'),
    blocked: cut('blocked'),
    done: cut('done'),
  };
  return { work, olderWork };
}

/** The fact line's data (design "Where it stands"): from exactly one fact of the issue's own group, the first that holds; none on an issue that is not mine. `names`: the GitHub people of the issue's project by login (actorNames). */
export function standsOf(fact: DeskFact, names: ReadonlyMap<string, string>): ForYouStands | null {
  if (!fact.mine) return null;
  switch (placeOf(fact)) {
    case 'blocked': {
      const { key, status, assignee, more } = fact.blocker!;
      return { kind: 'blocked', blocker: { key, status, assignee }, more };
    }
    case 'waiting':
      if (fact.review)
        return {
          kind: 'review',
          number: fact.review.number,
          reviewers: fact.review.logins.map((login) => ({
            login,
            name: names.get(login) ?? login,
          })),
        };
      if (fact.customerTurn && fact.request)
        return { kind: 'customer', company: fact.request.company };
      if (fact.built) {
        const { project, key, assignee, more } = fact.built;
        return { kind: 'built', project: project.name, key, assignee, more };
      }
      return null;
    case 'progress':
      return fact.kind === 'issue' && fact.usesRepository && !fact.hasPullRequest
        ? { kind: 'no_pull_request' }
        : null;
    case 'next':
      return fact.movedBack
        ? { kind: 'moved_back', by: fact.movedBack.by, at: fact.movedBack.at.toISOString() }
        : null;
    case 'done':
      return null;
  }
}

/** The row's issue, as a Needs-you row draws it, with its request's mark. */
export const issueOf = (fact: DeskFact): ForYouItem['issue'] => ({
  key: fact.key,
  title: fact.title,
  kind: fact.kind,
  type: fact.type,
  status: fact.status,
  projectKey: fact.project.key,
  customer: fact.request?.company ?? null,
  request: fact.request,
});

export const planOf = (fact: DeskFact): NonNullable<ForYouItem['plan']> => ({
  sprint: fact.sprint?.name ?? null,
  release: fact.release?.name ?? null,
});

/** A row of my work: no act told, opened, its time the day it reached its status (on Done lately, when it was done). */
export function workItemOf(fact: DeskFact): ForYouItem {
  return {
    issue: issueOf(fact),
    at: (fact.resolvedAt ?? fact.since).toISOString(),
    opened: true,
    waits: null,
    acts: [],
    more: false,
    quote: null,
    since: fact.since.toISOString(),
    plan: planOf(fact),
    stands: null,
  };
}
