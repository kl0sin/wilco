import type { ActivityItem, HistoryEntry } from '@wilco/contracts';

/** A stream item, or a history entry without `type`, which is a change (the list takes entries until it draws comments). */
type Foldable = ActivityItem | HistoryEntry;
const isComment = (item: Foldable) => 'type' in item && item.type === 'comment';

/** How far back from the newest move of a run an earlier move still folds into it (plan decision 40). */
const FOLD_WINDOW_MS = 10 * 60_000;

/** A comment is never an order move, so it ends a run like any other entry. */
const onlyOrder = (item: Foldable) =>
  !isComment(item) &&
  'changes' in item &&
  item.changes.length > 0 &&
  item.changes.every((change) => change.field === 'rank');
/** Who a run belongs to: only changes take part in one. */
const actorOf = (item: Foldable) => ('actor' in item ? item.actor : null);

/** The activity as it is shown (plan decision 40, sprint frame 18): consecutive entries that only moved the issue in the order, by the same person over the same channel (the line names one), within ten minutes of the newest of them (a bound, so a run never grows without end), show as that newest entry alone, which holds the last place. Display only: every entry stays in history. Items come newest first, as the stream answers them; anything else between two moves (a comment too), another person, another channel, or an entry without a person keeps them apart, so under Everything a comment between two moves keeps them apart and under Changes the same two moves fold. */
export function foldOrderMoves<T extends Foldable>(items: readonly T[]): T[] {
  const shown: T[] = [];
  let run: T | null = null;
  for (const item of items) {
    const actor = actorOf(item);
    const folds =
      run !== null &&
      onlyOrder(item) &&
      actor !== null &&
      actor.id === actorOf(run)?.id &&
      item.via === run.via &&
      Date.parse(run.occurredAt) - Date.parse(item.occurredAt) <= FOLD_WINDOW_MS;
    if (folds) continue;
    shown.push(item);
    run = onlyOrder(item) && actor !== null ? item : null;
  }
  return shown.length === items.length ? (items as T[]) : shown;
}
