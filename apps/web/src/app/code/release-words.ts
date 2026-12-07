import {
  releaseRisk,
  type CodeReleaseCounts,
  type CodeReleaseEvidence,
  type CodeReleaseHow,
  type CodeReleaseMode,
  type CodeReleaseSuggestion,
} from '@wilco/contracts';
import { formatDay } from '../ui/atoms/sprint-meter';
import { calendarDays, lastChange } from '../ui/format/last-change';
import { codeTime } from './code-words';

/* The release planning design's words (the prototype's `targetWords`, `riskHtml`, `howWords`, `sugSay`, `evidenceHtml`), pure, so a page, the rail and the dialog say them one way. */

/** The name rule (API `nextReleaseName`): 2.3.1 → 2.4, 2.7 → 2.8, nothing → 1.0; a taken name is skipped. */
export function nextReleaseName(newest: string | undefined, taken: readonly string[] = []): string {
  let name = newest;
  do {
    const m = name === undefined ? null : /^(\d+)(?:\.(\d+))?/.exec(name);
    name = m === null ? '1.0' : `${m[1]}.${Number(m[2] ?? 0) + 1}`;
  } while (taken.includes(name));
  return name;
}

/** The viewer's calendar day, `YYYY-MM-DD`. */
export const today = (now: Date): string =>
  `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

const daysTo = (iso: string, now: Date): number =>
  Math.round((Date.parse(`${iso}T00:00:00Z`) - Date.parse(`${today(now)}T00:00:00Z`)) / 86_400_000);

/** How far a target day is: "today", "tomorrow", "in 3 days", "2 days ago". */
export function ahead(iso: string, now: Date): string {
  const n = daysTo(iso, now);
  if (n === 0) return $localize`today`;
  if (n === 1) return $localize`tomorrow`;
  if (n > 1) return $localize`in ${n}:days: days`;
  return n === -1 ? $localize`1 day ago` : $localize`${-n}:days: days ago`;
}

/** "Fri 11 Dec". */
export const targetDay = (iso: string, locale: string): string => formatDay(iso, locale);

/** The risk word ("Not started yet, target in 2 days"), on the next release only, or null. */
export function riskWords(
  next: boolean,
  target: string | null,
  counts: CodeReleaseCounts,
  now: Date,
): string | null {
  if (!next || target === null || releaseRisk(target, counts, today(now)) === null) return null;
  return $localize`Not started yet, target ${ahead(target, now)}:ahead:`;
}

/** A past day in the rows' words: "today", "yesterday", "Fri" within the week, then the date. */
export function pastDay(at: string, now: Date, locale: string): string {
  const date = new Date(at);
  const days = calendarDays(date, now);
  if (days <= 0) return $localize`today`;
  if (days === 1) return $localize`yesterday`;
  if (days < 7) return new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(date);
  return lastChange(date, now, locale);
}

/** Who did it: "you" for the reader, else the person's name, "wilco" for nobody. */
const whoWords = (by: CodeReleaseHow['by'], reader: string | null): string =>
  by === null ? 'wilco' : by.id === reader ? $localize`you` : by.name;

/** How an issue came into its release, the quiet word at the row's end (design, "How an issue is in a release"). `env` is the environment a cut is taken from (by environments), null by Done. */
export function howWords(
  how: CodeReleaseHow,
  context: {
    env: string | null;
    targetSetAt: string | null;
    reader: string | null;
    now: Date;
    locale: string;
  },
): string {
  const { env, targetSetAt, reader, now, locale } = context;
  const day = (at: string | null) => (at === null ? '' : pastDay(at, now, locale));
  const joined = (at: string | null) =>
    env === null
      ? $localize`joined when Done ${day(at)}:day:`
      : $localize`joined on ${env}:environment: ${day(at)}:day:`;
  switch (how.added) {
    case 'cut':
    case 'after':
      return joined(how.joinedAt ?? how.at).trim();
    case 'moved':
      return $localize`moved from ${how.from ?? ''}:release: by ${whoWords(how.by, reader)}:who:`;
    case 'carried':
      return env === null
        ? $localize`moved from ${how.from ?? ''}:release: at its ship`
        : $localize`moved from ${how.from ?? ''}:release: at its cut`;
    case 'planned':
      if (how.from)
        return $localize`moved from ${how.from}:release: by ${whoWords(how.by, reader)}:who:`;
      if (how.epic) return $localize`added with ${how.epic.title}:epic:`;
      if (targetSetAt && how.at && how.at > targetSetAt)
        return how.at && Math.abs(now.getTime() - Date.parse(how.at)) < 60_000
          ? $localize`added after the target was set, just now`
          : $localize`added after the target was set, ${day(how.at)}:day:`;
      return $localize`planned`;
  }
}

/** A suggestion's sentence; its tense follows the state of the release whose cut takes the code (design, "Suggestions and the keep rule"). */
export function suggestionWords(one: CodeReleaseSuggestion, env: string, shipsTo: string): string {
  const { from, to, toState } = one;
  if (one.strength === 'weak')
    return toState === 'shipped'
      ? $localize`Planned for ${from}:from:. A commit that went out with ${to}:to: names it.`
      : toState === 'open'
        ? $localize`Planned for ${from}:from:. A commit in ${to}:to: names it.`
        : $localize`Planned for ${from}:from:. A commit on ${env}:environment: names it, so cutting ${to}:to: would take that commit.`;
  return toState === 'shipped'
    ? $localize`Planned for ${from}:from:, but its code went out with ${to}:to:.`
    : toState === 'open'
      ? $localize`Planned for ${from}:from:, but its code is in ${to}:to:, which ships to ${shipsTo}:environment: next.`
      : $localize`Planned for ${from}:from:, but its code is on ${env}:environment:. Cutting ${to}:to: takes the code, not the issue.`;
}

/** One line of "How wilco matched it": the glyph, the thing (mono for a branch or a commit), what it is, and how it matched. */
export interface EvidenceLine {
  /** `branch` the app's icon; the others the Code section's glyphs. */
  icon: 'branch' | 'merged' | 'open' | 'commit';
  thing: string;
  mono: boolean;
  what: string;
  how: string;
}

export function evidenceLines(
  evidence: CodeReleaseEvidence,
  now: Date,
  locale: string,
): EvidenceLine[] {
  const lines: EvidenceLine[] = [];
  const { branch, pullRequest: pr, commit } = evidence;
  if (branch)
    lines.push({
      icon: 'branch',
      thing: branch.name,
      mono: true,
      what: $localize`branch`,
      how: $localize`the key in its name`,
    });
  if (pr)
    lines.push({
      icon: pr.mergedAt === null ? 'open' : 'merged',
      thing: `#${pr.number}`,
      mono: false,
      what: branch ? $localize`pull request from that branch` : $localize`pull request`,
      how:
        pr.mergedAt === null
          ? $localize`not merged yet`
          : pr.mergedBy
            ? $localize`merged into ${pr.base}:base: ${codeTime(new Date(pr.mergedAt), now, locale)}:at: by ${pr.mergedBy}:who:`
            : $localize`merged into ${pr.base}:base: ${codeTime(new Date(pr.mergedAt), now, locale)}:at:`,
    });
  if (commit) {
    const number = pr ? `#${pr.number}` : '';
    const how = {
      merge_commit: $localize`the merge commit of ${number}:number:`,
      branch_commit: $localize`a commit of that branch`,
      key_in_message: commit.message
        ? $localize`the key in its message: “${commit.message}:message:”`
        : $localize`the key in its message`,
      pull_request_in_message: $localize`“(${number}:number:)” in its message, so it carries ${number}:number:`,
      promotion: $localize`promoted from the environment before`,
    }[commit.how];
    lines.push({
      icon: 'commit',
      thing: commit.sha.slice(0, 7),
      mono: true,
      what: commit.matchedOn
        ? $localize`commit on ${commit.matchedOn}:matchedOn:, now on ${commit.environment}:environment:`
        : $localize`commit on ${commit.environment}:environment:`,
      how,
    });
  }
  return lines;
}

/** The weak suggestion's last line. */
export const weakWords = (status: string, done: boolean): string =>
  done
    ? $localize`No branch or pull request names it. This may be a stray reference.`
    : $localize`No branch or pull request names it, and it is still ${status}:status:. This may be a stray reference.`;

/** "Ship" by Done, "Cut" by environments, with the release's name. */
export const shipVerb = (mode: CodeReleaseMode, name: string): string =>
  mode === 'done' ? $localize`Ship ${name}:name:` : $localize`Cut ${name}:name:`;
