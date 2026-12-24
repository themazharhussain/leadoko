import { describe, expect, it } from 'vitest';
import { buildMailboxSeries, dayKeys } from './mailbox-series.js';

describe('dayKeys', () => {
  it('gives the window ending on the day, oldest first, across a month end', () => {
    expect(dayKeys('2026-11-02', 3)).toEqual(['2026-10-31', '2026-11-01', '2026-11-02']);
    expect(dayKeys('2026-11-30')).toHaveLength(30);
  });
});

describe('buildMailboxSeries', () => {
  it('fills every day of the window, zero where there is no row', () => {
    const series = buildMailboxSeries(
      [
        { day: '2026-11-01', campaignSent: 3, bounces: 1 },
        { day: '2026-11-03', campaignSent: 5 },
        // Outside the window, so it is left out.
        { day: '2026-10-01', campaignSent: 99 },
      ],
      '2026-11-03',
      3
    );
    expect(series).toEqual([
      { day: '2026-11-01', campaignSent: 3, bounces: 1 },
      { day: '2026-11-02', campaignSent: 0, bounces: 0 },
      { day: '2026-11-03', campaignSent: 5, bounces: 0 },
    ]);
  });

  it('is 30 days by default', () => {
    expect(buildMailboxSeries([], '2026-11-03')).toHaveLength(30);
  });
});
