import type { HelpCategory } from '@wilco/contracts';

/** The guide's categories as the help home and a page's crumbs say them (help prototype, notes.md "The words"), in the guide's order. */
export const CATEGORY_WORDS: Readonly<Record<HelpCategory, { name: string; line: string }>> = {
  start: { name: $localize`Start`, line: $localize`Find your way around and see what needs you.` },
  issues: {
    name: $localize`Issues`,
    line: $localize`Create, describe, move and discuss the work.`,
  },
  views: {
    name: $localize`Views`,
    line: $localize`Filter, save and arrange the lists and the board.`,
  },
  plan: { name: $localize`Plan`, line: $localize`Sprints, the backlog, epics and releases.` },
  ideas: { name: $localize`Ideas`, line: $localize`Put in ideas and follow them to delivery.` },
  assistants: {
    name: $localize`Assistants`,
    line: $localize`Work on wilco with Claude or another assistant.`,
  },
  admin: { name: $localize`Admin`, line: $localize`Projects, people, roles, fields and GitHub.` },
};

/** What a person types to an assistant when the guide has nothing (help prototype, recommendation 4): a template that reads well for a question, a verb phrase or one noun. */
export const assistantLine = (typed: string) =>
  $localize`Look in wilco’s help for “${typed.trim().replace(/[?.!]+$/, '')}:words:” and tell me how to do it.`;
