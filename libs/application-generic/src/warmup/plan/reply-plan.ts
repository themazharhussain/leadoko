import { isBankHoliday } from '../shared/bank-holidays.js';
import { between, diceFor } from '../shared/dice.js';
import { addDays, atLocal, localDay } from '../shared/local-time.js';
import {
  REPLY_MAX_PARENT_AGE_DAYS,
  REPLY_MAX_TURNS,
  REPLY_RATE,
  REPLY_RECOVERY_RATE,
  REPLY_WAIT_MAX_MINUTES,
  REPLY_WAIT_MIN_MINUTES,
} from '../shared/pattern-limits.js';
import { dayOff, type MailboxProfile } from './profile.js';

// Whether a seed answers a warm-up email it received, and when (docs/warmup-patterns.md, Thread replies;
// warmup.md §4: 30%, 45 minutes to 5 hours later, same thread, conversations up to 6 messages). The reply is
// the conversation's next message, sent in the same thread, inside the seed's own working hours and days.

export type ReplyInput = {
  // The warm-up email's token: it fixes the dice, so the decision never changes for that email.
  token: string;
  // The message just received (1-based) and how many the conversation has.
  turn: number;
  turns: number;
  // The sending client inbox is in recovery: seeds reply more.
  recovery: boolean;
  seedId: string;
  seedProfile: MailboxProfile;
  seedTimeZone: string;
  receivedAt: Date;
  // When the email being answered was sent; a week-old email is not answered.
  sentAt?: Date;
};

export type PlannedReply = { at: Date; turn: number };

const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;
// Heavy-tailed wait: most replies come in the first hour or two, a few take most of the day.
const WAIT_CURVE = 1.8;
const MORNING_SPREAD_MINUTES = 75;
const LOOK_AHEAD_DAYS = 10;

export function planReply(input: ReplyInput): PlannedReply | null {
  const next = input.turn + 1;
  if (next > input.turns || next > REPLY_MAX_TURNS) return null;
  if (input.sentAt && input.receivedAt.getTime() - input.sentAt.getTime() > REPLY_MAX_PARENT_AGE_DAYS * DAY_MS) {
    return null;
  }
  const roll = diceFor(`${input.token}:reply`);
  if (roll() >= (input.recovery ? REPLY_RECOVERY_RATE : REPLY_RATE)) return null;
  const span = REPLY_WAIT_MAX_MINUTES - REPLY_WAIT_MIN_MINUTES;
  const waitMinutes = (REPLY_WAIT_MIN_MINUTES + roll() ** WAIT_CURVE * span) * input.seedProfile.replySpeed;
  const due = new Date(input.receivedAt.getTime() + waitMinutes * MINUTE_MS);
  return { at: duringWork(due, input, roll), turn: next };
}

/** The same moment if the seed is at work then; otherwise a little after the start of its next working day. */
function duringWork(due: Date, input: ReplyInput, roll: () => number): Date {
  const { seedProfile: profile, seedTimeZone: tz } = input;
  const today = localDay(due, tz);
  const minute = Math.round((due.getTime() - atLocal(today.key, 0, tz).getTime()) / MINUTE_MS);
  if (worksOn(today.key, input) && minute >= profile.startMinute && minute < profile.endMinute) return due;
  const startFrom = minute < profile.startMinute ? 0 : 1;
  for (let offset = startFrom; offset < LOOK_AHEAD_DAYS; offset += 1) {
    const key = addDays(today.key, offset);
    if (!worksOn(key, input)) continue;
    const at = profile.startMinute + between(roll, 5, MORNING_SPREAD_MINUTES);
    return new Date(atLocal(key, at, tz).getTime() + Math.floor(roll() * 59_000) + 1000);
  }
  return due;
}

function worksOn(dayKey: string, input: ReplyInput): boolean {
  const weekday = new Date(`${dayKey}T12:00:00Z`).getUTCDay();
  return (
    dayOff(input.seedId, input.seedProfile, { key: dayKey, weekday }, isBankHoliday(dayKey, input.seedTimeZone)) ===
    null
  );
}
