import { Inject, Injectable, Logger } from '@nestjs/common';
import type { AppConfig } from '../../config/config.js';
import { APP_CONFIG } from '../../config/config.module.js';
import {
  type ActionContext,
  type ActionTarget,
  type MailActionSets,
  type MailActions,
  pickActions,
} from '../../reading/actions/mail-actions.js';
import { SendFailure } from '../../sending/send-errors.js';
import { type LeasedMailbox, SenderMailboxesService } from '../../sending/sender-mailboxes.service.js';
import { parseSeedActJob, type SeedActJob } from './seed-act-job.js';
import type { SeedAction, SeedActionResult } from './seed-plan.js';
import { SeedRecordsService, type WarmupInbound } from './seed-records.service.js';

export const MAIL_ACTIONS = Symbol('MAIL_ACTIONS');

export type SeedActOutcome = SeedActionResult | 'already_recorded' | 'auth_failed' | 'mailbox_gone' | 'invalid_job';

/** Where the job is in its retries: the last attempt records a failure instead of asking for another. */
export type AttemptInfo = { jobId?: string; attempt: number; maxAttempts: number };

/** Thrown after a failure that may pass (a provider blip), so the queue tries the action again after its backoff. */
export class SeedActLaterError extends Error {}

const METHOD: Record<SeedAction, keyof MailActions> = {
  rescue: 'rescue',
  read: 'markRead',
  file: 'file',
  important: 'markImportant',
  star: 'star',
  bin: 'bin',
};

/**
 * Runs one seed.act job: one action on one warm-up email a seed received, under the seed mailbox's lease
 * (docs/reading.md, Seed actions). Only the engine's sender role calls this, because only it talks to providers.
 */
@Injectable()
export class SeedActionService {
  private readonly logger = new Logger(SeedActionService.name);
  private readonly node: string;

  constructor(
    private readonly records: SeedRecordsService,
    private readonly mailboxes: SenderMailboxesService,
    @Inject(MAIL_ACTIONS) private readonly actions: MailActionSets,
    @Inject(APP_CONFIG) config: AppConfig
  ) {
    this.node = config.ENGINE_NODE_ID;
  }

  async process(payload: unknown, attempt: AttemptInfo): Promise<SeedActOutcome> {
    const job = parseSeedActJob(payload);
    if (!job) {
      this.logger.error({ jobId: attempt.jobId }, 'Seed action job is not usable; dropped');
      return 'invalid_job';
    }
    const inbound = await this.records.find(job.workspaceId, job.inboundId);
    // Only a stored warm-up email, identified by our token, is ever acted on.
    if (!inbound?.warmupToken || inbound.kind !== 'warmup_received') return 'not_found';
    // Each action is recorded once; running the job again changes nothing.
    if (inbound.seedActions?.[job.action]) return 'already_recorded';
    // Rescue first, then file: filing an email still in spam would find it not in the inbox. Until the last attempt,
    // a file job that finds a planned rescue not yet recorded tries again after its backoff.
    if (waitsForRescue(inbound, job.action) && attempt.attempt < attempt.maxAttempts) {
      throw new SeedActLaterError('Filing waits for the rescue');
    }

    const earlier = await this.alreadyOnWarmup(inbound, job.action);
    if (earlier) return this.finish(inbound, job.action, earlier);

    const mailbox = await this.mailboxes.lease(inbound, this.node);
    if (!mailbox) return 'mailbox_gone';
    if (this.mailboxes.isStopped(mailbox)) return this.finish(inbound, job.action, 'skipped');

    const ids = { jobId: attempt.jobId, workspaceId: job.workspaceId, mailboxId: mailbox.id, action: job.action };
    try {
      const actions = pickActions(this.actions, mailbox);
      const folderName = await this.records.folderFor(inbound);
      const outcome = await actions[METHOD[job.action]](this.contextFor(mailbox), targetOf(inbound, folderName));
      if (outcome.result === 'done') await this.records.recordOnWarmup(inbound, job.action);
      await this.records.recordOutcome(inbound, job.action, outcome.result, outcome.imap);
      this.logger.log({ ...ids, result: outcome.result }, 'Seed action finished');
      return outcome.result;
    } catch (error) {
      return this.handleFailure(inbound, job, mailbox, toActionFailure(error), { ...ids, ...attempt });
    }
  }

  // The client's warm-up record already shows this done (for instance by a second record of the same email).
  private async alreadyOnWarmup(inbound: WarmupInbound, action: SeedAction): Promise<SeedActionResult | undefined> {
    const state = await this.records.warmupState(inbound);
    if (!state) return 'skipped';
    if (action === 'rescue' && state.rescued) return 'already_done';
    if (action === 'read' && state.opened) return 'already_done';
    return undefined;
  }

  private async finish(inbound: WarmupInbound, action: SeedAction, result: SeedActionResult) {
    await this.records.recordOutcome(inbound, action, result);
    return result;
  }

  private async handleFailure(
    inbound: WarmupInbound,
    job: SeedActJob,
    mailbox: LeasedMailbox,
    failure: SendFailure,
    context: AttemptInfo & Record<string, unknown>
  ): Promise<SeedActOutcome> {
    const code = failure.kind === 'auth_failed' ? 'MAILBOX_AUTH_FAILED' : 'WARMUP_ACTION_FAILED';
    await this.mailboxes.recordProviderError(mailbox, failure, code, 'warmup_action');
    // The provider's words go to mailbox_errors only; the log carries the code and the ids.
    this.logger.warn(
      { jobId: context.jobId, mailboxId: mailbox.id, action: job.action, code, kind: failure.kind },
      'Seed action failed'
    );
    if (failure.kind === 'auth_failed') {
      await this.mailboxes.markAuthFailed(mailbox);
      await this.records.recordOutcome(inbound, job.action, 'failed');
      return 'auth_failed';
    }
    // A definite refusal gets the same answer every time, and the last attempt gives up; both are recorded.
    if (failure.kind === 'rejected' || context.attempt >= context.maxAttempts) {
      return this.finish(inbound, job.action, 'failed');
    }
    throw new SeedActLaterError(`${code}: ${failure.message}`);
  }

  private contextFor(mailbox: LeasedMailbox): ActionContext {
    return {
      mailbox,
      openSecret: () => this.mailboxes.openSecret(mailbox),
      saveSecret: (secret) => this.mailboxes.saveSecret(mailbox, secret),
      reloadSecret: () => this.mailboxes.reloadSecret(mailbox),
    };
  }
}

function waitsForRescue(inbound: WarmupInbound, action: SeedAction): boolean {
  if (action !== 'file' || inbound.seedActions?.rescue) return false;
  return inbound.seedPlan?.actions.some((planned) => planned.action === 'rescue') ?? false;
}

function targetOf(inbound: WarmupInbound, folderName?: string): ActionTarget {
  return {
    providerMessageId: inbound.providerMessageId,
    warmupToken: inbound.warmupToken ?? '',
    messageId: inbound.messageId ?? undefined,
    imapFolder: inbound.imapFolder ?? undefined,
    imapUid: inbound.imapUid ?? undefined,
    folderName,
  };
}

// Anything an action did not classify is retried: the actions check the message's state first, so a retry is safe.
function toActionFailure(error: unknown): SendFailure {
  if (error instanceof SendFailure) return error;
  return new SendFailure(
    'not_sent',
    'Unexpected error in a seed action',
    error instanceof Error ? error.name : 'unknown'
  );
}
