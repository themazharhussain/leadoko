import { describe, expect, it } from 'vitest';
import {
  type ColdSender,
  canSendCold,
  coldDailyLimit,
  dailySendLimit,
  isMature,
  newContactsPerDay,
} from './cold-limits.js';
import { COLD_DAILY_LIMIT, COLD_DAILY_LIMIT_MATURE, COLD_MATURE_DAYS, FOLLOW_UPS_PER_LEAD } from './limits.js';

const now = new Date('2026-11-03T09:00:00Z');
const DAY = 86_400_000;
const sender = (over: Partial<ColdSender> = {}): ColdSender => ({ status: 'ready', band: 'healthy', ...over });

describe('canSendCold', () => {
  it('lets a ready, healthy mailbox on a passing domain send', () => {
    expect(canSendCold(sender(), now)).toEqual({ ok: true });
    expect(canSendCold(sender({ band: 'watch' }), now)).toEqual({ ok: true });
  });

  it('refuses every status but ready', () => {
    for (const status of ['connected', 'ageing', 'testing', 'warming', 'paused', 'reconnect'] as const) {
      expect(canSendCold(sender({ status }), now)).toEqual({ ok: false, reason: 'not_ready' });
    }
  });

  it('refuses a quarantined or blocked band, and a domain whose records have failed for 72 hours', () => {
    expect(canSendCold(sender({ band: 'quarantined' }), now)).toEqual({ ok: false, reason: 'health_band' });
    expect(canSendCold(sender({ band: 'blocked' }), now)).toEqual({ ok: false, reason: 'health_band' });
    const broken = sender({ dnsFailingSince: new Date(now.getTime() - 3 * DAY) });
    expect(canSendCold(broken, now)).toEqual({ ok: false, reason: 'dns_broken' });
    expect(canSendCold(sender({ dnsFailingSince: new Date(now.getTime() - DAY) }), now)).toEqual({ ok: true });
  });
});

describe('coldDailyLimit', () => {
  it('starts at 5 on the first ready day and climbs 5 a day, up to 30', () => {
    const readyDaysAgo = (days: number) => new Date(now.getTime() - days * DAY);
    expect(coldDailyLimit({ readyAt: readyDaysAgo(0), badBandEvents: 0, now })).toBe(5);
    expect(coldDailyLimit({ readyAt: readyDaysAgo(1), badBandEvents: 0, now })).toBe(10);
    expect(coldDailyLimit({ readyAt: readyDaysAgo(3), badBandEvents: 0, now })).toBe(20);
    expect(coldDailyLimit({ readyAt: readyDaysAgo(20), badBandEvents: 0, now })).toBe(COLD_DAILY_LIMIT);
    expect(coldDailyLimit({ badBandEvents: 0, now })).toBe(5);
  });

  it('is 40 once ready and healthy for 3 months', () => {
    const matureSince = new Date(now.getTime() - COLD_MATURE_DAYS * DAY);
    expect(coldDailyLimit({ readyAt: matureSince, badBandEvents: 0, now })).toBe(COLD_DAILY_LIMIT_MATURE);
    expect(coldDailyLimit({ readyAt: matureSince, badBandEvents: 1, now })).toBe(COLD_DAILY_LIMIT);
    expect(isMature({ readyAt: matureSince, badBandEvents: 0, now })).toBe(true);
  });
});

describe('dailySendLimit', () => {
  it('is the lower of the cold ramp after the brakes and the mailbox’s own limit', () => {
    expect(dailySendLimit({ coldLimit: 30, coldFactor: 1, mailboxDailyLimit: 0 })).toBe(30);
    expect(dailySendLimit({ coldLimit: 30, coldFactor: 0.7, mailboxDailyLimit: 0 })).toBe(21);
    expect(dailySendLimit({ coldLimit: 30, coldFactor: 0.5, mailboxDailyLimit: 0 })).toBe(15);
    expect(dailySendLimit({ coldLimit: 40, coldFactor: 1, mailboxDailyLimit: 25 })).toBe(25);
    expect(dailySendLimit({ coldLimit: 30, coldFactor: 0, mailboxDailyLimit: 25 })).toBe(0);
  });
});

describe('newContactsPerDay', () => {
  it('shares the limit between the intro and its follow-ups, rounding down', () => {
    expect(newContactsPerDay(30, FOLLOW_UPS_PER_LEAD)).toBe(7);
    expect(newContactsPerDay(40, 3)).toBe(10);
    expect(newContactsPerDay(21, 3)).toBe(5);
    expect(newContactsPerDay(30, 0)).toBe(30);
  });

  it('starts nobody new when the limit cannot carry one whole sequence a day', () => {
    expect(newContactsPerDay(4, 3)).toBe(1);
    expect(newContactsPerDay(3, 3)).toBe(0);
    expect(newContactsPerDay(0, 3)).toBe(0);
  });
});
