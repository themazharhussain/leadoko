import { Module } from '@nestjs/common';
import { QueuesModule } from '../queues/queues.module.js';
import { EmailOutbox } from './email-outbox.js';

/** The queue for our own emails that can wait (libs/application-generic/src/notify/email-outbox.ts). Brings its queue with it, so every module
 * that sends an alert just imports this. */
@Module({ imports: [QueuesModule], providers: [EmailOutbox], exports: [EmailOutbox] })
export class EmailOutboxModule {}
