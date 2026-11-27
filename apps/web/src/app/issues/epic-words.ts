import type { ChildCounts, EpicColor, EpicRef } from '@wilco/contracts';

/** Where a parent change left an issue (epics design, "The web: the Parent row"): the toast's words, and its Undo's once it is back. Shared by the issue page's Parent row and the epic page's adder. */
export const parentSaid = (key: string, epic: string | null): string =>
  epic === null
    ? $localize`${key}:key: has no epic now.`
    : $localize`${key}:key: is now in ${epic}:epic:.`;

/** The five epic colours' names, in the contract's order (epics design, "The colour"). Kept here as words, so no eager file imports the contracts for them. */
export const COLOUR_NAMES: Readonly<Record<EpicColor, string>> & Readonly<Record<string, string>> =
  {
    indigo: $localize`Indigo`,
    violet: $localize`Violet`,
    plum: $localize`Plum`,
    olive: $localize`Olive`,
    moss: $localize`Moss`,
  };

export const COLOURS = Object.keys(COLOUR_NAMES) as readonly EpicColor[];

/** A colour as the Colour row and "Colour…" draw it: the epic's tag with its name hidden (the glyph on its tint), titled by the colour's name, which is written beside it. */
export const colourSwatch = (key: string, color: EpicColor): EpicRef => ({
  key,
  title: COLOUR_NAMES[color],
  color,
});

/** The open issues an epic counts (its own `children`, no request), for the room "Issues in this epic" takes before its rows arrive: a skeleton row for each, at least one and at most ten, under one sub-head's room when there are any. Shared by the section's skeleton and the issue page's room for the section's chunk, so neither moves what is under it more than the sub-heads do. */
export const openChildren = (children: ChildCounts | null | undefined): number =>
  (children?.todo ?? 0) + (children?.inProgress ?? 0);
export const skeletonRows = (children: ChildCounts | null | undefined): number =>
  Math.min(10, Math.max(1, openChildren(children)));
