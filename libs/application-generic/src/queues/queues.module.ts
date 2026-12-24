import { BullModule } from '@nestjs/bullmq';
import { Global, Module } from '@nestjs/common';
import type { DefaultJobOptions } from 'bullmq';
import type { AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { QUEUE_PREFIX, QUEUES } from './queue-names.js';
import { createValkeyConnection } from './valkey.js';

const MINUTE_SECONDS = 60;
const DAY_SECONDS = 24 * 60 * MINUTE_SECONDS;

// A failed job retries with a growing wait (30 s, 1 m, 2 m, 4 m), which rides out a provider blip without
// hammering it. Retrying is safe because every job is idempotent (job keys, reserve-then-send); a send that
// may have reached the provider is never retried, which the send job decides for itself.
export const DEFAULT_JOB_OPTIONS: DefaultJobOptions = {
  attempts: 5,
  backoff: { type: 'exponential', delay: 30_000 },
  removeOnComplete: { age: DAY_SECONDS },
  // Failed jobs stay a week with their data, so they can be inspected and retried once the cause is fixed.
  removeOnFail: { age: 7 * DAY_SECONDS },
};

// Global so any module can inject a queue without registering BullMQ a second time.
@Global()
@Module({
  imports: [
    BullModule.forRootAsync({
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) => ({
        connection: createValkeyConnection(config.VALKEY_URL),
        prefix: QUEUE_PREFIX,
        defaultJobOptions: DEFAULT_JOB_OPTIONS,
      }),
    }),
    BullModule.registerQueue(...Object.values(QUEUES).map((name) => ({ name }))),
  ],
  exports: [BullModule],
})
export class QueuesModule {}
