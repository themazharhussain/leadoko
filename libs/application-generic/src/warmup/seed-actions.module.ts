import { Module } from '@nestjs/common';
import type { AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { HealthModule } from '../health/health.module.js';
import { createMailActions } from '../reading/actions/create-mail-actions.js';
import { GRAPH_TOKENS, type GraphTokens } from '../sending/adapters/graph-tokens.js';
import { SendingModule } from '../sending/sending.module.js';
import { anthropicLibraryAi, LIBRARY_AI } from './library/library-ai.js';
import { LibraryTopUpService } from './library/library-top-up.service.js';
import { DeliveryCheckService } from './plan/delivery-check.service.js';
import { IncomingPlannerService } from './plan/incoming-planner.service.js';
import { WarmupFactsService } from './plan/warmup-facts.service.js';
import { WarmupPlannerService } from './plan/warmup-planner.service.js';
import { WarmupQueueService } from './plan/warmup-queue.service.js';
import { WarmupSelfCheckService } from './plan/warmup-self-check.service.js';
import { WarmupStartService } from './plan/warmup-start.service.js';
import { MAIL_ACTIONS, SeedActionService } from './seed/seed-action.service.js';
import { SeedPlannerService } from './seed/seed-planner.service.js';
import { SeedRecordsService } from './seed/seed-records.service.js';
import { WarmupReplyService } from './seed/warmup-reply.service.js';

/**
 * Warm-up: the daily plan a client inbox sends (docs/warmup-patterns.md) and what a seed does with a warm-up email it
 * received (docs/reading.md, Seed actions).
 */
@Module({
  imports: [SendingModule, HealthModule],
  providers: [
    SeedRecordsService,
    SeedPlannerService,
    SeedActionService,
    WarmupFactsService,
    WarmupSelfCheckService,
    WarmupReplyService,
    WarmupPlannerService,
    WarmupStartService,
    LibraryTopUpService,
    DeliveryCheckService,
    WarmupQueueService,
    IncomingPlannerService,
    {
      // Only built with a key; without one the top-up stays off (docs/warmup-patterns.md, Conversation library).
      provide: LIBRARY_AI,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) =>
        config.ANTHROPIC_API_KEY ? anthropicLibraryAi(config.ANTHROPIC_API_KEY, config.AI_MODEL_SMART) : null,
    },
    {
      provide: MAIL_ACTIONS,
      inject: [APP_CONFIG, GRAPH_TOKENS],
      useFactory: (config: AppConfig, graphTokens: GraphTokens) => createMailActions(config, graphTokens),
    },
  ],
  exports: [
    SeedPlannerService,
    SeedActionService,
    WarmupPlannerService,
    WarmupSelfCheckService,
    LibraryTopUpService,
    DeliveryCheckService,
  ],
})
export class SeedActionsModule {}
