import type { Share } from '@wilco/contracts';

/** An epic's share done and in progress, in whole percent (epics design, "Shares, exactly"): floored, a share above zero never 0 %, and so 100 % only when every issue is done. Null with no issues. Drawn as a bar and words, never as counts. The one rule lives in the contracts (`ideas-view.ts`), so the epic page, the Ideas board and MCP share it. */
export { shareOf, type Share } from '@wilco/contracts';

/** "40% done", the share's words beside its bar. */
export const doneWords = ({ done }: Share): string => $localize`${done}:done:% done`;

/** "40% done, 20% in progress", what a screen reader hears for the bar. */
export const shareWords = ({ done, inProgress }: Share): string =>
  $localize`${done}:done:% done, ${inProgress}:inProgress:% in progress`;

export const NO_ISSUES_YET = $localize`No issues yet`;
