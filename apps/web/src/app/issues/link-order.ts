import type { LinkAs } from '@wilco/contracts';

/** The page's order of the groups (links design, "The groups"), the API's order of `GET /links`. Its own file, with no import but a type, so the presentational parts that show it reach no store. */
export const LINK_ORDER: readonly LinkAs[] = [
  'blocked_by',
  'blocks',
  'duplicates',
  'duplicated_by',
  'relates',
];
