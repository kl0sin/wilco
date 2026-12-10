import { LOCALE_ID, Pipe, inject, type PipeTransform } from '@angular/core';
import { calendarDays, lastChange } from './last-change';
import { NOW } from './now';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** A time near now in words (docs/design/design-system.md 5.5 Relative time): "just now" within a minute either way; whole minutes under an hour and whole hours under a day, rounded down, both ways ("2 minutes ago", "in 5 hours"); a day or more ahead in whole days, rounded up ("in 3 days", "in 90 days"); a day or more back as `lastChange` says it ("12 Nov"), so the day wording has one source, except "yesterday", which is lower case here because these words sit inside a sentence ("Last used yesterday"; a cell that shows them alone capitalises the first letter). Plurals come from Intl.RelativeTimeFormat in the page's language; `numeric: 'always'`, since `auto` would say "tomorrow". A time that cannot be read is ''. */
export function relativeTime(at: Date, now: Date, locale = 'en-US'): string {
  if (Number.isNaN(at.getTime())) return '';
  const diff = at.getTime() - now.getTime();
  const span = Math.abs(diff);
  if (span < MINUTE) return $localize`just now`;
  // Its own message for yesterday: inside a sentence it is lower case.
  if (diff <= -DAY)
    return calendarDays(at, now) === 1 ? $localize`yesterday` : lastChange(at, now, locale);
  const say = new Intl.RelativeTimeFormat(locale, { numeric: 'always' });
  const sign = diff < 0 ? -1 : 1;
  if (span < HOUR) return say.format(sign * Math.floor(span / MINUTE), 'minute');
  if (span < DAY) return say.format(sign * Math.floor(span / HOUR), 'hour');
  return say.format(Math.ceil(span / DAY), 'day');
}

/** How many days ago, for People's "Seen …" and "Claude Code, used …" (connect and people design), by the viewer's calendar: "today", "yesterday", "3 days ago" within a week, "2 weeks ago" within four, then the day as `lastChange` says it ("11 Nov", "11 Nov 2025"). Lower case, as the words sit inside a sentence; a time later than now (a clock ahead) is today. A time that cannot be read is ''. */
export function daysAgo(at: Date, now: Date, locale = 'en-US'): string {
  if (Number.isNaN(at.getTime())) return '';
  const days = Math.max(0, calendarDays(at, now));
  if (days === 0) return $localize`today`;
  if (days === 1) return $localize`yesterday`;
  const say = new Intl.RelativeTimeFormat(locale, { numeric: 'always' });
  if (days < 7) return say.format(-days, 'day');
  if (days < 28) return say.format(-Math.floor(days / 7), 'week');
  return lastChange(at, now, locale);
}

/** A past time inside a sentence (deleted issues design, "When, in a sentence"): `relativeTime`'s words, and whether they are a day that takes "on" ("deleted on 3 Nov."), which is exactly when `relativeTime` hands the time to `lastChange` (two or more calendar days back), never a count of hours, so a cell and a sentence never disagree about the day. */
export function sentenceTime(
  at: Date,
  now: Date,
  locale = 'en-US',
): { words: string; on: boolean } {
  return {
    words: relativeTime(at, now, locale),
    on: at.getTime() - now.getTime() <= -DAY && calendarDays(at, now) >= 2,
  };
}

/** `relativeTime` for an ISO time, against `now` or the time `NOW` gives. Pure: the words are taken when the value changes, not every minute. Callers put it inside `<time [attr.datetime]>`. */
@Pipe({ name: 'relativeTime' })
export class RelativeTimePipe implements PipeTransform {
  private readonly now = inject(NOW);
  private readonly locale = inject(LOCALE_ID);

  transform(iso: string, now?: Date): string {
    return relativeTime(new Date(iso), now ?? this.now(), this.locale);
  }
}
