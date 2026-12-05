import {
  BOARD_DAYS,
  type Board,
  type BoardCard,
  type BoardScope,
  type LastChange,
  type Place,
  type ProjectDetail,
  type Status,
} from '@wilco/contracts';
import { addDays, workingDays } from '../ui/atoms/sprint-meter';
import { placeForDrop, placeForStep } from './placement';

export interface Lanes {
  open: Status[];
  done: Status[];
}

/** The open statuses are the columns, the done ones the panel's sections, both in the project's order (plan decision 4). */
export function lanesOf(project: ProjectDetail): Lanes {
  return {
    open: project.statuses.filter((status) => status.category !== 'done'),
    done: project.statuses.filter((status) => status.category === 'done'),
  };
}

/** The cards of one status, in the one order the board answered. */
export const cardsIn = (cards: readonly BoardCard[], statusId: string): BoardCard[] =>
  cards.filter((card) => card.status.id === statusId);

/** Where a card in `statusId` may go: every target of a transition from anywhere or from that status, never the status itself (plan decision 15). */
export function targetsOf(project: ProjectDetail, statusId: string): Set<string> {
  return new Set(
    project.transitions
      .filter(
        (t) =>
          (t.fromStatusId === null || t.fromStatusId === statusId) && t.toStatusId !== statusId,
      )
      .map((t) => t.toStatusId),
  );
}

/** The Undo of one drop (undo design, option C): the server puts back what the drop wrote, named by the drop's own request (`drop`'s `move`); the web sends nothing else. The rest is for the screen and the sentences only. */
export interface UndoMove {
  key: string;
  /** Where the drop put the card, where it must still be. */
  from: Status;
  /** The status it had. */
  to: Status;
  /** The resolution it had (shown at once, and named when the status no longer offers it). */
  resolution: string | null;
  /** The card before it in its list of the one order (the open cards or the panel's rows; null: first), where it shows again at once. */
  after: string | null;
  /** The card above it in its column or section (null: the top), which the sentence names. */
  above: string | null;
  /** The card's last change as the drop's answer gave it (unset until the answer): Undo stands only while the board still shows it. */
  change?: LastChange | null;
  /** The drop on its way: its outcome names the move the Undo sends, read when the Undo is sent. */
  drop?: Promise<{ ok: boolean; move?: string }>;
}

/** Whether `card` is still as the drop that `back` undoes left it: in the status it went to and, once the drop is answered, with that drop as its last change (which counts no comment and no rank). Anything since would be refused by the server: the offer is taken back at once. */
export function undoStands(card: BoardCard, back: UndoMove): boolean {
  if (card.status.id !== back.from.id) return false;
  if (back.change === undefined) return true;
  const [now, then] = [card.lastChange, back.change];
  return (
    now?.at === then?.at &&
    now?.actor?.id === then?.actor?.id &&
    now?.kind === then?.kind &&
    now?.field === then?.field
  );
}

/** The Undo of a drop of `card` (as `board` shows it before the drop) into `to`: offered after every drop, since the server puts back the status, the place, the resolution and the closing time exactly; null only when the status changes and the project's workflow has no way from `to` back to it (the toast says so instead). */
export function undoOf(
  project: ProjectDetail,
  board: Pick<Board, 'cards' | 'done'>,
  card: BoardCard,
  to: Status,
): UndoMove | null {
  const back = project.statuses.find((status) => status.id === card.status.id);
  if (!back || (back.id !== to.id && !targetsOf(project, to.id).has(back.id))) return null;
  const list = board.cards.some((each) => each.key === card.key) ? board.cards : board.done;
  const at = list.findIndex((each) => each.key === card.key);
  const column = cardsIn(list, back.id);
  const above = column[column.findIndex((each) => each.key === card.key) - 1];
  return {
    key: card.key,
    from: to,
    to: back,
    resolution: card.resolution,
    after: list[at - 1]?.key ?? null,
    above: above?.key ?? null,
  };
}

/** Alt+ArrowLeft or Alt+ArrowRight: the nearest status in that direction the card may enter, the panel's sections after the last column (plan decision 16). */
export function stepAcross(
  project: ProjectDetail,
  card: BoardCard,
  direction: -1 | 1,
): Status | null {
  const { open, done } = lanesOf(project);
  const lanes = [...open, ...done];
  const allowed = targetsOf(project, card.status.id);
  for (
    let i = lanes.findIndex((s) => s.id === card.status.id) + direction;
    i >= 0 && i < lanes.length;
    i += direction
  ) {
    const lane = lanes[i];
    if (lane && allowed.has(lane.id)) return lane;
  }
  return null;
}

/** A drop at `index` of a column that no longer holds the card: part A's placeForDrop, except that an empty column sends no place (the card lands where its rank sorts; the board API has no `at`). */
export const dropPlace = (column: readonly BoardCard[], index: number): Place =>
  column.length === 0 ? {} : placeForDrop(column, index);

/** "To the top" and "To the bottom": the first or last card as the anchor, null when the card is there already; the bottom only when nothing is left to load, because the last loaded card is not the column's last otherwise (plan decision 7). */
export function columnEdge(
  column: readonly BoardCard[],
  key: string,
  edge: 'top' | 'bottom',
  complete: boolean,
): Place | null {
  if (edge === 'bottom' && !complete) return null;
  const end = edge === 'top' ? column[0] : column.at(-1);
  if (!end || end.key === key) return null;
  return edge === 'top' ? { before: end.key } : { after: end.key };
}

/** The board after a move as the server will order it: the optimistic picture (plan decision 26). Without an anchor the card keeps its place in the one order. */
export function applyMove(
  cards: readonly BoardCard[],
  key: string,
  to: Status,
  place: Place,
  today: string,
): BoardCard[] {
  const moving = cards.find((card) => card.key === key);
  if (!moving) return [...cards];
  const moved: BoardCard = {
    ...moving,
    status: to,
    ticks: moving.ticks.includes(today) ? moving.ticks : [...moving.ticks, today],
  };
  const anchor = place.before ?? place.after;
  const at = anchor === undefined ? -1 : cards.findIndex((card) => card.key === anchor);
  // ponytail: an anchor this page does not hold (never sent by it) keeps the card in place until the next load.
  if (at < 0) return cards.map((card) => (card.key === key ? moved : card));
  const rest = cards.filter((card) => card.key !== key);
  const index =
    rest.findIndex((card) => card.key === anchor) + (place.before !== undefined ? 0 : 1);
  return [...rest.slice(0, index), moved, ...rest.slice(index)];
}

/** `list` with `card` after the card keyed `after` (null: first), or at its end when that is not known or not there. */
function arrive(list: readonly BoardCard[], card: BoardCard, after?: string | null): BoardCard[] {
  const at =
    after === undefined
      ? -1
      : after === null
        ? 0
        : list.findIndex((each) => each.key === after) + 1;
  // Not known, or no longer there (a card it followed that left: `findIndex` gave 0).
  if (at < 0 || (at === 0 && after !== null)) return [...list, card];
  return [...list.slice(0, at), card, ...list.slice(at)];
}

/** The board after a move: the card leaves its list (the open cards or the panel) for the target's, next to its anchor, or leaves the board for the backlog (`to` null). A card from the other list goes to the end of the target until the next load sorts it by rank; with `after` (an Undo, which knows) it goes right after the card it followed there (null: first), from the other list or within its own. The resolution is the one sent, kept between two done statuses, and gone outside the panel. The store paints its moves on their way with it, and the page the card it shows pending under the move panel. */
export function moveOnBoard(
  board: Board,
  key: string,
  to: Status | null,
  place: Place,
  resolution?: string,
  after?: string | null,
): Board {
  const card = [...board.cards, ...board.done].find((each) => each.key === key);
  if (!card) return board;
  if (to === null) return { ...board, cards: board.cards.filter((each) => each.key !== key) };
  const toDone = to.category === 'done';
  const from = board.cards.includes(card) ? 'cards' : 'done';
  const target = toDone ? 'done' : 'cards';
  const shown = { ...card, resolution: resolution ?? (toDone ? card.resolution : null) };
  // With `after` (an Undo, which knows) the card goes back after the card it followed, within its list too.
  const list = (
    from === target && after === undefined
      ? board[target]
      : arrive(
          board[target].filter((each) => each !== card),
          card,
          after,
        )
  ).map((each) => (each === card ? shown : each));
  const placed = applyMove(list, key, to, place, board.today);
  return from === target
    ? { ...board, [target]: placed }
    : { ...board, [from]: board[from].filter((each) => each !== card), [target]: placed };
}

/** The lane next to `statusId` in a direction, the panel's sections after the last column, allowed or not: the one an Alt+Arrow that found no allowed lane names (moves frame 10). Null past either end. */
export function laneBeside(
  project: ProjectDetail,
  statusId: string,
  direction: -1 | 1,
): Status | null {
  const { open, done } = lanesOf(project);
  const lanes = [...open, ...done];
  const at = lanes.findIndex((status) => status.id === statusId);
  return at < 0 ? null : (lanes[at + direction] ?? null);
}

/** Every card as the eye reads the board: column by column, then the panel's sections (plan decision 17). */
export function visualOrder(
  project: ProjectDetail,
  board: Pick<Board, 'cards' | 'done'>,
): BoardCard[] {
  const { open, done } = lanesOf(project);
  return [
    ...open.flatMap((s) => cardsIn(board.cards, s.id)),
    ...done.flatMap((s) => cardsIn(board.done, s.id)),
  ];
}

/** J: the next changed card after `fromKey` (or the first), wrapping once; null when none changed. */
export function nextChanged(order: readonly BoardCard[], fromKey: string | null): BoardCard | null {
  const start = fromKey === null ? -1 : order.findIndex((card) => card.key === fromKey);
  for (let step = 1; step <= order.length; step++) {
    const card = order[(start + step + order.length) % order.length];
    if (card?.changed) return card;
  }
  return null;
}

/** One entry of a card's Move to menu. Named apart from part A's `menuMoves`/`MenuMove` (placement.ts), so the feature has one of each name. */
export type CardMove =
  | { kind: 'status'; status: Status }
  | { kind: 'up' | 'down' | 'top' | 'bottom'; place: Place }
  | { kind: 'backlog' }
  | { kind: 'copy' };

/** The card's Move to menu (plan decisions 16, 22): every status it may enter, in the board's order; for an open card one place up and down (part A's placeForStep) and the column's ends where they move it, back to the backlog on the Scrum view, and the copy line. A done card (the panel's rows) gets its statuses only. */
export function cardMoves(
  project: ProjectDetail,
  scope: BoardScope,
  card: BoardCard,
  column: readonly BoardCard[],
  complete: boolean,
): CardMove[] {
  const { open, done } = lanesOf(project);
  const allowed = targetsOf(project, card.status.id);
  const statuses = [...open, ...done]
    .filter((status) => allowed.has(status.id))
    .map((status) => ({ kind: 'status' as const, status }));
  if (card.status.category === 'done') return statuses;
  const moves: ['up' | 'down' | 'top' | 'bottom', Place | null][] = [
    ['up', placeForStep(column, card.key, -1)],
    ['down', placeForStep(column, card.key, 1)],
    ['top', columnEdge(column, card.key, 'top', complete)],
    ['bottom', columnEdge(column, card.key, 'bottom', complete)],
  ];
  return [
    ...statuses,
    ...moves.flatMap(([kind, place]) => (place ? [{ kind, place }] : [])),
    ...(scope === 'sprint' ? [{ kind: 'backlog' as const }] : []),
    { kind: 'copy' as const },
  ];
}

/** The history strip's days: the sprint's working days on the Scrum view, or the last 14 days ending today (plan decision 21). */
export function windowDays(board: Pick<Board, 'scope' | 'sprint' | 'today'>): string[] {
  if (board.scope === 'sprint' && board.sprint)
    return workingDays(board.sprint.startDate, board.sprint.endDate);
  return Array.from({ length: BOARD_DAYS }, (_, i) => addDays(board.today, i - (BOARD_DAYS - 1)));
}

/** One lane of the preview's walk on the board (issue preview design, "Walking"): an open status and its cards' keys as drawn, or the Done column's rows (`status` null) when it is shown. */
export interface WalkLane {
  status: Status | null;
  keys: readonly string[];
}
/** Where the open card stands in the walk: its lane and place; `gone` when it has left the board, which keeps its place so J and K go on from its neighbours. */
export interface WalkAt {
  lane: number;
  index: number;
  gone?: boolean;
}

/** The lanes of the walk as the board stands now: the open lanes, then the Done column as the last lane when it is shown. */
export function walkLanes(
  project: ProjectDetail,
  board: Pick<Board, 'cards' | 'done'>,
  withDone: boolean,
): WalkLane[] {
  const { open, done } = lanesOf(project);
  return [
    ...open.map((status) => ({ status, keys: cardsIn(board.cards, status.id).map((c) => c.key) })),
    ...(withDone && done.length
      ? [{ status: null, keys: done.flatMap((s) => cardsIn(board.done, s.id).map((c) => c.key)) }]
      : []),
  ];
}

/** Where `key` stands in the walk, or where it stood (`last`) when it has left the board. */
export function walkFrom(
  lanes: readonly WalkLane[],
  key: string,
  last: WalkAt | null,
): WalkAt | null {
  for (const [lane, { keys }] of lanes.entries()) {
    const index = keys.indexOf(key);
    if (index >= 0) return { lane, index };
  }
  return last && last.lane < lanes.length ? { ...last, gone: true } : null;
}

/** The next card of the walk: down (J) and up (K) the lane; right (→) and left (←) to the card at the same place in the next lane with cards, or its last; null at an edge. */
export function walkTo(
  lanes: readonly WalkLane[],
  from: WalkAt,
  step: 'down' | 'up' | 'right' | 'left',
): WalkAt | null {
  if (step === 'down' || step === 'up') {
    const keys = lanes[from.lane]?.keys ?? [];
    const index = step === 'up' ? from.index - 1 : from.gone ? from.index : from.index + 1;
    return index >= 0 && index < keys.length ? { lane: from.lane, index } : null;
  }
  const by = step === 'right' ? 1 : -1;
  for (let lane = from.lane + by; lane >= 0 && lane < lanes.length; lane += by) {
    const count = lanes[lane]!.keys.length;
    if (count) return { lane, index: Math.min(from.index, count - 1) };
  }
  return null;
}
