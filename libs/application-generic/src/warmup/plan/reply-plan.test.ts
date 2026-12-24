import { describe, expect, it } from 'vitest';
import { localDay } from '../shared/local-time.js';
import { REPLY_MAX_TURNS, REPLY_WAIT_MAX_MINUTES, REPLY_WAIT_MIN_MINUTES } from '../shared/pattern-limits.js';
import type { MailboxProfile } from './profile.js';
import { planReply, type ReplyInput } from './reply-plan.js';

const TZ = 'Europe/London';
const profile: MailboxProfile = {
  startMinute: 9 * 60,
  endMinute: 17 * 60 + 30,
  lunchStartMinute: 12 * 60 + 30,
  lunchMinutes: 45,
  sendsEvenings: false,
  sendsWeekends: false,
  quietDayRate: 0,
  replySpeed: 1,
};
// Tuesday 10:00 in London.
const RECEIVED = new Date('2026-11-03T10:00:00Z');
const input = (over: Partial<ReplyInput> = {}): ReplyInput => ({
  token: 't',
  turn: 1,
  turns: 4,
  recovery: false,
  seedId: 'seed-1',
  seedProfile: profile,
  seedTimeZone: TZ,
  receivedAt: RECEIVED,
  ...over,
});
const replies = (over: Partial<ReplyInput>, n = 2000) =>
  Array.from({ length: n }, (_, i) => planReply(input({ token: `t${i}`, ...over })));

describe('planReply', () => {
  it('replies to about 30% of emails, and about 60% for an inbox in recovery', () => {
    const normal = replies({}).filter(Boolean).length / 2000;
    const recovery = replies({ recovery: true }).filter(Boolean).length / 2000;
    expect(normal).toBeGreaterThan(0.25);
    expect(normal).toBeLessThan(0.35);
    expect(recovery).toBeGreaterThan(0.55);
    expect(recovery).toBeLessThan(0.65);
  });

  it('never answers an email that took more than 7 days to arrive', () => {
    const eightDaysAgo = new Date(RECEIVED.getTime() - 8 * 86_400_000);
    const sixDaysAgo = new Date(RECEIVED.getTime() - 6 * 86_400_000);
    expect(replies({ sentAt: eightDaysAgo }).filter(Boolean)).toEqual([]);
    expect(replies({ sentAt: sixDaysAgo }).filter(Boolean).length).toBeGreaterThan(0);
  });

  it('answers with the next message, and never past the end or past 6 messages', () => {
    for (const reply of replies({ turn: 2 }).filter(Boolean)) expect(reply?.turn).toBe(3);
    expect(replies({ turn: 4, turns: 4 }).filter(Boolean)).toEqual([]);
    expect(replies({ turn: REPLY_MAX_TURNS, turns: 9 }).filter(Boolean)).toEqual([]);
  });

  it('waits 45 minutes to 5 hours on a working day, most replies within two hours', () => {
    const waits = replies({})
      .filter((r) => r !== null)
      .map((r) => (r.at.getTime() - RECEIVED.getTime()) / 60_000)
      .filter((minutes) => minutes < 8 * 60);
    for (const minutes of waits) {
      expect(minutes).toBeGreaterThanOrEqual(REPLY_WAIT_MIN_MINUTES);
      expect(minutes).toBeLessThanOrEqual(REPLY_WAIT_MAX_MINUTES);
    }
    expect(waits.filter((m) => m <= 120).length).toBeGreaterThan(waits.length / 2);
  });

  it('only replies inside working hours, on working days', () => {
    // Friday 16:00: many replies roll past 17:30 and must land on Monday morning, not over the weekend.
    const friday = new Date('2026-11-06T16:00:00Z');
    for (const reply of replies({ receivedAt: friday }).filter((r) => r !== null)) {
      const day = localDay(reply.at, TZ);
      expect([0, 6]).not.toContain(day.weekday);
      const minute = reply.at.getUTCHours() * 60 + reply.at.getUTCMinutes();
      expect(minute).toBeGreaterThanOrEqual(profile.startMinute);
      expect(minute).toBeLessThan(profile.endMinute);
    }
  });

  it('a slower person replies later on average', () => {
    const mean = (speed: number) => {
      const r = replies({ seedProfile: { ...profile, replySpeed: speed } }).filter((x) => x !== null);
      return r.reduce((sum, x) => sum + x.at.getTime() - RECEIVED.getTime(), 0) / r.length;
    };
    expect(mean(1.5)).toBeGreaterThan(mean(0.7));
  });

  it('never changes its mind for one email', () => {
    expect(planReply(input({ token: 'fixed' }))).toEqual(planReply(input({ token: 'fixed' })));
  });
});
