/**
 * Calendar-date display for the planner. Dates are "YYYY-MM-DD" strings
 * (date math lives in @meal-planner/shared dates.ts); these helpers only read
 * the browser's clock and format for display.
 */

import { startOfWeek, weekDates } from '@meal-planner/shared';

/** Today in the browser's time zone, as YYYY-MM-DD. */
export function todayLocal(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Formats in UTC because the string has no time zone; local formatting could shift the day. */
function format(date: string, options: Intl.DateTimeFormatOptions): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, {
    ...options,
    timeZone: 'UTC',
  });
}

/** "Sun, Nov 1" */
export const dayLabel = (date: string) =>
  format(date, { weekday: 'short', month: 'short', day: 'numeric' });

/** "Sun" */
export const weekdayShort = (date: string) => format(date, { weekday: 'short' });

/** "Sunday" */
export const weekdayName = (date: string) => format(date, { weekday: 'long' });

/** "Nov 1 – 7", or "Oct 29 – Nov 4" across months. */
export function rangeLabel(first: string, last: string): string {
  const sameMonth = first.slice(0, 7) === last.slice(0, 7);
  const end = sameMonth
    ? format(last, { day: 'numeric' })
    : format(last, { month: 'short', day: 'numeric' });
  return `${format(first, { month: 'short', day: 'numeric' })} – ${end}`;
}

/**
 * Which week a page shows, from its `?week=` search param (any date in the
 * week; absent means this week). Normalised to the week's first day, so a
 * saved link still works after the "week starts on" setting changes.
 */
export function resolveWeek(searchWeek: string | undefined, today: string, weekStartsOn: number) {
  const thisWeek = startOfWeek(today, weekStartsOn);
  const weekStart = startOfWeek(searchWeek ?? today, weekStartsOn);
  const offset = Math.round((Date.parse(weekStart) - Date.parse(thisWeek)) / WEEK_MS);
  const title =
    offset === 0 ? 'This week' : offset === 1 ? 'Next week' : offset === -1 ? 'Last week' : null;
  return { thisWeek, weekStart, dates: weekDates(weekStart), offset, title };
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
