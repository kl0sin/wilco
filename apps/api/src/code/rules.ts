import type {
  CodeRuleDirection,
  CodeRuleDraft,
  CodeRuleReason,
  CodeRuleTrigger,
} from '@wilco/contracts';
import { branchMatches } from './branch-match.js';

// Rules that move issues with their code (design 2026-12-11-wilco-code-rules): the parts with no database, so each is tested alone. The webhook finds which trigger an event makes (`triggerOf`), the runner and the dry run judge one issue by the same guards (`judge`), Settings and MCP name a rule (`ruleName`, `ruleSentence`), and an empty Rules section offers `suggestedRules`.

export type Trigger = CodeRuleTrigger;

const PULL: ReadonlySet<string> = new Set([
  'pr_draft',
  'pr_ready',
  'pr_review',
  'pr_merged',
  'pr_closed',
]);
export const isPullTrigger = (trigger: string): boolean => PULL.has(trigger);

/** The trigger a `pull_request` event makes (decision 3), or null: `opened` as a draft or not, `ready_for_review`, `review_requested` on a pull request that is not a draft, `closed` merged or not. Any other action (`edited`, `synchronize`, `reopened`, …) makes none. */
export function triggerOf(action: string, pr: { draft: boolean; merged: boolean }): Trigger | null {
  if (action === 'opened') return pr.draft ? 'pr_draft' : 'pr_ready';
  if (action === 'ready_for_review') return 'pr_ready';
  if (action === 'review_requested') return pr.draft ? null : 'pr_review';
  if (action === 'closed') return pr.merged ? 'pr_merged' : 'pr_closed';
  return null;
}

/** Whether a rule's base branch pattern takes a pull request's base branch: none takes any. */
export const baseFits = (pattern: string | null, base: string): boolean =>
  pattern === null || branchMatches(pattern, base);

/** A rule's short name, as Activity and the list quote it (decision 3): "Branch", "Ready for review", "Merged into main", "Reached production"; a pull request trigger with a branch says it ("Ready for review into release/*"). */
export function ruleName(rule: {
  trigger: string;
  basePattern: string | null;
  environment: string | null;
}): string {
  const into = rule.basePattern === null ? '' : ` into ${rule.basePattern}`;
  switch (rule.trigger) {
    case 'branch_pushed':
      return 'Branch';
    case 'branch_deleted':
      return 'Branch deleted';
    case 'pr_draft':
      return `Draft${into}`;
    case 'pr_ready':
      return `Ready for review${into}`;
    case 'pr_review':
      return `Review asked${into}`;
    case 'pr_merged':
      return `Merged${into}`;
    case 'pr_closed':
      return `Closed${into}`;
    default:
      return `Reached ${rule.environment ?? 'an environment'}`;
  }
}

const DIRECTION_WORDS: Record<CodeRuleDirection, string> = {
  forward: 'Only forward',
  back: 'Forward or back, never out of Done',
  reopen: 'Also out of Done',
};

/** A rule in one sentence, as MCP's `get_project_schema` lists it: "When a pull request is merged into main, move it to Ready for QA. Only forward. On." */
export function ruleSentence(rule: {
  trigger: string;
  basePattern: string | null;
  environment: string | null;
  toStatus: string;
  resolution: string | null;
  direction: CodeRuleDirection;
  enabled: boolean;
}): string {
  const into = rule.basePattern === null ? '' : ` into ${rule.basePattern}`;
  const when: Record<string, string> = {
    branch_pushed: 'a branch named with the key is pushed',
    branch_deleted: 'a branch named with the key is deleted',
    pr_draft: `a pull request${into} is opened as a draft`,
    pr_ready: `a pull request${into} is ready for review`,
    pr_review: `someone is asked to review a pull request${into}`,
    pr_merged: `a pull request is merged${into}`,
    pr_closed: `a pull request${into} is closed without merging`,
    reached: `the code reaches ${rule.environment ?? 'a removed environment'}`,
  };
  const to = rule.resolution === null ? rule.toStatus : `${rule.toStatus} (${rule.resolution})`;
  return `When ${when[rule.trigger]}, move it to ${to}. ${DIRECTION_WORDS[rule.direction]}. ${rule.enabled ? 'On' : 'Off'}.`;
}

export type RankedStatus = { id: string; category: string; position: number };
const CATEGORY_RANK: Record<string, number> = { todo: 0, in_progress: 1, done: 2 };

/** The statuses' order a rule's direction reads (decision 5): by category, To do, In progress, Done, then by their place in Statuses. Answers id → rank. */
export function statusRanks(statuses: readonly RankedStatus[]): Map<string, number> {
  const sorted = [...statuses].sort(
    (a, b) =>
      (CATEGORY_RANK[a.category] ?? 0) - (CATEGORY_RANK[b.category] ?? 0) ||
      a.position - b.position,
  );
  return new Map(sorted.map((status, rank) => [status.id, rank]));
}

/** What a run knows about one issue, read under its lock (or, for the dry run, now). `personMovedSince`: a person moved its status after the event's time (never for the dry run). `strong`: the event names it for real (decision 5.6). `otherOpen` / `mergedElsewhere`: another pull request naming it is open / merged (decision 5.7; for a deleted branch, one not from that branch). `branchPullRequest`: a pull request from the deleted branch is open or merged (`branch_deleted`: its work was not given up). `reachable`: the workflow leads from its status to the rule's. `resolutionOk`: the rule's resolution is one the status offers, or the status asks none. */
export type Facts = {
  deleted: boolean;
  archived: boolean;
  epic: boolean;
  personMovedSince: boolean;
  statusId: string;
  statusCategory: string;
  strong: boolean;
  otherOpen: boolean;
  mergedElsewhere: boolean;
  branchPullRequest: boolean;
  reachable: boolean;
  resolutionOk: boolean;
  ranks: ReadonlyMap<string, number>;
};

/** A rule's verdict on one issue (decision 5, in its order): null to move, else why it stays. */
export function judge(
  rule: { trigger: string; toStatusId: string; direction: CodeRuleDirection; on: boolean },
  facts: Facts,
): CodeRuleReason | null {
  if (facts.deleted) return 'deleted';
  if (facts.archived) return 'archived';
  if (facts.epic) return 'epic';
  if (!rule.on) return 'rule_off';
  if (facts.personMovedSince) return 'person_moved';
  if (facts.statusId === rule.toStatusId) return 'already_there';
  if (facts.statusCategory === 'done' && rule.direction !== 'reopen') return 'in_done';
  if (rule.direction === 'forward') {
    const from = facts.ranks.get(facts.statusId) ?? -1;
    const to = facts.ranks.get(rule.toStatusId) ?? -1;
    if (to <= from) return 'not_forward';
  }
  if (!facts.strong) return 'weak_reference';
  // A deleted branch's own pull request first: it says why this branch was not given up; then the issue's other pull requests, as for a close.
  if (rule.trigger === 'branch_deleted' && facts.branchPullRequest) return 'has_pull_request';
  const deletedOrClosed = rule.trigger === 'pr_closed' || rule.trigger === 'branch_deleted';
  if ((rule.trigger === 'pr_merged' || deletedOrClosed) && facts.otherOpen) return 'other_pr_open';
  if (deletedOrClosed && facts.mergedElsewhere) return 'merged_elsewhere';
  if (!facts.reachable) return 'workflow';
  if (!facts.resolutionOk) return 'resolution';
  return null;
}

export type SuggestStatus = RankedStatus & { name: string; resolutions: readonly string[] };

/** The suggested set of an empty Rules section (decision 7), only where a status fits, all "Only forward" but the closed one: a pushed branch → the first In progress status; ready for review → the first In progress status named with "review"; merged into the default branch → the status after that one when it is In progress, else the first Done status without resolutions; closed without merging → the first In progress status, forward or back; reaching the last environment (two or more) → the first Done status without resolutions. */
export function suggestedRules(
  statuses: readonly SuggestStatus[],
  environments: readonly { id: string }[],
  defaultBranch: string,
): CodeRuleDraft[] {
  const ranks = statusRanks(statuses);
  const ordered = [...statuses].sort((a, b) => ranks.get(a.id)! - ranks.get(b.id)!);
  const working = ordered.filter((s) => s.category === 'in_progress');
  const firstWorking = working[0];
  const review = working.find((s) => /review/i.test(s.name));
  const done = ordered.find((s) => s.category === 'done' && s.resolutions.length === 0);
  const after = review ? ordered[ordered.indexOf(review) + 1] : undefined;
  const merged = after?.category === 'in_progress' ? after : done;
  const draft = (
    trigger: Trigger,
    to: SuggestStatus | undefined,
    more: Partial<CodeRuleDraft> = {},
  ): CodeRuleDraft[] =>
    to === undefined
      ? []
      : [
          {
            trigger,
            basePattern: null,
            environmentId: null,
            toStatusId: to.id,
            resolution: null,
            direction: 'forward',
            ...more,
          },
        ];
  const last = environments.at(-1);
  return [
    ...draft('branch_pushed', firstWorking),
    ...draft('pr_ready', review),
    ...draft('pr_merged', merged, { basePattern: defaultBranch }),
    ...draft('pr_closed', firstWorking, { direction: 'back' }),
    ...(environments.length >= 2 && last ? draft('reached', done, { environmentId: last.id }) : []),
  ];
}
