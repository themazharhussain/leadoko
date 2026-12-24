import { between, diceFor } from '../shared/dice.js';
import type { LocalDay } from '../shared/local-time.js';
import {
  RAMP_ABSOLUTE_MAX,
  RAMP_CEILING,
  RAMP_DAILY_NOISE,
  RAMP_FRIDAY,
  RAMP_MONDAY,
  RAMP_SLOW_CUT,
  RAMP_START,
  RAMP_STEP,
  RAMP_WITH_CAMPAIGNS,
} from '../shared/pattern-limits.js';

// How many warm-up emails a mailbox sends on a given day (docs/warmup-patterns.md, Own ramp). Each mailbox has its own
// start, speed and ceiling, so the network never shows one shared staircase; each day then varies by weekday and by
// its own dice, and the brakes from warmup.md §3 cut it. Pure: the caller says how far along the mailbox is.

export type MailboxRamp = { start: number; step: number; ceiling: number; withCampaigns: number };

export type TargetInput = {
  mailboxId: string;
  day: LocalDay;
  // Working days of warm-up so far, not counting days the ramp was frozen (throttled by the health brakes).
  rampDays: number;
  // The health brakes throttled this mailbox (docs/warmup-patterns.md, Health).
  slowed: boolean;
  // Ready and sending campaigns: warm-up carries on at a lower level.
  sendingCampaigns: boolean;
  // Seeds this mailbox may still email today (at most one email per seed per day).
  seedsAvailable: number;
};

export function mailboxRamp(mailboxId: string): MailboxRamp {
  const roll = diceFor(`${mailboxId}:ramp`);
  return {
    start: Math.round(between(roll, ...RAMP_START)),
    step: between(roll, ...RAMP_STEP),
    ceiling: Math.round(between(roll, ...RAMP_CEILING)),
    withCampaigns: Math.round(between(roll, ...RAMP_WITH_CAMPAIGNS)),
  };
}

/** Today's warm-up emails for this mailbox, never above the seeds available or the absolute maximum. */
export function dailyTarget(input: TargetInput): number {
  const ramp = mailboxRamp(input.mailboxId);
  const base = input.sendingCampaigns
    ? ramp.withCampaigns
    : Math.min(ramp.start + ramp.step * input.rampDays, ramp.ceiling);
  const noise = 1 + (diceFor(`${input.mailboxId}:target:${input.day.key}`)() * 2 - 1) * RAMP_DAILY_NOISE;
  let target = base * weekdayFactor(input.day.weekday) * noise;
  if (input.slowed) target *= RAMP_SLOW_CUT;
  const capped = Math.min(Math.round(target), input.seedsAvailable, RAMP_ABSOLUTE_MAX);
  // A mailbox that is warming always sends something, unless there is nobody to send to.
  return Math.max(capped, Math.min(1, input.seedsAvailable));
}

function weekdayFactor(weekday: number): number {
  if (weekday === 1) return RAMP_MONDAY;
  if (weekday === 5) return RAMP_FRIDAY;
  return 1;
}
