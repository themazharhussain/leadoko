import { CampaignStopsService } from '@leadoko/application-generic/campaigns/campaign-stops.service';
import { QUEUES } from '@leadoko/application-generic/queues/queue-names';
import { BounceAiService } from '@leadoko/application-generic/reading/bounce-ai.service';
import { READ_EVERY_MS, READER_CONCURRENCY } from '@leadoko/application-generic/reading/limits';
import { PollPlanner } from '@leadoko/application-generic/reading/poll-planner.service';
import { ReadService } from '@leadoko/application-generic/reading/read.service';
import { parseInboundJob } from '@leadoko/application-generic/reading/read-jobs';
import { ReplyLabelsService } from '@leadoko/application-generic/replies/reply-labels.service';
import { SeedPlannerService } from '@leadoko/application-generic/warmup/seed/seed-planner.service';
import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import type { Job, Queue } from 'bullmq';
import { EngineWorkers } from './engine-workers.js';

/**
 * Reading new mail (docs/reading.md): the scheduler plans one mailbox.poll per mailbox each slot, the sender role
 * reads (the only code that talks to a mail provider), and inbound.received plans the seed actions for a warm-up email (the worker role).
 * bounce.classify asks Claude the cause of a bounce the word lists could not place (worker role, one at a time).
 * reply.classify asks Claude what a reply to a campaign email wants (docs/replies.md, Labels; worker role, one at a time).
 */
@Injectable()
export class PollJobs implements OnApplicationBootstrap {
  private readonly logger = new Logger(PollJobs.name);

  constructor(
    private readonly reads: ReadService,
    private readonly planner: PollPlanner,
    private readonly seedPlanner: SeedPlannerService,
    private readonly bounceAi: BounceAiService,
    private readonly stops: CampaignStopsService,
    private readonly replyLabels: ReplyLabelsService,
    private readonly workers: EngineWorkers,
    @InjectQueue(QUEUES.MAILBOX_POLL_PLAN) private readonly planQueue: Queue
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (this.workers.has('scheduler')) {
      // One schedule in Valkey, keyed by id, so any number of engines plan each slot exactly once.
      await this.planQueue.upsertJobScheduler('poll-plan', { every: READ_EVERY_MS }, { name: 'plan' });
      this.workers.start(QUEUES.MAILBOX_POLL_PLAN, () => this.plan());
    }
    if (this.workers.has('sender')) {
      this.workers.start(QUEUES.MAILBOX_POLL, (job) => this.reads.process(job.data, job.id), READER_CONCURRENCY);
    }
    if (this.workers.has('worker')) {
      this.workers.start(QUEUES.INBOUND_RECEIVED, (job) => this.received(job));
      // One at a time keeps the paid calls well inside Anthropic's rate limit.
      this.workers.start(QUEUES.BOUNCE_CLASSIFY, (job) => this.bounceAi.process(job.data, job.id));
      this.workers.start(QUEUES.REPLY_CLASSIFY, (job) => this.replyLabels.process(job.data, job.id));
    }
  }

  private async plan(): Promise<void> {
    const planned = await this.planner.planAll();
    this.logger.log({ planned }, 'Mailbox checks planned');
  }

  // A warm-up email reaching a seed plans its seed actions; a reply or bounce to a campaign email stops that lead,
  // and a reply is then labelled. The sequence stops first, so a slow or failed label never delays it.
  private async received(job: Job): Promise<void> {
    const outcome = await this.seedPlanner.received(job.data, job.id);
    if (outcome !== 'not_warmup') return;
    const stop = await this.stops.received(job.data, job.id);
    const label = await this.replyLabels.received(job.data);
    this.logger.debug({ jobId: job.id, ...parseInboundJob(job.data), stop, label }, 'Inbound message received');
  }
}
