import { DB, type Db, isUniqueViolation, type OutboundEmailRecord } from '@leadoko/dal/db';
import { Inject, Injectable } from '@nestjs/common';
import { acrossWorkspaces } from '../db/tenancy.js';
import { AppError } from '../errors/error-codes.js';
import { mintMessageId } from './compose.js';
import { countOnMailboxDay } from './mailbox-day-count.js';
import { type OutboundEmail, outboundEmailSchema, type SentEmail } from './outbound-email.js';
import type { OutboundPurpose } from './outbound-email.schema.js';
import {
  claimableFilter,
  expiredFilter,
  type FailureOutcome,
  holdsDailySlotFilter,
  outcomeAfterFailure,
  stuckSendingFilter,
} from './reservation-state.js';
import type { SendFailure } from './send-errors.js';

// The reservations behind every email we send (CLAUDE.md, Send Outcome Loop). Each method is one atomic
// conditional update; no transactions.

export type OutboundRecord = OutboundEmailRecord;

export type ReserveInput = {
  workspaceId: string;
  mailboxId: string;
  key: string;
  purpose: OutboundPurpose;
  day: string;
  email: OutboundEmail;
  // An email that has not gone by then is dropped instead of sent late.
  sendBy?: Date;
};

const DAY = /^\d{4}-\d{2}-\d{2}$/;
// Real warm-up emails only: the dev test tool reserves under "warmup-test:" and is nobody's warm-up.
const WARMUP_KEY_PREFIX = 'warmup:';

@Injectable()
export class OutboundEmailsService {
  constructor(@Inject(DB) private readonly db: Db) {}

  /** Reserves one email under the caller's key. 'duplicate' means another attempt owns it: send nothing. */
  async reserve(input: ReserveInput): Promise<'reserved' | 'duplicate'> {
    const email = outboundEmailSchema.parse(input.email);
    if (!DAY.test(input.day)) throw new AppError('VALIDATION_FAILED', 'day must be YYYY-MM-DD');
    // The mailbox must belong to the same workspace as the reservation, or the send could use another's inbox.
    const mailbox = await this.db.mailbox.findFirst({
      where: { id: input.mailboxId, workspaceId: input.workspaceId },
      select: { address: true },
    });
    if (!mailbox) throw new AppError('NOT_FOUND');
    try {
      await this.db.outboundEmailRecord.create({
        data: {
          workspaceId: input.workspaceId,
          mailboxId: input.mailboxId,
          key: input.key,
          purpose: input.purpose,
          day: input.day,
          message: email,
          messageId: mintMessageId(mailbox.address),
          sendBy: input.sendBy ?? null,
        },
      });
      return 'reserved';
    } catch (error) {
      if (isUniqueViolation(error)) return 'duplicate';
      throw error;
    }
  }

  /** The reservation a job names. A job from before workspace ids were carried is found by its unique key alone. */
  async find(key: string, workspaceId?: string): Promise<OutboundRecord | null> {
    if (workspaceId) return this.db.outboundEmailRecord.findFirst({ where: { key, workspaceId } });
    return acrossWorkspaces('a send job names its reservation by unique key', () =>
      this.db.outboundEmailRecord.findFirst({ where: { key } })
    );
  }

  /** Takes the reservation for one attempt. Null when another attempt has it or it is already resolved. */
  async claim(record: OutboundRecord, node: string, now = new Date()): Promise<OutboundRecord | null> {
    const [claimed] = await this.db.outboundEmailRecord.updateManyAndReturn({
      where: { id: record.id, workspaceId: record.workspaceId, ...claimableFilter() },
      data: { state: 'sending', claimedBy: node, claimedAt: now, attempts: { increment: 1 } },
    });
    return claimed ?? null;
  }

  async markSent(record: OutboundRecord, sent: SentEmail, now = new Date()): Promise<void> {
    const result = await this.db.outboundEmailRecord.updateMany({
      // An attempt the reclaimer already called ambiguous did go out after all; the provider's answer wins.
      where: { id: record.id, workspaceId: record.workspaceId, state: { in: ['sending', 'ambiguous'] } },
      data: {
        state: 'sent',
        sentAt: now,
        resolvedAt: now,
        providerMessageId: sent.providerMessageId,
        ...(sent.messageId ? { messageId: sent.messageId } : {}),
        ...(sent.threadId ? { threadId: sent.threadId } : {}),
        lastErrorCode: null,
      },
    });
    // Only the update that first proved the email sent counts it, so a retry or a late stamp never counts twice.
    if (result.count && isWarmupEmail(record)) await this.countWarmupSent(record);
  }

  // The mailbox's day row is what the admin series and the portal read for warm-up sent (campaign sends count
  // their own row in CampaignSendsService.markSent).
  private async countWarmupSent(record: OutboundRecord): Promise<void> {
    await countOnMailboxDay(this.db, record, 'warmupSent');
  }

  async markFailed(record: OutboundRecord, failure: SendFailure, now = new Date()): Promise<FailureOutcome> {
    const outcome = outcomeAfterFailure(failure.kind, record.attempts);
    await this.db.outboundEmailRecord.updateMany({
      where: { id: record.id, workspaceId: record.workspaceId, state: 'sending' },
      data: {
        state: outcome.state,
        canRetry: outcome.canRetry,
        lastErrorCode: failure.code,
        ...(outcome.canRetry ? {} : { resolvedAt: now }),
      },
    });
    return outcome;
  }

  /** Resolves a reservation that will not be sent. Never one that is mid-send or already resolved. */
  async markSkipped(record: OutboundRecord, reason: string, now = new Date()): Promise<void> {
    await this.db.outboundEmailRecord.updateMany({
      where: { id: record.id, workspaceId: record.workspaceId, state: { in: ['reserved', 'failed_safe'] } },
      data: { state: 'skipped', canRetry: false, skipReason: reason, resolvedAt: now },
    });
  }

  async recordMessageId(record: OutboundRecord, messageId: string): Promise<void> {
    await this.db.outboundEmailRecord.updateMany({
      where: { id: record.id, workspaceId: record.workspaceId },
      data: { messageId },
    });
  }

  /** How many of the mailbox's daily allowance this day's reservations use (CLAUDE.md, daily counters). */
  async dailyCount(workspaceId: string, mailboxId: string, day: string): Promise<number> {
    return this.db.outboundEmailRecord.count({ where: { workspaceId, mailboxId, day, ...holdsDailySlotFilter() } });
  }

  /** Resolves what a crashed engine or exhausted job left behind. Never sends anything itself. */
  async reclaim(now = new Date()): Promise<{ ambiguous: number; expired: number }> {
    return acrossWorkspaces('the reclaimer resolves stuck reservations in every workspace', async () => {
      const stuck = await this.db.outboundEmailRecord.updateMany({
        where: stuckSendingFilter(now),
        data: { state: 'ambiguous', canRetry: false, lastErrorCode: 'MAILBOX_SEND_UNCONFIRMED', resolvedAt: now },
      });
      const expired = await this.db.outboundEmailRecord.updateMany({
        where: expiredFilter(now),
        data: { state: 'skipped', canRetry: false, skipReason: 'expired', resolvedAt: now },
      });
      return { ambiguous: stuck.count, expired: expired.count };
    });
  }
}

function isWarmupEmail(record: OutboundRecord): boolean {
  return record.purpose === 'warmup' && record.key.startsWith(WARMUP_KEY_PREFIX);
}
