import { Module } from '@nestjs/common';
import { ProvidersModule } from '../providers/providers.module.js';
import { ValkeyModule } from '../queues/valkey.module.js';
import { RepliesModule } from '../replies/replies.module.js';
import { WorkspacesModule } from '../workspaces/workspaces.module.js';
import { WritingController } from './writing.controller.js';
import { WritingService } from './writing.service.js';

/** "Write it for me" routes (docs/sending.md, Writing help). The ledger comes from the global UsageModule. */
@Module({
  // ProvidersModule: the paid-call gate and the Claude client; RepliesModule: the reply an answer is written for;
  // Valkey: the rate limit.
  imports: [ProvidersModule, RepliesModule, WorkspacesModule, ValkeyModule],
  controllers: [WritingController],
  providers: [WritingService],
})
export class WritingModule {}
