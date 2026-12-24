import { addDays } from '../warmup/shared/local-time.js';
import type { PlacementsByProvider } from './inbox-rate.js';

// A mailbox's last 30 days as the admin chart shows them (docs/admin.md, Inboxes): one point per calendar day, with
// a day that has no row shown as zero sends and no rate. Pure, so the shape of the chart is tested without a database.

export const SERIES_DAYS = 30;

export type DayRow = {
  day: string;
  warmupSent?: number;
  campaignSent?: number;
  byProvider?: PlacementsByProvider;
};

export type MailboxSeriesPoint = {
  day: string;
  warmupSent: number;
  campaignSent: number;
  // (inbox + tab) of everything sent that day, every provider added up, out of 1. Null with nothing placed yet.
  inboxRate: number | null;
};

/** The `days` calendar days ending on `endDay`, oldest first. */
export function dayKeys(endDay: string, days = SERIES_DAYS): string[] {
  return Array.from({ length: days }, (_, index) => addDays(endDay, index - (days - 1)));
}

/** One point per day ending on `endDay`, from whichever day rows exist. Rows outside the window are ignored. */
export function buildMailboxSeries(rows: DayRow[], endDay: string, days = SERIES_DAYS): MailboxSeriesPoint[] {
  const byDay = new Map(rows.map((row) => [row.day, row]));
  return dayKeys(endDay, days).map((day) => {
    const row = byDay.get(day);
    return {
      day,
      warmupSent: row?.warmupSent ?? 0,
      campaignSent: row?.campaignSent ?? 0,
      inboxRate: row ? inboxRateOfDay(row.byProvider ?? {}) : null,
    };
  });
}

/** The day's inbox rate across every receiving provider, or null when nothing was placed that day. */
export function inboxRateOfDay(byProvider: PlacementsByProvider): number | null {
  let landed = 0;
  let sent = 0;
  for (const counts of Object.values(byProvider)) {
    if (!counts) continue;
    const inbox = (counts.inbox ?? 0) + (counts.tab ?? 0);
    landed += inbox;
    sent += inbox + (counts.spam ?? 0) + (counts.missing ?? 0);
  }
  return sent > 0 ? landed / sent : null;
}
