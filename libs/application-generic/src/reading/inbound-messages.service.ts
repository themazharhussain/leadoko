import { DB, type Db, isUniqueViolation, type Prisma } from '@leadoko/dal/db';
import { Inject, Injectable } from '@nestjs/common';
import { acrossWorkspaces } from '../db/tenancy.js';
import { MailboxDaysService } from '../health/mailbox-days.service.js';
import { shouldRetire } from '../warmup/library/retire.js';
import { LIBRARY_RETIRE_WINDOW_DAYS } from '../warmup/shared/pattern-limits.js';
import type { BounceCause } from './bounce-cause.js';
import type { InboundPlacement } from './placement.js';

// The database side of reading: what we sent, which warm-up tokens a seed expects, and the inbound records.
// Every write is one atomic upsert or conditional update; no transactions.

export type OurEmail = { id: string; key: string };
export type NewInbound = Omit<Prisma.InboundMessageUncheckedCreateInput, 'announcedAt' | 'placement'> & {
  placement: InboundPlacement;
};

const DAY_MS = 86_400_000;

@Injectable()
export class InboundMessagesService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly days: MailboxDaysService
  ) {}

  /** The emails this workspace sent under any of these Message-IDs, by Message-ID. */
  async ourEmails(workspaceId: string, messageIds: string[]): Promise<Map<string, OurEmail>> {
    if (messageIds.length === 0) return new Map();
    const sent = await this.db.outboundEmailRecord.findMany({
      where: { workspaceId, messageId: { in: [...new Set(messageIds)] } },
      select: { id: true, key: true, messageId: true },
    });
    return new Map(sent.map((record) => [record.messageId, { id: record.id, key: record.key }]));
  }

  /** Which of these tokens are warm-up emails sent to this seed. Any other X-Ref-Code is a stranger's header. */
  async warmupTokensFor(seedMailboxId: string, tokens: string[]): Promise<Set<string>> {
    if (tokens.length === 0) return new Set();
    const found = await acrossWorkspaces('a seed finds the warm-up emails it received by token', () =>
      this.db.warmupMessage.findMany({
        where: { token: { in: [...new Set(tokens)] }, seedMailboxId },
        select: { token: true },
      })
    );
    return new Set(found.map((message) => message.token));
  }

  /** Provider ids already stored and announced, so a re-read does nothing for them. */
  async announcedIds(workspaceId: string, mailboxId: string, providerIds: string[]) {
    if (providerIds.length === 0) return new Set<string>();
    const done = await this.db.inboundMessage.findMany({
      where: { workspaceId, mailboxId, providerMessageId: { in: providerIds }, announcedAt: { not: null } },
      select: { providerMessageId: true },
    });
    return new Set(done.map((record) => record.providerMessageId));
  }

  /** Stores the message once; reading it again finds the same record. */
  async store(record: NewInbound): Promise<string> {
    const where = {
      workspaceId: record.workspaceId,
      mailboxId: record.mailboxId,
      providerMessageId: record.providerMessageId,
    };
    try {
      // An empty update leaves an existing record exactly as it was.
      const stored = await this.db.inboundMessage.upsert({
        where: { workspaceId_mailboxId_providerMessageId: where, workspaceId: record.workspaceId },
        create: record,
        update: {},
        select: { id: true },
      });
      return stored.id;
    } catch (error) {
      // Two reads of the same message raced; the other one stored it.
      if (!isUniqueViolation(error)) throw error;
    }
    const existing = await this.db.inboundMessage.findFirst({ where, select: { id: true } });
    if (!existing) throw new Error('Inbound message vanished after storing');
    return existing.id;
  }

  /** Claude's cause, only over the word lists' `other`, so it never overrides a cause the lists were sure of. */
  async setAiBounceCause(workspaceId: string, id: string, cause: BounceCause): Promise<void> {
    await this.db.inboundMessage.updateMany({
      where: { id, workspaceId, kind: 'bounce', bounceCause: 'other' },
      data: { bounceCause: cause, bounceCauseSource: 'ai' },
    });
  }

  async markAnnounced(workspaceId: string, id: string, now = new Date()): Promise<void> {
    await this.db.inboundMessage.updateMany({ where: { id, workspaceId }, data: { announcedAt: now } });
  }

  /**
   * Where a warm-up email landed, on the sender's warm-up record. Only its first landing counts (or a late arrival
   * after it was called missing), so a later rescue to the inbox never rewrites a spam landing.
   */
  async recordWarmupPlacement(token: string, placement: InboundPlacement): Promise<void> {
    // The record as it was before this landing, then one update that still requires that same placement: nothing
    // changes when the landing was already recorded, so the day row and the thread's spam count are written once per
    // email.
    const sent = await acrossWorkspaces(
      'a warm-up email belongs to the sending client; the seed finds it by token',
      async () => {
        const before = await this.db.warmupMessage.findFirst({
          where: { token, OR: [{ placement: null }, { placement: 'missing' }] },
          select: {
            workspaceId: true,
            fromMailboxId: true,
            seedMailboxId: true,
            conversationId: true,
            dayKey: true,
            sentAt: true,
            placement: true,
          },
        });
        if (!before) return null;
        const changed = await this.db.warmupMessage.updateMany({
          where: { token, placement: before.placement },
          data: { placement },
        });
        return changed.count ? before : null;
      }
    );
    if (!sent) return;
    await this.days.recordPlacement({
      workspaceId: sent.workspaceId,
      mailboxId: sent.fromMailboxId,
      seedMailboxId: sent.seedMailboxId,
      dayKey: sent.dayKey ?? undefined,
      sentAt: sent.sentAt,
      placement,
      wasMissing: sent.placement === 'missing',
    });
    // A first landing in spam counts against its conversation; one that keeps landing there is retired.
    if (placement === 'spam') await this.countSpam(sent.conversationId);
  }

  // Every landing in spam counts against its thread; one that keeps landing there over 14 days is retired.
  private async countSpam(conversationId: string): Promise<void> {
    await this.db.warmupConversation.updateMany({
      where: { id: conversationId },
      data: { spamCount: { increment: 1 } },
    });
    const since = new Date(Date.now() - LIBRARY_RETIRE_WINDOW_DAYS * DAY_MS);
    const [recent] = await acrossWorkspaces(
      'a thread is sent from mailboxes of every workspace',
      () =>
        this.db.$queryRaw<{ sends: number; spam: number }[]>`SELECT COUNT(*)::int AS "sends",
          COUNT(*) FILTER (WHERE "placement" = 'spam')::int AS "spam"
        FROM "warmup_messages"
        WHERE "conversationId" = ${conversationId}::uuid AND "sentAt" >= ${since}`
    );
    if (recent && shouldRetire(recent)) {
      await this.db.warmupConversation.updateMany({
        where: { id: conversationId, checked: true },
        data: { checked: false, retiredAt: new Date() },
      });
    }
  }
}
