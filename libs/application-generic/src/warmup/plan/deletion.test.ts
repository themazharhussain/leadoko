import { describe, expect, it } from 'vitest';
import { DELETE_BATCH_MAX } from '../shared/pattern-limits.js';
import { deleteAt, dueBatch } from './deletion.js';
import type { MailboxProfile } from './profile.js';

const TZ = 'Europe/London';
const RECEIVED = new Date('2026-11-02T10:00:00Z');
const profile: MailboxProfile = {
  startMinute: 9 * 60,
  endMinute: 17 * 60,
  lunchStartMinute: 12 * 60 + 30,
  lunchMinutes: 45,
  sendsEvenings: false,
  sendsWeekends: false,
  quietDayRate: 0.05,
  replySpeed: 1,
};
const DAY = 86_400_000;

describe('deleteAt', () => {
  it('is between 20 and 30 days after arrival, inside working hours, never on the exact minute', () => {
    for (let i = 0; i < 300; i += 1) {
      const at = deleteAt(`token-${i}`, RECEIVED, profile, TZ);
      const days = (at.getTime() - RECEIVED.getTime()) / DAY;
      expect(days).toBeGreaterThan(19.5);
      expect(days).toBeLessThan(31);
      const minute = at.getUTCHours() * 60 + at.getUTCMinutes();
      expect(minute).toBeGreaterThanOrEqual(profile.startMinute);
      expect(minute).toBeLessThan(profile.endMinute);
      expect(at.getUTCSeconds()).toBeGreaterThan(0);
    }
  });

  it('spreads emails received together over many different days', () => {
    const days = new Set(
      Array.from({ length: 200 }, (_, i) => deleteAt(`t${i}`, RECEIVED, profile, TZ).toISOString().slice(0, 10))
    );
    expect(days.size).toBeGreaterThanOrEqual(10);
  });

  it('never moves for one email', () => {
    expect(deleteAt('t1', RECEIVED, profile, TZ)).toEqual(deleteAt('t1', RECEIVED, profile, TZ));
  });
});

describe('dueBatch', () => {
  it('takes only due emails, oldest first, at most one batch', () => {
    const now = new Date('2026-12-01T12:00:00Z');
    const items = Array.from({ length: 40 }, (_, i) => ({
      id: i,
      deleteAt: new Date(now.getTime() - (i - 5) * 60_000),
    }));
    const batch = dueBatch(items, now);
    expect(batch).toHaveLength(DELETE_BATCH_MAX);
    expect(batch.every((item) => item.deleteAt <= now)).toBe(true);
    expect(batch[0]?.id).toBe(39);
    expect(dueBatch([{ deleteAt: new Date(now.getTime() + 1) }], now)).toEqual([]);
  });
});
