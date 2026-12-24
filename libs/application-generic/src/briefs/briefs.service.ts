import { DB, type Db, type Prisma } from '@leadoko/dal/db';
import { InjectQueue } from '@nestjs/bullmq';
import { Inject, Injectable } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { AllowanceService } from '../allowance/allowance.service.js';
import { AppError } from '../errors/error-codes.js';
import { type Page, type PageQuery, pageQuery, toPage } from '../http/paging.js';
import { LeadAiService } from '../providers/ai/lead-ai.service.js';
import type { SearchPlan } from '../providers/ai/lead-prompts.js';
import { QUEUES } from '../queues/queue-names.js';
import { localDay } from '../warmup/shared/local-time.js';
import { AuditService } from '../workspaces/audit.service.js';
import type { ActiveWorkspace } from '../workspaces/workspaces.service.js';
import type { BriefStatus } from './brief.schema.js';
import { fillJobOptions } from './brief-jobs.js';
import { newSliceDrafts, type SliceDraft, slicesFromPlan } from './brief-plan.js';
import { type BriefDoc, type BriefView, toBriefView, toPickView, toRunView, toWaitlistView } from './brief-views.js';
import { DAILY_SEARCH_CAP, LEAD_SCHEDULE_EVERY_MS, REVIEW_FIRST_ON } from './limits.js';
import { MorningService } from './morning.service.js';
import type { PickStatus } from './pick.schema.js';
import type { WaitlistStatus } from './waitlist.schema.js';

// The customer's side of lead finding (outreach.md §2, §4): briefs and their plans, the waiting list, the review
// tick list and credits. Every read and write is scoped to the active workspace; the campaign a brief feeds is
// checked to be in the same workspace before it is saved.

export type NewBrief = { text: string; campaignId: string; mode?: 'auto' | 'review'; allowRisky?: boolean };
export type BriefChange = {
  text?: string;
  // "also include Scotland", "not charities": the plan is re-made with this note.
  editNote?: string;
  plan?: SearchPlan;
  campaignId?: string;
  mode?: 'auto' | 'review';
  allowRisky?: boolean;
  status?: Extract<BriefStatus, 'on' | 'paused'>;
};

@Injectable()
export class BriefsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly ai: LeadAiService,
    private readonly allowance: AllowanceService,
    private readonly morning: MorningService,
    private readonly audit: AuditService,
    @InjectQueue(QUEUES.LEADS_FILL) private readonly fillQueue: Queue
  ) {}

  async create(workspace: ActiveWorkspace, userId: string, input: NewBrief, requestId?: string): Promise<BriefView> {
    await this.checkCampaign(workspace.id, input.campaignId);
    const plan = await this.ai.planBrief(input.text, { workspaceId: workspace.id });
    if (!plan) throw new AppError('AI_UNAVAILABLE');
    const brief = await this.db.brief.create({
      data: {
        workspaceId: workspace.id,
        campaignId: input.campaignId,
        text: input.text,
        plan: plan as Prisma.InputJsonValue,
        status: 'on',
        mode: await this.modeFor(workspace, input.mode),
        allowRisky: input.allowRisky ?? false,
        createdBy: userId,
      },
    });
    await this.db.slice.createMany({
      data: slicesFromPlan(plan).map((draft) => sliceRow(draft, workspace.id, brief.id, 0)),
    });
    await this.queueFill(workspace.id, brief.id);
    await this.audit.record({
      workspaceId: workspace.id,
      userId,
      action: 'brief.created',
      targetId: brief.id,
      requestId,
    });
    return this.get(workspace, brief.id);
  }

  async list(workspace: ActiveWorkspace, page: PageQuery, campaignId?: string): Promise<Page<BriefView>> {
    const { where, orderBy, take } = pageQuery(page);
    const rows = await this.db.brief.findMany({
      where: { workspaceId: workspace.id, ...(campaignId ? { campaignId } : {}), ...where },
      orderBy,
      take,
    });
    return toPage(rows, page, (row) => toBriefView(row));
  }

  async get(workspace: ActiveWorkspace, briefId: string): Promise<BriefView> {
    const brief = await this.load(workspace.id, briefId);
    const scope = { workspaceId: workspace.id, briefId };
    const [waiting, toReview, queued, slicesOpen, slicesDone] = await Promise.all([
      this.db.waitlistEntry.count({ where: { ...scope, status: 'waiting' } }),
      this.db.pick.count({ where: { ...scope, status: 'review' } }),
      this.db.pick.count({ where: { ...scope, status: 'queued' } }),
      this.db.slice.count({ where: { ...scope, status: 'open' } }),
      this.db.slice.count({ where: { ...scope, status: 'done' } }),
    ]);
    return toBriefView(brief, { waiting, toReview, queued, slicesOpen, slicesDone });
  }

  async update(workspace: ActiveWorkspace, userId: string, briefId: string, change: BriefChange, requestId?: string) {
    const brief = await this.load(workspace.id, briefId);
    if (change.campaignId) await this.checkCampaign(workspace.id, change.campaignId);
    const set: Prisma.BriefUncheckedUpdateManyInput = {};
    if (change.campaignId) set.campaignId = change.campaignId;
    if (change.mode) set.mode = await this.modeFor(workspace, change.mode);
    if (change.allowRisky !== undefined) set.allowRisky = change.allowRisky;
    if (change.status) {
      set.status = change.status;
      set.pausedReason = change.status === 'paused' ? 'customer' : null;
    }
    const newPlan = await this.replan(workspace.id, brief, change);
    if (newPlan) {
      set.plan = newPlan as Prisma.InputJsonValue;
      if (change.text) set.text = change.text;
      // A changed plan may reopen a dry brief: its new slices give it somewhere to look.
      if (brief.status === 'dry' && !change.status) set.status = 'on';
    }
    await this.db.brief.updateMany({ where: { id: briefId, workspaceId: workspace.id }, data: set });
    if (newPlan) await this.addSlices(workspace.id, brief, newPlan);
    await this.audit.record({
      workspaceId: workspace.id,
      userId,
      action: 'brief.changed',
      targetId: briefId,
      details: { fields: Object.keys(set) },
      requestId,
    });
    return this.get(workspace, briefId);
  }

  async remove(workspace: ActiveWorkspace, userId: string, briefId: string, requestId?: string): Promise<void> {
    await this.load(workspace.id, briefId);
    const where = { workspaceId: workspace.id, briefId };
    await Promise.all([
      this.db.slice.deleteMany({ where }),
      this.db.waitlistEntry.deleteMany({ where }),
      this.db.pick.deleteMany({ where: { ...where, status: 'review' } }),
    ]);
    await this.db.brief.deleteMany({ where: { id: briefId, workspaceId: workspace.id } });
    await this.audit.record({
      workspaceId: workspace.id,
      userId,
      action: 'brief.deleted',
      targetId: briefId,
      requestId,
    });
  }

  async listWaitlist(workspace: ActiveWorkspace, briefId: string, page: PageQuery, status?: WaitlistStatus) {
    await this.load(workspace.id, briefId);
    const { where, orderBy, take } = pageQuery(page);
    const rows = await this.db.waitlistEntry.findMany({
      where: { workspaceId: workspace.id, briefId, ...(status ? { status } : {}), ...where },
      orderBy: status === 'waiting' ? [{ score: 'desc' }, { id: 'desc' }] : orderBy,
      take,
    });
    return toPage(rows, page, toWaitlistView);
  }

  async listPicks(workspace: ActiveWorkspace, briefId: string, page: PageQuery, status?: PickStatus) {
    await this.load(workspace.id, briefId);
    const { where, orderBy, take } = pageQuery(page);
    const rows = await this.db.pick.findMany({
      where: { workspaceId: workspace.id, briefId, ...(status ? { status } : {}), ...where },
      orderBy,
      take,
    });
    return toPage(rows, page, toPickView);
  }

  /** Review-first (outreach.md §2): the ticked picks join the campaign now; the rest keep waiting. */
  async approvePicks(workspace: ActiveWorkspace, userId: string, briefId: string, ids: string[], requestId?: string) {
    await this.load(workspace.id, briefId);
    let count = 0;
    for (const id of ids) {
      // The status flip is the claim: a double click queues each person once.
      const [pick] = await this.db.pick.updateManyAndReturn({
        where: { id, workspaceId: workspace.id, briefId, status: 'review' },
        data: { status: 'queued', queuedAt: new Date() },
      });
      if (!pick) continue;
      await this.morning.handOver(pick);
      count += 1;
    }
    await this.audit.record({
      workspaceId: workspace.id,
      userId,
      action: 'brief.picks_approved',
      targetId: briefId,
      details: { count },
      requestId,
    });
    return { count };
  }

  async dismissPicks(workspace: ActiveWorkspace, userId: string, briefId: string, ids: string[], requestId?: string) {
    await this.load(workspace.id, briefId);
    const result = await this.db.pick.updateMany({
      where: { id: { in: ids }, workspaceId: workspace.id, briefId, status: 'review' },
      data: { status: 'dismissed' },
    });
    await this.audit.record({
      workspaceId: workspace.id,
      userId,
      action: 'brief.picks_dismissed',
      targetId: briefId,
      details: { count: result.count },
      requestId,
    });
    return { count: result.count };
  }

  async listRuns(workspace: ActiveWorkspace, briefId: string, page: PageQuery) {
    await this.load(workspace.id, briefId);
    const { where, orderBy, take } = pageQuery(page);
    const rows = await this.db.runLog.findMany({
      where: { workspaceId: workspace.id, briefId, ...where },
      orderBy,
      take,
    });
    return toPage(rows, page, toRunView);
  }

  /** The current period's emails (docs/billing.md): the trial's, or the paid month's from its billing date. */
  async creditsFor(workspace: ActiveWorkspace, now = new Date()) {
    const settings = await this.db.workspace.findUnique({ where: { id: workspace.id }, select: { timezone: true } });
    const day = localDay(now, settings?.timezone ?? 'Europe/London').key;
    const balance = await this.allowance.balance(workspace.id, now, day);
    return { ...balance, dailyCap: DAILY_SEARCH_CAP };
  }

  /** Automatic while review-first is off (REVIEW_FIRST_ON); otherwise what was asked, else the workspace's default. */
  private async modeFor(workspace: ActiveWorkspace, asked?: 'auto' | 'review'): Promise<'auto' | 'review'> {
    if (!REVIEW_FIRST_ON) return 'auto';
    if (asked) return asked;
    const settings = await this.db.workspace.findUnique({ where: { id: workspace.id }, select: { leadMode: true } });
    return settings?.leadMode === 'review' ? 'review' : 'auto';
  }

  private async load(workspaceId: string, briefId: string): Promise<BriefDoc> {
    const brief = await this.db.brief.findFirst({ where: { id: briefId, workspaceId } });
    if (!brief) throw new AppError('NOT_FOUND');
    return brief;
  }

  // A campaign in another workspace answers exactly like one that does not exist.
  private async checkCampaign(workspaceId: string, campaignId: string): Promise<void> {
    const exists = await this.db.campaign.findFirst({
      where: { id: campaignId, workspaceId, deletedAt: null },
      select: { id: true },
    });
    if (!exists) throw new AppError('NOT_FOUND');
  }

  // A new text or an edit note re-plans with the AI; a plan sent whole is taken as the customer's own edit.
  private async replan(workspaceId: string, brief: BriefDoc, change: BriefChange): Promise<SearchPlan | null> {
    if (change.plan) return change.plan;
    if (!change.text && !change.editNote) return null;
    const plan = await this.ai.planBrief(
      change.text ?? brief.text,
      { workspaceId, briefId: brief.id },
      brief.plan as SearchPlan,
      change.editNote
    );
    if (!plan) throw new AppError('AI_UNAVAILABLE');
    return plan;
  }

  private async addSlices(workspaceId: string, brief: BriefDoc, plan: SearchPlan): Promise<void> {
    const labels = await this.db.slice.findMany({ where: { workspaceId, briefId: brief.id }, select: { label: true } });
    const drafts = newSliceDrafts(plan, new Set(labels.map((slice) => slice.label)));
    if (drafts.length === 0) return;
    const round = brief.sliceRounds + 1;
    await this.db.slice.createMany({ data: drafts.map((draft) => sliceRow(draft, workspaceId, brief.id, round)) });
    await this.db.brief.updateMany({ where: { id: brief.id, workspaceId }, data: { sliceRounds: round } });
    await this.queueFill(workspaceId, brief.id);
  }

  private async queueFill(workspaceId: string, briefId: string): Promise<void> {
    const slot = Math.floor(Date.now() / LEAD_SCHEDULE_EVERY_MS);
    await this.fillQueue.add('fill', { workspaceId, briefId }, fillJobOptions(briefId, slot));
  }
}

function sliceRow(draft: SliceDraft, workspaceId: string, briefId: string, round: number) {
  return { ...draft, filters: draft.filters as Prisma.InputJsonValue, workspaceId, briefId, round };
}
