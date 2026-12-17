import type { Pace } from '@wilco/contracts';

/**
 * A length of time in words (Customer Service plan, "Durations in words"): under an hour "N min", under two days "N h", else "N days", each rounded down (at least "1 min"). `dayMinutes` is the length of a day in the clock the minutes were counted in: 1440 for plain elapsed time (how long a request waited) and around the clock, a working day's minutes for a target counted in working hours ("solved in 2 days" is two working days), so a target set as "2 days" reads back as "2 days".
 */
export function durationWords(minutes: number, dayMinutes = 1440): string {
  const whole = Math.max(1, Math.floor(minutes));
  if (whole < 60) return $localize`${whole}:count: min`;
  if (whole < 2 * dayMinutes) return $localize`${Math.floor(whole / 60)}:count: h`;
  return $localize`${Math.floor(whole / dayMinutes)}:count: days`;
}

/** The pace line (Customer Service design, "The pace"): "Last 30 days: first reply in 3 h · solved in 2 days · 9 in 10 on time", each part only when it is known, the on-time part only while the project has a target; "Not enough requests yet to show the pace." under five requests. A ratio, never a total. */
export function paceWords(pace: Pace): string {
  if (!pace) return $localize`Not enough requests yet to show the pace.`;
  const parts = [
    pace.firstReplyMinutes === null
      ? null
      : $localize`first reply in ${durationWords(pace.firstReplyMinutes, pace.dayMinutes)}:time:`,
    pace.solveMinutes === null
      ? null
      : $localize`solved in ${durationWords(pace.solveMinutes, pace.dayMinutes)}:time:`,
    pace.onTimeInTen === null ? null : $localize`${pace.onTimeInTen}:count: in 10 on time`,
  ].filter((part) => part !== null);
  if (!parts.length) return $localize`Not enough requests yet to show the pace.`;
  return $localize`Last 30 days: ${parts.join(' · ')}:pace:`;
}
