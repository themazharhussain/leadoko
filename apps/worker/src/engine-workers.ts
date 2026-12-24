import type { AppConfig } from '@leadoko/application-generic/config/config';
import { APP_CONFIG } from '@leadoko/application-generic/config/config.module';
import { QUEUE_PREFIX } from '@leadoko/application-generic/queues/queue-names';
import { VALKEY } from '@leadoko/application-generic/queues/valkey.module';
import { Inject, Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import { type Job, Worker } from 'bullmq';
import type { Redis } from 'ioredis';
import { type EngineRole, parseEngineRoles } from './engine-roles.js';

/** The engine's queue workers, started one way: this engine's roles, failure logging, and closing on shutdown. */
@Injectable()
export class EngineWorkers implements OnApplicationShutdown {
  private readonly logger = new Logger(EngineWorkers.name);
  private readonly roles: Set<EngineRole>;
  private readonly workers: Worker[] = [];

  constructor(
    @Inject(VALKEY) private readonly valkey: Redis,
    @Inject(APP_CONFIG) config: AppConfig
  ) {
    this.roles = parseEngineRoles(config.ENGINE_ROLES);
  }

  /** Whether this engine runs that part (ENGINE_ROLES). */
  has(role: EngineRole): boolean {
    return this.roles.has(role);
  }

  start<T = unknown>(queue: string, run: (job: Job<T>, token?: string) => Promise<unknown>, concurrency = 1): void {
    // A worker blocks waiting for jobs, so each gets its own connection rather than sharing the app's one.
    const worker = new Worker<T>(queue, (job, token) => run(job, token), {
      connection: this.valkey.duplicate(),
      prefix: QUEUE_PREFIX,
      concurrency,
    });
    worker.on('failed', (job, error) =>
      this.logger.warn({ jobId: job?.id, queue, reason: error.message }, 'Job failed')
    );
    this.workers.push(worker);
  }

  async onApplicationShutdown(): Promise<void> {
    // Jobs in flight finish first: a send resolves its reservation, a read moves its marker, an import its rows.
    await Promise.all(this.workers.map((worker) => worker.close()));
  }
}
