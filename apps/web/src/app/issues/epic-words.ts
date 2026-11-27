import type { EpicColor, EpicRef } from '@wilco/contracts';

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
