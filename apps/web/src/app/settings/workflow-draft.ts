/* The workflow editor's draft (plan M7 decision 11, Task 20): pure functions from the stored transitions to a draft per target status and back, and the rebase after a reload. */
import type { Status, Transition, WorkflowTarget } from '@wilco/contracts';

// Per target status: from any status, or from these (decision 11).
export type Sources = 'any' | ReadonlySet<string>;
export type WorkflowDraft = ReadonlyMap<string, Sources>;

// The stored rows as a draft: a target with a `from null` row is 'any' (explicit rows beside it, which only data from before milestone 7 can have, are dropped: 'any' already allows them); otherwise its explicit sources; a target with no row, none.
export function draftOf(
  statuses: readonly Pick<Status, 'id'>[],
  transitions: readonly Transition[],
): WorkflowDraft {
  const draft = new Map<string, Sources>();
  for (const status of statuses) {
    const rows = transitions.filter((t) => t.toStatusId === status.id);
    draft.set(
      status.id,
      rows.some((t) => t.fromStatusId === null)
        ? 'any'
        : new Set(rows.flatMap((t) => (t.fromStatusId === null ? [] : [t.fromStatusId]))),
    );
  }
  return draft;
}

// The body's targets, in the statuses' order, every status once.
export function targetsOf(
  statuses: readonly Pick<Status, 'id'>[],
  draft: WorkflowDraft,
): WorkflowTarget[] {
  return statuses.map((status) => {
    const sources = draft.get(status.id) ?? new Set<string>();
    return {
      toStatusId: status.id,
      from:
        sources === 'any'
          ? 'any'
          : statuses.filter((s) => sources.has(s.id) && s.id !== status.id).map((s) => s.id),
    };
  });
}

export function sameDraft(a: WorkflowDraft, b: WorkflowDraft): boolean {
  if (a.size !== b.size) return false;
  for (const [id, sources] of a) {
    const other = b.get(id);
    if (other === undefined) return false;
    if (sources === 'any' || other === 'any') {
      if (sources !== other) return false;
      continue;
    }
    if (sources.size !== other.size || [...sources].some((s) => !other.has(s))) return false;
  }
  return true;
}

// The statuses nothing moves into (the screen warns, decision 11).
export function unreachable(draft: WorkflowDraft): string[] {
  return [...draft].flatMap(([id, sources]) =>
    sources !== 'any' && sources.size === 0 ? [id] : [],
  );
}

// "Allow every move".
export function everyMove(statuses: readonly Pick<Status, 'id'>[]): WorkflowDraft {
  return new Map(statuses.map((s) => [s.id, 'any' as const]));
}

// One target's sources changed: 'any' toggled, or one source checked or unchecked (never itself).
export function withSources(draft: WorkflowDraft, target: string, sources: Sources): WorkflowDraft {
  const next = new Map(draft);
  next.set(target, sources === 'any' ? 'any' : new Set([...sources].filter((s) => s !== target)));
  return next;
}

// After a reload (a conflict, or any answer while the draft is dirty): the targets the person changed against `base` (the stored workflow the draft was made from) keep their sources, minus statuses that are gone; every other target, and every new status, takes `theirs` (the reloaded stored workflow). So Save never undoes another Admin's change to a target the person did not touch (decision 31).
export function rebase(
  statuses: readonly Pick<Status, 'id'>[],
  base: WorkflowDraft,
  mine: WorkflowDraft,
  theirs: WorkflowDraft,
): WorkflowDraft {
  const live = new Set(statuses.map((s) => s.id));
  const next = new Map<string, Sources>();
  for (const status of statuses) {
    const own = mine.get(status.id);
    const was = base.get(status.id);
    const changed =
      own !== undefined &&
      was !== undefined &&
      !sameDraft(new Map([[status.id, own]]), new Map([[status.id, was]]));
    if (changed)
      next.set(
        status.id,
        own === 'any' ? 'any' : new Set([...own].filter((s) => live.has(s) && s !== status.id)),
      );
    else next.set(status.id, theirs.get(status.id) ?? 'any');
  }
  return next;
}
