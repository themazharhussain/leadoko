import { getQueueToken } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import type { Queue } from 'bullmq';
import type { AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { HealthModule } from '../health/health.module.js';
import { QUEUES } from '../queues/queue-names.js';
import { GRAPH_TOKENS, type GraphTokens } from '../sending/adapters/graph-tokens.js';
import { SendingModule } from '../sending/sending.module.js';
import { anthropicBounceAi, BOUNCE_AI, isBounceAiOn } from './bounce-ai.js';
import { BounceAiService } from './bounce-ai.service.js';
import {
  BOUNCE_CAUSE_JOBS,
  type BounceCauseJobs,
  INBOUND_EVENTS,
  type InboundEvents,
  InboundIntake,
} from './inbound-intake.js';
import { InboundMessagesService } from './inbound-messages.service.js';
import { PollPlanner } from './poll-planner.service.js';
import { MAIL_READERS, ReadService } from './read.service.js';
import { bounceCauseJobOptions, inboundJobOptions } from './read-jobs.js';
import { createMailReaders } from './readers/create-readers.js';

/** Reading new mail from connected mailboxes (docs/reading.md). */
@Module({
  imports: [SendingModule, HealthModule],
  providers: [
    InboundMessagesService,
    InboundIntake,
    ReadService,
    PollPlanner,
    {
      provide: MAIL_READERS,
      inject: [APP_CONFIG, GRAPH_TOKENS],
      useFactory: (config: AppConfig, graphTokens: GraphTokens) => createMailReaders(config, graphTokens),
    },
    {
      provide: INBOUND_EVENTS,
      inject: [getQueueToken(QUEUES.INBOUND_RECEIVED)],
      useFactory: (queue: Queue): InboundEvents => ({
        announce: async (job) => {
          await queue.add('received', job, inboundJobOptions(job.inboundId));
        },
      }),
    },
    BounceAiService,
    {
      // Only built with a key; without one bounce causes come from the word lists alone.
      provide: BOUNCE_AI,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) =>
        config.ANTHROPIC_API_KEY ? anthropicBounceAi(config.ANTHROPIC_API_KEY, config.AI_MODEL_FAST) : null,
    },
    {
      provide: BOUNCE_CAUSE_JOBS,
      inject: [APP_CONFIG, getQueueToken(QUEUES.BOUNCE_CLASSIFY)],
      useFactory: (config: AppConfig, queue: Queue): BounceCauseJobs => ({
        // While off, no bounce text is ever put on the queue.
        ask: async (job) => {
          if (isBounceAiOn(config)) await queue.add('classify', job, bounceCauseJobOptions(job.inboundId));
        },
      }),
    },
  ],
  exports: [ReadService, PollPlanner, BounceAiService],
})
export class ReadingModule {}
