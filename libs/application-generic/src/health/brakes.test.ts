import { describe, expect, it } from 'vitest';
import { type BrakeInput, brakesFor, dnsGateClosed } from './brakes.js';

const NOW = new Date('2026-11-10T09:00:00Z');
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000);
const hoursOn = (h: number) => new Date(NOW.getTime() + h * 3_600_000);
const input = (over: Partial<BrakeInput> = {}): BrakeInput => ({
  now: NOW,
  ...over,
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
