import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { QUEUES } from '../../queues/queue-names.js';
import type { InboundPlacement } from '../../reading/placement.js';
import { parseInboundJob } from '../../reading/read-jobs.js';
import { seedActJobOptions } from './seed-act-job.js';
import { planSeedActions } from './seed-plan.js';
import { SeedRecordsService, type WarmupInbound } from './seed-records.service.js';
import { WarmupReplyService } from './warmup-reply.service.js';

export type ReceivedOutcome = 'planned' | 'not_warmup' | 'not_found' | 'invalid_job';

/**
 * Handles inbound.received for a warm-up email reaching a seed: plans what the seed does with it (warmup.md §4) and
 * queues each action on seed.act for the sender role. Runs in the worker role; it never talks to a mail provider.
 */
@Injectable()
export class SeedPlannerService {
  private readonly logger = new Logger(SeedPlannerService.name);

  constructor(
    private readonly records: SeedRecordsService,
    @InjectQueue(QUEUES.SEED_ACT) private readonly seedAct: Queue,
    private readonly replies: WarmupReplyService
  ) {}

  async received(payload: unknown, jobId?: string, now = new Date(), random = Math.random): Promise<ReceivedOutcome> {
    const job = parseInboundJob(payload);
    if (!job) {
      this.logger.error({ jobId }, 'Inbound job has no usable message; dropped');
      return 'invalid_job';
    }
    const inbound = await this.records.find(job.workspaceId, job.inboundId);
    // Expired with its warm-up email, or the mailbox's stored mail was deleted: nothing left to act on.
    if (!inbound) return 'not_found';
    if (inbound.kind !== 'warmup_received' || !inbound.warmupToken) return 'not_warmup';

    // A stored plan is reused, so announcing the message again queues the same actions at the same times. A plan an
    // older release stored (rescue, read, file; maybe "ignored") runs as it was planned.
    const plan =
      inbound.seedPlan ??
      (await this.records.savePlan(
        inbound,
        planSeedActions({
          placement: inbound.placement as InboundPlacement,
          now,
          mailboxId: String(inbound.mailboxId),
          random,
          ...(await this.records.planFacts(inbound)),
        }),
        now
      ));
    for (const { action, at } of plan.actions) {
      await this.seedAct.add(
        'act',
        { workspaceId: job.workspaceId, inboundId: job.inboundId, action },
        seedActJobOptions(job.inboundId, action, at.getTime() - now.getTime())
      );
    }
    // On its delete date it goes to the bin, and sometimes it is answered first (docs/warmup-patterns.md).
    await this.queueBin(job, inbound, now);
    await this.replies.maybeReply(inbound, now);
    this.logger.log(
      {
        jobId,
        ...job,
        neglected: plan.neglected ?? plan.ignored ?? false,
        actions: plan.actions.map((planned) => planned.action),
      },
      'Seed actions planned'
    );
    return 'planned';
  }

  /** The bin action on the email's delete date, once; the job id is fixed, so announcing it again adds nothing. */
  private async queueBin(job: { workspaceId: string; inboundId: string }, inbound: WarmupInbound, now: Date) {
    const deleteAt = (await this.records.receivedWarmup(inbound))?.deleteAt;
    if (!deleteAt) return;
    await this.seedAct.add(
      'act',
      { workspaceId: job.workspaceId, inboundId: job.inboundId, action: 'bin' },
      seedActJobOptions(job.inboundId, 'bin', Math.max(0, deleteAt.getTime() - now.getTime()))
    );
  }
}
