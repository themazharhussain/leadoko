import { describe, expect, it } from 'vitest';
import { PLACEMENT_RECOVERY_DAYS, PLACEMENT_TEST_DAILY_SENDS, PLACEMENT_TEST_DAYS } from '../shared/pattern-limits.js';
import { placementTestComplete, placementTestTarget, placementVerdict } from './placement-test.js';

const judgedAt = new Date('2026-11-06T05:30:00Z');

describe('placementTestTarget', () => {
  it('sends the daily burst, or every free seed when there are fewer', () => {
    expect(placementTestTarget(40)).toBe(PLACEMENT_TEST_DAILY_SENDS);
    expect(placementTestTarget(4)).toBe(4);
    expect(placementTestTarget(0)).toBe(0);
  });
});

describe('placementTestComplete', () => {
  it('is complete once every day of the test has been sent', () => {
    expect(placementTestComplete(PLACEMENT_TEST_DAYS - 1)).toBe(false);
    expect(placementTestComplete(PLACEMENT_TEST_DAYS)).toBe(true);
  });
});

describe('placementVerdict', () => {
  it('skips to day 14 at 85%+ in the inbox (tabs count as inbox)', () => {
    const result = placementVerdict({ inbox: 20, tab: 6, spam: 4 }, judgedAt);
    expect(result).toEqual({ verdict: 'healthy', inboxRate: 26 / 30, startDay: 14 });
  });

  it('skips to day 7 between 70% and 85%', () => {
    expect(placementVerdict({ inbox: 21, tab: 0, spam: 9 }, judgedAt)).toMatchObject({ verdict: 'fair', startDay: 7 });
    expect(placementVerdict({ inbox: 25, tab: 0, spam: 5 }, judgedAt).verdict).toBe('fair');
  });

  it('starts at day 0 in recovery mode under 70%, mail that never arrived counting against', () => {
    const result = placementVerdict({ inbox: 15, tab: 0, spam: 5, missing: 10 }, judgedAt);
    expect(result).toMatchObject({ verdict: 'damaged', inboxRate: 0.5, startDay: 0 });
    expect(result.recoveryUntil?.getTime()).toBe(judgedAt.getTime() + PLACEMENT_RECOVERY_DAYS * 86_400_000);
  });

  it('starts at day 0 in normal mode with too little mail to judge', () => {
    expect(placementVerdict({ inbox: 10, tab: 0, spam: 9 }, judgedAt)).toEqual({
      verdict: 'unknown',
      inboxRate: null,
      startDay: 0,
    });
  });
});
