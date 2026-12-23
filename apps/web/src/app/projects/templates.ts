import type { TemplateName } from '@wilco/contracts';

/** What a template brings, for the new-project page: the same types and statuses as the API's templates (apps/api/src/projects/templates), by name and palette token. The software flow leaves out Reopened, a side state, as the new-project mockup draws it. */
export interface TemplateSummary {
  heading: string;
  description: string;
  /** Whether sprints come with it (sprints switch design): a project Admin turns them on or off in Settings › General later. Ideas never has them and says nothing. */
  sprints?: string;
  statuses: readonly { name: string; color: string }[];
  types: readonly { name: string; icon: 'task' | 'bug' | 'epic' | 'idea' }[];
}

const TODO = { name: $localize`To do`, color: 'st-todo' };
const PROGRESS = { name: $localize`In progress`, color: 'st-progress' };
const DONE = { name: $localize`Done`, color: 'st-done' };
const TASK = { name: $localize`Task`, icon: 'task' } as const;

export const TEMPLATES: Record<TemplateName, TemplateSummary> = {
  software: {
    heading: $localize`Software team`,
    description: $localize`Task, Bug and Epic. Work moves through review and QA.`,
    sprints: $localize`Sprints on the backlog and the board.`,
    statuses: [
      TODO,
      PROGRESS,
      { name: $localize`Code review`, color: 'st-review' },
      { name: $localize`Ready for QA`, color: 'st-readyqa' },
      { name: $localize`In QA`, color: 'st-inqa' },
      DONE,
      { name: $localize`Closed`, color: 'st-closed' },
    ],
    types: [TASK, { name: $localize`Bug`, icon: 'bug' }, { name: $localize`Epic`, icon: 'epic' }],
  },
  simple: {
    heading: $localize`Simple`,
    description: $localize`Tasks only. Any move is allowed.`,
    sprints: $localize`No sprints: one backlog, one board.`,
    statuses: [TODO, PROGRESS, DONE],
    types: [TASK],
  },
  ideas: {
    heading: $localize`Ideas`,
    description: $localize`The business puts ideas in and follows them to delivery.`,
    statuses: [
      { name: $localize`New, waiting to be looked at`, color: 'st-todo' },
      { name: $localize`Being worked out`, color: 'st-review' },
      { name: $localize`Being built`, color: 'st-progress' },
      { name: $localize`Shipped`, color: 'st-done' },
      { name: $localize`Not doing`, color: 'st-closed' },
    ],
    types: [{ name: $localize`Idea`, icon: 'idea' }],
  },
};

/** In the order the page offers them. */
export const TEMPLATE_NAMES: readonly TemplateName[] = ['software', 'simple', 'ideas'];
