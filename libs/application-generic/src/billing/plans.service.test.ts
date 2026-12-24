import { describe, expect, it } from 'vitest';
import { toPlan } from './plans.service.js';

const price = {
  id: 'price_1',
  lookup_key: 'lo_emails_1000_monthly',
  unit_amount: 7900,
  currency: 'usd',
  recurring: { interval: 'month' },
  metadata: { emails_per_month: '1000' },
};

describe('toPlan', () => {
  it('reads a Leadoko monthly price with its email count', () => {
    expect(toPlan(price)).toEqual({
      lookupKey: 'lo_emails_1000_monthly',
      priceId: 'price_1',
      emailsPerMonth: 1000,
      amountMinor: 7900,
      currency: 'usd',
    });
  });

  it('ignores prices that are not ours or have no email count', () => {
    expect(toPlan({ ...price, lookup_key: 'something_else' })).toBeNull();
    expect(toPlan({ ...price, lookup_key: null })).toBeNull();
    expect(toPlan({ ...price, recurring: { interval: 'year' } })).toBeNull();
    expect(toPlan({ ...price, metadata: {} })).toBeNull();
    expect(toPlan({ ...price, metadata: { emails_per_month: 'lots' } })).toBeNull();
  });
});
