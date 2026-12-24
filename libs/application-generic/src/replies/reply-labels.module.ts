import { getQueueToken } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { QUEUES } from '../queues/queue-names.js';
import { anthropicReplyAi, REPLY_AI, replyLabelJobOptions } from './reply-ai.js';
import { REPLY_LABEL_JOBS, type ReplyLabelJobs, ReplyLabelsService } from './reply-labels.service.js';

/**
 * Reply labels for the engine's worker role (docs/sending.md, Labels), kept apart from RepliesModule so the engine
 * never boots the reply routes. The database, Valkey and the usage ledger are global.
 */
@Module({
  providers: [
    ReplyLabelsService,
    { provide: REPLY_AI, useValue: anthropicReplyAi },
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
