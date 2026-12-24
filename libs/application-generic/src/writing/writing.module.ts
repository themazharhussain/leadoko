import { Module } from '@nestjs/common';
import type { AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { anthropicLeadAi } from '../providers/ai/lead-ai.js';
import { ProvidersModule } from '../providers/providers.module.js';
import { ValkeyModule } from '../queues/valkey.module.js';
import { RepliesModule } from '../replies/replies.module.js';
import { WorkspacesModule } from '../workspaces/workspaces.module.js';
import { WritingController } from './writing.controller.js';
import { WRITING_AI, WritingService } from './writing.service.js';

/** "Write it for me" routes (docs/replies.md, Writing help). The ledger comes from the global UsageModule. */
@Module({
  // ProvidersModule: the paid-call gate; RepliesModule: the reply an answer is written for; Valkey: the rate limit.
  imports: [ProvidersModule, RepliesModule, WorkspacesModule, ValkeyModule],
  controllers: [WritingController],
  providers: [
    WritingService,
    {
      // The same Claude client as lead finding, on the cheaper writing model. Only built with a key.
      provide: WRITING_AI,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) =>
        config.ANTHROPIC_API_KEY ? anthropicLeadAi(config.ANTHROPIC_API_KEY, config.AI_MODEL_FAST) : null,
    },
  ],
})
export class WritingModule {}
