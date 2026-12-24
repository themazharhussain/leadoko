import { isBankHoliday } from '../warmup/shared/bank-holidays.js';
import { addDays, atLocal, localDay } from '../warmup/shared/local-time.js';
import {
  CAMPAIGN_HOURS_END,
  CAMPAIGN_HOURS_START,
  CAMPAIGN_WEEKDAYS,
  COLD_GAP_MAX_MS,
  COLD_GAP_MIN_MS,
  COLD_MORNING_JITTER_MS,
} from './limits.js';

// When a campaign email may go (warmup.md §6; docs/followup-rules.md, Timing): weekdays 08:00–18:00 local, random
// gaps of at least 10 minutes between sends from one mailbox, and a follow-up never early. A campaign may narrow
// that window (fewer days, later start, earlier stop), never widen it. Pure, so the whole calendar is tested
// without a clock.

const MINUTE_MS = 60_000;

/** The days (JavaScript weekdays) and local hours a campaign sends in. */
export type SendWindow = { days: readonly number[]; fromHour: number; untilHour: number };

/** The widest window allowed (warmup.md §6). A campaign's own window only narrows it. */
export const FULL_WINDOW: SendWindow = {
  days: CAMPAIGN_WEEKDAYS,
  fromHour: CAMPAIGN_HOURS_START,
  untilHour: CAMPAIGN_HOURS_END,
};

/** A campaign's window clamped inside the full one, so a stored window can never widen the safe hours. */
export function safeWindow(window?: SendWindow | null): SendWindow {
  if (!window) return FULL_WINDOW;
  const days = window.days.filter((day) => CAMPAIGN_WEEKDAYS.includes(day));
  const fromHour = Math.max(window.fromHour, CAMPAIGN_HOURS_START);
  const untilHour = Math.min(window.untilHour, CAMPAIGN_HOURS_END);
  return {
    days: days.length ? days : CAMPAIGN_WEEKDAYS,
    fromHour,
    untilHour: untilHour > fromHour ? untilHour : CAMPAIGN_HOURS_END,
  };
}

export function isWorkingDay(dayKey: string, timeZone: string, window: SendWindow = FULL_WINDOW): boolean {
  const weekday = localDay(atLocal(dayKey, 12 * 60, timeZone), timeZone).weekday;
  return window.days.includes(weekday) && !isBankHoliday(dayKey, timeZone);
}

/** Today's sending window in this timezone, as moments. */
export function campaignWindow(
  dayKey: string,
  timeZone: string,
  window: SendWindow = FULL_WINDOW
): { start: Date; end: Date } {
  return {
    start: atLocal(dayKey, window.fromHour * 60, timeZone),
    end: atLocal(dayKey, window.untilHour * 60, timeZone),
  };
}

/** The start of the next working day's window after `from` (strictly later), plus a little jitter. */
export function nextWorkingMorning(
  from: Date,
  timeZone: string,
  random: () => number = Math.random,
  window: SendWindow = FULL_WINDOW
): Date {
  let day = localDay(from, timeZone).key;
  for (let tries = 0; tries < 30; tries += 1) {
    const { start } = campaignWindow(day, timeZone, window);
    if (start > from && isWorkingDay(day, timeZone, window)) {
      return new Date(start.getTime() + Math.floor(random() * COLD_MORNING_JITTER_MS));
    }
    day = addDays(day, 1);
  }
  return from;
}

/**
 * When a follow-up is due: the given number of days after the intro, at the same time of day. A due time on a
 * weekend, a bank holiday or outside the window moves to the next working morning.
 */
export function followUpDueAt(
  sentAt: Date,
  offsetDays: number,
  timeZone: string,
  window: SendWindow = FULL_WINDOW
): Date {
  const due = new Date(sentAt.getTime() + offsetDays * 24 * 60 * MINUTE_MS);
  return inWindow(due, timeZone, window) ? due : nextWorkingMorning(due, timeZone, () => 0, window);
}

/** Whether a moment falls inside the sending window of a working day. */
export function inWindow(moment: Date, timeZone: string, window: SendWindow = FULL_WINDOW): boolean {
  const day = localDay(moment, timeZone).key;
  const { start, end } = campaignWindow(day, timeZone, window);
  return isWorkingDay(day, timeZone, window) && moment >= start && moment < end;
}

export type SlotPlan = {
  now: Date;
  timeZone: string;
  // The latest send already planned or made from this mailbox, so the gap rule holds across planner runs.
  lastSendAt?: Date;
  // Warm-up emails the same mailbox sends today: a campaign email keeps the same gap from them (CLAUDE.md, Sending
  // Safety "at least 10 minutes between any two sends from one mailbox").
  busy?: Date[];
  count: number;
  random?: () => number;
  // The campaign's own days and hours; the full window when it has none.
  window?: SendWindow;
};

/**
 * Up to `count` send moments from now until the window closes today, each at least COLD_GAP_MIN_MS after the one
 * before, with a random extra wait, and at least COLD_GAP_MIN_MS from any warm-up email the mailbox sends. Nothing
 * before the window opens, nothing after it closes.
 */
export function planSlots(plan: SlotPlan): Date[] {
  const random = plan.random ?? Math.random;
  const window = plan.window ?? FULL_WINDOW;
  const day = localDay(plan.now, plan.timeZone).key;
  if (!isWorkingDay(day, plan.timeZone, window)) return [];
  const { start, end } = campaignWindow(day, plan.timeZone, window);
  let at = latest(plan.now, start);
  if (plan.lastSendAt) at = latest(at, new Date(plan.lastSendAt.getTime() + randomGap(random)));
  const busy = [...(plan.busy ?? [])].sort((a, b) => a.getTime() - b.getTime());
  const slots: Date[] = [];
  while (slots.length < plan.count) {
    at = clearOf(at, busy);
    if (at >= end) break;
    slots.push(at);
    at = new Date(at.getTime() + randomGap(random));
  }
  return slots;
}

/** The moment, moved past any warm-up email closer to it than the gap; moving it can bring the next one close. */
function clearOf(moment: Date, busy: Date[]): Date {
  let at = moment;
  for (const taken of busy) {
    if (Math.abs(at.getTime() - taken.getTime()) < COLD_GAP_MIN_MS) at = new Date(taken.getTime() + COLD_GAP_MIN_MS);
  }
  return at;
}

/** The mailbox's local day a send at this moment counts against. */
export function sendDay(moment: Date, timeZone: string): string {
  return localDay(moment, timeZone).key;
}

function randomGap(random: () => number): number {
  return COLD_GAP_MIN_MS + Math.floor(random() * (COLD_GAP_MAX_MS - COLD_GAP_MIN_MS));
}

function latest(a: Date, b: Date): Date {
  return a > b ? a : b;
}
