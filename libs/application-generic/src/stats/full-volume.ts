import type { MailboxStatus } from '../mailboxes/mailbox.schema.js';
import { mailboxRamp } from '../warmup/plan/ramp.js';
import { addDays, localDay } from '../warmup/shared/local-time.js';

// When an inbox reaches full volume (docs/portal.md, Daily limit): the day its own warm-up ramp reaches its ceiling
// (libs/application-generic/src/warmup/plan/ramp.ts). Campaigns start before then, once it is ready (libs/application-generic/src/warmup/plan/readiness.ts).
// Warm-up days are working days, so the count skips weekends. Pure: the caller says how far along the inbox is.

export type FullVolumeInput = {
  mailboxId: string;
  status: MailboxStatus;
  // Working days of warm-up so far (warmup.day).
  rampDays: number;
  // Today in the workspace's timezone.
  today: string;
};

const SATURDAY = 6;
const SUNDAY = 0;

/** The day key `workingDays` weekdays after `today`; zero or fewer is today. */
export function workingDaysAfter(today: string, workingDays: number): string {
  let day = today;
  let left = Math.max(0, Math.ceil(workingDays));
  while (left > 0) {
    day = addDays(day, 1);
    const { weekday } = localDay(new Date(`${day}T12:00:00Z`), 'UTC');
    if (weekday !== SATURDAY && weekday !== SUNDAY) left -= 1;
  }
  return day;
}

/** Working days until this inbox's ramp reaches its ceiling. */
export function daysToCeiling(mailboxId: string, rampDays: number): number {
  const ramp = mailboxRamp(mailboxId);
  return Math.max(0, Math.ceil((ramp.ceiling - ramp.start) / ramp.step) - rampDays);
}

/**
 * The expected day of full volume, or null when it cannot be said: already ready, not yet warming (connected,
 * testing, ageing), or stopped (paused, reconnect) where the date depends on the customer.
 */
export function fullVolumeDay(input: FullVolumeInput): string | null {
  if (input.status !== 'warming') return null;
  return workingDaysAfter(input.today, daysToCeiling(input.mailboxId, input.rampDays));
}
