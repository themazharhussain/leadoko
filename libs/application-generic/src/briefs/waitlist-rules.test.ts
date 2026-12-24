import { describe, expect, it } from 'vitest';
import { needsFilling, nextOffset, shouldSendWidenNotice, skipReason, waitlistTarget } from './waitlist-rules.js';

const DAY_MS = 86_400_000;

const context = () => ({
  listedDomains: new Set(['listed.co.uk']),
  contactedDomains: new Set(['contacted.co.uk']),
  blockedDomains: new Set(['blocked.co.uk']),
  emptyDomains: new Set(['empty.co.uk']),
});
const company = (domain: string, personalEmails = 3) => ({ domain, personalEmails, totalEmails: personalEmails + 1 });

describe('waitlist target', () => {
  it('keeps 3 days of need, with a floor so a brief with no ready inbox still gets a few', () => {
    expect(waitlistTarget(10)).toBe(30);
    expect(waitlistTarget(0)).toBe(10);
    expect(needsFilling(29, 10)).toBe(true);
    expect(needsFilling(30, 10)).toBe(false);
  });
});

describe('skipReason', () => {
  it('skips in the doc order: do-not-email, contacted, listed, known empty, no personal emails', () => {
    expect(skipReason(company('blocked.co.uk'), context())).toBe('do_not_email');
    expect(skipReason(company('contacted.co.uk'), context())).toBe('already_contacted');
    expect(skipReason(company('listed.co.uk'), context())).toBe('already_listed');
    expect(skipReason(company('empty.co.uk'), context())).toBe('no_emails_known');
    expect(skipReason(company('new.co.uk', 0), context())).toBe('no_personal_emails');
    expect(skipReason(company('new.co.uk'), context())).toBeNull();
  });
});

describe('nextOffset', () => {
  it('moves by a full page, and ends the slice on a short page or at the offset ceiling', () => {
    expect(nextOffset(0, 100)).toBe(100);
    expect(nextOffset(100, 40)).toBeNull();
    expect(nextOffset(9900, 100)).toBeNull();
  });
});

describe('shouldSendWidenNotice', () => {
  const now = new Date('2026-11-10T09:00:00Z');

  it('waits 3 days of nothing new, then tells the customer once', () => {
    const createdAt = new Date(now.getTime() - 10 * DAY_MS);
    const recent = new Date(now.getTime() - 2 * DAY_MS);
    const old = new Date(now.getTime() - 4 * DAY_MS);
    expect(shouldSendWidenNotice({ lastNewCompanyAt: recent, createdAt, now })).toBe(false);
    expect(shouldSendWidenNotice({ lastNewCompanyAt: old, createdAt, now })).toBe(true);
    expect(
      shouldSendWidenNotice({
        lastNewCompanyAt: old,
        createdAt,
        widenNoticeSentAt: new Date(now.getTime() - DAY_MS),
        now,
      })
    ).toBe(false);
  });

  it('counts from creation when nothing was ever found, and again after a later find', () => {
    expect(shouldSendWidenNotice({ createdAt: new Date(now.getTime() - 4 * DAY_MS), now })).toBe(true);
    const found = new Date(now.getTime() - 3.5 * DAY_MS);
    const sentBefore = new Date(now.getTime() - 6 * DAY_MS);
    expect(
      shouldSendWidenNotice({ lastNewCompanyAt: found, createdAt: sentBefore, widenNoticeSentAt: sentBefore, now })
    ).toBe(true);
  });
});
