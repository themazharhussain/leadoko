import { between, diceFor } from '../shared/dice.js';
import { atLocal } from '../shared/local-time.js';
import {
  SCHEDULE_BURST_CHANCE,
  SCHEDULE_BURST_GAP_MINUTES,
  SCHEDULE_EVENING_MINUTES,
  SCHEDULE_EVENING_SHARE,
  SCHEDULE_FIRST_HOUR_WEIGHT,
  SCHEDULE_LUNCH_WEIGHT,
  SCHEDULE_MIN_GAP_MINUTES,
} from '../shared/pattern-limits.js';
import type { MailboxProfile } from './profile.js';

// When in the day each warm-up email goes (docs/warmup-patterns.md, Scheduler): inside this mailbox's own hours, slower
// in its first hour and much slower at lunch, some evening mail for people who do that, never on the exact minute or
// second, at least 10 minutes from any other email of this mailbox. Pure and repeatable for a mailbox and a day.

export type ScheduleInput = {
  mailboxId: string;
  dayKey: string;
  timeZone: string;
  profile: MailboxProfile;
  count: number;
  // Planning part-way through the day: nothing is planned before this moment.
  notBefore: Date;
  // Emails this mailbox already sends that day (campaign mail, earlier warm-up), which keep their 10 minutes.
  busy: Date[];
  // Varies the dice when one mailbox gets several separate plans a day (a seed writing to many inboxes).
  key?: string;
  // The health brakes stretch the gap between emails by this (docs/warmup-patterns.md, Health: throttled doubles it).
  spacingFactor?: number;
};

type Window = { from: number; to: number; weight: number };

const MINUTE_MS = 60_000;

export function planSendTimes(input: ScheduleInput): Date[] {
  if (input.count <= 0) return [];
  const roll = diceFor(`${input.mailboxId}:times:${input.dayKey}${input.key ? `:${input.key}` : ''}`);
  const windows = dayWindows(input.profile);
  const times: Date[] = [];
  const taken = [...input.busy];
  const minGapMs = SCHEDULE_MIN_GAP_MINUTES * (input.spacingFactor ?? 1) * MINUTE_MS;
  // A few spare tries: a time that collides is rolled again rather than pushed, so nothing bunches up.
  for (let tries = 0; times.length < input.count && tries < input.count * 20; tries += 1) {
    const at = nextTime(input, windows, times, roll);
    if (!at || at < input.notBefore) continue;
    if (taken.some((other) => Math.abs(other.getTime() - at.getTime()) < minGapMs)) continue;
    times.push(at);
    taken.push(at);
  }
  return times.sort((a, b) => a.getTime() - b.getTime());
}

/** A fresh time in the day, or (now and then) a few minutes after one already chosen, as a person sending in a burst. */
function nextTime(input: ScheduleInput, windows: Window[], times: Date[], roll: () => number): Date | null {
  const second = Math.floor(between(roll, 1, 59)) * 1000;
  if (times.length && roll() < SCHEDULE_BURST_CHANCE) {
    const after = times[Math.floor(roll() * times.length)];
    if (!after) return null;
    const at = new Date(after.getTime() + Math.floor(between(roll, ...SCHEDULE_BURST_GAP_MINUTES)) * MINUTE_MS);
    // Same rule as every other time: never on the exact hour, never on zero seconds.
    at.setUTCSeconds(Math.floor(between(roll, 1, 59)), 0);
    if (at.getUTCMinutes() === 0) at.setUTCMinutes(1);
    const minute = Math.floor((at.getTime() - atLocal(input.dayKey, 0, input.timeZone).getTime()) / MINUTE_MS);
    return windows.some((w) => minute >= w.from && minute < w.to) ? at : null;
  }
  return new Date(atLocal(input.dayKey, pickMinute(windows, roll()), input.timeZone).getTime() + second);
}

/** The day as weighted stretches of minutes: first hour, morning, lunch, afternoon, and evening for some. */
export function dayWindows(profile: MailboxProfile): Window[] {
  const lunchEnd = profile.lunchStartMinute + profile.lunchMinutes;
  const firstHourEnd = Math.min(profile.startMinute + 60, profile.lunchStartMinute);
  const windows: Window[] = [
    { from: profile.startMinute, to: firstHourEnd, weight: SCHEDULE_FIRST_HOUR_WEIGHT },
    { from: firstHourEnd, to: profile.lunchStartMinute, weight: 1 },
    { from: profile.lunchStartMinute, to: lunchEnd, weight: SCHEDULE_LUNCH_WEIGHT },
    { from: lunchEnd, to: profile.endMinute, weight: 1 },
  ];
  if (profile.sendsEvenings) {
    const dayWeight = windows.reduce((sum, w) => sum + (w.to - w.from) * w.weight, 0);
    const [from, to] = SCHEDULE_EVENING_MINUTES;
    windows.push({ from, to, weight: (dayWeight * SCHEDULE_EVENING_SHARE) / (to - from) });
  }
  return windows.filter((w) => w.to > w.from);
}

/** A minute of the day chosen by weight; never on the exact hour, which people rarely hit and schedulers always do. */
function pickMinute(windows: Window[], roll: number): number {
  const total = windows.reduce((sum, w) => sum + (w.to - w.from) * w.weight, 0);
  let left = roll * total;
  for (const w of windows) {
    const size = (w.to - w.from) * w.weight;
    if (left < size) {
      const minute = Math.floor(w.from + left / w.weight);
      return minute % 60 === 0 ? minute + 1 : minute;
    }
    left -= size;
  }
  return (windows.at(-1)?.to ?? 1) - 1;
}
