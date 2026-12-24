import { describe, expect, it } from 'vitest';
import { buildOverview } from './overview.js';
import { periodStarts } from './periods.js';

const periods = periodStarts('2026-11-05');

describe('buildOverview', () => {
  it('adds warm-up and cold sends into today, this week and this month', () => {
    const overview = buildOverview(
      [
        { day: '2026-11-05', warmupSent: 4, campaignSent: 2 },
        { day: '2026-11-03', warmupSent: 10 },
        { day: '2026-11-01', campaignSent: 7 },
      ],
      periods
    );

    expect(overview.today).toEqual({ warmup: 4, cold: 2 });
    expect(overview.thisWeek).toEqual({ warmup: 14, cold: 2 });
    expect(overview.thisMonth).toEqual({ warmup: 14, cold: 9 });
    expect(overview.periods).toBe(periods);
  });

  it('ignores days outside the periods and rows with no counts', () => {
    const overview = buildOverview(
      [{ day: '2026-10-31', warmupSent: 9 }, { day: '2026-11-06', campaignSent: 1 }, { day: '2026-11-05' }],
      periods
    );

    expect(overview).toMatchObject({
      today: { warmup: 0, cold: 0 },
      thisWeek: { warmup: 0, cold: 0 },
      thisMonth: { warmup: 0, cold: 0 },
    });
  });
});
