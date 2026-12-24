import { DB, type Db } from '@leadoko/dal/db';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { bounceSuppresses, type Stop, stopFor } from '../leads/lead-rules.js';
import { isOptOutOnly } from '../leads/opt-out-reply.js';
import { SuppressionsService } from '../leads/suppressions.service.js';
import { parseInboundJob } from '../reading/read-jobs.js';
import type { InboundKind } from '../reading/relevance.js';
import { countOnMailboxDay } from '../sending/mailbox-day-count.js';
import { localDay } from '../warmup/shared/local-time.js';
import { parseOutboundKey } from './outbound-key.js';

// What a reply or bounce to a campaign email does (docs/followup-rules.md): the lead's sequence stops the moment
// it arrives, and a dead address goes on the do-not-email list. Reached through inbound.received for every stored
// message; anything not tied to a campaign email is left alone.

export type StopOutcome = 'stopped' | 'not_campaign' | 'already_stopped' | 'not_found' | 'invalid_job';

@Injectable()
export class CampaignStopsService {
  private readonly logger = new Logger(CampaignStopsService.name);

  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly suppressions: SuppressionsService
  ) {}

  async received(payload: unknown, jobId?: string): Promise<StopOutcome> {
    const job = parseInboundJob(payload);
    if (!job) return 'invalid_job';
    const { workspaceId } = job;
    const message = await this.db.inboundMessage.findFirst({
      where: { id: job.inboundId, workspaceId },
      select: { kind: true, outboundKey: true, bounceCause: true, receivedAt: true, mailboxId: true, excerpt: true },
    });
    if (!message) return 'not_found';
    const key = message.outboundKey ? parseOutboundKey(message.outboundKey) : null;
    if (!key) return 'not_campaign';
    const replyStop = stopFor(message.kind as InboundKind);
    if (!replyStop) return 'not_campaign';
    // A reply that only says "STOP" or "remove me" is an opt-out: they go on the do-not-email list for good.
    const optOut = message.kind === 'reply' && isOptOutOnly(message.excerpt ?? undefined);
    const stop: Stop = optOut ? { status: 'opted_out', reason: 'opted_out' } : replyStop;

    const [lead] = await this.db.lead.updateManyAndReturn({
      where: { id: key.leadId, workspaceId, status: { in: ['queued', 'active'] } },
      data: { status: stop.status, stopReason: stop.reason, stoppedAt: message.receivedAt },
      select: { id: true, email: true },
    });
    if (message.kind === 'bounce') await this.countBounce(workspaceId, message.mailboxId, message.receivedAt);
    const email =
      lead?.email ??
      (await this.db.lead.findFirst({ where: { id: key.leadId, workspaceId }, select: { email: true } }))?.email;
    if (email && message.kind === 'bounce' && bounceSuppresses(message.bounceCause ?? undefined)) {
      await this.suppressions.add(workspaceId, email, 'email', 'bounce');
    }
    if (email && optOut) await this.suppressions.add(workspaceId, email, 'email', 'unsubscribe');
    // Whoever writes back is not emailed from any other campaign either: a cold email after a reply looks careless.
    if (email && message.kind === 'reply')
      await this.stopElsewhere(workspaceId, email, key.leadId, stop, message.receivedAt);
    if (!lead) return 'already_stopped';
    // A step reserved but not yet sent is released, so the follow-up never goes after the reply.
    await this.db.campaignSend.updateMany({
      where: { workspaceId, campaignId: key.campaignId, leadId: lead.id, state: 'reserved' },
      data: { state: 'skipped', reason: stop.reason },
    });
    this.logger.log({ jobId, workspaceId, leadId: lead.id, kind: message.kind }, 'Lead stopped');
    return 'stopped';
  }

  /** The same person's sequences in the workspace's other campaigns end too, and any step waiting to go is released. */
  private async stopElsewhere(workspaceId: string, email: string, leadId: string, stop: Stop, at: Date): Promise<void> {
    const others = await this.db.lead.findMany({
      where: { workspaceId, email, id: { not: leadId }, status: { in: ['queued', 'active'] } },
      select: { id: true, campaignId: true },
    });
    if (!others.length) return;
    // Ended as finished, so the other campaign's numbers never count a reply it did not get.
    await this.db.lead.updateMany({
      where: { workspaceId, id: { in: others.map((other) => other.id) }, status: { in: ['queued', 'active'] } },
      data: { status: 'finished', stopReason: stop.reason, stoppedAt: at },
    });
    // By campaign and lead together, so the unique (campaignId, leadId, step) index finds them.
    await this.db.campaignSend.updateMany({
      where: {
        workspaceId,
        state: 'reserved',
        OR: others.map((other) => ({ campaignId: other.campaignId, leadId: other.id })),
      },
      data: { state: 'skipped', reason: stop.reason },
    });
  }

  private async countBounce(workspaceId: string, mailboxId: string, at: Date): Promise<void> {
    await countOnMailboxDay(this.db, { workspaceId, mailboxId, day: localDay(at, 'UTC').key }, 'bounces');
  }
}
