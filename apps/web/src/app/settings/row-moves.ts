/** What the list editors of settings share for a row moved with its Move up and Move down buttons (the resolutions editor, the field form's options): the buttons' names and the sentence said after a move, the reorder list's words, so each is translated once. */
export function moveLabel(name: string, direction: 'up' | 'down'): string {
  return direction === 'up' ? $localize`Move ${name}:name: up` : $localize`Move ${name}:name: down`;
}

export function movedSentence(name: string, position: number): string {
  return $localize`${name}:name: moved to position ${position}:position:.`;
}

/** The rows with the one at `index` moved one place up (-1) or down (1); the same rows when it cannot move. */
export function moved<T>(rows: readonly T[], index: number, by: -1 | 1): readonly T[] {
  const to = index + by;
  if (index < 0 || index >= rows.length || to < 0 || to >= rows.length) return rows;
  const next = [...rows];
  const [row] = next.splice(index, 1);
  if (row !== undefined) next.splice(to, 0, row);
  return next;
}
