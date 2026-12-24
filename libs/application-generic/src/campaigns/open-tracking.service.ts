import { DB, type Db, Prisma } from '@leadoko/dal/db';
import { Inject, Injectable } from '@nestjs/common';
import type { AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { acrossWorkspaces } from '../db/tenancy.js';
import { openKind } from './open-kind.js';
import { signOpenTicket, verifyOpenTicket } from './open-ticket.js';

// Counting opens (docs/campaigns.md, Open tracking): the pixel's address for a send, and what an open of it does.
// Only a campaign with openTracking on gets a pixel; warm-up email never does.

@Injectable()
export class OpenTrackingService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(APP_CONFIG) private readonly config: AppConfig
  ) {}

  /** The pixel's address for one send. */
  urlFor(sendId: string): string {
    const base = this.config.TRACKING_BASE_URL ?? `${this.config.API_URL.replace(/\/$/, '')}/api/v1/t`;
    return `${base.replace(/\/$/, '')}/o/${signOpenTicket(sendId, this.config.LINK_SIGNING_SECRET)}.gif`;
  }

  /**
   * Records one fetch of the pixel. A bad ticket or an unknown send changes nothing; the caller answers the same
   * gif either way. Machine opens count on the send only; a person's open also marks the lead as opened.
   */
  async record(ticket: string, at = new Date()): Promise<'person' | 'auto' | 'ignored'> {
    const sendId = verifyOpenTicket(ticket, this.config.LINK_SIGNING_SECRET);
    if (!sendId) return 'ignored';
    // The pixel carries only the send id, so the send is the one record read without a workspace in hand.
    const send = await acrossWorkspaces('an open pixel names a send, which names its workspace', () =>
      this.db.campaignSend.findFirst({
        where: { id: sendId },
        select: { id: true, workspaceId: true, leadId: true, sentAt: true },
      })
    );
    if (!send) return 'ignored';
    const kind = openKind(send.sentAt, at);
    // One statement per row: the count and the earliest-open stamps change together. LEAST ignores a null stamp.
    const personOpen = kind === 'person' ? Prisma.sql`, "openedAt" = LEAST("openedAt", ${at})` : Prisma.empty;
    await this.db.$executeRaw`UPDATE "sends"
      SET "openCount" = "openCount" + 1, "firstOpenAt" = LEAST("firstOpenAt", ${at})${personOpen}, "updatedAt" = now()
      WHERE "id" = ${send.id}::uuid AND "workspaceId" = ${send.workspaceId}::uuid`;
    if (kind === 'person') {
      await this.db.$executeRaw`UPDATE "leads"
        SET "openCount" = "openCount" + 1, "openedAt" = LEAST("openedAt", ${at}), "updatedAt" = now()
        WHERE "id" = ${send.leadId}::uuid AND "workspaceId" = ${send.workspaceId}::uuid`;
    }
    return kind;
  }
}
