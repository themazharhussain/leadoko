import { describe, expect, it } from 'vitest';
import { monthOf } from '../allowance/plans.js';
import { needToday } from './need-today.js';
import { verifyOutcome } from './verification-rules.js';

describe('needToday', () => {
  it('is the ready slots, capped by the emails left this month and the daily search cap', () => {
    expect(needToday({ readySlots: 15, emailsLeft: 300, searchesToday: 0 })).toBe(15);
    expect(needToday({ readySlots: 15, emailsLeft: 4, searchesToday: 0 })).toBe(4);
    expect(needToday({ readySlots: 15, emailsLeft: 300, searchesToday: 0, dailyCap: 10 })).toBe(10);
    expect(needToday({ readySlots: 15, emailsLeft: 300, searchesToday: 148 })).toBe(2);
  });

  it('never goes below zero: no ready inboxes or no emails left means nobody is searched for', () => {
    expect(needToday({ readySlots: 0, emailsLeft: 300, searchesToday: 0 })).toBe(0);
    expect(needToday({ readySlots: 10, emailsLeft: 0, searchesToday: 0 })).toBe(0);
    expect(needToday({ readySlots: 10, emailsLeft: 10, searchesToday: 200 })).toBe(0);
  });

  it('names the billing month of a local day', () => {
    expect(monthOf('2026-11-03')).toBe('2026-11');
  });
});

describe('verifyOutcome', () => {
  it('uses valid, uses risky only when allowed, tries the next person on invalid, holds on unknown', () => {
    expect(verifyOutcome('valid', false)).toBe('use');
    expect(verifyOutcome('risky', false)).toBe('next_person');
    expect(verifyOutcome('risky', true)).toBe('use');
    expect(verifyOutcome('invalid', true)).toBe('next_person');
    expect(verifyOutcome('unknown', true)).toBe('hold');
  });
});
