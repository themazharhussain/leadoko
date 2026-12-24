import { DB, type Db } from '@leadoko/dal/db';
import { Inject, Injectable } from '@nestjs/common';
import type { CampaignStatus } from '../campaigns/campaign.schema.js';
import { CampaignsService } from '../campaigns/campaigns.service.js';
import { acrossWorkspaces } from '../db/tenancy.js';
import { AppError } from '../errors/error-codes.js';
import { containsText, type Page, type PageQuery, pageQuery, toPage } from '../http/paging.js';
import { LEAD_STATUSES, type LeadStatus } from '../leads/lead.schema.js';
import { AdminLookups } from './admin-lookups.js';

export type AdminCampaignQuery = PageQuery & { status?: CampaignStatus; search?: string; workspaceId?: string };

export type AdminCampaignRow = {
  id: string;
  workspaceId: string;
  workspaceName: string;
  name: string;
  status: CampaignStatus;
  counts: Record<LeadStatus, number>;
  // Emails that reached a provider, all time and since midnight UTC.
  sent: number;
  sentToday: number;
  // Bounced people as a share of everyone emailed, in percent with one decimal.
  bounceRate: number;
  createdAt: Date;
};

type SendCount = { sent: number; today: number };

/** Every workspace's campaigns for staff (docs/security.md). Reads span every workspace; the pause/resume and delete
 * writes run through the customer's own campaign service, pinned to the campaign's workspace and audited there. */
@Injectable()
export class AdminCampaignsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly lookups: AdminLookups,
    private readonly campaignsSvc: CampaignsService
  ) {}

  // The two writes below reuse the customer's own service, pinned to the campaign's workspace with an owner role, so
  // they behave exactly as the customer doing it, keep every tenancy rule, and are audited under that workspace.
  private async workspaceOf(campaignId: string): Promise<string> {
    const campaign = await acrossWorkspaces('admin opens one customer campaign', () =>
      this.db.campaign.findFirst({ where: { id: campaignId, deletedAt: null }, select: { workspaceId: true } })
    );
    if (!campaign) throw new AppError('NOT_FOUND');
    return campaign.workspaceId;
  }

  /** Pause or resume any workspace's campaign (super_admin). `active` starts or resumes sending; `paused` stops it. */
  async setStatus(
    campaignId: string,
    status: Exclude<CampaignStatus, 'draft'>,
    userId: string,
    requestId?: string
  ): Promise<void> {
    const workspaceId = await this.workspaceOf(campaignId);
    await this.campaignsSvc.setStatus({ id: workspaceId, role: 'owner' }, userId, campaignId, status, requestId);
  }

  /** Delete any workspace's campaign (super_admin); sending stops at once and waiting people are finished. */
  async remove(campaignId: string, userId: string, requestId?: string): Promise<void> {
    const workspaceId = await this.workspaceOf(campaignId);
    await this.campaignsSvc.remove({ id: workspaceId, role: 'owner' }, userId, campaignId, requestId);
  }

  async list(query: AdminCampaignQuery): Promise<Page<AdminCampaignRow>> {
    const { where, orderBy, take } = pageQuery(query);
    const rows = await acrossWorkspaces('admin campaign list', () =>
      this.db.campaign.findMany({
        where: {
          deletedAt: null,
          ...(query.workspaceId ? { workspaceId: query.workspaceId } : {}),
          ...(query.status ? { status: query.status } : {}),
          ...(query.search ? { name: containsText(query.search) } : {}),
          ...where,
        },
        orderBy,
        take,
      })
    );
    const page = toPage(rows, query, (row) => row);
    const ids = page.items.map((doc) => doc.id);

    const [statusCounts, sendCounts, names] = await Promise.all([
      this.leadCounts(ids),
      this.sendCounts(ids),
      this.lookups.workspaceNames(page.items.map((doc) => doc.workspaceId)),
    ]);

    return {
      nextCursor: page.nextCursor,
      items: page.items.map((doc) => {
        const id = doc.id;
        const counts = statusCounts.get(id) ?? emptyCounts();
        const sends = sendCounts.get(id);
        return {
          id,
          workspaceId: doc.workspaceId,
          workspaceName: names.get(doc.workspaceId) ?? '',
          name: doc.name,
          status: doc.status as CampaignStatus,
          counts,
          sent: sends?.sent ?? 0,
          sentToday: sends?.today ?? 0,
          bounceRate: bounceRate(counts),
          createdAt: doc.createdAt,
        };
      }),
    };
  }

  private async leadCounts(campaignIds: string[]): Promise<Map<string, Record<LeadStatus, number>>> {
    if (campaignIds.length === 0) return new Map();
    const rows = await acrossWorkspaces('admin campaign lead counts', () =>
      this.db.lead.groupBy({
        by: ['campaignId', 'status'],
        where: { campaignId: { in: campaignIds } },
        _count: { _all: true },
      })
    );
    const counts = new Map<string, Record<LeadStatus, number>>();
    for (const row of rows) {
      const current = counts.get(row.campaignId) ?? emptyCounts();
      current[row.status as LeadStatus] = row._count._all;
      counts.set(row.campaignId, current);
    }
    return counts;
  }

  private async sendCounts(campaignIds: string[]): Promise<Map<string, SendCount>> {
    if (campaignIds.length === 0) return new Map();
    const midnight = new Date();
    midnight.setUTCHours(0, 0, 0, 0);
    const rows = await acrossWorkspaces(
      'admin campaign send counts',
      () =>
        this.db.$queryRaw<{ campaignId: string; sent: bigint; today: bigint }[]>`
        SELECT "campaignId"::text AS "campaignId", count(*) AS "sent",
          count(*) FILTER (WHERE "sentAt" >= ${midnight}) AS "today"
        FROM "sends"
        WHERE "campaignId" = ANY(${campaignIds}::uuid[]) AND "state" = 'sent'
        GROUP BY "campaignId"`
    );
    return new Map(rows.map((row) => [row.campaignId, { sent: Number(row.sent), today: Number(row.today) }]));
  }
}

function emptyCounts(): Record<LeadStatus, number> {
  return Object.fromEntries(LEAD_STATUSES.map((status) => [status, 0])) as Record<LeadStatus, number>;
}

/** Bounced people out of everyone who has been emailed (queued people have not been), in percent. */
export function bounceRate(counts: Record<LeadStatus, number>): number {
  const emailed = LEAD_STATUSES.filter((status) => status !== 'queued').reduce((sum, s) => sum + counts[s], 0);
  if (emailed === 0) return 0;
  return Math.round((counts.bounced / emailed) * 1000) / 10;
}
