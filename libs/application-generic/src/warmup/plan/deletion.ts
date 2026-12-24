import { between, diceFor } from '../shared/dice.js';
import { addDays, atLocal, localDay } from '../shared/local-time.js';
import { DELETE_AFTER_DAYS, DELETE_BATCH_MAX } from '../shared/pattern-limits.js';
import type { MailboxProfile } from './profile.js';

// When a warm-up email goes to the bin in the mailbox that holds it (docs/warmup-patterns.md, Spread deletion). Each
// email gets its own day between 20 and 30 days after it arrived and a time inside that mailbox's working hours, so
// deletions never happen all at once or on one shared schedule. Fixed by the email's token, so it never moves.

export function deleteAt(token: string, receivedAt: Date, profile: MailboxProfile, timeZone: string): Date {
  const roll = diceFor(`${token}:delete`);
  const days = Math.floor(between(roll, DELETE_AFTER_DAYS[0], DELETE_AFTER_DAYS[1] + 1));
  const dayKey = addDays(localDay(receivedAt, timeZone).key, days);
  const minute = Math.floor(between(roll, profile.startMinute, profile.endMinute));
  return new Date(atLocal(dayKey, minute, timeZone).getTime() + Math.floor(roll() * 59_000) + 1000);
}

/** The emails due now, oldest first, at most one batch: the rest wait for the next run, a little later. */
export function dueBatch<T extends { deleteAt: Date }>(items: T[], now: Date): T[] {
  return items
    .filter((item) => item.deleteAt <= now)
    .sort((a, b) => a.deleteAt.getTime() - b.deleteAt.getTime())
    .slice(0, DELETE_BATCH_MAX);
}
