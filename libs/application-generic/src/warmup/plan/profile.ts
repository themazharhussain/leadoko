import { between, diceFor, wholeBetween } from '../shared/dice.js';
import type { LocalDay } from '../shared/local-time.js';
import {
  PROFILE_END_MINUTE,
  PROFILE_EVENING_CHANCE,
  PROFILE_LEAVE_WEEKS,
  PROFILE_LUNCH_MINUTES,
  PROFILE_LUNCH_START_MINUTE,
  PROFILE_QUIET_DAY_RATE,
  PROFILE_REPLY_SPEED,
  PROFILE_START_MINUTE,
  PROFILE_WEEKEND_DAY_CHANCE,
  PROFILE_WEEKEND_SENDER_SHARE,
} from '../shared/pattern-limits.js';

// A mailbox's working life (docs/warmup-patterns.md, Person profile): hours, lunch, evenings, weekends, quiet days,
// leave and reply speed. Worked out from the mailbox id alone, so it never changes, needs nothing stored and every
// engine agrees. Each mailbox gets its own, so no two share one rhythm.

export type MailboxProfile = {
  startMinute: number;
  endMinute: number;
  lunchStartMinute: number;
  lunchMinutes: number;
  sendsEvenings: boolean;
  sendsWeekends: boolean;
  quietDayRate: number;
  replySpeed: number;
};

export type DayOff = 'weekend' | 'bank_holiday' | 'leave' | 'quiet_day';

const WEEK_DAYS = 7;

export function mailboxProfile(mailboxId: string): MailboxProfile {
  const roll = diceFor(`${mailboxId}:profile`);
  return {
    startMinute: Math.round(between(roll, ...PROFILE_START_MINUTE)),
    endMinute: Math.round(between(roll, ...PROFILE_END_MINUTE)),
    lunchStartMinute: Math.round(between(roll, ...PROFILE_LUNCH_START_MINUTE)),
    lunchMinutes: Math.round(between(roll, ...PROFILE_LUNCH_MINUTES)),
    sendsEvenings: roll() < PROFILE_EVENING_CHANCE,
    sendsWeekends: roll() < PROFILE_WEEKEND_SENDER_SHARE,
    quietDayRate: between(roll, ...PROFILE_QUIET_DAY_RATE),
    replySpeed: between(roll, ...PROFILE_REPLY_SPEED),
  };
}

/**
 * Why this mailbox does not send on this local day, or null when it works. The day's own dice are fixed by the
 * mailbox and the date, so the answer never changes for that day.
 */
export function dayOff(
  mailboxId: string,
  profile: MailboxProfile,
  day: LocalDay,
  isBankHoliday: boolean
): DayOff | null {
  if (isBankHoliday) return 'bank_holiday';
  if (onLeave(mailboxId, day.key)) return 'leave';
  const roll = diceFor(`${mailboxId}:day:${day.key}`);
  const weekend = day.weekday === 0 || day.weekday === 6;
  if (weekend && !(profile.sendsWeekends && roll() < PROFILE_WEEKEND_DAY_CHANCE)) return 'weekend';
  if (roll() < profile.quietDayRate) return 'quiet_day';
  return null;
}

/** One or two weeks off a year, at weeks fixed for this mailbox and year, never in the first or last fortnight. */
export function leaveWeeks(mailboxId: string, year: number): number[] {
  const roll = diceFor(`${mailboxId}:leave:${year}`);
  const count = Math.floor(between(roll, ...PROFILE_LEAVE_WEEKS));
  const start = wholeBetween(roll, 2, 48);
  return count === 2 ? [start, start + 1] : [start];
}

function onLeave(mailboxId: string, dayKey: string): boolean {
  const year = Number(dayKey.slice(0, 4));
  const dayOfYear = (Date.parse(`${dayKey}T00:00:00Z`) - Date.UTC(year, 0, 1)) / 86_400_000;
  return leaveWeeks(mailboxId, year).includes(Math.floor(dayOfYear / WEEK_DAYS));
}
