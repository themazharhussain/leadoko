import { addDays } from '../shared/local-time.js';

// A mailbox's last 30 days as the admin chart shows them (docs/security.md, Inboxes): one point per calendar day, with
// a day that has no row shown as zero. Pure, so the shape of the chart is tested without a database.

export const SERIES_DAYS = 30;

export type DayRow = { day: string; campaignSent?: number; bounces?: number };

export type MailboxSeriesPoint = { day: string; campaignSent: number; bounces: number };

/** The `days` calendar days ending on `endDay`, oldest first. */
export function dayKeys(endDay: string, days = SERIES_DAYS): string[] {
  return Array.from({ length: days }, (_, index) => addDays(endDay, index - (days - 1)));
}

/** One point per day ending on `endDay`, from whichever day rows exist. Rows outside the window are ignored. */
export function buildMailboxSeries(rows: DayRow[], endDay: string, days = SERIES_DAYS): MailboxSeriesPoint[] {
  const byDay = new Map(rows.map((row) => [row.day, row]));
  return dayKeys(endDay, days).map((day) => {
    const row = byDay.get(day);
    return { day, campaignSent: row?.campaignSent ?? 0, bounces: row?.bounces ?? 0 };
  });
}
