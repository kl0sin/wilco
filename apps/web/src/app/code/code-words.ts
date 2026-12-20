import type { Clipboard } from '@angular/cdk/clipboard';
import type {
  CodeActor,
  CodeBranch,
  CodePullRequest,
  CodePullRequestState,
} from '@wilco/contracts';
import type { ToastService } from '../toasts/toast.service';
import { calendarDays, lastChange } from '../ui/format/last-change';
import { relativeTime } from '../ui/format/relative-time';

const HOUR = 3_600_000;

/** A time in the Code section (design, "The Code section"; round 2's `when`): "14:02" today, "yesterday 14:02", "Tue 14:02" within six days, then the app's day ("16 Nov"); "just now" within a minute, as the app's relative time says it. */
export function codeTime(at: Date, now: Date, locale = 'en-US'): string {
  if (Number.isNaN(at.getTime())) return '';
  if (Math.abs(now.getTime() - at.getTime()) < 60_000) return $localize`just now`;
  const days = calendarDays(at, now);
  const pad = (value: number) => String(value).padStart(2, '0');
  const time = `${pad(at.getHours())}:${pad(at.getMinutes())}`;
  if (days === 0) return time;
  if (days === 1) return $localize`yesterday ${time}:time:`;
  if (days > 1 && days <= 6) {
    const day = new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(at);
    return `${day} ${time}`;
  }
  return lastChange(at, now, locale);
}

/** How long ago, for the newest pull request's words ("opened 2 hours ago"): the app's relative time within the same day's last twelve hours, otherwise `codeTime`. */
export function codeAgo(at: Date, now: Date, locale = 'en-US'): string {
  const span = now.getTime() - at.getTime();
  return span >= 0 && span < 12 * HOUR && calendarDays(at, now) === 0
    ? relativeTime(at, now, locale)
    : codeTime(at, now, locale);
}

/** The pull request glyph's name. */
export const PR_STATE: Readonly<Record<CodePullRequestState, string>> = {
  open: $localize`Open`,
  draft: $localize`Draft`,
  merged: $localize`Merged`,
  closed: $localize`Closed`,
};

/** When a pull request last changed state: merged, closed, else opened. */
export const prChangedAt = (pr: CodePullRequest): string =>
  pr.mergedAt ?? pr.closedAt ?? pr.openedAt;

/** Names as a sentence lists them: "Tom R.", "Tom R. and Maja W.". */
export function names(actors: readonly CodeActor[], locale = 'en-US'): string {
  return new Intl.ListFormat(locale, { type: 'conjunction' }).format(actors.map((a) => a.name));
}

/** The folded head's words, the newest pull request's state: "#N opened 2 hours ago", "#N draft, opened …", "#N merged …", "#N closed …"; '' without one. */
export function newestWords(prs: readonly CodePullRequest[], now: Date, locale = 'en-US'): string {
  const pr = [...prs].sort((a, b) => prChangedAt(b).localeCompare(prChangedAt(a)))[0];
  if (!pr) return '';
  const ago = codeAgo(new Date(prChangedAt(pr)), now, locale);
  const n = pr.number;
  switch (pr.state) {
    case 'draft':
      return $localize`#${n}:number: draft, opened ${ago}:ago:`;
    case 'merged':
      return $localize`#${n}:number: merged ${ago}:ago:`;
    case 'closed':
      return $localize`#${n}:number: closed ${ago}:ago:`;
    default:
      return $localize`#${n}:number: opened ${ago}:ago:`;
  }
}

/** A pull request row's state words: "opened 2 hours ago · waiting for Tom R.’s review", "draft, opened …", "merged Tue 14:02 by Jan S.", "closed Tue 14:02, not merged". */
export function prWords(pr: CodePullRequest, now: Date, locale = 'en-US'): string {
  const opened = codeAgo(new Date(pr.openedAt), now, locale);
  switch (pr.state) {
    case 'merged': {
      const at = codeTime(new Date(pr.mergedAt ?? pr.openedAt), now, locale);
      return pr.mergedBy
        ? $localize`merged ${at}:time: by ${pr.mergedBy.name}:name:`
        : $localize`merged ${at}:time:`;
    }
    case 'closed':
      return $localize`closed ${codeTime(new Date(pr.closedAt ?? pr.openedAt), now, locale)}:time:, not merged`;
    case 'draft':
      return $localize`draft, opened ${opened}:ago:`;
    default:
      return pr.waitingFor.length
        ? $localize`opened ${opened}:ago: · waiting for ${names(pr.waitingFor, locale)}:names:’s review`
        : $localize`opened ${opened}:ago:`;
  }
}

/** A branch fold's state words: "open in #N", "draft in #N", "merged in #N, branch deleted", "closed in #N, not merged, branch deleted", "no pull request, branch deleted" (", branch deleted" for any deleted branch; GitHub closes the pull request of a deleted branch). `since`: the issue's commits came to the branch after its merge, "since #158, not in main yet" (the epic's branch's words), never "merged". */
export function branchState(
  pr: CodeBranch['pullRequest'],
  deleted: boolean,
  since = false,
): string {
  if (!pr) return deleted ? $localize`no pull request, branch deleted` : $localize`no pull request`;
  const n = pr.number;
  switch (pr.state) {
    case 'merged':
      if (since)
        return deleted
          ? $localize`since #${n}:number:, not in ${pr.base}:base: yet, branch deleted`
          : $localize`since #${n}:number:, not in ${pr.base}:base: yet`;
      return deleted
        ? $localize`merged in #${n}:number:, branch deleted`
        : $localize`merged in #${n}:number:`;
    case 'closed':
      return deleted
        ? $localize`closed in #${n}:number:, not merged, branch deleted`
        : $localize`closed in #${n}:number:, not merged`;
    case 'draft':
      return $localize`draft in #${n}:number:`;
    default:
      return $localize`open in #${n}:number:`;
  }
}

/** "Copy branch name" (design, "The issue page"): written in the click itself, no await (Safari refuses a write once the click's activation is lost); the app's toast says it, the name in mono. */
export function copyBranchName(clipboard: Clipboard, toasts: ToastService, name: string): void {
  if (clipboard.copy(name))
    toasts.show($localize`Copied the branch name`, 'done', undefined, undefined, name);
  else
    toasts.show(
      $localize`The branch name could not be copied. It is`,
      'failure',
      undefined,
      undefined,
      name,
    );
}

/** Whether a page's read came back refused (403, 404: what cannot be read answers as what does not exist) or failed; a failed read again keeps what was shown. */
export const readState = (status: number, shown: boolean): 'ready' | 'missing' | 'failed' =>
  status >= 200 && status < 300
    ? 'ready'
    : status === 403 || status === 404
      ? 'missing'
      : shown
        ? 'ready'
        : 'failed';
