import { describe, expect, it } from 'vitest';
import { billingAuthor, billingChanges } from './billing-audit.js';

const card = { brand: 'Visa', last4: '4242', expMonth: 4, expYear: 2029 };
const paying = {
  status: 'active' as const,
  emailsPerMonth: 1000,
  amountMinor: 7900,
  currency: 'gbp',
  cancelAtPeriodEnd: false,
  periodEnd: new Date('2026-12-04T00:00:00Z'),
  card,
};
const nextPlan = {
  priceId: 'price_small',
  lookupKey: 'lo_emails_1000',
  emailsPerMonth: 1000,
  amountMinor: 7900,
  startsAt: new Date('2026-12-04T00:00:00Z'),
};
const actions = (before: object, after: object) =>
  billingChanges(before as never, after as never).map((change) => change.action);

describe('billingChanges', () => {
  it('logs a first plan once, without its first card', () => {
    expect(actions({ status: 'trial', cancelAtPeriodEnd: false }, paying)).toEqual(['plan.started']);
  });

  it('logs a bigger plan, a smaller one waiting, and dropping it', () => {
    const bigger = { ...paying, emailsPerMonth: 2500, amountMinor: 17900 };
    expect(billingChanges(paying, bigger)).toEqual([
      {
        action: 'plan.changed',
        details: {
          from: { emails: 1000, amountMinor: 7900 },
          to: { emails: 2500, amountMinor: 17900 },
          currency: 'gbp',
        },
      },
    ]);
    const waiting = { ...bigger, nextPlan };
    expect(actions(bigger, waiting)).toEqual(['plan.downgrade_scheduled']);
    expect(actions(waiting, bigger)).toEqual(['plan.downgrade_cancelled']);
    // The smaller plan starting is a change of plan, not a dropped one.
    expect(actions(waiting, paying)).toEqual(['plan.changed']);
  });

  it('logs cancelling, keeping the plan, the plan ending and a new card', () => {
    const cancelling = { ...paying, cancelAtPeriodEnd: true };
    expect(actions(paying, cancelling)).toEqual(['plan.cancelled']);
    expect(actions(cancelling, paying)).toEqual(['plan.resumed']);
    expect(actions(cancelling, { ...cancelling, status: 'canceled' })).toEqual(['plan.ended']);
    expect(actions(paying, { ...paying, card: { ...card, last4: '1881' } })).toEqual(['card.changed']);
  });

  it('logs nothing when a webhook brings no change', () => {
    expect(actions(paying, { ...paying })).toEqual([]);
  });
});

describe('billingAuthor', () => {
  it('names the person who asked just before, and Stripe for what it does on its own', () => {
    const now = new Date('2026-11-05T12:00:00Z');
    const asked = (minutesAgo: number) => ({
      requestedBy: { userId: 'u1', at: new Date(now.getTime() - minutesAgo * 60_000) },
    });
    expect(billingAuthor(asked(2), now)).toBe('u1');
    expect(billingAuthor(asked(45), now)).toBe('stripe');
    expect(billingAuthor({}, now)).toBe('stripe');
  });
});
