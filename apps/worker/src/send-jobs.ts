import { QUEUES } from '@leadoko/application-generic/queues/queue-names';
import { RECLAIM_EVERY_MS, SENDER_CONCURRENCY } from '@leadoko/application-generic/sending/limits';
import { OutboundEmailsService } from '@leadoko/application-generic/sending/outbound-emails.service';
import { MailboxCoolingError, SendService } from '@leadoko/application-generic/sending/send.service';
import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { DelayedError, type Job, type Queue } from 'bullmq';
import { EngineWorkers } from './engine-workers.js';

/**
 * Sending: the sender role runs mailbox.send (the only code that talks to a mail provider); the scheduler keeps the
 * reclaimer's schedule and the worker role runs it.
 */
@Injectable()
export class SendJobs implements OnApplicationBootstrap {
  private readonly logger = new Logger(SendJobs.name);

  constructor(
    private readonly sends: SendService,
    private readonly outbound: OutboundEmailsService,
    private readonly workers: EngineWorkers,
    @InjectQueue(QUEUES.SEND_RECLAIM) private readonly reclaimQueue: Queue
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (this.workers.has('scheduler')) {
      await this.reclaimQueue.upsertJobScheduler('reclaim-sends', { every: RECLAIM_EVERY_MS }, { name: 'reclaim' });
    }
    if (this.workers.has('sender')) {
      this.workers.start(QUEUES.MAILBOX_SEND, (job, token) => this.send(job, token), SENDER_CONCURRENCY);
    }
    if (this.workers.has('worker')) this.workers.start(QUEUES.SEND_RECLAIM, () => this.reclaim());
  }

  // A mailbox cooling down after a "slow down" holds the email until then; that is not a failed attempt.
  private async send(job: Job, token?: string): Promise<unknown> {
    try {
      return await this.sends.process(job.data, job.id);
    } catch (error) {
      if (!(error instanceof MailboxCoolingError)) throw error;
      await job.moveToDelayed(error.until.getTime(), token);
      throw new DelayedError();
    }
  }

  private async reclaim(): Promise<void> {
    const reclaimed = await this.outbound.reclaim();
    if (reclaimed.ambiguous || reclaimed.expired) this.logger.warn(reclaimed, 'Reclaimed stuck reservations');
  }
}
