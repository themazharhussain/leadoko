import { describe, expect, it } from 'vitest';
import { expiryCutoffs } from './expiry.js';

describe('expiryCutoffs', () => {
  it('keeps warm-up messages and mailbox errors 90 days, support sessions 30 days past their end', () => {
    const now = new Date('2026-12-24T12:00:00.000Z');
    const cutoffs = expiryCutoffs(now);
    expect(cutoffs.invitesExpiredBefore).toEqual(now);
    expect(cutoffs.contactLocksEndedBefore).toEqual(now);
    expect(cutoffs.warmupMessagesSentBefore.toISOString()).toBe('2026-09-25T12:00:00.000Z');
    expect(cutoffs.mailboxErrorsBefore.toISOString()).toBe('2026-09-25T12:00:00.000Z');
    expect(cutoffs.supportSessionsExpiredBefore.toISOString()).toBe('2026-11-24T12:00:00.000Z');
  });
});
