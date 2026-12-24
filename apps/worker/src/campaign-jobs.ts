import { LeadsService } from '@leadoko/application-generic/leads/leads.service';
import { QUEUES } from '@leadoko/application-generic/queues/queue-names';
import { CampaignPlannerService } from '@leadoko/application-generic/sending/campaign-planner.service';
import { CampaignSendService, TooEarlyError } from '@leadoko/application-generic/sending/campaign-send.service';
import { CAMPAIGN_PLAN_EVERY_MS, SENDER_CONCURRENCY } from '@leadoko/application-generic/sending/limits';
import { MailboxCoolingError } from '@leadoko/application-generic/sending/send.service';
import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { DelayedError, type Job, type Queue } from 'bullmq';
import { EngineWorkers } from './engine-workers.js';

/**
 * Campaigns (docs/campaigns.md): the scheduler role ticks campaign.plan, which reserves and queues due steps; the
 * sender role runs campaign.send (through the shared mailbox.send flow); the worker role adds leads (leads.add).
 */
@Injectable()
export class CampaignJobs implements OnApplicationBootstrap {
  private readonly logger = new Logger(CampaignJobs.name);

  constructor(
    private readonly planner: CampaignPlannerService,
    private readonly sends: CampaignSendService,
    private readonly leads: LeadsService,
    private readonly workers: EngineWorkers,
    @InjectQueue(QUEUES.CAMPAIGN_PLAN) private readonly planQueue: Queue
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (this.workers.has('scheduler')) {
      await this.planQueue.upsertJobScheduler('campaign-plan', { every: CAMPAIGN_PLAN_EVERY_MS }, { name: 'plan' });
      this.workers.start(QUEUES.CAMPAIGN_PLAN, () => this.plan());
    }
    if (this.workers.has('sender')) {
      this.workers.start(QUEUES.CAMPAIGN_SEND, (job, token) => this.send(job, token), SENDER_CONCURRENCY);
    }
    if (this.workers.has('worker')) {
      this.workers.start(QUEUES.LEADS_ADD, (job) => this.leads.addFromJob(job.data, job.id));
    }
  }

  private async plan(): Promise<void> {
    const reclaimed = await this.planner.reclaim();
    if (reclaimed) this.logger.warn({ reclaimed }, 'Reclaimed stale campaign reservations');
    const reserved = await this.planner.planAll();
    if (reserved) this.logger.log({ reserved }, 'Campaign steps planned');
  }

  // A job that fired before its due time, or whose mailbox is cooling down after a "slow down", goes back to the
  // delayed set until then; it is not a failed attempt.
  private async send(job: Job, token?: string): Promise<unknown> {
    try {
      return await this.sends.process(job.data, job.id);
    } catch (error) {
      const until =
        error instanceof TooEarlyError ? error.dueAt : error instanceof MailboxCoolingError ? error.until : null;
      if (!until) throw error;
      await job.moveToDelayed(until.getTime(), token);
      throw new DelayedError();
    }
  }
}
