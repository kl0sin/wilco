import { LOCALE_ID, Pipe, inject, type PipeTransform } from '@angular/core';
import { NOW } from './now';

const DAY = 86_400_000;

/** Days between two dates on the viewer's calendar, whatever the hours in between (a clock change makes a day of 23 or 25). */
export function calendarDays(from: Date, to: Date): number {
  const day = (date: Date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  return Math.round((day(to) - day(from)) / DAY);
}

/** One named part of a date in the given locale ("Mon", "Nov", "14"). */
function part(date: Date, locale: string, options: Intl.DateTimeFormatOptions, type: string) {
  return (
    new Intl.DateTimeFormat(locale, options).formatToParts(date).find((p) => p.type === type)
      ?.value ?? ''
  );
}

/** When something last changed, in the viewer's zone (docs/design/design-system.md 10): "Today, 14:35", "Yesterday", "Mon 16 Nov" within six days, "16 Nov" this year, "16 Nov 2025" before. A time later than now (a clock ahead of the viewer's) is Today on the same day and its date after that; a time that cannot be read is ''. Built from Intl parts, so the order is the mockups' whatever the locale names. */
export function lastChange(at: Date, now: Date, locale = 'en-US'): string {
  // The contract checks the time; should one slip through unreadable, say nothing rather than take the page down.
  if (Number.isNaN(at.getTime())) return '';
  const days = calendarDays(at, now);
  if (days === 0) {
    const pad = (value: number) => String(value).padStart(2, '0');
    const time = `${pad(at.getHours())}:${pad(at.getMinutes())}`;
    return $localize`Today, ${time}:time:`;
  }
  if (days === 1) return $localize`Yesterday`;
  const day = String(at.getDate());
  const month = part(at, locale, { month: 'short' }, 'month');
  if (days > 1 && days <= 6)
    return `${part(at, locale, { weekday: 'short' }, 'weekday')} ${day} ${month}`;
  return at.getFullYear() === now.getFullYear()
    ? `${day} ${month}`
    : `${day} ${month} ${at.getFullYear()}`;
}

/** `lastChange` for an ISO time, against the time `NOW` gives. Pure: the text is taken when the value changes, not every minute. */
@Pipe({ name: 'lastChange' })
export class LastChangePipe implements PipeTransform {
  private readonly now = inject(NOW);
  private readonly locale = inject(LOCALE_ID);

  transform(iso: string): string {
    return lastChange(new Date(iso), this.now(), this.locale);
  }
}
