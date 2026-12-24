import type { AppConfig } from '@leadoko/application-generic/config/config';
import { APP_CONFIG } from '@leadoko/application-generic/config/config.module';
import { QUEUES } from '@leadoko/application-generic/queues/queue-names';
import { LibraryTopUpService } from '@leadoko/application-generic/warmup/library/library-top-up.service';
import { DeliveryCheckService } from '@leadoko/application-generic/warmup/plan/delivery-check.service';
import { WarmupPlannerService } from '@leadoko/application-generic/warmup/plan/warmup-planner.service';
import { WarmupSelfCheckService } from '@leadoko/application-generic/warmup/plan/warmup-self-check.service';
import { InjectQueue } from '@nestjs/bullmq';
import { Inject, Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { EngineWorkers } from './engine-workers.js';

// The daily warm-up plan (docs/warmup-patterns.md): the scheduler role checks every 15 minutes, and each client inbox
// is planned once, soon after its local day starts. One schedule in Valkey, so many engines plan each check once.
const PLAN_EVERY_MS = 15 * 60_000;
// The self-check runs once a night, before the first plans of the day are made.
const SELF_CHECK_AT = { pattern: '30 2 * * *', tz: 'Europe/London' };
// The library top-up checks its Claude batches this often; it starts a new one at most every 6 hours.
const LIBRARY_EVERY_MS = 15 * 60_000;

@Injectable()
export class WarmupJobs implements OnApplicationBootstrap {
  private readonly logger = new Logger(WarmupJobs.name);

  constructor(
    private readonly planner: WarmupPlannerService,
    private readonly selfCheck: WarmupSelfCheckService,
    private readonly library: LibraryTopUpService,
    private readonly delivery: DeliveryCheckService,
    private readonly workers: EngineWorkers,
    @InjectQueue(QUEUES.WARMUP_PLAN) private readonly planQueue: Queue,
    @InjectQueue(QUEUES.WARMUP_SELF_CHECK) private readonly checkQueue: Queue,
    @InjectQueue(QUEUES.WARMUP_LIBRARY) private readonly libraryQueue: Queue,
    @Inject(APP_CONFIG) private readonly config: AppConfig
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.workers.has('scheduler')) return;
    await this.planQueue.upsertJobScheduler('warmup-plan', { every: PLAN_EVERY_MS }, { name: 'plan' });
    this.workers.start(QUEUES.WARMUP_PLAN, () => this.plan());
    if (this.config.WARMUP_LIBRARY_TOP_UP) {
      await this.libraryQueue.upsertJobScheduler('warmup-library', { every: LIBRARY_EVERY_MS }, { name: 'top-up' });
      this.workers.start(QUEUES.WARMUP_LIBRARY, () => this.library.run());
    } else {
      await this.libraryQueue.removeJobScheduler('warmup-library');
    }
    await this.checkQueue.upsertJobScheduler('warmup-self-check', SELF_CHECK_AT, { name: 'check' });
    this.workers.start(QUEUES.WARMUP_SELF_CHECK, () => this.selfCheck.run().then(() => undefined));
  }

  // Every 15 minutes: plan the days that have started, and mark warm-up emails that never arrived.
  private async plan(): Promise<void> {
    await this.delivery.markMissing();
    const outcomes = await this.planner.planDue();
    if (outcomes.length) this.logger.log({ planned: outcomes.length }, 'Warm-up days planned');
  }
}
