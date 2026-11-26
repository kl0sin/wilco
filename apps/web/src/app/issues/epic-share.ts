import type { ChildCounts } from '@wilco/contracts';

/** An epic's share done and in progress, in whole percent (epics design, "Shares, exactly"): floored, a share above zero never 0 %, and so 100 % only when every issue is done. Null with no issues. Drawn as a bar and words, never as counts. */
export interface Share {
  done: number;
  inProgress: number;
}

export function shareOf({ todo, inProgress, done }: ChildCounts): Share | null {
  const all = todo + inProgress + done;
  if (!all) return null;
  const percent = (part: number) => (part ? Math.max(1, Math.floor((100 * part) / all)) : 0);
  return { done: percent(done), inProgress: percent(inProgress) };
}

/** "40% done", the share's words beside its bar. */
export const doneWords = ({ done }: Share): string => $localize`${done}:done:% done`;

/** "40% done, 20% in progress", what a screen reader hears for the bar. */
export const shareWords = ({ done, inProgress }: Share): string =>
  $localize`${done}:done:% done, ${inProgress}:inProgress:% in progress`;

export const NO_ISSUES_YET = $localize`No issues yet`;
