import { DB, type Db } from '@leadoko/dal/db';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { acrossWorkspaces } from '../../db/tenancy.js';
import { MailboxDaysService } from '../../health/mailbox-days.service.js';
import { DELIVERY_LOOK_BACK_HOURS, DELIVERY_MISSING_AFTER_MINUTES } from '../shared/pattern-limits.js';

// docs/warmup-patterns.md, Delivery: a warm-up email that was sent but that the receiving inbox has not reported 90
// minutes later is marked "missing", which counts against the sender's inbox rate (brakes). If it turns up after all,
// reading overwrites "missing" with where it really landed. One that bounced is not missing: the bounce already counts
// against the sender (bounce rate), and counting it twice would push a mailbox down for one fault.

@Injectable()
export class DeliveryCheckService {
  private readonly logger = new Logger(DeliveryCheckService.name);

  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly days: MailboxDaysService
  ) {}

  /** Marks every overdue warm-up email as missing; returns how many. Safe to run any number of times. */
  async markMissing(now = new Date()): Promise<number> {
    const sent = await acrossWorkspaces('the delivery check covers every sending mailbox', () =>
      this.db.outboundEmailRecord.findMany({
        where: {
          purpose: 'warmup',
          state: 'sent',
          sentAt: {
            gte: new Date(now.getTime() - DELIVERY_LOOK_BACK_HOURS * 3_600_000),
            lte: new Date(now.getTime() - DELIVERY_MISSING_AFTER_MINUTES * 60_000),
          },
        },
        select: { key: true, messageId: true },
      })
    );
    const bounced = await this.bouncedIds(
      sent.map((row) => row.messageId),
      now
    );
    // Only real warm-up emails: the dev test tool's keys are "warmup-test:…".
    const tokens = sent
      .filter((row) => row.key.startsWith('warmup:') && !bounced.has(row.messageId))
      .map((row) => row.key.slice('warmup:'.length));
    if (!tokens.length) return 0;
    // One conditional update per email, so each one that is newly missing is counted once in its sender's day row.
    let marked = 0;
    for (const token of tokens) {
      const [sent] = await acrossWorkspaces('warm-up emails are recorded in the sender’s workspace', () =>
        this.db.warmupMessage.updateManyAndReturn({
          where: { token, placement: null },
          data: { placement: 'missing' },
          select: { workspaceId: true, fromMailboxId: true, seedMailboxId: true, dayKey: true, sentAt: true },
        })
      );
      if (!sent) continue;
      marked += 1;
      await this.days.recordPlacement({
        workspaceId: sent.workspaceId,
        mailboxId: sent.fromMailboxId,
        seedMailboxId: sent.seedMailboxId,
        dayKey: sent.dayKey ?? undefined,
        sentAt: sent.sentAt,
        placement: 'missing',
      });
    }
    if (marked) this.logger.warn({ count: marked }, 'Warm-up emails not delivered');
    return marked;
  }

  // The Message-IDs among these that a bounce was matched to (docs/reading.md, Bounce cause).
  private async bouncedIds(messageIds: string[], now: Date): Promise<Set<string>> {
    if (!messageIds.length) return new Set();
    const bounces = await acrossWorkspaces('a bounce reaches the sender in its own workspace, any of them', () =>
      this.db.inboundMessage.findMany({
        where: {
          kind: 'bounce',
          matchedMessageId: { in: messageIds },
          receivedAt: { gte: new Date(now.getTime() - DELIVERY_LOOK_BACK_HOURS * 3_600_000) },
        },
        select: { matchedMessageId: true },
      })
    );
    return new Set(bounces.map((bounce) => bounce.matchedMessageId).filter((id): id is string => !!id));
  }
}
