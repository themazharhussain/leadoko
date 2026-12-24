import { MAILBOX_ERROR_KEEP_DAYS } from '../sending/limits.js';
import { WARMUP_MESSAGE_KEEP_DAYS } from '../warmup/warmup-retention.js';

const DAY_MS = 86_400_000;

// Support sessions stay a month past their end for investigations; the audit log keeps the permanent record.
export const SUPPORT_SESSION_KEEP_DAYS = 30;

/** The moment before which each kind of row is deleted. Rows carrying their own expiry use `now` itself. */
export function expiryCutoffs(now: Date) {
  const daysAgo = (days: number) => new Date(now.getTime() - days * DAY_MS);
  return {
    invitesExpiredBefore: now,
    contactLocksEndedBefore: now,
    inboundExpiredBefore: now,
    supportSessionsExpiredBefore: daysAgo(SUPPORT_SESSION_KEEP_DAYS),
    mailboxErrorsBefore: daysAgo(MAILBOX_ERROR_KEEP_DAYS),
    warmupMessagesSentBefore: daysAgo(WARMUP_MESSAGE_KEEP_DAYS),
  };
}
