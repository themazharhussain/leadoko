import { getQueueToken } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import type { Queue } from 'bullmq';
import type { AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { QUEUES } from '../queues/queue-names.js';
import { anthropicReplyAi, REPLY_AI, replyLabelJobOptions } from './reply-ai.js';
import { REPLY_LABEL_JOBS, type ReplyLabelJobs, ReplyLabelsService } from './reply-labels.service.js';

/**
 * Reply labels for the engine's worker role (docs/replies.md, Labels), kept apart from RepliesModule so the engine
 * never boots the reply routes. The database, Valkey and the usage ledger are global.
 */
@Module({
  providers: [
    ReplyLabelsService,
    {
      // Only built with a key; without one, replies are labelled by the opt-out word list alone.
      provide: REPLY_AI,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) =>
        config.ANTHROPIC_API_KEY ? anthropicReplyAi(config.ANTHROPIC_API_KEY, config.AI_MODEL_FAST) : null,
    },
    {
      provide: REPLY_LABEL_JOBS,
      inject: [getQueueToken(QUEUES.REPLY_CLASSIFY)],
      useFactory: (queue: Queue): ReplyLabelJobs => ({
        ask: async (job) => {
          await queue.add('classify', job, replyLabelJobOptions(job.inboundId));
        },
      }),
    },
  ],
  exports: [ReplyLabelsService],
})
export class ReplyLabelsModule {}
