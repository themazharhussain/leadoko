import { DB, type Db } from '@leadoko/dal/db';
import { isId } from '@leadoko/dal/ids';
import { Inject, Injectable } from '@nestjs/common';
import { parseOutboundKey } from '../campaigns/outbound-key.js';
import { AppError } from '../errors/error-codes.js';
import { type Page, type PageQuery, pageQuery, toPage } from '../http/paging.js';
import { AuditService } from '../workspaces/audit.service.js';
import type { ActiveWorkspace } from '../workspaces/workspaces.service.js';
import { SUMMARY_WEEK_DAYS } from './limits.js';
import type { ReplyFilter, ReplySummary, ReplyView } from './reply-dto.js';
import { NOT_WANTED_LABELS } from './reply-label.js';
import { CAMPAIGN_REPLY_FILTER, type ReplyRecords, type StoredReply, toReplyView } from './reply-view.js';

// The Interested page (docs/sending.md): every reply a person wrote to a campaign email, who wrote it and what they
// answered. Every read is pinned to the caller's workspace; the records a reply points at are loaded with it.

const DAY_MS = 24 * 60 * 60 * 1000;

type Drawn = { view: ReplyView; records: ReplyRecords };

@Injectable()
export class RepliesService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly audit: AuditService
  ) {}

  async list(workspace: ActiveWorkspace, status: ReplyFilter | undefined, page: PageQuery): Promise<Page<ReplyView>> {
    const query = pageQuery(page);
    const rows = await this.db.inboundMessage.findMany({
      where: {
        workspaceId: workspace.id,
        ...CAMPAIGN_REPLY_FILTER,
        ...(status ? { handledAt: status === 'handled' ? { not: null } : null } : {}),
        ...query.where,
      },
      orderBy: query.orderBy,
      take: query.take,
    });
    const drawn = await this.draw(workspace, rows.slice(0, page.limit));
    return toPage(rows, page, (row) => drawn.get(row.id)?.view as ReplyView);
  }

  /** The numbers across the top of Interested, all from this workspace's own records. */
  async summary(workspace: ActiveWorkspace, now = new Date()): Promise<ReplySummary> {
    const workspaceId = workspace.id;
    const [interested, emailsSent, repliesThisWeek, handledForYou] = await Promise.all([
      // An unlabelled reply always counts: it is listed as unlabelled, not as one of the unwanted labels.
      this.db.inboundMessage.count({
        where: {
          workspaceId,
          ...CAMPAIGN_REPLY_FILTER,
          handledAt: null,
          OR: [{ label: null }, { label: { notIn: [...NOT_WANTED_LABELS] } }],
        },
      }),
      this.db.campaignSend.count({ where: { workspaceId, state: 'sent' } }),
      this.db.inboundMessage.count({
        where: {
          workspaceId,
          ...CAMPAIGN_REPLY_FILTER,
          receivedAt: { gte: new Date(now.getTime() - SUMMARY_WEEK_DAYS * DAY_MS) },
        },
      }),
      this.db.inboundMessage.count({
        where: {
          workspaceId,
          kind: { in: ['auto_reply', 'bounce'] },
          outboundKey: CAMPAIGN_REPLY_FILTER.outboundKey,
        },
      }),
    ]);
    return { interested, emailsSent, repliesThisWeek, handledForYou };
  }

  /** One reply with the records it points at. Not found and not yours answer the same 404. */
  async get(workspace: ActiveWorkspace, replyId: string): Promise<ReplyView> {
    const reply = await this.owned(workspace, replyId);
    const drawn = await this.draw(workspace, [reply]);
    return drawn.get(reply.id)?.view as ReplyView;
  }

  /** The stored reply itself, for the services that answer it or write about it. */
  async owned(workspace: ActiveWorkspace, replyId: string): Promise<StoredReply> {
    const reply = await this.db.inboundMessage.findFirst({
      where: { id: replyId, workspaceId: workspace.id, ...CAMPAIGN_REPLY_FILTER },
    });
    if (!reply) throw new AppError('NOT_FOUND');
    return reply;
  }

  /** The person dealt with it outside Leadoko. Marking it twice keeps the first time. */
  async markHandled(workspace: ActiveWorkspace, userId: string, replyId: string, requestId?: string) {
    const reply = await this.owned(workspace, replyId);
    await this.db.inboundMessage.updateMany({
      where: { id: reply.id, workspaceId: workspace.id, handledAt: null },
      data: { handledAt: new Date(), handledBy: userId },
    });
    await this.audit.record({
      workspaceId: workspace.id,
      userId,
      action: 'reply.handled',
      targetId: reply.id,
      requestId,
    });
  }

  /** Records that the answer under `key` was queued; the time is kept from an earlier "dealt with" if there was one. */
  async markAnswered(workspace: ActiveWorkspace, userId: string, replyId: string, key: string, now: Date) {
    await this.db.inboundMessage.updateMany({
      where: { id: replyId, workspaceId: workspace.id },
      data: { answerKey: key, handledBy: userId },
    });
    // The earlier of the two times: an answer after "dealt with" keeps the first time.
    await this.db.inboundMessage.updateMany({
      where: { id: replyId, workspaceId: workspace.id, OR: [{ handledAt: null }, { handledAt: { gt: now } }] },
      data: { handledAt: now },
    });
  }

  /** The records behind one reply, for the answer that threads under it and the writing help that reads it. */
  async recordsFor(workspace: ActiveWorkspace, reply: StoredReply): Promise<ReplyRecords> {
    const drawn = await this.draw(workspace, [reply]);
    return drawn.get(reply.id)?.records ?? {};
  }

  // The records each reply points at, loaded for the whole page at once, and the view drawn from them.
  private async draw(workspace: ActiveWorkspace, replies: StoredReply[]): Promise<Map<string, Drawn>> {
    const workspaceId = workspace.id;
    const keys = new Map(replies.map((reply) => [reply.id, parseOutboundKey(reply.outboundKey ?? '')]));
    const ids = (pick: (key: { campaignId: string; leadId: string }) => string) =>
      [...new Set([...keys.values()].flatMap((key) => (key ? [pick(key)] : [])))].filter(isId);
    const [leads, campaigns, mailboxes, sent] = await Promise.all([
      this.db.lead.findMany({ where: { workspaceId, id: { in: ids((key) => key.leadId) } } }),
      this.db.campaign.findMany({
        where: { workspaceId, id: { in: ids((key) => key.campaignId) } },
        select: { id: true, name: true },
      }),
      this.db.mailbox.findMany({
        where: { workspaceId, id: { in: replies.map((reply) => reply.mailboxId) } },
        select: { id: true, address: true },
      }),
      this.db.outboundEmailRecord.findMany({
        where: { workspaceId, id: { in: replies.flatMap((reply) => reply.outboundId ?? []) } },
        select: { id: true, message: true },
      }),
    ]);
    const byId = <T extends { id: string }>(rows: T[]) => new Map(rows.map((row) => [row.id, row]));
    const leadById = byId(leads);
    const campaignById = byId(campaigns);
    const mailboxById = byId(mailboxes);
    const sentById = byId(sent);

    const drawn = new Map<string, Drawn>();
    for (const reply of replies) {
      const key = keys.get(reply.id);
      const records: ReplyRecords = {
        lead: key ? leadById.get(key.leadId) : undefined,
        campaign: key ? campaignById.get(key.campaignId) : undefined,
        mailbox: mailboxById.get(reply.mailboxId),
        sentMessage: reply.outboundId ? sentById.get(reply.outboundId)?.message : undefined,
      };
      const view = toReplyView(reply, records, key?.campaignId ?? '');
      drawn.set(view.id, { view, records });
    }
    return drawn;
  }
}
