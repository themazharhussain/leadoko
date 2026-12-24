import { type Campaign, DB, type Db, isUniqueViolation, Prisma } from '@leadoko/dal/db';
import { Inject, Injectable } from '@nestjs/common';
import { AppError } from '../errors/error-codes.js';
import { containsText, type PageQuery, pageQuery, toPage } from '../http/paging.js';
import type { LeadStatus } from '../leads/lead.schema.js';
import { LeadsService } from '../leads/leads.service.js';
import { CAMPAIGN_OPEN_TRACKING_DEFAULT } from '../sending/limits.js';
import { cleanDisplayName } from '../text/display-name.js';
import { AuditService } from '../workspaces/audit.service.js';
import type { ActiveWorkspace } from '../workspaces/workspaces.service.js';
import type { CampaignStatus } from './campaign.schema.js';
import type { CampaignInput, CampaignPatch, CampaignView } from './campaign-dto.js';
import { firstFreeName, nameKeyOf } from './campaign-name.js';
import { type CampaignStats, CampaignStatsService } from './campaign-stats.service.js';
import { wordingsOf } from './email-versions.js';
import { sendFromOf } from './send-from.js';
import { type VersionStats, VersionStatsService, versionKey } from './version-stats.service.js';

// Campaign CRUD (docs/campaigns.md). Every read and write is pinned to the caller's workspace; a campaign's
// mailboxes are checked to be the workspace's own before they are saved.

type StoredCampaign = Campaign;
type Filter = { status?: CampaignStatus; search?: string };

@Injectable()
export class CampaignsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly leadCounts: LeadsService,
    private readonly stats: CampaignStatsService,
    private readonly versionStats: VersionStatsService,
    private readonly audit: AuditService
  ) {}

  async list(workspace: ActiveWorkspace, filter: Filter, page: PageQuery) {
    const query = pageQuery(page);
    const docs = await this.db.campaign.findMany({
      where: {
        workspaceId: workspace.id,
        deletedAt: null,
        ...(filter.status ? { status: filter.status } : {}),
        ...(filter.search ? { name: containsText(filter.search) } : {}),
        ...query.where,
      },
      orderBy: query.orderBy,
      take: query.take,
    });
    const numbers = await Promise.all(docs.map((doc) => this.numbersFor(workspace, doc)));
    return toPage(docs, page, (doc) => toView(doc, numbers[docs.indexOf(doc)] ?? emptyNumbers()));
  }

  /** One campaign, with how each version of each of its emails is doing (the list leaves those numbers out). */
  async get(workspace: ActiveWorkspace, campaignId: string): Promise<CampaignView> {
    const campaign = await this.owned(workspace, campaignId);
    const [numbers, versions] = await Promise.all([
      this.numbersFor(workspace, campaign),
      this.versionStats.statsFor(workspace.id, [campaign.id]),
    ]);
    return toView(campaign, numbers, versions);
  }

  async create(workspace: ActiveWorkspace, userId: string, input: CampaignInput, requestId?: string) {
    const mailboxIds = await this.ownedMailboxes(workspace, input.mailboxIds);
    const templateId = await this.ownedTemplate(workspace, input.templateId);
    const wanted = cleanDisplayName(input.name, 'workspace');
    const insert = async () => {
      const name = await this.freeName(workspace, wanted);
      return this.db.campaign.create({
        data: {
          workspaceId: workspace.id,
          ...named(name),
          mailboxIds,
          sendFrom: input.sendFrom ?? 'chosen',
          templateId,
          steps: input.steps,
          sendWindow: input.sendWindow ?? Prisma.DbNull,
          openTracking: input.openTracking ?? CAMPAIGN_OPEN_TRACKING_DEFAULT,
          createdBy: userId,
        },
      });
    };
    // Another save took the same name between our look and our insert: the next look sees it and numbers past it.
    const created = await insert().catch((error: unknown) => {
      if (isUniqueViolation(error)) return insert();
      throw error;
    });
    await this.audit.record({
      workspaceId: workspace.id,
      userId,
      action: 'campaign.created',
      targetId: created.id,
      requestId,
    });
    return this.get(workspace, created.id);
  }

  async update(
    workspace: ActiveWorkspace,
    userId: string,
    campaignId: string,
    patch: CampaignPatch,
    requestId?: string
  ) {
    await this.owned(workspace, campaignId);
    const fields = {
      ...(patch.name !== undefined ? named(cleanDisplayName(patch.name, 'workspace')) : {}),
      ...(patch.mailboxIds ? { mailboxIds: await this.ownedMailboxes(workspace, patch.mailboxIds) } : {}),
      ...(patch.sendFrom ? { sendFrom: patch.sendFrom } : {}),
      ...(patch.openTracking !== undefined ? { openTracking: patch.openTracking } : {}),
      ...(patch.steps ? { steps: patch.steps } : {}),
      ...(patch.templateId !== undefined ? { templateId: await this.ownedTemplate(workspace, patch.templateId) } : {}),
    };
    const data: Prisma.CampaignUncheckedUpdateManyInput = { ...fields };
    // A null sendWindow goes back to the full window.
    if (patch.sendWindow === null) data.sendWindow = Prisma.DbNull;
    else if (patch.sendWindow) data.sendWindow = patch.sendWindow;
    try {
      await this.db.campaign.updateMany({ where: { id: campaignId, workspaceId: workspace.id }, data });
    } catch (error) {
      // The customer typed this name, so a clash is theirs to choose about rather than quietly renumbered.
      if (isUniqueViolation(error) && typeof fields.name === 'string') {
        throw new AppError(
          'CAMPAIGN_NAME_TAKEN',
          `You already have a campaign called “${fields.name}”. Choose another name.`
        );
      }
      throw error;
    }
    await this.audit.record({
      workspaceId: workspace.id,
      userId,
      action: 'campaign.updated',
      targetId: campaignId,
      details: { fields: Object.keys(fields) },
      requestId,
    });
    return this.get(workspace, campaignId);
  }

  /** Starts, pauses or resumes. A campaign needs at least one inbox to send from and its first email written before it starts. */
  async setStatus(
    workspace: ActiveWorkspace,
    userId: string,
    campaignId: string,
    status: Exclude<CampaignStatus, 'draft'>,
    requestId?: string
  ) {
    const campaign = await this.owned(workspace, campaignId);
    if (status === 'active' && !(await this.hasSender(workspace, campaign)))
      await this.refuseNoSender(workspace, campaign);
    if (status === 'active' && !campaign.steps[0]?.body.trim()) {
      throw new AppError('VALIDATION_FAILED', 'Write the first email before starting.');
    }
    // A campaign with nobody to email and nothing to find them from would say "Flying" and never send.
    if (status === 'active' && !(await this.hasPeopleOrBrief(workspace, campaignId))) {
      throw new AppError(
        'VALIDATION_FAILED',
        'Add people from a spreadsheet, or tell us who you want to reach, before you start.'
      );
    }
    await this.db.campaign.updateMany({ where: { id: campaignId, workspaceId: workspace.id }, data: { status } });
    await this.audit.record({
      workspaceId: workspace.id,
      userId,
      action: status === 'active' ? 'campaign.started' : 'campaign.paused',
      targetId: campaignId,
      requestId,
    });
    return this.get(workspace, campaignId);
  }

  /** Stops sending at once; people still waiting are finished, people already emailed keep their replies. */
  async remove(workspace: ActiveWorkspace, userId: string, campaignId: string, requestId?: string) {
    await this.owned(workspace, campaignId);
    const now = new Date();
    await this.db.campaign.updateMany({
      where: { id: campaignId, workspaceId: workspace.id },
      data: { status: 'paused', deletedAt: now, nameKey: null },
    });
    await this.db.lead.updateMany({
      where: { workspaceId: workspace.id, campaignId, status: { in: ['queued', 'active'] } },
      data: { status: 'finished', stopReason: 'campaign_deleted', stoppedAt: now },
    });
    await this.audit.record({
      workspaceId: workspace.id,
      userId,
      action: 'campaign.deleted',
      targetId: campaignId,
      requestId,
    });
  }

  private async numbersFor(workspace: ActiveWorkspace, campaign: StoredCampaign): Promise<Numbers> {
    const [counts, stats] = await Promise.all([
      this.leadCounts.countsFor(workspace.id, campaign.id),
      this.stats.statsFor(workspace.id, campaign.id),
    ]);
    return { counts, stats };
  }

  // "All ready inboxes" needs one ready right now; "chosen" needs the list, which only its ready members use.
  // Leadoko chose this name (New campaign), so a clash is numbered quietly; the unique index settles a race.
  private async freeName(workspace: ActiveWorkspace, name: string): Promise<string> {
    const key = nameKeyOf(name);
    const pattern = new RegExp(`^${escapeRegExp(key)}( \\(\\d+\\))?$`);
    const near = await this.db.campaign.findMany({
      where: { workspaceId: workspace.id, nameKey: { startsWith: key } },
      select: { nameKey: true },
    });
    const taken = near.flatMap((row) => (row.nameKey && pattern.test(row.nameKey) ? row.nameKey : []));
    return firstFreeName(name, new Set(taken));
  }

  // People still waiting or being emailed, or a brief that finds new ones each working morning.
  private async hasPeopleOrBrief(workspace: ActiveWorkspace, campaignId: string): Promise<boolean> {
    const [people, brief] = await Promise.all([
      this.db.lead.findFirst({
        where: { workspaceId: workspace.id, campaignId, status: { in: ['queued', 'active'] } },
        select: { id: true },
      }),
      this.db.brief.findFirst({ where: { workspaceId: workspace.id, campaignId }, select: { id: true } }),
    ]);
    return people !== null || brief !== null;
  }

  // Says what to do: connect one, wait for one to get ready, or (chosen accounts) pick one.
  private async refuseNoSender(workspace: ActiveWorkspace, campaign: StoredCampaign): Promise<never> {
    if (sendFromOf(campaign) === 'chosen') {
      throw new AppError('VALIDATION_FAILED', 'Choose at least one email account to send from first.');
    }
    const connected = await this.db.mailbox.findFirst({
      where: { workspaceId: workspace.id, kind: 'client' },
      select: { id: true },
    });
    throw new AppError(connected !== null ? 'CAMPAIGN_ACCOUNTS_GETTING_READY' : 'CAMPAIGN_NO_EMAIL_ACCOUNT');
  }

  private async hasSender(workspace: ActiveWorkspace, campaign: StoredCampaign): Promise<boolean> {
    if (sendFromOf(campaign) === 'chosen') return campaign.mailboxIds.length > 0;
    const ready = await this.db.mailbox.findFirst({
      where: { workspaceId: workspace.id, kind: 'client', status: 'ready' },
      select: { id: true },
    });
    return ready !== null;
  }

  private async owned(workspace: ActiveWorkspace, campaignId: string): Promise<StoredCampaign> {
    const campaign = await this.db.campaign.findFirst({
      where: { id: campaignId, workspaceId: workspace.id, deletedAt: null },
    });
    if (!campaign) throw new AppError('NOT_FOUND');
    return campaign;
  }

  // A saved email from another workspace answers like one that does not exist. Null means "none".
  private async ownedTemplate(workspace: ActiveWorkspace, id: string | null | undefined): Promise<string | null> {
    if (!id) return null;
    const owned = await this.db.template.findFirst({ where: { id, workspaceId: workspace.id }, select: { id: true } });
    if (!owned) throw new AppError('NOT_FOUND');
    return id;
  }

  // A mailbox id from another workspace answers like one that does not exist.
  private async ownedMailboxes(workspace: ActiveWorkspace, ids: string[]): Promise<string[]> {
    const wanted = [...new Set(ids)];
    if (wanted.length === 0) return [];
    const found = await this.db.mailbox.findMany({
      where: { id: { in: wanted }, workspaceId: workspace.id, kind: 'client' },
      select: { id: true },
    });
    if (found.length !== wanted.length) throw new AppError('NOT_FOUND');
    return wanted;
  }
}

type Numbers = { counts: Record<LeadStatus, number>; stats: CampaignStats };

const NO_RESULTS = { sent: 0, opened: 0, replied: 0 };

function emptyNumbers(): Numbers {
  return {
    counts: { queued: 0, active: 0, replied: 0, bounced: 0, opted_out: 0, finished: 0 },
    stats: { emailed: 0, opened: 0, replied: 0, interested: 0 },
  };
}

export function toView(
  campaign: StoredCampaign,
  { counts, stats }: Numbers,
  versions: VersionStats = new Map()
): CampaignView {
  return {
    id: campaign.id,
    name: campaign.name,
    status: campaign.status as CampaignStatus,
    mailboxIds: campaign.mailboxIds,
    sendFrom: sendFromOf(campaign),
    templateId: campaign.templateId ?? undefined,
    steps: campaign.steps.map((step, index) => ({
      subject: step.subject,
      body: step.body,
      offsetDays: step.offsetDays,
      ...(step.versions?.length ? { versions: step.versions.map(({ subject, body }) => ({ subject, body })) } : {}),
      // Sent, opened and replied for version A, then B and C (email-versions.ts).
      results: wordingsOf(step).map((_, version) => versions.get(versionKey(index, version)) ?? NO_RESULTS),
    })),
    ...(campaign.sendWindow
      ? {
          sendWindow: {
            days: [...campaign.sendWindow.days],
            fromHour: campaign.sendWindow.fromHour,
            untilHour: campaign.sendWindow.untilHour,
          },
        }
      : {}),
    openTracking: campaign.openTracking ?? CAMPAIGN_OPEN_TRACKING_DEFAULT,
    counts,
    stats,
    createdAt: campaign.createdAt.toISOString(),
    updatedAt: campaign.updatedAt.toISOString(),
  };
}

function named(name: string): { name: string; nameKey: string } {
  return { name, nameKey: nameKeyOf(name) };
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
