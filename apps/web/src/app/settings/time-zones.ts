import { InjectionToken } from '@angular/core';
import type { SelectOption } from '../ui/molecules/select';

/** The browser's own time zone, suggested in the organisation's time zone picker; null when the browser does not say. Specs and the styleguide fix it. */
export const BROWSER_ZONE = new InjectionToken<string | null>('BROWSER_ZONE', {
  providedIn: 'root',
  factory: () => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone ?? null;
    } catch {
      return null;
    }
  },
});

/** One IANA zone in the picker: its city and region in words, its offset now and the time there now. `label` names it for assistive technology. */
export interface ZoneOption extends SelectOption<string> {
  city: string;
  region: string;
  /** The zone's long name, when the browser has one ("Japan Standard Time"). */
  long: string;
  offset: string;
  minutes: number;
  time: string;
  /** Why it is suggested first ("Your time zone", "Saved"). */
  note?: string;
  /** Everything a search may match, in lower case. */
  hay: string;
}

/** A few cities the browser still spells the old way: today's name is shown, the old one stays searchable. */
const RENAMED: Readonly<Record<string, string>> = {
  Calcutta: 'Kolkata',
  Saigon: 'Ho Chi Minh City',
  Katmandu: 'Kathmandu',
  Rangoon: 'Yangon',
  Kiev: 'Kyiv',
  Godthab: 'Nuuk',
  'Ulan Bator': 'Ulaanbaatar',
};

const formats = new Map<string, Intl.DateTimeFormat>();
function format(zone: string, options: Intl.DateTimeFormatOptions, locale = 'en-US') {
  const key = `${zone}|${locale}|${JSON.stringify(options)}`;
  let found = formats.get(key);
  if (!found) {
    found = new Intl.DateTimeFormat(locale, { timeZone: zone, ...options });
    formats.set(key, found);
  }
  return found;
}
const part = (zone: string, at: Date, options: Intl.DateTimeFormatOptions) =>
  format(zone, options)
    .formatToParts(at)
    .find((each) => each.type === 'timeZoneName')?.value ?? '';

/** The zone's offset from UTC at that moment, in minutes ("GMT+5:30" is 330). */
export function offsetMinutes(zone: string, at: Date): number {
  const match = /GMT([+-])(\d+)(?::(\d+))?/.exec(part(zone, at, { timeZoneName: 'shortOffset' }));
  if (!match) return 0;
  return (match[1] === '-' ? -1 : 1) * (Number(match[2]) * 60 + Number(match[3] ?? 0));
}

/** The calendar day in the zone at that moment, as an ISO day. */
export const dayIn = (zone: string, at: Date): string =>
  format(zone, { year: 'numeric', month: '2-digit', day: '2-digit' }, 'en-CA').format(at);

/** A day as words ("Wednesday, November 25"); the day is a calendar day, so it is read in UTC. */
export const longDay = (iso: string, locale = 'en-US'): string =>
  format('UTC', { weekday: 'long', month: 'long', day: 'numeric' }, locale).format(
    new Date(`${iso}T00:00:00Z`),
  );

/** The time in the zone at that moment ("07:00"), on the 24-hour clock every other time in the app is written in (design review minor 9). */
export const timeIn = (zone: string, at: Date, locale = 'en-US'): string =>
  format(zone, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }, locale).format(at);

export function zoneOption(zone: string, at: Date, locale = 'en-US'): ZoneOption {
  const parts = zone.split('/');
  const raw = (parts.at(-1) ?? zone).replaceAll('_', ' ');
  const utc = zone === 'UTC';
  const city = utc ? 'UTC' : (RENAMED[raw] ?? raw);
  const region = utc
    ? $localize`Coordinated Universal Time`
    : parts.slice(0, -1).join(' · ').replaceAll('_', ' ');
  const named = part(zone, at, { timeZoneName: 'longGeneric' });
  const long = named.startsWith('GMT') ? '' : named;
  // Engines differ on UTC itself ("GMT" or "GMT+0"): always the second.
  const short = part(zone, at, { timeZoneName: 'shortOffset' });
  const offset = short === 'GMT' ? 'GMT+0' : short;
  const time = timeIn(zone, at, locale);
  return {
    value: zone,
    // Everything the trigger shows is in its name: the place, the offset and the time there.
    label: [city, utc ? '' : region, offset, time].filter(Boolean).join(', '),
    city,
    region: region || long,
    long: utc || long === region ? '' : long,
    offset,
    minutes: offsetMinutes(zone, at),
    time,
    hay: [zone, raw, city, region, long].join(' ').toLowerCase(),
  };
}

/** Every zone the browser knows (UTC always among them), west to east and by city; first the browser's own zone and the saved one, each with its note, and a saved zone the browser does not list is still offered. */
export function zoneOptions(
  at: Date,
  zones: readonly string[],
  suggest: { browser: string | null; saved: string },
  locale = 'en-US',
): ZoneOption[] {
  const all = new Set(zones);
  all.add('UTC');
  all.add(suggest.saved);
  const first: ZoneOption[] = [];
  if (suggest.browser && all.has(suggest.browser))
    first.push({ ...zoneOption(suggest.browser, at, locale), note: $localize`Your time zone` });
  if (suggest.saved !== suggest.browser)
    first.push({ ...zoneOption(suggest.saved, at, locale), note: $localize`Saved` });
  const rest = [...all]
    .filter((zone) => !first.some((each) => each.value === zone))
    .map((zone) => zoneOption(zone, at, locale))
    .sort((a, b) => a.minutes - b.minutes || a.city.localeCompare(b.city));
  return [...first, ...rest];
}

/** The zones this browser knows; the browser's own zone alone where it cannot list them. */
export function browserZones(own: string | null): readonly string[] {
  try {
    return Intl.supportedValuesOf('timeZone');
  } catch {
    return own ? [own] : [];
  }
}

/** An offset typed as "+5:30", "-3", "gmt+9" or "UTC+09:00", in minutes; null for anything else. */
function typedOffset(query: string): number | null {
  const match = /^(?:gmt|utc)?\s*([+\-−])\s*(\d{1,2})(?::?(\d{2}))?$/.exec(query);
  if (!match) return null;
  return (match[1] === '+' ? 1 : -1) * (Number(match[2]) * 60 + Number(match[3] ?? 0));
}

/** How well a zone fits a search, for the picker (`app-select`'s rank): an offset finds the zones at it now; words find a zone whose names hold every one of them, a city that starts with what was typed first, then a city that holds it, then a region, then the rest. Below 0: no fit. */
export function rankZone(zone: ZoneOption, query: string): number {
  const typed = query.trim().toLowerCase();
  const offset = typedOffset(typed);
  if (offset !== null) return zone.minutes === offset ? 0 : -1;
  if (!typed.split(/\s+/).every((word) => zone.hay.includes(word))) return -1;
  const city = zone.city.toLowerCase();
  if (city.startsWith(typed)) return 0;
  if (city.includes(typed)) return 1;
  return zone.region.toLowerCase().includes(typed) ? 2 : 3;
}

/** Whether a zone fits a search at all. */
export const matchZone = (zone: ZoneOption, query: string): boolean => rankZone(zone, query) >= 0;

/** A zone's short name in sentences: its city, or UTC. */
const cityOf = (zone: string, at: Date) => zoneOption(zone, at).city;

/** A zone where it is shown alone: "Tokyo, Asia", or "UTC". */
export const placeOf = (zone: ZoneOption): string =>
  zone.region && zone.value !== 'UTC' ? `${zone.city}, ${zone.region}` : zone.city;

function span(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  const h = hours === 0 ? '' : hours === 1 ? $localize`1 hour` : $localize`${hours}:hours: hours`;
  const m = rest === 0 ? '' : $localize`${rest}:minutes: minutes`;
  return [h, m].filter(Boolean).join(' ');
}

/** What a change of the organisation's zone from `from` to `to` does to its days, said before it is saved: when days end; the day "today" becomes when it is another day there; and, when that day is after today, that a running sprint whose last day is today ends. */
export function zoneChange(
  from: string,
  to: string,
  at: Date,
  locale = 'en-US',
): { ends: string; today: string | null; ending: string | null } {
  const there = cityOf(to, at);
  const here = cityOf(from, at);
  const diff = offsetMinutes(to, at) - offsetMinutes(from, at);
  const ends =
    diff === 0
      ? $localize`Days will end at midnight in ${there}:there:, at the same moment as midnight in ${here}:here:.`
      : diff > 0
        ? $localize`Days will end at midnight in ${there}:there:, ${span(diff)}:span: before midnight in ${here}:here:.`
        : $localize`Days will end at midnight in ${there}:there:, ${span(-diff)}:span: after midnight in ${here}:here:.`;
  const now = dayIn(from, at);
  const next = dayIn(to, at);
  const day = longDay(next, locale);
  const today =
    next === now
      ? null
      : next > now
        ? $localize`It is already ${day}:day: there, so “today” on every board and backlog becomes that day.`
        : $localize`It is still ${day}:day: there, so “today” on every board and backlog becomes that day.`;
  // The server settles a sprint whose last day is before today on the next read of its project, and never reopens it.
  const ending =
    next > now
      ? $localize`A running sprint whose last day is ${longDay(now, locale)}:last: ends the next time anyone opens its project, and its unfinished issues move to the next sprint or the backlog. Changing the zone back does not reopen it.`
      : null;
  return { ends, today, ending };
}
