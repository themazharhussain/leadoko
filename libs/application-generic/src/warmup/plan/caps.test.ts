import { describe, expect, it } from 'vitest';
import {
  inboundLimitFor,
  incomingCount,
  isMissing,
  ownStartsFor,
  replyBlockedBy,
  seedDailySendCap,
  seedIsHealthy,
  seedNewDailyCap,
} from './caps.js';

describe('seedIsHealthy', () => {
  it('trusts a seed with too little mail to judge, then needs 85% in the inbox or a tab', () => {
    expect(seedIsHealthy({ inbox: 0, tab: 0, spam: 5, missing: 0 })).toBe(true);
    expect(seedIsHealthy({ inbox: 15, tab: 2, spam: 3, missing: 0 })).toBe(true);
    expect(seedIsHealthy({ inbox: 15, tab: 1, spam: 3, missing: 1 })).toBe(false);
    // Mail that never arrived counts against the seed, like spam.
    expect(seedIsHealthy({ inbox: 16, tab: 0, spam: 0, missing: 4 })).toBe(false);
  });
});

describe('seedDailySendCap', () => {
  it('gives each seed its own ceiling between 40 and 55, the same every time', () => {
    const caps = Array.from({ length: 200 }, (_, i) => seedDailySendCap(`seed-${i}`));
    expect(Math.min(...caps)).toBeGreaterThanOrEqual(40);
    expect(Math.max(...caps)).toBeLessThanOrEqual(55);
    expect(new Set(caps).size).toBeGreaterThan(8);
    expect(seedDailySendCap('seed-7')).toBe(seedDailySendCap('seed-7'));
  });
});

describe('replyBlockedBy', () => {
  const room = { replierSendsThatDay: 10, replierDailyCap: 20, recipientReceives: 5, recipientInboundLimit: 20 };

  it('allows a reply with room on both sides', () => {
    expect(replyBlockedBy(room)).toBeNull();
  });

  it('counts the reply towards the replier’s daily warm-up', () => {
    expect(replyBlockedBy({ ...room, replierSendsThatDay: 20 })).toBe('replier_daily_limit');
    // A client inbox with no target today (paused, not planned) sends no replies either.
    expect(replyBlockedBy({ ...room, replierSendsThatDay: 0, replierDailyCap: 0 })).toBe('replier_daily_limit');
  });

  it('stops at what the recipient may receive', () => {
    expect(replyBlockedBy({ ...room, recipientReceives: 20 })).toBe('recipient_inbound_limit');
    expect(replyBlockedBy({ ...room, recipientReceives: 19 })).toBeNull();
  });
});

describe('inboundLimitFor', () => {
  it('lets a client inbox receive twice what it sends (10 to 60), a seed its own 50 to 60', () => {
    expect(inboundLimitFor({ id: 'c', kind: 'client' }, 0)).toBe(10);
    expect(inboundLimitFor({ id: 'c', kind: 'client' }, 12)).toBe(24);
    expect(inboundLimitFor({ id: 'c', kind: 'client' }, 100)).toBe(60);
    const seeds = Array.from({ length: 200 }, (_, i) => inboundLimitFor({ id: `s${i}`, kind: 'seed' }, 0));
    expect(Math.min(...seeds)).toBeGreaterThanOrEqual(50);
    expect(Math.max(...seeds)).toBeLessThanOrEqual(60);
  });
});

describe('seedNewDailyCap and incomingCount', () => {
  it('lets each seed start 20 to 30 conversations a day', () => {
    const caps = Array.from({ length: 200 }, (_, i) => seedNewDailyCap(`s${i}`));
    expect(Math.min(...caps)).toBeGreaterThanOrEqual(20);
    expect(Math.max(...caps)).toBeLessThanOrEqual(30);
  });

  it('has seeds start 20% to 40% of a client inbox’s day, fixed per inbox', () => {
    for (let i = 0; i < 100; i += 1) {
      const n = incomingCount(`client-${i}`, 20);
      expect(n).toBeGreaterThanOrEqual(4);
      expect(n).toBeLessThanOrEqual(8);
    }
    expect(incomingCount('client-1', 20)).toBe(incomingCount('client-1', 20));
    expect(incomingCount('client-1', 0)).toBe(0);
  });
});

describe('ownStartsFor', () => {
  it('keeps the incoming share of the target free for answers', () => {
    for (let i = 0; i < 100; i += 1) {
      const id = `client-${i}`;
      expect(ownStartsFor(id, 20, 0)).toBe(20 - incomingCount(id, 20));
    }
  });

  it('lets answers already booked use that room first, and never goes below zero', () => {
    const room = incomingCount('client-1', 20);
    expect(ownStartsFor('client-1', 20, room - 1)).toBe(20 - room);
    expect(ownStartsFor('client-1', 20, room + 3)).toBe(20 - room - 3);
    expect(ownStartsFor('client-1', 3, 10)).toBe(0);
  });

  it('keeps room for one answer even on the first day', () => {
    expect(ownStartsFor('client-1', 3, 0)).toBeLessThan(3);
  });
});

describe('isMissing', () => {
  it('counts an email unseen 90 minutes after sending as not delivered', () => {
    const sent = new Date('2026-11-03T10:00:00Z');
    expect(isMissing(sent, new Date('2026-11-03T11:29:00Z'))).toBe(false);
    expect(isMissing(sent, new Date('2026-11-03T11:30:00Z'))).toBe(true);
  });
});
