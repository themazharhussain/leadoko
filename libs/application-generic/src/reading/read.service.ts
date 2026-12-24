import { Inject, Injectable, Logger } from '@nestjs/common';
import type { AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { SendFailure } from '../sending/send-errors.js';
import { type LeasedMailbox, SenderMailboxesService } from '../sending/sender-mailboxes.service.js';
import { InboundIntake, type IntakeCounts } from './inbound-intake.js';
import { READ_MAX_MESSAGES_PER_RUN, READ_MAX_RUN_MS } from './limits.js';
import { parsePollJob } from './read-jobs.js';
import { type MailReaders, pickReader, type ReadContext } from './readers/reader.js';
import { firstReadSince } from './sync-marker.js';

export const MAIL_READERS = Symbol('MAIL_READERS');

export type ReadOutcome = 'read' | 'skipped' | 'auth_failed' | 'failed' | 'mailbox_gone' | 'invalid_job';

/** Thrown after a failure that may pass (a provider blip), so the queue tries the job again after its backoff. */
export class ReadLaterError extends Error {}

type RunCounts = IntakeCounts & { pages: number; restarts: string[]; stoppedEarly: boolean };

/**
 * Runs one mailbox.poll job: lease → reader → store what is ours → move the marker, page by page
 * (docs/sending.md). Only the engine's sender role calls this, because only it talks to mail providers.
 */
@Injectable()
export class ReadService {
  private readonly logger = new Logger(ReadService.name);
  private readonly node: string;

  constructor(
    private readonly mailboxes: SenderMailboxesService,
    private readonly intake: InboundIntake,
    @Inject(MAIL_READERS) private readonly readers: MailReaders,
    @Inject(APP_CONFIG) config: AppConfig
  ) {
    this.node = config.ENGINE_NODE_ID;
  }

  async process(payload: unknown, jobId?: string, now = () => Date.now()): Promise<ReadOutcome> {
    const job = parsePollJob(payload);
    if (!job) {
      this.logger.error({ jobId }, 'Poll job has no usable mailbox; dropped');
      return 'invalid_job';
    }
    const ref = { workspaceId: job.workspaceId, mailboxId: job.mailboxId };
    // Throws LeaseUnavailableError while another engine uses the mailbox; the job retries after its backoff.
    const mailbox = await this.mailboxes.lease(ref, this.node);
    if (!mailbox) return 'mailbox_gone';
    if (this.mailboxes.isStopped(mailbox)) return 'skipped';

    const ids = { jobId, workspaceId: job.workspaceId, mailboxId: job.mailboxId };
    try {
      const counts = await this.readMailbox(mailbox, now);
      // Counts only: nothing about a message that was not ours is ever logged.
      this.logger.log({ ...ids, ...counts }, 'Mailbox read');
      return 'read';
    } catch (error) {
      return this.handleFailure(mailbox, toReadFailure(error), ids);
    }
  }

  private async readMailbox(mailbox: LeasedMailbox, now: () => number): Promise<RunCounts> {
    const reader = pickReader(this.readers, mailbox);
    const deadline = now() + READ_MAX_RUN_MS;
    const counts: RunCounts = { seen: 0, relevant: 0, stored: 0, pages: 0, restarts: [], stoppedEarly: false };
    const context: ReadContext = {
      mailbox,
      sync: mailbox.sync ?? {},
      firstReadSince: firstReadSince(mailbox.connectedAt, new Date(now())),
      openSecret: () => this.mailboxes.openSecret(mailbox),
      saveSecret: (secret) => this.mailboxes.saveSecret(mailbox, secret),
      reloadSecret: () => this.mailboxes.reloadSecret(mailbox),
      remaining: () => (now() >= deadline ? 0 : READ_MAX_MESSAGES_PER_RUN - counts.seen),
    };
    for await (const page of reader.read(context)) {
      // Stored first, marker second: a crash in between reads this page again, and storing is idempotent.
      const handled = await this.intake.handle(mailbox, page);
      counts.seen += handled.seen;
      counts.relevant += handled.relevant;
      counts.stored += handled.stored;
      counts.pages += 1;
      if (page.restarted) counts.restarts.push(page.restarted);
      if (!(await this.mailboxes.saveMarker(mailbox, this.node, page.marker))) {
        // Another engine took the mailbox mid-run; it reads from the last marker we managed to save.
        counts.stoppedEarly = true;
        break;
      }
    }
    return counts;
  }

  private async handleFailure(
    mailbox: LeasedMailbox,
    failure: SendFailure,
    ids: Record<string, string | undefined>
  ): Promise<ReadOutcome> {
    const code = failure.kind === 'auth_failed' ? 'MAILBOX_AUTH_FAILED' : 'MAILBOX_READ_FAILED';
    await this.mailboxes.recordReadError(mailbox, failure, code);
    // The provider's words go to mailbox_errors only; the log carries the code and the ids.
    this.logger.warn({ ...ids, code, kind: failure.kind }, 'Mailbox read failed');
    if (failure.kind === 'auth_failed') {
      await this.mailboxes.markAuthFailed(mailbox);
      return 'auth_failed';
    }
    // A definite refusal (no settings, an unknown connection) gets the same answer every time; the next slot sees it.
    if (failure.kind === 'rejected') return 'failed';
    throw new ReadLaterError(`${code}: ${failure.message}`);
  }
}

// Anything a reader did not classify is retried by the next attempt: reading changes nothing, so it is always safe.
function toReadFailure(error: unknown): SendFailure {
  if (error instanceof SendFailure) return error;
  return new SendFailure('not_sent', 'Unexpected error while reading', error instanceof Error ? error.name : 'unknown');
}
