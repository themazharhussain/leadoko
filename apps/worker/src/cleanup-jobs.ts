import { CleanupService } from '@leadoko/application-generic/cleanup/cleanup.service';
import { QUEUES } from '@leadoko/application-generic/queues/queue-names';
import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { EngineWorkers } from './engine-workers.js';

// One schedule in Valkey, so many engines run each cleanup once. Every ten minutes keeps expired invites and
// contact locks from lingering much past their time, as MongoDB's TTL indexes did.
const CLEANUP_EVERY_MS = 10 * 60 * 1000;

@Injectable()
export class CleanupJobs implements OnApplicationBootstrap {
  private readonly logger = new Logger(CleanupJobs.name);

  constructor(
    private readonly cleanup: CleanupService,
    private readonly workers: EngineWorkers,
    @InjectQueue(QUEUES.DB_CLEANUP) private readonly queue: Queue
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (this.workers.has('scheduler')) {
      await this.queue.upsertJobScheduler('db-cleanup', { every: CLEANUP_EVERY_MS }, { name: 'cleanup' });
    }
    if (!this.workers.has('worker')) return;
    this.workers.start(QUEUES.DB_CLEANUP, async () => {
      const deleted = await this.cleanup.run();
      this.logger.log({ deleted }, 'Expired rows deleted');
    });
  }
}
