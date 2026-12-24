import type { Prisma } from '@leadoko/dal/db';
import { RESERVATION_EXPIRES_AFTER_MS, SEND_MAX_ATTEMPTS, SENDING_STUCK_AFTER_MS } from './limits.js';
import type { OutboundState } from './outbound-email.schema.js';
import type { SendFailureKind } from './send-errors.js';

// Every move a reservation can make, as pure rules (docs/sending.md, Reservation states). The service turns them
// into single atomic updates, so two engines can never both move the same reservation.

export type FailureOutcome = { state: Extract<OutboundState, 'failed_safe' | 'ambiguous'>; canRetry: boolean };

/** Where a reservation goes after a failed attempt. `attempts` already counts the attempt that failed. */
export function outcomeAfterFailure(kind: SendFailureKind, attempts: number): FailureOutcome {
  // It may have gone, so it is never sent again automatically.
  if (kind === 'ambiguous') return { state: 'ambiguous', canRetry: false };
  if (kind === 'not_sent' && attempts < SEND_MAX_ATTEMPTS) return { state: 'failed_safe', canRetry: true };
  return { state: 'failed_safe', canRetry: false };
}

type RecordWhere = Prisma.OutboundEmailRecordWhereInput;

/** Reservations an attempt may take: never sent, and either untried or failed safely with tries left. */
export function claimableFilter(): RecordWhere {
  return {
    state: { in: ['reserved', 'failed_safe'] },
    canRetry: true,
    attempts: { lt: SEND_MAX_ATTEMPTS },
  };
}

/** In flight for longer than any send can take: the engine died mid-call, so the email may have gone. */
export function stuckSendingFilter(now: Date): RecordWhere {
  return { state: 'sending', claimedAt: { lte: new Date(now.getTime() - SENDING_STUCK_AFTER_MS) } };
}

/** Waiting so long that no job will finish it. It was never handed to a provider, so it is skipped, not sent. */
export function expiredFilter(now: Date): RecordWhere {
  return {
    state: { in: ['reserved', 'failed_safe'] },
    canRetry: true,
    createdAt: { lte: new Date(now.getTime() - RESERVATION_EXPIRES_AFTER_MS) },
  };
}

/**
 * Reservations that use up a mailbox's daily allowance. Anything that may have gone counts; only ones that
 * provably never went and never will (skipped, or a final safe failure) give their slot back.
 */
export function holdsDailySlotFilter(): RecordWhere {
  return {
    OR: [{ state: { in: ['reserved', 'sending', 'sent', 'ambiguous'] } }, { state: 'failed_safe', canRetry: true }],
  };
}

/** Whether an email with a deadline missed it: a warm-up email sent hours late would show the engine was down. */
export function missedItsWindow(record: { sendBy?: Date | null }, now: Date): boolean {
  return Boolean(record.sendBy && now > record.sendBy);
}

/** Whether an attempt may still be made on a reservation in this state. */
export function isClaimable(record: { state: string; canRetry: boolean; attempts: number }): boolean {
  return (
    (record.state === 'reserved' || record.state === 'failed_safe') &&
    record.canRetry &&
    record.attempts < SEND_MAX_ATTEMPTS
  );
}
