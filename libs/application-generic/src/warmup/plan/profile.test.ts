import { describe, expect, it } from 'vitest';
import { addDays } from '../shared/local-time.js';
import {
  PROFILE_END_MINUTE,
  PROFILE_LUNCH_MINUTES,
  PROFILE_START_MINUTE,
  PROFILE_WEEKEND_SENDER_SHARE,
} from '../shared/pattern-limits.js';
import { dayOff, leaveWeeks, mailboxProfile } from './profile.js';

const ids = Array.from({ length: 400 }, (_, i) => `mailbox-${i}`);
const weekdayOf = (key: string) => new Date(`${key}T12:00:00Z`).getUTCDay();

describe('mailboxProfile', () => {
  it('is the same every time for one mailbox', () => {
    expect(mailboxProfile('m1')).toEqual(mailboxProfile('m1'));
  });

  it('keeps every value inside its range', () => {
    for (const id of ids) {
      const p = mailboxProfile(id);
      expect(p.startMinute).toBeGreaterThanOrEqual(PROFILE_START_MINUTE[0]);
      expect(p.startMinute).toBeLessThanOrEqual(PROFILE_START_MINUTE[1]);
      expect(p.endMinute).toBeGreaterThanOrEqual(PROFILE_END_MINUTE[0]);
      expect(p.endMinute).toBeLessThanOrEqual(PROFILE_END_MINUTE[1]);
      expect(p.lunchMinutes).toBeGreaterThanOrEqual(PROFILE_LUNCH_MINUTES[0]);
      expect(p.lunchStartMinute).toBeGreaterThan(p.startMinute);
      expect(p.endMinute).toBeGreaterThan(p.lunchStartMinute + p.lunchMinutes);
    }
  });

  it('gives mailboxes different rhythms, with only a few sending at weekends', () => {
    const profiles = ids.map(mailboxProfile);
    expect(new Set(profiles.map((p) => p.startMinute)).size).toBeGreaterThan(60);
    expect(new Set(profiles.map((p) => p.endMinute)).size).toBeGreaterThan(60);
    const weekendShare = profiles.filter((p) => p.sendsWeekends).length / profiles.length;
    expect(weekendShare).toBeGreaterThan(PROFILE_WEEKEND_SENDER_SHARE / 2);
    expect(weekendShare).toBeLessThan(PROFILE_WEEKEND_SENDER_SHARE * 2);
  });
});

describe('dayOff', () => {
  const monday = { key: '2026-11-02', weekday: 1 };

  it('is fixed for a mailbox and a day', () => {
    const p = mailboxProfile('m1');
    expect(dayOff('m1', p, monday, false)).toBe(dayOff('m1', p, monday, false));
  });

  it('never sends on a bank holiday', () => {
    for (const id of ids.slice(0, 50)) expect(dayOff(id, mailboxProfile(id), monday, true)).toBe('bank_holiday');
  });

  it('rests at weekends unless the mailbox is a weekend sender, and then only sometimes', () => {
    const saturday = { key: '2026-11-07', weekday: 6 };
    for (const id of ids) {
      const p = mailboxProfile(id);
      const off = dayOff(id, p, saturday, false);
      if (!p.sendsWeekends) expect(['weekend', 'leave']).toContain(off);
    }
    const workingSaturdays = ids.filter((id) => dayOff(id, mailboxProfile(id), saturday, false) === null);
    expect(workingSaturdays.length).toBeGreaterThan(0);
    expect(workingSaturdays.length).toBeLessThan(ids.length * 0.1);
  });

  it('has a few quiet working days, spread across mailboxes and dates', () => {
    let quiet = 0;
    let days = 0;
    for (const id of ids.slice(0, 100)) {
      const p = mailboxProfile(id);
      for (let d = 0; d < 30; d += 1) {
        const key = addDays('2026-11-02', d);
        if (weekdayOf(key) === 0 || weekdayOf(key) === 6) continue;
        days += 1;
        if (dayOff(id, p, { key, weekday: weekdayOf(key) }, false) === 'quiet_day') quiet += 1;
      }
    }
    expect(quiet / days).toBeGreaterThan(0.015);
    expect(quiet / days).toBeLessThan(0.1);
  });

  it('takes one or two weeks of leave a year, a different week for different mailboxes', () => {
    const starts = new Set<number>();
    for (const id of ids.slice(0, 100)) {
      const weeks = leaveWeeks(id, 2026);
      expect(weeks.length === 1 || weeks.length === 2).toBe(true);
      expect(weeks[0] ?? -1).toBeGreaterThanOrEqual(2);
      expect(weeks.at(-1)).toBeLessThanOrEqual(49);
      starts.add(weeks[0] ?? -1);
    }
    expect(starts.size).toBeGreaterThan(25);
    expect(leaveWeeks('m1', 2026)).toEqual(leaveWeeks('m1', 2026));
  });
});
