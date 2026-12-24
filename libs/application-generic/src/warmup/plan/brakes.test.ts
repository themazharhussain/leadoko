import { describe, expect, it } from 'vitest';
import { type BrakeInput, brakesFor, dnsGateClosed, rampGrowsToday } from './brakes.js';

const NOW = new Date('2026-11-10T09:00:00Z');
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000);
const hoursOn = (h: number) => new Date(NOW.getTime() + h * 3_600_000);
const input = (over: Partial<BrakeInput> = {}): BrakeInput => ({
  landings7d: { inbox: 90, tab: 5, spam: 5 },
  now: NOW,
  ...over,
});

describe('brakesFor: spam placement', () => {
  it('is healthy at full volume with little spam, counting tabs as inbox', () => {
    const b = brakesFor(input({ landings7d: { inbox: 70, tab: 25, spam: 5 } }));
    expect(b).toMatchObject({ state: 'normal', band: 'healthy', inboxRate: 0.95, spamRate: 0.05, coldFactor: 1 });
    expect(b.recovery).toBe(false);
    expect(rampGrowsToday(b)).toBe(true);
  });

  it('watches from 10% spam: warm-up unchanged, cold at 70%, seeds help more', () => {
    const b = brakesFor(input({ landings7d: { inbox: 88, tab: 0, spam: 12 } }));
    expect(b).toMatchObject({ state: 'normal', band: 'watch', reason: 'spam_landing', coldFactor: 0.7 });
    expect(b.recovery).toBe(true);
    expect(b.spacingFactor).toBe(1);
  });

  it('throttles from 20% spam: half volume, doubled spacing, ramp frozen', () => {
    const b = brakesFor(input({ landings7d: { inbox: 80, tab: 0, spam: 20 } }));
    expect(b).toMatchObject({ state: 'slow', band: 'throttled', reason: 'spam_landing', coldFactor: 0.5 });
    expect(b.spacingFactor).toBe(2);
    expect(rampGrowsToday(b)).toBe(false);
  });

  it('never pauses on placement alone, however bad', () => {
    expect(brakesFor(input({ landings7d: { inbox: 10, tab: 0, spam: 90 } })).state).toBe('slow');
  });

  it('lifts with hysteresis: throttled stays until under 15%, watch until under 7.5%', () => {
    const throttled = { band: 'throttled' as const };
    expect(brakesFor(input({ landings7d: { inbox: 83, tab: 0, spam: 17 }, prior: throttled })).band).toBe('throttled');
    expect(brakesFor(input({ landings7d: { inbox: 86, tab: 0, spam: 14 }, prior: throttled })).band).toBe('watch');
    expect(brakesFor(input({ landings7d: { inbox: 92, tab: 0, spam: 8 }, prior: throttled })).band).toBe('watch');
    expect(brakesFor(input({ landings7d: { inbox: 93, tab: 0, spam: 7 }, prior: throttled })).band).toBe('healthy');
    expect(brakesFor(input({ landings7d: { inbox: 92, tab: 0, spam: 8 }, prior: { band: 'watch' } })).band).toBe(
      'watch'
    );
    expect(brakesFor(input({ landings7d: { inbox: 92, tab: 0, spam: 8 } })).band).toBe('healthy');
  });

  it('does not judge a mailbox on too little mail, and counts missing mail only against the inbox rate', () => {
    expect(brakesFor(input({ landings7d: { inbox: 2, tab: 0, spam: 8 } }))).toMatchObject({
      band: 'healthy',
      inboxRate: null,
      spamRate: null,
    });
    const b = brakesFor(input({ landings7d: { inbox: 80, tab: 0, spam: 0, missing: 20 } }));
    expect(b.inboxRate).toBe(0.8);
    expect(b.spamRate).toBe(0);
    expect(b.band).toBe('healthy');
  });
});

describe('brakesFor: bounces', () => {
  it('quarantines for 7 days from 5% bounces over 100 sent, blocks for 30 days from 10%', () => {
    const q = brakesFor(input({ bounces30d: { sent: 200, bounced: 10 } }));
    expect(q).toMatchObject({ state: 'paused', band: 'quarantined', reason: 'bounces_high', coldFactor: 0 });
    expect(q.heldUntil).toEqual(hoursOn(7 * 24));
    const b = brakesFor(input({ bounces30d: { sent: 200, bounced: 20 } }));
    expect(b).toMatchObject({ state: 'paused', band: 'blocked' });
    expect(b.heldUntil).toEqual(hoursOn(30 * 24));
  });

  it('needs 100 sent before bounces are judged', () => {
    expect(brakesFor(input({ bounces30d: { sent: 50, bounced: 10 } })).band).toBe('healthy');
    expect(brakesFor(input({ bounces30d: { sent: 50, bounced: 10 } })).bounceRate).toBeNull();
  });

  it('keeps a hold to its end even when the numbers improve', () => {
    const prior = { band: 'quarantined' as const, heldUntil: hoursOn(10) };
    const b = brakesFor(input({ prior, bounces30d: { sent: 200, bounced: 0 } }));
    expect(b).toMatchObject({ state: 'paused', band: 'quarantined', heldUntil: prior.heldUntil });
  });

  it('rests at half volume for 72 hours after a hold ends, then goes by the numbers', () => {
    const prior = { band: 'blocked' as const, heldUntil: hoursAgo(1) };
    const rest = brakesFor(input({ prior, bounces30d: { sent: 200, bounced: 0 } }));
    expect(rest).toMatchObject({ state: 'slow', band: 'throttled', reason: 'bounces_high' });
    expect(rest.restUntil).toEqual(hoursOn(71));
    const later = brakesFor(input({ prior: { band: 'throttled', restUntil: hoursAgo(1) } }));
    expect(later.band).toBe('healthy');
    const still = brakesFor(input({ prior: { band: 'throttled', restUntil: hoursOn(1) } }));
    expect(still.band).toBe('throttled');
  });

  it('holds again when the bounces are still high once a hold ends', () => {
    const prior = { band: 'quarantined' as const, heldUntil: hoursAgo(1) };
    const b = brakesFor(input({ prior, bounces30d: { sent: 200, bounced: 12 } }));
    expect(b).toMatchObject({ band: 'quarantined', heldUntil: hoursOn(7 * 24) });
  });
});

describe('brakesFor: domain gates', () => {
  it('stops all sending once DNS records have failed for 72 hours, not before, unless the gate is off', () => {
    expect(brakesFor(input({ dnsFailingSince: hoursAgo(73) }))).toMatchObject({
      state: 'paused',
      reason: 'dns_broken',
      band: 'healthy',
    });
    expect(brakesFor(input({ dnsFailingSince: hoursAgo(10) })).state).toBe('normal');
  });

  it('flags reputation bounces for the owner without a brake of their own', () => {
    expect(brakesFor(input({ reputationBlocks30d: 2 }))).toMatchObject({
      state: 'normal',
      band: 'healthy',
      reputationBlocked: true,
    });
    expect(brakesFor(input({})).reputationBlocked).toBe(false);
  });
});

describe('dnsGateClosed', () => {
  it('closes after 72 hours of failing records', () => {
    const now = new Date('2026-11-03T06:30:00Z');
    expect(dnsGateClosed(new Date(now.getTime() - 72 * 3_600_000), now)).toBe(true);
    expect(dnsGateClosed(new Date(now.getTime() - 71 * 3_600_000), now)).toBe(false);
    expect(dnsGateClosed(undefined, now)).toBe(false);
  });
});

describe('recovery after a placement test', () => {
  it('keeps the seeds helping until recoveryUntil, even while the bands say healthy', () => {
    const now = new Date('2026-11-03T06:30:00Z');
    const healthy = { landings7d: { inbox: 30, tab: 0, spam: 0 }, now };
    expect(brakesFor(healthy).recovery).toBe(false);
    expect(brakesFor({ ...healthy, recoveryUntil: new Date(now.getTime() + 1) }).recovery).toBe(true);
    expect(brakesFor({ ...healthy, recoveryUntil: now }).recovery).toBe(false);
  });
});
