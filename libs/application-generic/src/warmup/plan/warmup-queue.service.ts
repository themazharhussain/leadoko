import { DB, type Db, isUniqueViolation } from '@leadoko/dal/db';
import { InjectQueue } from '@nestjs/bullmq';
import { Inject, Injectable } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { QUEUES } from '../../queues/queue-names.js';
import { OutboundEmailsService } from '../../sending/outbound-emails.service.js';
import { sendJobOptions } from '../../sending/send-job.js';
import { SCHEDULE_LATE_LIMIT_MINUTES } from '../shared/pattern-limits.js';
import { signWarmupTurn } from '../shared/sign-off.js';
import { deleteAt } from './deletion.js';
import { mailboxProfile } from './profile.js';
import { topicFolder } from './topic-folder.js';
import { WarmupFactsService } from './warmup-facts.service.js';

// Stores, reserves and queues the first email of one warm-up conversation, whoever starts it: a client inbox writing
// to a seed, or a seed writing to a client inbox (docs/warmup-patterns.md). Safe to call twice with the same token:
// the record and the reservation are both keyed by it, so nothing is sent twice.

export type WarmupParty = {
  id: string;
  workspaceId: string;
  address: string;
  displayName?: string | null;
};

export type FirstEmail = {
  from: WarmupParty;
  to: WarmupParty;
  conversationId: string;
  at: Date;
  // The sender's local day, which its daily counts are kept by.
  dayKey: string;
  token: string;
  now: Date;
};

@Injectable()
export class WarmupQueueService {
  constructor(
    private readonly facts: WarmupFactsService,
    private readonly outbound: OutboundEmailsService,
    @Inject(DB) private readonly db: Db,
    @InjectQueue(QUEUES.MAILBOX_SEND) private readonly sendQueue: Queue
  ) {}

  /** False when the conversation is gone (retired meanwhile); nothing is stored or sent then. */
  async queueFirstEmail(email: FirstEmail): Promise<boolean> {
    const { from, to, token, at } = email;
    const conversation = await this.db.warmupConversation.findUnique({
      where: { id: email.conversationId },
      select: { id: true, topic: true, turns: true },
    });
    const first = conversation?.turns[0];
    if (!conversation || !first) return false;
    const recipientTimeZone = await this.facts.timeZoneOf(to.workspaceId);
    const stored = await this.db.warmupMessage
      .create({
        data: {
          workspaceId: from.workspaceId,
          fromMailboxId: from.id,
          seedMailboxId: to.id,
          token,
          conversationId: email.conversationId,
          turn: 1,
          sentAt: at,
          dayKey: email.dayKey,
          topic: conversation.topic,
          folderName: topicFolder(to.id, conversation.topic),
          deleteAt: deleteAt(token, at, mailboxProfile(to.id), recipientTimeZone),
        },
      })
      .then(() => true)
      .catch((error: unknown) => {
        if (isUniqueViolation(error)) return false;
        throw error;
      });
    if (stored) {
      await this.db.warmupConversation.update({
        where: { id: conversation.id },
        data: { usedCount: { increment: 1 } },
      });
    }
    const key = `warmup:${token}`;
    await this.outbound.reserve({
      workspaceId: from.workspaceId,
      mailboxId: from.id,
      key,
      purpose: 'warmup',
      day: email.dayKey,
      sendBy: new Date(at.getTime() + SCHEDULE_LATE_LIMIT_MINUTES * 60_000),
      email: {
        to: to.address,
        ...(from.displayName ? { fromName: from.displayName } : {}),
        subject: first.subject,
        text: signWarmupTurn(first.body, from.displayName, from.address),
        headers: { 'X-Ref-Code': token },
      },
    });
    await this.sendQueue.add(
      'send',
      { key, workspaceId: from.workspaceId },
      { ...sendJobOptions(key), delay: Math.max(0, at.getTime() - email.now.getTime()) }
    );
    return true;
  }
}
