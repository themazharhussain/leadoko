import { describe, expect, it } from 'vitest';
import { isBankHoliday } from '../shared/bank-holidays.js';
import { localDay } from '../shared/local-time.js';
import { SCHEDULE_MIN_GAP_MINUTES } from '../shared/pattern-limits.js';
import { type MailboxProfile, mailboxProfile } from './profile.js';
import { planSendTimes, type ScheduleInput } from './schedule.js';

const TZ = 'Europe/London';
const MONDAY = '2026-11-02';
const profile: MailboxProfile = {
  startMinute: 8 * 60 + 40,
  endMinute: 17 * 60 + 50,
  lunchStartMinute: 12 * 60 + 30,
  lunchMinutes: 45,
  sendsEvenings: false,
  sendsWeekends: false,
  quietDayRate: 0.05,
  replySpeed: 1,
};
const input = (over: Partial<ScheduleInput> = {}): ScheduleInput => ({
  mailboxId: 'm1',
  dayKey: MONDAY,
  timeZone: TZ,
  profile,
  count: 25,
  notBefore: new Date('2026-11-02T00:00:00Z'),
  busy: [],
  ...over,
});
const minuteOf = (d: Date) => d.getUTCHours() * 60 + d.getUTCMinutes();

describe('planSendTimes', () => {
  it('plans the asked number, sorted, inside the mailbox working hours', () => {
    const times = planSendTimes(input());
    expect(times).toHaveLength(25);
    const ms = times.map(Number);
    expect(ms).toEqual([...ms].sort((a, b) => a - b));
    for (const t of times) {
      expect(minuteOf(t)).toBeGreaterThanOrEqual(profile.startMinute);
      expect(minuteOf(t)).toBeLessThan(profile.endMinute);
    }
  });

  it('keeps 10 minutes between emails, including ones this mailbox already sends', () => {
    const busy = [new Date('2026-11-02T10:00:00Z'), new Date('2026-11-02T15:00:00Z')];
    const ms = [...planSendTimes(input({ busy })), ...busy].map(Number).sort((a, b) => a - b);
    const gaps = ms.slice(1).map((value, i) => value - (ms[i] ?? 0));
    for (const gap of gaps) expect(gap).toBeGreaterThanOrEqual(SCHEDULE_MIN_GAP_MINUTES * 60_000);
  });

  it('never lands on the exact hour, and seconds are never zero', () => {
    for (const id of ['a', 'b', 'c', 'd']) {
      for (const t of planSendTimes(input({ mailboxId: id, count: 30 }))) {
        expect(t.getUTCMinutes()).not.toBe(0);
        expect(t.getUTCSeconds()).not.toBe(0);
      }
    }
  });

  it('is much quieter at lunch than in the afternoon', () => {
    let lunch = 0;
    let afternoon = 0;
    for (let i = 0; i < 60; i += 1) {
      for (const t of planSendTimes(input({ mailboxId: `m${i}`, count: 20 }))) {
        const m = minuteOf(t);
        if (m >= profile.lunchStartMinute && m < profile.lunchStartMinute + 45) lunch += 1;
        if (m >= 14 * 60 && m < 14 * 60 + 45) afternoon += 1;
      }
    }
    expect(lunch).toBeLessThan(afternoon * 0.5);
  });

  it('only plans after the moment asked, when planning part-way through the day', () => {
    const notBefore = new Date('2026-11-02T13:30:00Z');
    for (const t of planSendTimes(input({ notBefore, count: 10 }))) expect(t >= notBefore).toBe(true);
  });

  it('sends some evening mail only for people who do that', () => {
    const evening = (p: MailboxProfile) =>
      Array.from({ length: 30 }, (_, i) => planSendTimes(input({ mailboxId: `e${i}`, profile: p, count: 20 })))
        .flat()
        .filter((t) => minuteOf(t) >= 19 * 60 + 30).length;
    expect(evening(profile)).toBe(0);
    expect(evening({ ...profile, sendsEvenings: true })).toBeGreaterThan(0);
  });

  it('gives mailboxes different times on the same day, and repeats itself for one mailbox', () => {
    const a = planSendTimes(input({ mailboxId: 'x1' })).map(Number);
    const b = planSendTimes(input({ mailboxId: 'x2' })).map(Number);
    expect(a).not.toEqual(b);
    expect(planSendTimes(input({ mailboxId: 'x1' })).map(Number)).toEqual(a);
  });

  it('works for a real profile in summer time, and plans nothing for a count of zero', () => {
    const real = mailboxProfile('real');
    const times = planSendTimes(
      input({ profile: real, dayKey: '2026-07-01', count: 12, notBefore: new Date('2026-07-01T00:00:00Z') })
    );
    expect(times.length).toBe(12);
    expect(localDay(times[0] ?? new Date(0), TZ).key).toBe('2026-07-01');
    expect(planSendTimes(input({ count: 0 }))).toEqual([]);
  });
});

describe('bursts', () => {
  it('sometimes sends a few emails close together, as a person does in one sitting', () => {
    let close = 0;
    let gaps = 0;
    for (let i = 0; i < 80; i += 1) {
      const ms = planSendTimes(input({ mailboxId: `b${i}`, count: 15 })).map(Number);
      for (let j = 1; j < ms.length; j += 1) {
        const minutes = ((ms[j] ?? 0) - (ms[j - 1] ?? 0)) / 60_000;
        gaps += 1;
        if (minutes >= 10 && minutes <= 18) close += 1;
      }
    }
    expect(close / gaps).toBeGreaterThan(0.12);
  });
});

describe('isBankHoliday', () => {
  it('knows UK bank holidays for UK mailboxes only', () => {
    expect(isBankHoliday('2026-12-25', 'Europe/London')).toBe(true);
    expect(isBankHoliday('2026-12-28', 'Europe/London')).toBe(true);
    expect(isBankHoliday('2026-11-02', 'Europe/London')).toBe(false);
    expect(isBankHoliday('2026-12-25', 'Asia/Karachi')).toBe(false);
  });
});
