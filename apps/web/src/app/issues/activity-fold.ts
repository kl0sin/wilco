import type { HistoryEntry } from '@wilco/contracts';

/** How far back from the newest move of a run an earlier move still folds into it (plan decision 40). */
const FOLD_WINDOW_MS = 10 * 60_000;

const onlyOrder = (entry: HistoryEntry) =>
  entry.changes.length > 0 && entry.changes.every((change) => change.field === 'rank');

/** The activity as it is shown (plan decision 40, sprint frame 18): consecutive entries that only moved the issue in the order, by the same person over the same channel (the line names one), within ten minutes of the newest of them (a bound, so a run never grows without end), show as that newest entry alone, which holds the last place. Display only: every entry stays in history. Entries come newest first, as history answers them; anything else between two moves, another person, another channel, or an entry without a person keeps them apart. */
export function foldOrderMoves(entries: readonly HistoryEntry[]): HistoryEntry[] {
  const shown: HistoryEntry[] = [];
  let run: HistoryEntry | null = null;
  for (const entry of entries) {
    const folds =
      run !== null &&
      onlyOrder(entry) &&
      entry.actor !== null &&
      entry.actor.id === run.actor?.id &&
      entry.via === run.via &&
      Date.parse(run.occurredAt) - Date.parse(entry.occurredAt) <= FOLD_WINDOW_MS;
    if (folds) continue;
    shown.push(entry);
    run = onlyOrder(entry) && entry.actor !== null ? entry : null;
  }
  return shown.length === entries.length ? (entries as HistoryEntry[]) : shown;
}
