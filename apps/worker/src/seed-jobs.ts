import { QUEUES } from '@leadoko/application-generic/queues/queue-names';
import { SeedActionService } from '@leadoko/application-generic/warmup/seed/seed-action.service';
import { SEED_ACTION_ATTEMPTS, SEED_ACTION_CONCURRENCY } from '@leadoko/application-generic/warmup/shared/limits';
import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import type { Job } from 'bullmq';
import { EngineWorkers } from './engine-workers.js';

/** Seed actions (docs/reading.md): the sender role runs seed.act, because only it talks to mail providers. */
@Injectable()
export class SeedJobs implements OnApplicationBootstrap {
  constructor(
    private readonly actions: SeedActionService,
    private readonly workers: EngineWorkers
  ) {}

  onApplicationBootstrap(): void {
    if (this.workers.has('sender'))
      this.workers.start(QUEUES.SEED_ACT, (job) => this.act(job), SEED_ACTION_CONCURRENCY);
  }

  private act(job: Job) {
    return this.actions.process(job.data, {
      jobId: job.id,
      attempt: job.attemptsMade + 1,
      maxAttempts: job.opts.attempts ?? SEED_ACTION_ATTEMPTS,
    });
  }
}
