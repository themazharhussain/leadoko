import type { AppConfig } from '@leadoko/application-generic/config/config';
import { APP_CONFIG } from '@leadoko/application-generic/config/config.module';
import { QUEUES } from '@leadoko/application-generic/queues/queue-names';
import { WeeklySummaryService } from '@leadoko/application-generic/stats/weekly-summary.service';
import { InjectQueue } from '@nestjs/bullmq';
import { Inject, Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { EngineWorkers } from './engine-workers.js';

// The Monday summary email (docs/sending.md, Weekly summary): one schedule in Valkey, so many engines run it once;
// each workspace then claims its own week, so a retry never sends it twice. Early Monday, so it is there with the
// first coffee in every European timezone.
const WEEKLY_AT = { pattern: '0 7 * * 1', tz: 'Europe/London' };

@Injectable()
export class SummaryJobs implements OnApplicationBootstrap {
  private readonly logger = new Logger(SummaryJobs.name);

  constructor(
    private readonly summary: WeeklySummaryService,
    private readonly workers: EngineWorkers,
    @InjectQueue(QUEUES.SUMMARY_WEEKLY) private readonly queue: Queue,
    @Inject(APP_CONFIG) private readonly config: AppConfig
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (this.workers.has('scheduler')) {
      if (this.config.WEEKLY_SUMMARY_EMAIL) {
        await this.queue.upsertJobScheduler('summary-weekly', WEEKLY_AT, { name: 'send-all' });
      } else {
        await this.queue.removeJobScheduler('summary-weekly');
      }
    }
    if (!this.workers.has('worker') || !this.config.WEEKLY_SUMMARY_EMAIL) return;
    this.workers.start(QUEUES.SUMMARY_WEEKLY, async () => {
      const sent = await this.summary.run();
      this.logger.log({ sent }, 'Weekly summaries sent');
    });
  }
}
