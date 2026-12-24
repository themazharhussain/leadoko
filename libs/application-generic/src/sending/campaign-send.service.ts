import { DB, type Db } from '@leadoko/dal/db';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { SENDING_STATUSES } from '../leads/lead-rules.js';
import { SuppressionsService } from '../leads/suppressions.service.js';
import { DEFAULT_TIMEZONE } from '../warmup/plan/warmup-facts.service.js';
import { type CampaignSendJob, parseCampaignSendJob } from './campaign-send-job.js';
import { CampaignSendsService, type StoredSend } from './campaign-sends.service.js';
import { followUpDueAt, type SendWindow, safeWindow } from './cold-schedule.js';
import { OutboundEmailsService } from './outbound-emails.service.js';
import { SendService } from './send.service.js';

// Runs one campaign.send job (docs/campaigns.md, Sending): the last checks a step needs right before it goes (not
// early, the campaign still active, the lead still waiting, the address not blocked), then the shared mailbox.send
// flow, then the lead's next step. Only the engine's sender role calls this.

export type CampaignSendOutcome =
  | 'sent'
  | 'failed'
  | 'released'
  | 'skipped'
  | 'already_resolved'
  | 'not_found'
  | 'invalid_job';

/** Thrown when the job fired before the step's due time; the worker puts it back on the queue until then. */
export class TooEarlyError extends Error {
  constructor(readonly dueAt: Date) {
    super(`Due at ${dueAt.toISOString()}`);
  }
}

// Skips that say nothing about the person, only that sending cannot happen now; the step is planned again later.
const RELEASED_SKIPS = new Set(['sending_disabled', 'workspace_paused', 'mailbox_stopped']);
@Injectable()
export class CampaignSendService {
  private readonly logger = new Logger(CampaignSendService.name);

  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly sends: CampaignSendsService,
    private readonly outbound: OutboundEmailsService,
    private readonly sender: SendService,
    private readonly suppressions: SuppressionsService
  ) {}

  async process(payload: unknown, jobId?: string, now = new Date()): Promise<CampaignSendOutcome> {
    const job = parseCampaignSendJob(payload);
    if (!job) {
      this.logger.error({ jobId }, 'campaign.send job is not usable; dropped');
      return 'invalid_job';
    }
    const ids = {
      workspaceId: job.workspaceId,
      campaignId: job.campaignId,
      leadId: job.leadId,
      step: job.step,
    };
    const send = await this.sends.find(ids);
    if (!send) return 'not_found';
    if (send.state !== 'reserved') return 'already_resolved';
    // Never early (docs/followup-rules.md, Timing).
    if (now < send.dueAt) throw new TooEarlyError(send.dueAt);

    const campaign = await this.db.campaign.findFirst({ where: { id: ids.campaignId, workspaceId: ids.workspaceId } });
    if (campaign?.status !== 'active' || campaign.deletedAt) return this.release(send, 'campaign_paused');
    const lead = await this.db.lead.findFirst({ where: { id: ids.leadId, workspaceId: ids.workspaceId } });
    if (!lead || !(SENDING_STATUSES as readonly string[]).includes(lead.status)) return this.skip(send, 'lead_stopped');
    // The do-not-email list, checked again immediately before sending (CLAUDE.md, Sending Safety).
    if (await this.suppressions.blocks(ids.workspaceId, lead.email)) return this.stopSuppressed(send, now);

    const outcome = await this.sender.process({ key: job.key, workspaceId: job.workspaceId }, jobId);
    return this.settle(
      send,
      job,
      { count: campaign.steps.length, offsets: campaign.steps.map((step) => step.offsetDays) },
      safeWindow(campaign.sendWindow),
      outcome,
      now
    );
  }

  private async settle(
    send: StoredSend,
    job: CampaignSendJob,
    steps: { count: number; offsets: number[] },
    window: SendWindow,
    outcome: Awaited<ReturnType<SendService['process']>>,
    now: Date
  ): Promise<CampaignSendOutcome> {
    // A previous attempt may have sent and crashed before this row was updated; the reservation knows.
    const record = await this.outbound.find(job.key, job.workspaceId);
    const mayHaveSent = outcome === 'ambiguous' || record?.state === 'ambiguous';
    if (outcome === 'sent' || (outcome === 'already_resolved' && record?.state === 'sent')) {
      if (!record) return 'not_found';
      const sentAt = record.sentAt ?? now;
      const nextStep = send.step + 1;
      const finished = nextStep >= steps.count;
      const timeZone = await this.timeZoneOf(send.workspaceId);
      const nextDueAt = finished ? undefined : followUpDueAt(sentAt, steps.offsets[nextStep] ?? 0, timeZone, window);
      await this.sends.markSent(
        send,
        { messageId: record.messageId, threadId: record.threadId, sentAt },
        { finished, nextDueAt }
      );
      this.logger.log({ ...this.ids(send), step: send.step }, 'Campaign email sent');
      return 'sent';
    }
    if (outcome === 'skipped') {
      // Sending is off, the workspace is paused or the mailbox stopped: the step is given back and planned again later.
      if (record?.skipReason && RELEASED_SKIPS.has(record.skipReason)) return this.release(send, record.skipReason);
      return this.fail(send, record?.skipReason ?? 'skipped', now);
    }
    if (outcome === 'ambiguous') return this.fail(send, 'unconfirmed', now, true);
    if (outcome === 'failed_safe') return this.fail(send, record?.lastErrorCode ?? 'send_failed', now);
    return this.fail(send, outcome, now, mayHaveSent);
  }

  private async stopSuppressed(send: StoredSend, now: Date): Promise<CampaignSendOutcome> {
    await this.db.lead.updateMany({
      where: { id: send.leadId, workspaceId: send.workspaceId, status: { in: ['queued', 'active'] } },
      data: { status: 'opted_out', stopReason: 'opted_out', stoppedAt: now },
    });
    return this.skip(send, 'suppressed');
  }

  private async skip(send: StoredSend, reason: string): Promise<CampaignSendOutcome> {
    await this.sends.markSkipped(send, reason);
    await this.skipOutbound(send, reason);
    this.logger.log({ ...this.ids(send), reason }, 'Campaign email skipped');
    return 'skipped';
  }

  private async release(send: StoredSend, reason: string): Promise<CampaignSendOutcome> {
    await this.skipOutbound(send, reason);
    await this.sends.release(send);
    this.logger.log({ ...this.ids(send), reason }, 'Campaign email released');
    return 'released';
  }

  private async fail(send: StoredSend, reason: string, now: Date, mayHaveSent = false): Promise<CampaignSendOutcome> {
    await this.sends.markFailed(send, reason, now, mayHaveSent);
    this.logger.warn({ ...this.ids(send), reason }, 'Campaign email failed; lead finished');
    return 'failed';
  }

  private async skipOutbound(send: StoredSend, reason: string): Promise<void> {
    const record = await this.outbound.find(send.outboundKey, send.workspaceId);
    if (record) await this.outbound.markSkipped(record, reason);
  }

  private async timeZoneOf(workspaceId: string): Promise<string> {
    const workspace = await this.db.workspace.findUnique({ where: { id: workspaceId }, select: { timezone: true } });
    return workspace?.timezone ?? DEFAULT_TIMEZONE;
  }

  private ids(send: StoredSend) {
    return { workspaceId: send.workspaceId, campaignId: send.campaignId, leadId: send.leadId };
  }
}
