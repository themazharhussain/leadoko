import type { InboundPlacement } from '../../reading/placement.js';
import {
  SEED_DWELL_CURVE,
  SEED_DWELL_MAX_MS,
  SEED_DWELL_MIN_MS,
  SEED_ENGAGEMENT_GAP_MAX_MS,
  SEED_ENGAGEMENT_GAP_MIN_MS,
  SEED_FILE_AFTER_RESCUE_MS,
  SEED_IMPORTANT_RATE,
  SEED_MORNING_SPREAD_MS,
  SEED_NEGLECT_RATE,
  SEED_PERSONA_BIAS,
  SEED_QUIET_END_MINUTE,
  SEED_QUIET_START_MINUTE,
  SEED_RATE_CEILING,
  SEED_READ_RATE,
  SEED_RECOVERY_IMPORTANT_RATE,
  SEED_RECOVERY_RESCUE_RATE,
  SEED_RESCUE_RATE,
  SEED_STAR_RATE,
} from '../shared/limits.js';
import { type SeedPersona, seedPersona } from './seed-persona.js';

// What a seed does with one warm-up email it received, and when (warmup.md §4 "What a seed inbox does"), as
// a pure rule: the caller passes the clock and the dice, so every rule is tested without a
// database or a mailbox. Replying is planned elsewhere, once the conversation library exists.

// New names are only ever appended: a stored plan or a queued job from an older release names the first three.
export const SEED_ACTIONS = ['rescue', 'read', 'file', 'important', 'star', 'bin'] as const;
export type SeedAction = (typeof SEED_ACTIONS)[number];

// How an action ended. not_found: the email was no longer where it could be (moved, deleted), which is not an error.
// skipped: not done at all (the seed is paused, or the provider has no such thing, like a star over IMAP).
export const SEED_ACTION_RESULTS = ['done', 'already_done', 'not_found', 'failed', 'skipped'] as const;
export type SeedActionResult = (typeof SEED_ACTION_RESULTS)[number];

export type PlannedAction = { action: SeedAction; at: Date };
// neglected: filed (and rescued) but never opened, marked important or starred.
export type SeedPlan = { neglected: boolean; actions: PlannedAction[] };

export type SeedPlanInput = {
  placement: InboundPlacement;
  now: Date;
  // The seed mailbox, whose fixed persona biases every chance and the wait.
  mailboxId: string;
  // The seed's own timezone, for the quiet night hours.
  timeZone: string;
  // The sending client inbox is in recovery mode: seeds rescue and mark important more often.
  recovery: boolean;
  random: () => number;
};

const MINUTE_MS = 60_000;
const DAY_MINUTES = 24 * 60;

/**
 * Two legs. Straight away: rescue (only from spam, at the rescue rate), then file into the warm-up
 * folder (always). After a heavy-tailed wait, unless the email is neglected: open, mark important, star, each by its
 * own chance, never in the quiet night hours. The dice are rolled in a fixed order: rescue, neglect, read,
 * important, star, wait, then any morning spread and gaps.
 */
export function planSeedActions(input: SeedPlanInput): SeedPlan {
  const persona = seedPersona(input.mailboxId);
  const roll = (rate: number, axis: keyof typeof SEED_PERSONA_BIAS) =>
    rolled(rate, persona.bias(axis, SEED_PERSONA_BIAS[axis]), input.random);

  const rescue = roll(input.recovery ? SEED_RECOVERY_RESCUE_RATE : SEED_RESCUE_RATE, 'rescue');
  const neglected = input.random() < SEED_NEGLECT_RATE * persona.bias('neglect', SEED_PERSONA_BIAS.neglect);
  const engagement: SeedAction[] = [];
  if (!neglected) {
    if (roll(SEED_READ_RATE, 'read')) engagement.push('read');
    if (roll(input.recovery ? SEED_RECOVERY_IMPORTANT_RATE : SEED_IMPORTANT_RATE, 'important'))
      engagement.push('important');
    if (roll(SEED_STAR_RATE, 'star')) engagement.push('star');
  }
  const dwell = dwellMs(input.random(), persona);

  const actions: PlannedAction[] = [];
  // The rescue guard: only an email that landed in spam is rescued (the action checks again before moving it).
  if (rescue && input.placement === 'spam') actions.push({ action: 'rescue', at: input.now });
  const fileAt = actions.length ? input.now.getTime() + SEED_FILE_AFTER_RESCUE_MS : input.now.getTime();
  actions.push({ action: 'file', at: new Date(fileAt) });

  let at = new Date(input.now.getTime() + dwell);
  for (const [index, action] of engagement.entries()) {
    if (index > 0) at = after(at, SEED_ENGAGEMENT_GAP_MIN_MS, SEED_ENGAGEMENT_GAP_MAX_MS, input.random);
    at = awakeAt(at, input.timeZone, input.random);
    actions.push({ action, at });
  }
  return { neglected, actions };
}

/** A chance nudged by the mailbox's bias, never turned into a certainty by it. */
export function rolled(rate: number, bias: number, random: () => number): boolean {
  if (rate <= 0) return false;
  if (rate >= 1) return true;
  return random() < Math.min(rate * bias, SEED_RATE_CEILING);
}

/**
 * The wait before opening, from one roll in [0, 1): heavy-tailed, so most emails are opened within minutes and a
 * few wait up to an hour, then nudged by the mailbox's own pace and kept inside the range.
 */
export function dwellMs(roll: number, persona: SeedPersona): number {
  const span = SEED_DWELL_MAX_MS - SEED_DWELL_MIN_MS;
  const base = SEED_DWELL_MIN_MS + span * roll ** SEED_DWELL_CURVE;
  const biased = Math.round(base * persona.bias('dwell', SEED_PERSONA_BIAS.dwell));
  return Math.min(SEED_DWELL_MAX_MS, Math.max(SEED_DWELL_MIN_MS, biased));
}

/** The moment itself, or if it falls in the quiet night hours, a random moment early the next morning. */
export function awakeAt(moment: Date, timeZone: string, random: () => number): Date {
  const minute = localMinuteOfDay(moment, timeZone);
  if (!isQuiet(minute)) return moment;
  const untilMorning = (SEED_QUIET_END_MINUTE - minute + DAY_MINUTES) % DAY_MINUTES;
  const morning = moment.getTime() + untilMorning * MINUTE_MS - (moment.getTime() % MINUTE_MS);
  return new Date(morning + Math.floor(random() * SEED_MORNING_SPREAD_MS));
}

export function isQuiet(minuteOfDay: number): boolean {
  return minuteOfDay >= SEED_QUIET_START_MINUTE || minuteOfDay < SEED_QUIET_END_MINUTE;
}

/** Minutes since local midnight in this timezone. An unknown timezone falls back to UTC rather than failing. */
export function localMinuteOfDay(moment: Date, timeZone: string): number {
  const parts = safeFormatter(timeZone).formatToParts(moment);
  const hour = Number(parts.find((part) => part.type === 'hour')?.value ?? 0) % 24;
  const minute = Number(parts.find((part) => part.type === 'minute')?.value ?? 0);
  return hour * 60 + minute;
}

// Building a formatter is slow and the same few timezones come up again and again, so each is built once.
const formatters = new Map<string, Intl.DateTimeFormat>();

function safeFormatter(timeZone: string): Intl.DateTimeFormat {
  const known = formatters.get(timeZone);
  if (known) return known;
  const options = { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' } as const;
  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat('en-GB', { ...options, timeZone });
  } catch {
    formatter = new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'UTC' });
  }
  formatters.set(timeZone, formatter);
  return formatter;
}

function after(moment: Date, minMs: number, maxMs: number, random: () => number): Date {
  return new Date(moment.getTime() + minMs + Math.floor(random() * (maxMs - minMs)));
}
