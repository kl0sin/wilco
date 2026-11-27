/** Where a parent change left an issue (epics design, "The web: the Parent row"): the toast's words, and its Undo's once it is back. Shared by the issue page's Parent row and the epic page's adder. */
export const parentSaid = (key: string, epic: string | null): string =>
  epic === null
    ? $localize`${key}:key: has no epic now.`
    : $localize`${key}:key: is now in ${epic}:epic:.`;
