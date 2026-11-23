import {
  BOARD_DAYS,
  type Board,
  type BoardCard,
  type BoardScope,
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

/** The board after a move: the card leaves its list (the open cards or the panel) for the target's, next to its anchor, or leaves the board for the backlog (`to` null). A card from the other list goes to the end of the target until the next load sorts it by rank. The resolution is the one sent, kept between two done statuses, and gone outside the panel. The store paints its moves on their way with it, and the page the card it shows pending under the move panel. */
export function moveOnBoard(
  board: Board,
  key: string,
  to: Status | null,
  place: Place,
  resolution?: string,
): Board {
  const card = [...board.cards, ...board.done].find((each) => each.key === key);
  if (!card) return board;
  if (to === null) return { ...board, cards: board.cards.filter((each) => each.key !== key) };
  const toDone = to.category === 'done';
  const from = board.cards.includes(card) ? 'cards' : 'done';
  const target = toDone ? 'done' : 'cards';
  const shown = { ...card, resolution: resolution ?? (toDone ? card.resolution : null) };
  const list = (from === target ? board[target] : [...board[target], card]).map((each) =>
    each === card ? shown : each,
  );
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
