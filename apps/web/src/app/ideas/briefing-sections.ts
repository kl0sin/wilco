import {
  groupIdeas,
  sortIdeas,
  type IdeaRow,
  type IdeasBoard,
  type Status,
} from '@wilco/contracts';
import { groupHead } from './idea-words';

/** How a Briefing section draws its ideas (ideas design, "The web: Briefing"): `full` a paragraph each (`stages` with a sub-heading per open stage, as Now has), `next` and `later` short lines (Later the newest six, then the way to the rest in the list), `placed` the titles and who raised them, `shipped` and `not_doing` the title, the day and the words. */
export type BriefForm = 'full' | 'next' | 'later' | 'placed' | 'shipped' | 'not_doing';

export interface BriefSection {
  /** The list's group key: an option id, a status id, 'none', 'shipped' or 'not_doing'. */
  key: string;
  name: string;
  sentence: string | null;
  form: BriefForm;
  /** The ideas drawn, in the list's order (Later: the newest six by their latest change). */
  items: IdeaRow[];
  /** Now's sub-headings: each open stage with its ideas, Being built first, then back through the board's open stages. */
  stages: { status: Status; items: IdeaRow[] }[] | null;
  /** Later holds more than it draws: "The rest of Later is in the list". */
  rest: boolean;
}

/** Later draws its newest six (ideas design, "The web: Briefing"). */
export const LATER_SHOWN = 6;

/** The board's horizon-role field, while it is shown in Ideas; Briefing is grouped by stage without it. */
const horizonOf = (board: IdeasBoard) =>
  board.fields.find((f) => f.role === 'horizon' && f.type === 'select' && f.retiredAt === null);

/** An idea's latest change: its last edit or its newest update, whichever is later. */
const changed = (row: IdeaRow) =>
  Math.max(Date.parse(row.updatedAt), Date.parse(row.latestUpdate?.occurredAt ?? '') || 0);

/**
 * Briefing's sections for the board as the list shows it (the same filters, the same read): the list's own groups by the horizon-role field (`groupIdeas`, so each section holds exactly the list's group of that option), in that field's option order and the list's names, by stage when no field has the role. A section's form goes by its option's role, never its label: `now` in full with stage sub-headings, an option with no role in full, `next` and `later` short; then Not placed, Shipped and Not doing.
 */
export function briefSections(board: IdeasBoard): BriefSection[] {
  const horizon = horizonOf(board);
  const by = horizon ? `field:${horizon.id}` : 'stage';
  const sorted = sortIdeas(board.items, board.view.sort, board.fields);
  const open = board.statuses.filter((s) => s.category !== 'done');
  // Being built first, then back through the open stages: Being worked out, then New.
  const stageOrder = [
    ...open.filter((s) => s.category === 'in_progress').reverse(),
    ...open.filter((s) => s.category !== 'in_progress').reverse(),
  ];
  return groupIdeas(sorted, by, board.fields, board.statuses).map((group) => {
    const head = groupHead(group, by, board.fields);
    const role = horizon?.optionRoles[group.key];
    const form: BriefForm =
      group.key === 'shipped'
        ? 'shipped'
        : group.key === 'not_doing'
          ? 'not_doing'
          : group.key === 'none' && horizon
            ? 'placed'
            : role === 'next' || role === 'later'
              ? role
              : 'full';
    const later = form === 'later';
    const items = later
      ? [...group.items].sort((a, b) => changed(b) - changed(a)).slice(0, LATER_SHOWN)
      : group.items;
    const stages =
      role === 'now'
        ? stageOrder
            .map((status) => ({
              status,
              items: items.filter((row) => row.status.id === status.id),
            }))
            .filter((stage) => stage.items.length > 0)
        : null;
    return {
      key: group.key,
      ...head,
      form,
      items,
      stages,
      rest: later && group.items.length > LATER_SHOWN,
    };
  });
}

/** The section an idea is drawn in, by name, for "Just put in: …, under …"; null when the filters hide it. */
export function sectionNameOf(board: IdeasBoard, key: string): string | null {
  return (
    briefSections(board).find((section) =>
      (section.stages?.flatMap((stage) => stage.items) ?? section.items).some(
        (row) => row.key === key,
      ),
    )?.name ?? null
  );
}
