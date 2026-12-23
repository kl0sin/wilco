import type { RequestClock, RequestMark } from '@wilco/contracts';
import type { RequestTimeWords } from '../atoms/request-time';
import { durationWords } from './pace';

const MINUTE = 60_000;

/** The calendar day of an instant in a zone, as a count of days, so two of them subtract to whole days. */
function dayNumber(at: Date, zone: string): number {
  const [y, m, d] = new Intl.DateTimeFormat('en-CA', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
    .format(at)
    .split('-')
    .map(Number);
  return Date.UTC(y!, m! - 1, d!) / 86_400_000;
}

/** "16:00" today, "Thu 16:00" within six days, "Wed 23 Dec" later, in the viewer's zone and locale (For you's desk says a request's due time with it too). */
export function whenWords(at: Date, now: Date, zone: string, locale: string): string {
  const part = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, { timeZone: zone, ...options }).format(at);
  const time = part({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const days = dayNumber(at, zone) - dayNumber(now, zone);
  if (days === 0) return time;
  if (days > 0 && days <= 6) return `${part({ weekday: 'short' })} ${time}`;
  return `${part({ weekday: 'short' })} ${part({ day: 'numeric' })} ${part({ month: 'short' })}`;
}

/** "Tue 15 Dec" in the zone and locale. */
export function dayWords(at: string, zone: string, locale: string): string {
  const part = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, { timeZone: zone, ...options }).format(new Date(at));
  return `${part({ weekday: 'short' })} ${part({ day: 'numeric' })} ${part({ month: 'short' })}`;
}

/** "Tue" within the six days before `now`, else "Tue 15 Dec" (solved-when-shipped design: the queue's "Done Tue", the hear line's "Thu 16:00"). */
export function nearDay(at: string, now: Date, zone: string, locale: string): string {
  const days = dayNumber(now, zone) - dayNumber(new Date(at), zone);
  return days >= 0 && days <= 6
    ? new Intl.DateTimeFormat(locale, { timeZone: zone, weekday: 'short' }).format(new Date(at))
    : dayWords(at, zone, locale);
}

/** "07:50" in the zone and locale. */
export function clockWords(at: string, zone: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    timeZone: zone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(at));
}

/**
 * How long a customer has waited since the message that opened the wait (solved-when-shipped design, the queue's chip and the request page's targets): `lead` "Waiting 1 h", `text` "Waiting 1 h, since Lena P.’s message at 07:50", the message's day said when it was not today ("… message of Fri 18 Dec, 07:50"); `text` is `lead` alone when that message's author cannot be named.
 */
export function waitWords(
  since: string,
  by: string | null,
  now: Date,
  zone: string,
  locale: string,
): { lead: string; text: string } {
  const lead = $localize`Waiting ${durationWords((now.getTime() - new Date(since).getTime()) / MINUTE)}:time:`;
  if (by === null) return { lead, text: lead };
  const time = clockWords(since, zone, locale);
  const text =
    dayNumber(new Date(since), zone) === dayNumber(now, zone)
      ? $localize`${lead}:wait:, since ${by}:name:’s message at ${time}:time:`
      : $localize`${lead}:wait:, since ${by}:name:’s message of ${dayWords(since, zone, locale)}:day:, ${time}:time:`;
  return { lead, text };
}

/**
 * A request's one time in words (Customer Service design, "Keeping requests in sight"): how long it has waited when nothing is due, else the target not yet met, "due in" for a first reply and "by" for a solve, and once past its time how late it is. Durations are plain elapsed time; times of day are in the viewer's zone.
 */
export function requestTimeWords(
  clock: RequestClock,
  now: Date,
  zone: string,
  locale: string,
): RequestTimeWords {
  if (clock.kind === 'waiting') {
    const waited = (now.getTime() - new Date(clock.since).getTime()) / MINUTE;
    return { text: $localize`Waiting ${durationWords(waited)}:time:`, short: null, tone: 'plain' };
  }
  const at = new Date(clock.at);
  const left = (at.getTime() - now.getTime()) / MINUTE;
  if (left <= 0) {
    const late = durationWords(-left);
    return {
      text:
        clock.target === 'reply'
          ? $localize`Reply ${late}:time: late`
          : $localize`Solve ${late}:time: late`,
      short: $localize`${late}:time: late`,
      tone: 'late',
    };
  }
  const tone = now.getTime() >= new Date(clock.soonAt).getTime() ? 'soon' : 'plain';
  if (clock.target === 'reply') {
    const due = durationWords(left);
    return {
      text: $localize`Reply due in ${due}:time:`,
      short: $localize`Due in ${due}:time:`,
      tone,
    };
  }
  const when = whenWords(at, now, zone, locale);
  return { text: $localize`Solve by ${when}:when:`, short: $localize`By ${when}:when:`, tone };
}

/** The viewer's zone, where a request's times of day are said. */
export const VIEWER_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

/** A request's state in the team's words (Customer Service plan, Task 8), for a row with no time to show. */
export function requestStateWords(state: RequestMark['state']): string {
  switch (state) {
    case 'with_team':
      return $localize`Waiting for the team`;
    case 'team_replied':
      return $localize`Team replied`;
    case 'fixed':
      return $localize`Fixed, not out yet`;
    case 'solved':
      return $localize`Solved`;
    case 'closed':
      return $localize`Closed`;
  }
}

/** `requestTimeWords` of a request's clock in the viewer's zone, or null when it has none. */
export function requestTime(mark: RequestMark, now: Date, locale: string): RequestTimeWords | null {
  return mark.clock ? requestTimeWords(mark.clock, now, VIEWER_ZONE, locale) : null;
}

/** What a row or a card says of a request, which it draws hidden from screen readers: "Request of Northwind. Reply due in 40 min." */
export function requestSentence(mark: RequestMark, now: Date, locale: string): string {
  const of = $localize`Request of ${mark.company}:company:.`;
  return `${of} ${requestTime(mark, now, locale)?.text ?? requestStateWords(mark.state)}.`;
}
