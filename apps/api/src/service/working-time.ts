// Working time (Customer Service design, "Targets, per project"): the days of the week (ISO, Monday 1), from and to (`HH:MM`) in an IANA zone; null is around the clock. Holidays are not counted in v1. Pure, with the zone read through Intl, walking day by day.
export type Clock = { days: number[]; from: string; to: string; zone: string } | null;

const MINUTE = 60_000;
const DAY = 1440 * MINUTE;
// Ten years of days: a clock with no working day never ends a walk, and is refused instead.
const MAX_DAYS = 3660;

const minutesOf = (hhmm: string): number => {
  const [h = 0, m = 0] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

export function dayMinutes(clock: Clock): number {
  return clock === null ? 1440 : minutesOf(clock.to) - minutesOf(clock.from);
}

const formats = new Map<string, Intl.DateTimeFormat>();
const formatOf = (zone: string): Intl.DateTimeFormat => {
  let format = formats.get(zone);
  if (!format) {
    format = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    });
    formats.set(zone, format);
  }
  return format;
};

// The wall clock of `at` in `zone`, as if it were UTC: its difference from `at` is the zone's offset there.
const wallAsUtc = (at: number, zone: string): number => {
  const part: Record<string, number> = {};
  for (const { type, value } of formatOf(zone).formatToParts(at)) part[type] = Number(value);
  return Date.UTC(part.year!, part.month! - 1, part.day!, part.hour!, part.minute!, part.second!);
};

// The instant at which the wall clock in `zone` reads `minute` minutes into the calendar day `day` (a UTC midnight standing for that date). Twice through the offset, so a day that changes time lands on the right side of the change.
const instantOf = (day: number, minute: number, zone: string): number => {
  const wall = day + minute * MINUTE;
  const first = wall - (wallAsUtc(wall, zone) - wall);
  return wall - (wallAsUtc(first, zone) - first);
};

// The calendar day of `at` in the clock's zone, as a UTC midnight.
const dayOf = (at: number, zone: string): number => {
  const wall = wallAsUtc(at, zone);
  return wall - (((wall % DAY) + DAY) % DAY);
};

// The working window of a calendar day, or null on a day off.
const windowOf = (day: number, clock: NonNullable<Clock>): [number, number] | null => {
  const weekday = new Date(day).getUTCDay() || 7;
  if (!clock.days.includes(weekday)) return null;
  return [
    instantOf(day, minutesOf(clock.from), clock.zone),
    instantOf(day, minutesOf(clock.to), clock.zone),
  ];
};

const checked = (clock: NonNullable<Clock>): NonNullable<Clock> => {
  if (clock.days.length === 0 || dayMinutes(clock) <= 0)
    throw new Error('A working clock needs a working day and a from before its to.');
  return clock;
};

// `at` moved on by `minutes` of working time (back for negative minutes). A start outside the hours moves to the next working moment first, so 0 minutes from Saturday is Monday's start.
export function addWorkingMinutes(at: Date, minutes: number, clock: Clock): Date {
  if (clock === null) return new Date(at.getTime() + minutes * MINUTE);
  checked(clock);
  const forward = minutes >= 0;
  let left = Math.abs(minutes) * MINUTE;
  let cursor = at.getTime();
  let day = dayOf(cursor, clock.zone);
  for (let walked = 0; walked < MAX_DAYS; walked++, day += forward ? DAY : -DAY) {
    const window = windowOf(day, clock);
    if (!window) continue;
    const [open, close] = window;
    if (forward) {
      const start = Math.max(cursor, open);
      if (start > close) continue;
      if (left <= close - start) return new Date(start + left);
      left -= close - start;
      cursor = close;
    } else {
      const end = Math.min(cursor, close);
      if (end < open) continue;
      if (left <= end - open) return new Date(end - left);
      left -= end - open;
      cursor = open;
    }
  }
  throw new Error('No working time found within ten years.');
}

// The working minutes from `from` to `to`, rounded to the minute; 0 when `to` is not after `from`.
export function workingMinutesBetween(from: Date, to: Date, clock: Clock): number {
  const start = from.getTime();
  const end = to.getTime();
  if (end <= start) return 0;
  if (clock === null) return Math.round((end - start) / MINUTE);
  checked(clock);
  let total = 0;
  const last = dayOf(end, clock.zone);
  for (let day = dayOf(start, clock.zone); day <= last; day += DAY) {
    const window = windowOf(day, clock);
    if (window) total += Math.max(0, Math.min(end, window[1]) - Math.max(start, window[0]));
  }
  return Math.round(total / MINUTE);
}

// A week to answer (solved-when-shipped design, decision 3; the owner's call of 2026-12-22): a customer told their request is finished can write on it until the end of the seventh day after the tell, midnight in the request's zone. That last day ("2026-12-29") while `now` is not past it, else null. In UTC should the runtime not know the zone, so a move to Done never fails on it. The mail, the portal, its writes and the team's reads all say this one day.
export function writeUntil(toldAt: Date, now: Date, zone: string): string | null {
  const day = (at: Date) => {
    try {
      return dayOf(at.getTime(), zone);
    } catch {
      return dayOf(at.getTime(), 'UTC');
    }
  };
  const last = day(toldAt) + 7 * DAY;
  return day(now) <= last ? new Date(last).toISOString().slice(0, 10) : null;
}
