import { describe, expect, it } from 'vitest';
import { buildMailboxSeries, dayKeys, inboxRateOfDay } from './mailbox-series.js';

describe('dayKeys', () => {
  it('gives the window ending on the day, oldest first, across a month end', () => {
    expect(dayKeys('2026-11-02', 3)).toEqual(['2026-10-31', '2026-11-01', '2026-11-02']);
    expect(dayKeys('2026-11-30')).toHaveLength(30);
  });
});

describe('inboxRateOfDay', () => {
  it('counts tabs as inbox and missing as sent, across every provider', () => {
    const rate = inboxRateOfDay({
      google: { inbox: 6, tab: 2, spam: 1, missing: 1 },
      microsoft: { inbox: 5, tab: 0, spam: 5 },
    });
    expect(rate).toBeCloseTo(13 / 20);
  });

  it('is null with nothing placed', () => {
    expect(inboxRateOfDay({})).toBeNull();
    expect(inboxRateOfDay({ google: { inbox: 0, tab: 0, spam: 0, missing: 0 } })).toBeNull();
  });
});

describe('buildMailboxSeries', () => {
  it('fills every day of the window, zero sends and no rate where there is no row', () => {
    const series = buildMailboxSeries(
      [
        { day: '2026-11-01', warmupSent: 12, campaignSent: 3, byProvider: { google: { inbox: 9, tab: 1, spam: 2 } } },
        { day: '2026-11-03', warmupSent: 14 },
        // Outside the window, so it is left out.
        { day: '2026-10-01', warmupSent: 99 },
      ],
      '2026-11-03',
      3
    );
    expect(series).toEqual([
      { day: '2026-11-01', warmupSent: 12, campaignSent: 3, inboxRate: 10 / 12 },
      { day: '2026-11-02', warmupSent: 0, campaignSent: 0, inboxRate: null },
      { day: '2026-11-03', warmupSent: 14, campaignSent: 0, inboxRate: null },
    ]);
  });

  it('is 30 days by default', () => {
    expect(buildMailboxSeries([], '2026-11-03')).toHaveLength(30);
  });
});
