import { DB, type Db } from '@leadoko/dal/db';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { isWorkspacePaused } from '../workspaces/workspace-pause.js';
import { type MailAdapters, pickAdapter, type SendContext } from './adapters/adapter.js';
import { SEND_COOL_DOWN_MS } from './limits.js';
import { type OutboundEmail, outboundEmailSchema } from './outbound-email.js';
import { OutboundEmailsService, type OutboundRecord } from './outbound-emails.service.js';
import { isClaimable, missedItsWindow } from './reservation-state.js';
import { SendFailure } from './send-errors.js';
import { parseSendJob } from './send-job.js';
import { type LeasedMailbox, SenderMailboxesService } from './sender-mailboxes.service.js';

export const MAIL_ADAPTERS = Symbol('MAIL_ADAPTERS');

export type SendOutcome =
  | 'sent'
  | 'failed_safe'
  | 'ambiguous'
  | 'skipped'
  | 'already_resolved'
  | 'not_found'
  | 'invalid_job';

/** Thrown after a failure proven not to have sent, so the queue tries the job again after its backoff. */
export class RetryLaterError extends Error {}

/** The mailbox is cooling down after a "slow down"; the worker puts the job back until then. Not an attempt. */
export class MailboxCoolingError extends Error {
  constructor(readonly until: Date) {
    super(`Mailbox cooling down until ${until.toISOString()}`);
  }
}

/**
 * Runs one mailbox.send job: reservation → lease → claim → provider → resolved, exactly once
 * (docs/sending.md). Only the engine's sender role calls this.
 */
@Injectable()
export class SendService {
  private readonly logger = new Logger(SendService.name);
  private readonly node: string;

  constructor(
    private readonly outbound: OutboundEmailsService,
    private readonly mailboxes: SenderMailboxesService,
    @Inject(MAIL_ADAPTERS) private readonly adapters: MailAdapters,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(DB) private readonly db: Db
  ) {
    this.node = config.ENGINE_NODE_ID;
  }

  async process(payload: unknown, jobId?: string): Promise<SendOutcome> {
    const job = parseSendJob(payload);
    if (!job) {
      this.logger.error({ jobId }, 'Send job has no usable reservation key; dropped');
      return 'invalid_job';
    }
    const record = await this.outbound.find(job.key, job.workspaceId);
    if (!record) return 'not_found';
    // Already sent, being sent, or given up: sending again could email the person twice.
    if (!isClaimable(record)) return 'already_resolved';
    if (this.config.SENDING_DISABLED) return this.skip(record, 'sending_disabled');
    // Paused by staff: checked here too, so an email queued just before the pause never goes.
    if (await isWorkspacePaused(this.db, record.workspaceId)) return this.skip(record, 'workspace_paused');
    if (missedItsWindow(record, new Date())) return this.skip(record, 'missed_window');
    // Checked before the lease, so a held email changes nothing and costs no attempt.
    const coolingUntil = await this.mailboxes.coolingUntil(record);
    if (coolingUntil) throw new MailboxCoolingError(coolingUntil);

    const mailbox = await this.mailboxes.lease(record, this.node);
    if (!mailbox) return this.skip(record, 'mailbox_gone');
    if (this.mailboxes.isStopped(mailbox)) return this.skip(record, 'mailbox_stopped');

    const email = outboundEmailSchema.safeParse(record.message);
    if (!email.success) return this.skip(record, 'invalid_message');

    const claimed = await this.outbound.claim(record, this.node);
    if (!claimed) return 'already_resolved';
    return this.attempt(claimed, mailbox, email.data, jobId);
  }

  private async attempt(
    record: OutboundRecord,
    mailbox: LeasedMailbox,
    email: OutboundEmail,
    jobId?: string
  ): Promise<SendOutcome> {
    const ids = { jobId, workspaceId: record.workspaceId, mailboxId: mailbox.id, key: record.key };
    try {
      const adapter = pickAdapter(this.adapters, mailbox);
      const sent = await adapter.send(this.contextFor(record, mailbox), email, record.messageId);
      await this.outbound.markSent(record, sent);
      this.logger.log({ ...ids, attempt: record.attempts }, 'Email sent');
      return 'sent';
    } catch (error) {
      return this.handleFailure(record, mailbox, toSendFailure(error), ids);
    }
  }

  private async handleFailure(
    record: OutboundRecord,
    mailbox: LeasedMailbox,
    failure: SendFailure,
    ids: Record<string, string | undefined>
  ): Promise<SendOutcome> {
    const outcome = await this.outbound.markFailed(record, failure);
    await this.mailboxes.recordError(mailbox, failure, record.key);
    if (failure.kind === 'auth_failed') await this.mailboxes.markAuthFailed(mailbox);
    if (failure.slowDown) await this.mailboxes.coolDown(mailbox, new Date(Date.now() + SEND_COOL_DOWN_MS));
    // The provider's words go to mailbox_errors only; the log carries the code and the ids.
    this.logger.warn({ ...ids, code: failure.code, kind: failure.kind, attempt: record.attempts }, 'Send failed');
    if (outcome.canRetry) throw new RetryLaterError(`${failure.code} on attempt ${record.attempts}`);
    return outcome.state;
  }

  private contextFor(record: OutboundRecord, mailbox: LeasedMailbox): SendContext {
    return {
      mailbox,
      openSecret: () => this.mailboxes.openSecret(mailbox),
      saveSecret: (secret) => this.mailboxes.saveSecret(mailbox, secret),
      reloadSecret: () => this.mailboxes.reloadSecret(mailbox),
      recordMessageId: (messageId) => this.outbound.recordMessageId(record, messageId),
    };
  }

  private async skip(record: OutboundRecord, reason: string): Promise<SendOutcome> {
    await this.outbound.markSkipped(record, reason);
    this.logger.log({ workspaceId: record.workspaceId, key: record.key, reason }, 'Send skipped');
    return 'skipped';
  }
}

// Anything an adapter did not classify is unknown, and an unknown failure may have sent the email.
function toSendFailure(error: unknown): SendFailure {
  if (error instanceof SendFailure) return error;
  return new SendFailure('ambiguous', 'Unexpected error during send', error instanceof Error ? error.name : 'unknown');
}
