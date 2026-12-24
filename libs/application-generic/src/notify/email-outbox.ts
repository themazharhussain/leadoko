import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { QUEUES } from '../queues/queue-names.js';
import type { EmailName, EmailValues } from './email-subjects.js';
import { systemEmailJobOptions } from './system-email-job.js';

// Emails that can wait a minute (alerts, the weekly report) go through here: queued, then sent by the engine with
// retries, so a provider outage delays them instead of losing them. Sign-in links do not: they are sent at once,
// because the person is waiting for them and asks again if one is lost.

@Injectable()
export class EmailOutbox {
  constructor(@InjectQueue(QUEUES.SYSTEM_EMAIL) private readonly queue: Queue) {}

  /**
   * Queues one email. `key` names what it is about and who it is for, e.g. ['mailbox/ready', mailboxId, userId];
   * the same key is only ever sent once.
   */
  async queueEmail<Name extends EmailName>(
    name: Name,
    to: string,
    values: EmailValues[Name],
    key: readonly string[]
  ): Promise<void> {
    const fullKey = [name, ...key].join('|');
    await this.queue.add('send', { key: fullKey, name, to, values }, systemEmailJobOptions(fullKey));
  }
}
