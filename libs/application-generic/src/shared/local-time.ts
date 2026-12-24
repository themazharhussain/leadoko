// Local calendar time in a workspace's timezone, for planning send days and send times. An unknown timezone falls back
// to UTC rather than failing.

// The timezone of a workspace that has none stored.
export const DEFAULT_TIMEZONE = 'Europe/London';

const MINUTE_MS = 60_000;

export type LocalDay = { key: string; weekday: number };

const formatters = new Map<string, Intl.DateTimeFormat>();

/** The local date ("2026-11-02") and weekday (0 Sunday … 6 Saturday) of a moment in this timezone. */
export function localDay(moment: Date, timeZone: string): LocalDay {
  const parts = partsOf(moment, timeZone);
  const key = `${parts.year}-${parts.month}-${parts.day}`;
  return { key, weekday: new Date(`${key}T12:00:00Z`).getUTCDay() };
}

/** The moment it is `minuteOfDay` minutes after local midnight on this local date, in this timezone. */
export function atLocal(dayKey: string, minuteOfDay: number, timeZone: string): Date {
  const [year = 1970, month = 1, day = 1] = dayKey.split('-').map(Number);
  const wanted = Date.UTC(year, month - 1, day) + minuteOfDay * MINUTE_MS;
  // The offset is read at a first guess, then once more, which settles every case but the clock-change hour itself.
  let guess = wanted - offsetMs(new Date(wanted), timeZone);
  guess = wanted - offsetMs(new Date(guess), timeZone);
  return new Date(guess);
}

/** The local date a whole number of days after this one ("2026-11-02" + 1 → "2026-11-03"). */
export function addDays(dayKey: string, days: number): string {
  const date = new Date(`${dayKey}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** How far ahead of UTC this timezone is at this moment, in milliseconds. */
function offsetMs(moment: Date, timeZone: string): number {
  const p = partsOf(moment, timeZone);
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second);
  return asUtc - Math.floor(moment.getTime() / 1000) * 1000;
}

function partsOf(moment: Date, timeZone: string) {
  const parts = Object.fromEntries(
    formatter(timeZone)
      .formatToParts(moment)
      .map((part) => [part.type, part.value])
  );
  return parts as Record<'year' | 'month' | 'day' | 'hour' | 'minute' | 'second', string>;
}

function formatter(timeZone: string): Intl.DateTimeFormat {
  const known = formatters.get(timeZone);
  if (known) return known;
  const options: Intl.DateTimeFormatOptions = {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  };
  let made: Intl.DateTimeFormat;
  try {
    made = new Intl.DateTimeFormat('en-CA', { ...options, timeZone });
  } catch {
    made = new Intl.DateTimeFormat('en-CA', { ...options, timeZone: 'UTC' });
  }
  formatters.set(timeZone, made);
  return made;
}
