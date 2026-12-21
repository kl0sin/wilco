import type {
  ComingRelease,
  ComingSprint,
  ForYouComing,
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
  /** An idea: its status is the first (lowest position, not retired) of its project's. Always false for an issue. */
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
const priorityRank = (priority: string) => {
  const at = PRIORITIES.indexOf(priority);
  return at < 0 ? PRIORITIES.length : at;
};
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
  const rank = (entry: DeskEntry) => priorityRank(entry.fact.priority);
  return sorted.sort((a, b) => {
    const [x, y] = [heldTo(a.fact), heldTo(b.fact)];
    if (x !== y) return x === null ? 1 : y === null ? -1 : x - y;
    return rank(a) - rank(b) || newestFirst(a, b) || a.fact.number - b.fact.number;
  });
}

/** My work in its groups, each in its order and cut at FOR_YOU_CAP; `olderWork` when a group was cut. The service leaves out the issues in Needs you and merges the followed acts before this call, so the order and the cut see the merged rows. */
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

/** A followed row's acts told on the row of my work it is about (design call 4): its acts, `more`, quote, time and opened move onto the work row, which keeps its group, facts and plan. */
export const withActs = (work: ForYouItem, told: ForYouItem): ForYouItem => ({
  ...work,
  at: told.at,
  opened: told.opened,
  acts: told.acts,
  more: told.more,
  quote: told.quote,
});

/** What is coming (design "The strip"), from my open work alone (`open`: mine, not done) and the organisation's `today`: the running sprints that hold it, by their last day; the releases not shipped with a target that hold it, by their target, with before which running sprint of their project they are due and at most three of my keys in them; at most three requests due, by their due time (late ones first). */
export function comingOf(open: readonly DeskFact[], today: string): ForYouComing {
  const byProject = (a: DeskFact, b: DeskFact) => a.project.key.localeCompare(b.project.key);
  const sprints = new Map<string, DeskFact>();
  const releases = new Map<string, DeskFact[]>();
  for (const fact of open) {
    if (fact.sprint && fact.sprint.startDate <= today && !sprints.has(fact.sprint.id))
      sprints.set(fact.sprint.id, fact);
    if (fact.release && fact.release.target !== null && !fact.release.shipped)
      releases.set(fact.release.id, [...(releases.get(fact.release.id) ?? []), fact]);
  }
  const running = [...sprints.values()].sort(
    (a, b) => a.sprint!.endDate.localeCompare(b.sprint!.endDate) || byProject(a, b),
  );
  const rank = (fact: DeskFact) => priorityRank(fact.priority);
  const comingReleases: ComingRelease[] = [...releases.values()]
    .map((held) => held.sort((a, b) => rank(a) - rank(b) || a.number - b.number))
    .sort(([a], [b]) => a!.release!.target!.localeCompare(b!.release!.target!) || byProject(a!, b!))
    .map((held) => {
      const { project, release } = held[0]!;
      const target = release!.target!;
      return {
        project: { key: project.key, name: project.name },
        name: release!.name,
        target,
        beforeSprint:
          running.find((f) => f.project.id === project.id && f.sprint!.endDate > target)?.sprint!
            .name ?? null,
        mine: held.slice(0, 3).map(({ key }) => ({ key })),
        more: held.length > 3,
      };
    });
  const requests = open
    .flatMap((fact) =>
      fact.request?.clock?.kind === 'due'
        ? [
            {
              key: fact.key,
              title: fact.title,
              company: fact.request.company,
              clock: fact.request.clock,
            },
          ]
        : [],
    )
    .sort((a, b) => Date.parse(a.clock.at) - Date.parse(b.clock.at))
    .slice(0, 3);
  return {
    today,
    sprints: running.map(({ project, sprint }): ComingSprint => ({
      project: { key: project.key, name: project.name },
      name: sprint!.name,
      startDate: sprint!.startDate,
      endDate: sprint!.endDate,
      today,
    })),
    releases: comingReleases,
    requests,
  };
}
