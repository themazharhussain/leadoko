import type { Periods } from './periods.js';

// Campaign emails sent today, this week and this month (docs/sending.md, Overview). Counted from the mailbox day
// rows, which every confirmed send increments once, so the portal and the admin inbox page show the same number.
// Pure: the service fetches the rows per day, this adds them up.

export type DaySentRow = { day: string; campaignSent?: number };

export type OverviewStats = {
  today: number;
  thisWeek: number;
  thisMonth: number;
  periods: Periods;
};

export function buildOverview(rows: DaySentRow[], periods: Periods): OverviewStats {
  let today = 0;
  let thisWeek = 0;
  let thisMonth = 0;
  for (const row of rows) {
    const sent = row.campaignSent ?? 0;
    if (row.day === periods.today) today += sent;
    if (row.day >= periods.weekStart && row.day <= periods.today) thisWeek += sent;
    if (row.day >= periods.monthStart && row.day <= periods.today) thisMonth += sent;
  }
  return { today, thisWeek, thisMonth, periods };
}
