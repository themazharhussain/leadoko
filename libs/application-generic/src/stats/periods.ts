import { addDays, localDay } from '../warmup/shared/local-time.js';

// The periods the portal counts emails over (docs/portal.md, Overview): the workspace's own today, the week it is
// in (Monday to today) and the month it is in. Pure, from a day key, so every edge (a Monday, the 1st) is tested.

export type Periods = { today: string; weekStart: string; monthStart: string };

/** Today in the workspace's timezone, as a day key ("2026-11-03"). */
export function todayIn(timeZone: string, now = new Date()): string {
  return localDay(now, timeZone).key;
}

export function periodStarts(today: string): Periods {
  const { weekday } = localDay(new Date(`${today}T12:00:00Z`), 'UTC');
  // Weeks start on Monday; Sunday (0) is six days into its week.
  const daysIntoWeek = (weekday + 6) % 7;
  return { today, weekStart: addDays(today, -daysIntoWeek), monthStart: `${today.slice(0, 8)}01` };
}

/** The day key `days` days before `today`, inclusive window start for "the last N days". */
export function daysBefore(today: string, days: number): string {
  return addDays(today, -(days - 1));
}
