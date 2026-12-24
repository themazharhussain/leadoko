import { Module } from '@nestjs/common';
import { ValkeyModule } from '../queues/valkey.module.js';
import { OutboundEmailsService } from '../sending/outbound-emails.service.js';
import { WorkspacesModule } from '../workspaces/workspaces.module.js';
import { RepliesController } from './replies.controller.js';
import { RepliesService } from './replies.service.js';
import { ReplyAnswerService } from './reply-answer.service.js';

/**
 * The reply routes (docs/replies.md). OutboundEmailsService is provided here rather than through SendingModule, so
 * the api reserves an answer without booting the sender; the engine's sender role sends it. The send queue
 * comes from QueuesModule.
 */
@Module({
  // WorkspacesModule: the routes' WorkspaceGuard and the audit log; Valkey: the answer rate limit.
  imports: [WorkspacesModule, ValkeyModule],
  controllers: [RepliesController],
  providers: [RepliesService, ReplyAnswerService, OutboundEmailsService],
  exports: [RepliesService],
})
export class RepliesModule {}
