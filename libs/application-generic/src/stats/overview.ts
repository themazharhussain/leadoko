import type { Periods } from './periods.js';

// Emails sent today, this week and this month, warm-up and cold apart (docs/portal.md, Overview). Counted from the
// mailbox day rows, which every confirmed send increments once, so the portal and the admin inbox page show the same
// number. Pure: the service fetches the rows per day, this adds them up.

export type DaySentRow = { day: string; warmupSent?: number; campaignSent?: number };

export type SentSplit = { warmup: number; cold: number };

export type OverviewStats = {
  today: SentSplit;
  thisWeek: SentSplit;
  thisMonth: SentSplit;
  periods: Periods;
};

const NONE: SentSplit = { warmup: 0, cold: 0 };

export function buildOverview(rows: DaySentRow[], periods: Periods): OverviewStats {
  const today = { ...NONE };
  const thisWeek = { ...NONE };
  const thisMonth = { ...NONE };
  for (const row of rows) {
    const warmup = row.warmupSent ?? 0;
    const cold = row.campaignSent ?? 0;
    if (row.day === periods.today) add(today, warmup, cold);
    if (row.day >= periods.weekStart && row.day <= periods.today) add(thisWeek, warmup, cold);
    if (row.day >= periods.monthStart && row.day <= periods.today) add(thisMonth, warmup, cold);
  }
  return { today, thisWeek, thisMonth, periods };
}

function add(split: SentSplit, warmup: number, cold: number): void {
  split.warmup += warmup;
  split.cold += cold;
}
