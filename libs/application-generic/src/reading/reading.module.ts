import { getQueueToken } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import type { Queue } from 'bullmq';
import type { AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { HealthModule } from '../health/health.module.js';
import { ProviderKeyStore } from '../provider-keys/provider-key-store.js';
import { ProviderKeysCoreModule } from '../provider-keys/provider-keys.module.js';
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

/** Reading new mail from connected mailboxes (docs/sending.md). */
@Module({
  imports: [SendingModule, HealthModule, ProviderKeysCoreModule],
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
    { provide: BOUNCE_AI, useValue: anthropicBounceAi },
    {
      provide: BOUNCE_CAUSE_JOBS,
      inject: [APP_CONFIG, ProviderKeyStore, getQueueToken(QUEUES.BOUNCE_CLASSIFY)],
      useFactory: (config: AppConfig, keys: ProviderKeyStore, queue: Queue): BounceCauseJobs => ({
        // While off, or without the workspace's Anthropic key, no bounce text is ever put on the queue.
        ask: async (job) => {
          if (!isBounceAiOn(config) || !(await keys.has(job.workspaceId, 'anthropic'))) return;
          await queue.add('classify', job, bounceCauseJobOptions(job.inboundId));
        },
      }),
    },
  ],
  exports: [ReadService, PollPlanner, BounceAiService],
})
export class ReadingModule {}
