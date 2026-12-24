import { describe, expect, it } from 'vitest';
import { buildOverview } from './overview.js';
import { periodStarts } from './periods.js';

const periods = periodStarts('2026-11-05');

describe('buildOverview', () => {
  it('adds campaign sends into today, this week and this month', () => {
    const overview = buildOverview(
      [
        { day: '2026-11-05', campaignSent: 2 },
        { day: '2026-11-03', campaignSent: 10 },
        { day: '2026-11-01', campaignSent: 7 },
      ],
      periods
    );

    expect(overview.today).toBe(2);
    expect(overview.thisWeek).toBe(12);
    expect(overview.thisMonth).toBe(19);
    expect(overview.periods).toBe(periods);
  });

  it('ignores days outside the periods and rows with no counts', () => {
    const overview = buildOverview(
      [{ day: '2026-10-31', campaignSent: 9 }, { day: '2026-11-06', campaignSent: 1 }, { day: '2026-11-05' }],
      periods
    );

    expect(overview).toMatchObject({ today: 0, thisWeek: 0, thisMonth: 0 });
  });
});
