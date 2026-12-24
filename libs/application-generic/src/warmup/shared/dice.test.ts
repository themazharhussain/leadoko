import { describe, expect, it } from 'vitest';
import { between, diceFor, wholeBetween } from './dice.js';
import { addDays, atLocal, localDay } from './local-time.js';

describe('diceFor', () => {
  it('rolls the same numbers for the same key and different ones for another', () => {
    const a = diceFor('m1:ramp');
    const b = diceFor('m1:ramp');
    const c = diceFor('m2:ramp');
    const rolls = [a(), a(), a()];
    expect([b(), b(), b()]).toEqual(rolls);
    expect(c()).not.toBe(rolls[0]);
    for (const roll of rolls) expect(roll).toBeGreaterThanOrEqual(0);
    for (const roll of rolls) expect(roll).toBeLessThan(1);
  });

  it('spreads evenly enough to plan with', () => {
    const roll = diceFor('spread');
    const buckets = new Map<number, number>();
    for (let i = 0; i < 4000; i += 1) {
      const bucket = Math.floor(roll() * 4);
      buckets.set(bucket, (buckets.get(bucket) ?? 0) + 1);
    }
    expect(buckets.size).toBe(4);
    for (const count of buckets.values()) expect(count).toBeGreaterThan(850);
  });

  it('gives numbers and whole numbers inside the asked range', () => {
    const roll = diceFor('range');
    for (let i = 0; i < 200; i += 1) {
      const n = between(roll, 2, 5);
      expect(n >= 2 && n < 5).toBe(true);
      const w = wholeBetween(roll, 18, 35);
      expect(Number.isInteger(w) && w >= 18 && w <= 35).toBe(true);
    }
  });
});

describe('local time', () => {
  it('reads the local date and weekday in the mailbox timezone', () => {
    // 23:30 UTC on Sunday 1 Nov is already Monday in Karachi (UTC+5), still Sunday in London.
    const late = new Date('2026-11-01T23:30:00Z');
    expect(localDay(late, 'Europe/London')).toEqual({ key: '2026-11-01', weekday: 0 });
    expect(localDay(late, 'Asia/Karachi')).toEqual({ key: '2026-11-02', weekday: 1 });
  });

  it('turns a local time into the right moment, in winter and in summer time', () => {
    expect(atLocal('2026-11-02', 9 * 60 + 15, 'Europe/London').toISOString()).toBe('2026-11-02T09:15:00.000Z');
    expect(atLocal('2026-07-01', 9 * 60 + 15, 'Europe/London').toISOString()).toBe('2026-07-01T08:15:00.000Z');
    expect(atLocal('2026-11-02', 9 * 60, 'Asia/Karachi').toISOString()).toBe('2026-11-02T04:00:00.000Z');
  });

  it('falls back to UTC for an unknown timezone and moves dates across months', () => {
    expect(atLocal('2026-11-02', 60, 'Not/AZone').toISOString()).toBe('2026-11-02T01:00:00.000Z');
    expect(addDays('2026-10-31', 1)).toBe('2026-11-01');
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31');
  });
});
