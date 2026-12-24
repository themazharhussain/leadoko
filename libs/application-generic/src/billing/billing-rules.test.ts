import { describe, expect, it } from 'vitest';
import { emailsToAddNow, isUpgrade, periodKeyOf, planState, sendingAllowed } from './billing-rules.js';

const now = new Date('2026-11-10T12:00:00Z');
const trial = { status: 'trial' as const, trialEndsAt: new Date('2026-11-19T00:00:00Z') };

describe('sendingAllowed', () => {
  it('sends during the trial and stops when it ends', () => {
    expect(sendingAllowed(trial, now)).toBe(true);
    expect(sendingAllowed(trial, new Date('2026-11-19T00:00:00Z'))).toBe(false);
  });

  it('sends while paid or being retried, never once unpaid, cancelled or not yet paid', () => {
    for (const status of ['active', 'past_due'] as const) expect(sendingAllowed({ ...trial, status }, now)).toBe(true);
    for (const status of ['unpaid', 'canceled', 'incomplete', 'incomplete_expired', 'paused'] as const) {
      expect(sendingAllowed({ ...trial, status }, now)).toBe(false);
    }
  });
});

describe('periodKeyOf', () => {
  it('counts the trial on its own row and each paid month from its start day', () => {
    expect(periodKeyOf(trial)).toBe('trial');
    expect(periodKeyOf({ ...trial, status: 'active', periodStart: new Date('2026-11-19T10:30:00Z') })).toBe(
      '2026-11-19'
    );
  });
});

describe('planState', () => {
  it('names what the customer sees', () => {
    expect(planState(trial, now)).toBe('trial');
    expect(planState(trial, new Date('2026-12-01T00:00:00Z'))).toBe('trial_ended');
    expect(planState({ ...trial, status: 'active' }, now)).toBe('active');
    expect(planState({ ...trial, status: 'past_due' }, now)).toBe('payment_due');
    expect(planState({ ...trial, status: 'unpaid' }, now)).toBe('stopped');
  });
});

describe('plan changes', () => {
  it('adds the difference at once for a bigger plan, and nothing for a smaller one', () => {
    expect(emailsToAddNow(1000, 2500)).toBe(1500);
    expect(emailsToAddNow(2500, 1000)).toBe(0);
    expect(emailsToAddNow(undefined, 1000)).toBe(0);
    expect(isUpgrade(1000, 2500)).toBe(true);
    expect(isUpgrade(2500, 1000)).toBe(false);
  });
});
