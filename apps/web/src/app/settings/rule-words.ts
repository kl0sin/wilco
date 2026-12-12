import type {
  CodeRuleCause,
  CodeRuleDirection,
  CodeRuleReason,
  CodeRuleTrigger,
  Status,
  Transition,
} from '@wilco/contracts';

// The words of Settings › Code and environments › Rules (code rules design, decision 7): each written whole with $localize, never joined from pieces. The rule's own sentence is drawn in the template, where its branch and status are marked.

/** The triggers in the form's "When" select, in the design's order, "Branch deleted" after the branch pushed. */
export const TRIGGERS: readonly CodeRuleTrigger[] = [
  'branch_pushed',
  'branch_deleted',
  'pr_draft',
  'pr_ready',
  'pr_review',
  'pr_merged',
  'pr_closed',
  'reached',
];

/** "When"'s options: the sentences people say. */
export const WHEN: Readonly<Record<CodeRuleTrigger, string>> = {
  branch_pushed: $localize`A branch named with the key is pushed`,
  branch_deleted: $localize`A branch named with the key is deleted`,
  pr_draft: $localize`A pull request is opened as a draft`,
  pr_ready: $localize`A pull request is ready for review`,
  pr_review: $localize`Someone is asked to review a pull request`,
  pr_merged: $localize`A pull request is merged into …`,
  pr_closed: $localize`A pull request is closed without merging`,
  reached: $localize`The code reaches …`,
};

/** Under "When" for "Branch deleted": what makes a deletion work given up. */
export const BRANCH_DELETED_HINT = $localize`Only when no pull request from the branch is open or merged.`;

export const DIRECTIONS: readonly CodeRuleDirection[] = ['forward', 'back', 'reopen'];
export const DIRECTION: Readonly<Record<CodeRuleDirection, string>> = {
  forward: $localize`Only forward`,
  back: $localize`Forward or back, never out of Done`,
  reopen: $localize`Also out of Done`,
};
export const DIRECTION_HINT: Readonly<Record<CodeRuleDirection, string>> = {
  forward: $localize`Moves only to a later status. Recommended.`,
  back: $localize`May move back too, but never an issue that is Done.`,
  reopen: $localize`This rule may reopen issues that are Done.`,
};

/** Why a rule left an issue where it was, after "DSP-230 stayed: ". `from` and `to` the statuses' names. */
export function reasonWords(reason: CodeRuleReason, from: string, to: string): string {
  switch (reason) {
    case 'person_moved':
      return $localize`a person moved it since`;
    case 'not_forward':
      return $localize`${to}:to: is not further on than ${from}:from:`;
    case 'in_done':
      return $localize`it is Done`;
    case 'epic':
      return $localize`an epic follows its issues, not code`;
    case 'weak_reference':
      return $localize`only a description or a commit message names it`;
    case 'other_pr_open':
      return $localize`another pull request for it is still open`;
    case 'workflow':
      return $localize`the workflow does not lead from ${from}:from: to ${to}:to:`;
    case 'resolution':
      return $localize`${to}:to: no longer offers the rule’s resolution`;
    case 'rule_off':
      return $localize`the rule was off`;
    case 'archived':
      return $localize`the project is archived`;
    case 'deleted':
      return $localize`it was deleted`;
    case 'merged_elsewhere':
      return $localize`its code is merged in another pull request`;
    case 'already_there':
      return $localize`it is in ${to}:to: already`;
    case 'failed':
      return $localize`the rule kept failing on it`;
    case 'has_pull_request':
      return $localize`a pull request from its branch is open or merged`;
  }
}

/** What made a rule work, short: "#42", "feature/dsp-221-pad", "staging". */
export function causeWhat(cause: CodeRuleCause): string {
  if (cause.number !== null) return `#${cause.number}`;
  return cause.environment ?? cause.branch ?? '';
}

/** The event a dry run's line tried, before its arrow: "#42 merged into main", "#45 ready for review", "feature/dsp-221 pushed", "feature/dsp-221 deleted", "staging reached". */
export function eventWords(cause: CodeRuleCause): string {
  const what = causeWhat(cause);
  switch (cause.trigger) {
    case 'branch_pushed':
      return $localize`${what}:branch: pushed`;
    case 'branch_deleted':
      return $localize`${what}:branch: deleted`;
    case 'pr_draft':
      return $localize`${what}:number: opened as a draft`;
    case 'pr_ready':
      return $localize`${what}:number: ready for review`;
    case 'pr_review':
      return $localize`${what}:number: open for review`;
    case 'pr_merged':
      return $localize`${what}:number: merged into ${cause.branch ?? ''}:branch:`;
    case 'pr_closed':
      return $localize`${what}:number: closed without merging`;
    case 'reached':
      return $localize`reached ${cause.environment ?? ''}:environment:`;
  }
}

/** The form's warning when the workflow leads to the rule's status from none or only some statuses (decision 4); null when it leads there from any. */
export function workflowWarning(
  to: Status | undefined,
  statuses: readonly Status[],
  transitions: readonly Transition[],
  locale: string,
): string | null {
  if (!to) return null;
  const into = transitions.filter((t) => t.toStatusId === to.id);
  if (into.some((t) => t.fromStatusId === null)) return null;
  const from = statuses
    .filter((s) => s.id !== to.id && into.some((t) => t.fromStatusId === s.id))
    .map((s) => s.name);
  if (from.length === 0)
    return $localize`The workflow leads to ${to.name}:to: from no status. This rule moves nothing.`;
  const list = new Intl.ListFormat(locale, { type: 'disjunction' }).format(from);
  return $localize`The workflow leads to ${to.name}:to: only from ${list}:from:. From anywhere else, this rule moves nothing.`;
}
