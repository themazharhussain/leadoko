import { DB, type Db, isUniqueViolation, type Prisma } from '@leadoko/dal/db';
import { Inject, Injectable } from '@nestjs/common';
import type { BounceCause } from './bounce-cause.js';
import type { InboundPlacement } from './placement.js';

// The database side of reading: what we sent and the inbound records.
// Every write is one atomic upsert or conditional update; no transactions.

export type OurEmail = { id: string; key: string };
export type NewInbound = Omit<Prisma.InboundMessageUncheckedCreateInput, 'announcedAt' | 'placement'> & {
  placement: InboundPlacement;
};

@Injectable()
export class InboundMessagesService {
  constructor(@Inject(DB) private readonly db: Db) {}

  /** The emails this workspace sent under any of these Message-IDs, by Message-ID. */
  async ourEmails(workspaceId: string, messageIds: string[]): Promise<Map<string, OurEmail>> {
    if (messageIds.length === 0) return new Map();
    const sent = await this.db.outboundEmailRecord.findMany({
      where: { workspaceId, messageId: { in: [...new Set(messageIds)] } },
      select: { id: true, key: true, messageId: true },
    });
    return new Map(sent.map((record) => [record.messageId, { id: record.id, key: record.key }]));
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
}
