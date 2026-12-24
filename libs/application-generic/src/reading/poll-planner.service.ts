import { DB, type Db } from '@leadoko/dal/db';
import { InjectQueue } from '@nestjs/bullmq';
import { Inject, Injectable } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { acrossWorkspaces } from '../db/tenancy.js';
import type { MailboxStatus } from '../mailboxes/mailbox.schema.js';
import { QUEUES } from '../queues/queue-names.js';
import { pollJobOptions } from './read-jobs.js';

// The scheduler's half of reading: once per slot, one mailbox.poll per mailbox that may be read. It only queues;
// the sender role does the reading.

// Mailboxes whose login or health stopped them are not read; they are polled again once reconnected or resumed.
const NOT_READ: MailboxStatus[] = ['paused', 'reconnect'];
const QUEUE_BATCH = 500;

@Injectable()
export class PollPlanner {
  constructor(
    @Inject(DB) private readonly db: Db,
    @InjectQueue(QUEUES.MAILBOX_POLL) private readonly pollQueue: Queue
  ) {}

  /** Queues this slot's checks. Planning twice in a slot queues nothing new (one job id per mailbox and slot). */
  async planAll(now = new Date()): Promise<number> {
    return acrossWorkspaces('the poll planner queues a check for every connected mailbox', async () => {
      let planned = 0;
      let batch: { name: string; data: { workspaceId: string; mailboxId: string }; opts: object }[] = [];
      // Paged by id so a large fleet is never held in memory at once.
      let after: string | undefined;
      for (;;) {
        const page = await this.db.mailbox.findMany({
          where: { status: { notIn: NOT_READ }, ...(after ? { id: { gt: after } } : {}) },
          select: { id: true, workspaceId: true },
          orderBy: { id: 'asc' },
          take: QUEUE_BATCH,
        });
        for (const mailbox of page) {
          batch.push({
            name: 'poll',
            data: { workspaceId: mailbox.workspaceId, mailboxId: mailbox.id },
            opts: pollJobOptions(mailbox.id, now),
          });
        }
        planned += await this.queue(batch);
        batch = [];
        after = page.at(-1)?.id;
        if (page.length < QUEUE_BATCH) break;
      }
      return planned;
    });
  }

  private async queue(batch: Parameters<Queue['addBulk']>[0]): Promise<number> {
    if (batch.length > 0) await this.pollQueue.addBulk(batch);
    return batch.length;
  }
}
