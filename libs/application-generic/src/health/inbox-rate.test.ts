import { describe, expect, it } from 'vitest';
import { inboxRateByProvider } from './inbox-rate.js';

describe('inboxRateByProvider', () => {
  it('adds the days up per provider, counts tabs as inbox and shows nothing under 20 deliveries', () => {
    const rates = inboxRateByProvider([
      { google: { inbox: 8, tab: 2, spam: 0, missing: 5 }, microsoft: { inbox: 9, tab: 0, spam: 1 } },
      { google: { inbox: 6, tab: 0, spam: 4 }, microsoft: { inbox: 5, tab: 0, spam: 0 }, yahoo: { inbox: 30 } },
    ]);
    expect(rates.google).toBeCloseTo(0.8);
    expect(rates.microsoft).toBeUndefined();
    expect(rates.yahoo).toBe(1);
    expect(rates.other).toBeUndefined();
  });

  it('is empty with no days', () => {
    expect(inboxRateByProvider([])).toEqual({});
  });
});
