import { describe, expect, it } from 'vitest';
import { SEND_MAX_ATTEMPTS } from './limits.js';
import { isClaimable, missedItsWindow, outcomeAfterFailure } from './reservation-state.js';

describe('outcomeAfterFailure', () => {
  it('never retries an ambiguous failure', () => {
    expect(outcomeAfterFailure('ambiguous', 1)).toEqual({ state: 'ambiguous', canRetry: false });
  });

  it('retries a safe failure while attempts remain', () => {
    expect(outcomeAfterFailure('not_sent', SEND_MAX_ATTEMPTS - 1)).toEqual({ state: 'failed_safe', canRetry: true });
  });

  it('gives up after the last attempt', () => {
    expect(outcomeAfterFailure('not_sent', SEND_MAX_ATTEMPTS)).toEqual({ state: 'failed_safe', canRetry: false });
  });

  it.each(['rejected', 'auth_failed'] as const)('does not retry %s', (kind) => {
    expect(outcomeAfterFailure(kind, 1)).toEqual({ state: 'failed_safe', canRetry: false });
  });
});

describe('isClaimable', () => {
  it.each([
    [{ state: 'reserved', canRetry: true, attempts: 0 }, true],
    [{ state: 'failed_safe', canRetry: true, attempts: 2 }, true],
    [{ state: 'failed_safe', canRetry: false, attempts: 2 }, false],
    [{ state: 'failed_safe', canRetry: true, attempts: SEND_MAX_ATTEMPTS }, false],
    [{ state: 'sending', canRetry: true, attempts: 1 }, false],
    [{ state: 'sent', canRetry: true, attempts: 1 }, false],
    [{ state: 'ambiguous', canRetry: false, attempts: 1 }, false],
    [{ state: 'skipped', canRetry: false, attempts: 0 }, false],
  ] as const)('%o → %s', (record, expected) => {
    expect(isClaimable(record)).toBe(expected);
  });
});

describe('missedItsWindow', () => {
  const now = new Date('2026-11-03T12:00:00Z');
  it('drops an email whose deadline has passed, and only that', () => {
    expect(missedItsWindow({ sendBy: new Date('2026-11-03T11:59:00Z') }, now)).toBe(true);
    expect(missedItsWindow({ sendBy: new Date('2026-11-03T12:01:00Z') }, now)).toBe(false);
    expect(missedItsWindow({}, now)).toBe(false);
  });
});
