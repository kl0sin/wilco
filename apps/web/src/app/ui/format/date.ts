import { DATE_PIPE_DEFAULT_OPTIONS } from '@angular/common';
import { LOCALE_ID, Pipe, inject, type PipeTransform } from '@angular/core';

/** The pattern letters the app uses: weekday, day, month, year, hours (00 to 23) and minutes; anything else is written as it stands (spaces, a comma, a colon). */
const TOKENS = /EEE|MMM|HH|mm|d|y/g;
const DAY_ONLY = /^(\d{4})-(\d{1,2})-(\d{1,2})$/;

/**
 * `@angular/common`'s `formatDate` for the patterns the app writes ("d MMM", "d MMM y", "EEE d MMM, HH:mm", "EEE HH:mm", "HH:mm"), with the same words: numbers from the date, names from Intl in the given locale (as `lastChange` takes them), in the viewer's zone or in UTC. Angular's own date code and its locale tables sit in the common module's file, which the initial bundle carries whole once any page uses them (about 10 kB). A value that is no time throws, as Angular's does.
 */
export function formatDate(
  value: string | number | Date,
  format: string,
  locale = 'en-US',
  timeZone?: 'UTC',
): string {
  // A date alone ("2026-11-19") is that day in the viewer's zone, as Angular reads it; `new Date` would take UTC's midnight.
  const day = typeof value === 'string' ? DAY_ONLY.exec(value) : null;
  const at =
    value instanceof Date
      ? value
      : day
        ? new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3]))
        : new Date(value);
  if (Number.isNaN(at.getTime()))
    throw new Error(`Unable to convert "${String(value)}" into a date`);
  const utc = timeZone === 'UTC';
  const name = (options: Intl.DateTimeFormatOptions, type: string) =>
    new Intl.DateTimeFormat(locale, { ...options, timeZone })
      .formatToParts(at)
      .find((part) => part.type === type)?.value ?? '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return format.replace(TOKENS, (token) => {
    switch (token) {
      case 'EEE':
        return name({ weekday: 'short' }, 'weekday');
      case 'MMM':
        return name({ month: 'short' }, 'month');
      case 'd':
        return String(utc ? at.getUTCDate() : at.getDate());
      case 'y':
        return String(utc ? at.getUTCFullYear() : at.getFullYear());
      case 'HH':
        return pad(utc ? at.getUTCHours() : at.getHours());
      default:
        return pad(utc ? at.getUTCMinutes() : at.getMinutes());
    }
  });
}

/** `formatDate` as the `date` pipe, in the page's locale and the viewer's zone (UTC where `DATE_PIPE_DEFAULT_OPTIONS` says so, as the specs do); nothing (null) for no value. */
@Pipe({ name: 'date' })
export class DatePipe implements PipeTransform {
  private readonly locale = inject(LOCALE_ID);
  private readonly zone =
    inject(DATE_PIPE_DEFAULT_OPTIONS, { optional: true })?.timezone === 'UTC' ? 'UTC' : undefined;

  transform(value: string | number | Date | null | undefined, format: string): string | null {
    return value === null || value === undefined || value === ''
      ? null
      : formatDate(value, format, this.locale, this.zone);
  }
}
