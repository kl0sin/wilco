/** The rows of a list in two fixed columns (`.wl-pair` in list.css): the first half, rounded up, then the rest; one column when there is a single row, none when there is none. */
export function halves<T>(items: readonly T[]): (readonly T[])[] {
  const cut = Math.ceil(items.length / 2);
  return [items.slice(0, cut), items.slice(cut)].filter((half) => half.length > 0);
}
