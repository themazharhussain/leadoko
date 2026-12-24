import { type Campaign, DB, type Db, type Lead, type Mailbox, Prisma } from '@leadoko/dal/db';
import { InjectQueue } from '@nestjs/bullmq';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { AllowanceService } from '../allowance/allowance.service.js';
import { outboundKey, sendIdFor } from '../campaigns/outbound-key.js';
import { campaignSenders, sendFromOf } from '../campaigns/send-from.js';
import type { AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { acrossWorkspaces } from '../db/tenancy.js';
import type { CompanyRoom } from '../leads/lead-rules.js';
import { QUEUES } from '../queues/queue-names.js';
import { DEFAULT_TIMEZONE } from '../warmup/plan/warmup-facts.service.js';
import { pausedWorkspaceIds } from '../workspaces/workspace-pause.js';
import { CampaignEmailBuilder } from './campaign-email-builder.js';
import { campaignSendJobOptions } from './campaign-send-job.js';
import { CampaignSendsService, type NewSend } from './campaign-sends.service.js';
import { CampaignVersionsService } from './campaign-versions.service.js';
import { ColdLimitsService } from './cold-limits.service.js';
import { pickSends, type SendPick } from './cold-pick.js';
import { campaignWindow, planSlots, safeWindow, sendDay } from './cold-schedule.js';
import { COLD_GAP_MIN_MS, RESERVATION_EXPIRES_AFTER_MS } from './limits.js';
import { OutboundEmailsService } from './outbound-emails.service.js';

// The campaign scheduler (warmup.md §6): every tick, for each ready mailbox of each active campaign, picks the
// follow-ups due and then new people within the day's limits, reserves each step and queues it for its moment.
// It never sends and never calls a provider; the sender role runs campaign.send.

type PlannedCampaign = Campaign;
type PlanMailbox = Pick<Mailbox, 'id' | 'address' | 'displayName' | 'signature' | 'provider' | 'auth'>;
type PlanLead = Lead;

const DAY_MS = 86_400_000;

// More new candidates than slots are read, since some companies will have had their person today.
const CANDIDATES_PER_SLOT = 4;

@Injectable()
export class CampaignPlannerService {
  private readonly logger = new Logger(CampaignPlannerService.name);

  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly limits: ColdLimitsService,
    private readonly sends: CampaignSendsService,
    private readonly outbound: OutboundEmailsService,
    private readonly emails: CampaignEmailBuilder,
    private readonly versions: CampaignVersionsService,
    private readonly allowance: AllowanceService,
    @InjectQueue(QUEUES.CAMPAIGN_SEND) private readonly sendQueue: Queue,
    @Inject(APP_CONFIG) private readonly config: AppConfig
  ) {}

  /** One tick: plans every active campaign. Returns how many steps were reserved. */
  async planAll(now = new Date()): Promise<number> {
    if (this.config.SENDING_DISABLED) return 0;
    const campaigns = await acrossWorkspaces('the campaign planner plans every active campaign', () =>
      this.db.campaign.findMany({ where: { status: 'active', deletedAt: null } })
    );
    // A paused workspace reserves nothing, so no email is taken from its allowance while it is paused.
    const paused = await pausedWorkspaceIds(this.db);
    let reserved = 0;
    for (const campaign of campaigns) {
      if (paused.has(campaign.workspaceId)) continue;
      try {
        reserved += await this.planCampaign(campaign, now);
      } catch (error) {
        // One campaign's trouble never stops the others' sends.
        this.logger.error(
          { workspaceId: campaign.workspaceId, campaignId: campaign.id, error: (error as Error).name },
          'Campaign plan failed'
        );
      }
    }
    return reserved;
  }

  async planCampaign(campaign: PlannedCampaign, now: Date): Promise<number> {
    const timeZone = await this.timeZoneOf(campaign.workspaceId);
    let reserved = 0;
    for (const mailboxId of await this.sendersOf(campaign)) {
      reserved += await this.planMailbox(campaign, mailboxId, timeZone, now);
    }
    return reserved;
  }

  // "All ready inboxes" is read at plan time, so an inbox that became ready today joins without anyone saving.
  private async sendersOf(campaign: PlannedCampaign): Promise<string[]> {
    if (sendFromOf(campaign) === 'chosen') return campaign.mailboxIds;
    const ready = await this.db.mailbox.findMany({
      where: { workspaceId: campaign.workspaceId, kind: 'client', status: 'ready' },
      select: { id: true },
    });
    return campaignSenders(
      campaign,
      ready.map((mailbox) => mailbox.id)
    );
  }

  private async planMailbox(campaign: PlannedCampaign, mailboxId: string, timeZone: string, now: Date) {
    const { workspaceId } = campaign;
    const limits = await this.limits.limitsFor(workspaceId, mailboxId, campaign.steps.length - 1, now);
    if (!limits || limits.refusal || limits.dailyLimit === 0) return 0;
    const mailbox: PlanMailbox | null = await this.db.mailbox.findFirst({
      where: { id: mailboxId, workspaceId },
      select: { id: true, address: true, displayName: true, signature: true, provider: true, auth: true },
    });
    if (!mailbox) return 0;

    const day = sendDay(now, timeZone);
    // Every campaign email counts against the current period (docs/billing.md): once it is used up, or sending is not
    // allowed (trial over, unpaid, cancelled), nothing more is planned.
    if ((await this.allowance.balance(workspaceId, now)).remaining === 0) return 0;
    // The campaign's own days and hours, inside the safe window (CLAUDE.md, Sending Safety).
    const window = safeWindow(campaign.sendWindow);
    const today = await this.sends.reservedOn(workspaceId, mailboxId, day);
    const followUps = await this.followUpsDue(campaign, mailboxId, timeZone, now);
    const newLeads = await this.queuedLeads(campaign, limits.newContacts * CANDIDATES_PER_SLOT);
    const picks = pickSends({
      dailyLimit: limits.dailyLimit,
      newContacts: limits.newContacts,
      reservedToday: today.total,
      startedToday: today.intros,
      followUps: followUps.map((lead) => ({ leadId: lead.id, step: lead.nextStep })),
      newLeads: newLeads.map((lead) => ({ leadId: lead.id, companyDomain: lead.companyDomain })),
      companies: await this.companyRoom(campaign, day, newLeads),
    });
    if (picks.length === 0) return 0;

    const slots = planSlots({
      now,
      timeZone,
      window,
      lastSendAt: await this.sends.lastDueAt(workspaceId, mailboxId, day),
      busy: await this.warmupTimes(workspaceId, mailboxId, now),
      count: picks.length,
    });
    const leadsById = new Map([...followUps, ...newLeads].map((lead) => [lead.id, lead]));
    let reserved = 0;
    for (const [index, pick] of picks.entries()) {
      const slot = slots[index];
      const lead = leadsById.get(pick.leadId);
      if (!slot || !lead) break;
      const dueAt = laterOf(slot, pick.isNew ? undefined : lead.nextDueAt);
      // A follow-up due late in the day may not fit before the window closes; it waits for the next plan.
      if (dueAt >= campaignWindow(day, timeZone, window).end) continue;
      if (await this.reserveStep(campaign, mailbox, lead, pick, { day, dueAt, now })) reserved += 1;
    }
    return reserved;
  }

  /**
   * Reserves one step: the outbound email, the `sends` row, the lead's state, then the job. Every write is
   * idempotent, so a plan that crashed halfway is finished by the next one rather than repeated.
   */
  private async reserveStep(
    campaign: PlannedCampaign,
    mailbox: PlanMailbox,
    lead: PlanLead,
    pick: SendPick,
    at: { day: string; dueAt: Date; now: Date }
  ): Promise<boolean> {
    const step = campaign.steps[pick.step];
    if (!step) return false;
    // Given with the first email and kept for every reminder, so a thread never mixes wordings.
    const version = pick.step === 0 ? await this.versions.versionFor(campaign, lead) : (lead.version ?? 0);
    const key = outboundKey({ campaignId: campaign.id, leadId: lead.id, step: pick.step });
    // The row id comes from the key, so a plan that crashed halfway writes the same id the stored email's pixel names.
    const sendId = sendIdFor(key);
    const send: NewSend = {
      id: sendId,
      workspaceId: campaign.workspaceId,
      campaignId: campaign.id,
      leadId: lead.id,
      step: pick.step,
      version,
      mailboxId: mailbox.id,
      outboundKey: key,
      day: at.day,
      dueAt: at.dueAt,
    };
    const email = await this.emails.build({
      campaign,
      step,
      version,
      lead,
      mailbox,
      previousStep: pick.step - 1,
      sendId,
    });
    if (!email) return false;
    const ref = { sendId, workspaceId: campaign.workspaceId };
    // Taken before anything is written, so a used-up period leaves no reservation behind.
    const period = await this.allowance.takeEmail(ref, at.now);
    if (!period) return false;
    let row: 'reserved' | 'duplicate';
    try {
      await this.outbound.reserve({
        workspaceId: campaign.workspaceId,
        mailboxId: mailbox.id,
        key,
        purpose: 'campaign',
        day: at.day,
        email,
      });
      row = await this.sends.reserve({ ...send, charged: true, chargedPeriod: period });
    } catch (error) {
      await this.allowance.giveBackEmail(ref, period);
      throw error;
    }
    // A plan that crashed halfway already took this step's email when it wrote the row.
    if (row === 'duplicate') await this.allowance.giveBackEmail(ref, period);
    await this.sends.markLeadReserved(send);
    await this.sendQueue.add(
      'send',
      {
        workspaceId: campaign.workspaceId,
        campaignId: campaign.id,
        leadId: lead.id,
        step: pick.step,
        key,
      },
      campaignSendJobOptions(key, at.dueAt, at.now)
    );
    return row === 'reserved';
  }

  // Follow-ups this mailbox owes today: active leads whose next step is due before the window closes and not yet reserved.
  private async followUpsDue(campaign: PlannedCampaign, mailboxId: string, timeZone: string, now: Date) {
    const { end } = campaignWindow(sendDay(now, timeZone), timeZone, safeWindow(campaign.sendWindow));
    const due = await this.db.lead.findMany({
      where: {
        workspaceId: campaign.workspaceId,
        campaignId: campaign.id,
        mailboxId,
        status: 'active',
        nextStep: { gt: 0, lt: campaign.steps.length },
        nextDueAt: { lte: end },
      },
      orderBy: { nextDueAt: 'asc' },
    });
    // A step already reserved has reservedStep at nextStep; comparing two columns is not a Prisma filter.
    return due.filter((lead) => lead.nextStep > lead.reservedStep);
  }

  private async queuedLeads(campaign: PlannedCampaign, limit: number) {
    if (limit === 0) return [];
    return this.db.lead.findMany({
      where: { workspaceId: campaign.workspaceId, campaignId: campaign.id, status: 'queued', reservedStep: -1 },
      orderBy: { id: 'asc' },
      take: limit,
    });
  }

  // Per company among the candidates: people started on today anywhere in the workspace, and in this campaign so far.
  private async companyRoom(campaign: PlannedCampaign, day: string, candidates: PlanLead[]) {
    const domains = [...new Set(candidates.map((lead) => lead.companyDomain))];
    const room = new Map<string, CompanyRoom>(domains.map((domain) => [domain, { startedToday: 0, inCampaign: 0 }]));
    if (domains.length === 0) return room;
    const started = await this.db.$queryRaw<{ companyDomain: string; today: bigint; inCampaign: bigint }[]>(Prisma.sql`
      SELECT "companyDomain",
        COUNT(*) FILTER (WHERE "startedDay" = ${day}) AS "today",
        COUNT(*) FILTER (WHERE "campaignId" = ${campaign.id}::uuid) AS "inCampaign"
      FROM "leads"
      WHERE "workspaceId" = ${campaign.workspaceId}::uuid AND "companyDomain" = ANY(${domains}::text[]) AND "status" <> 'queued'
      GROUP BY "companyDomain"`);
    for (const row of started) {
      room.set(row.companyDomain, { startedToday: Number(row.today), inCampaign: Number(row.inCampaign) });
    }
    return room;
  }

  /**
   * Reservations nobody finished (a crashed engine, a job out of attempts) are given back or closed, so a lead is
   * never left stuck. The outbound reservation says whether the email may have gone.
   */
  async reclaim(now = new Date()): Promise<number> {
    const stale = await acrossWorkspaces('the campaign reclaimer resolves stale reservations in every workspace', () =>
      this.sends.staleReserved(new Date(now.getTime() - RESERVATION_EXPIRES_AFTER_MS))
    );
    for (const send of stale) {
      const record = await this.outbound.find(send.outboundKey, send.workspaceId);
      if (record?.state === 'sent') {
        await this.sends.markSent(
          send,
          { messageId: record.messageId, threadId: record.threadId, sentAt: record.sentAt ?? now },
          { finished: true }
        );
      } else if (record?.state === 'ambiguous') {
        await this.sends.markFailed(send, 'unconfirmed', now, true);
      } else {
        await this.sends.release(send);
      }
    }
    return stale.length;
  }

  private async timeZoneOf(workspaceId: string): Promise<string> {
    return (
      (await this.db.workspace.findUnique({ where: { id: workspaceId }, select: { timezone: true } }))?.timezone ??
      DEFAULT_TIMEZONE
    );
  }

  /** When this mailbox's warm-up emails go from now to the end of the day, so campaign emails keep clear of them. */
  private async warmupTimes(workspaceId: string, mailboxId: string, now: Date): Promise<Date[]> {
    const rows = await this.db.warmupMessage.findMany({
      where: {
        workspaceId,
        fromMailboxId: mailboxId,
        sentAt: { gte: new Date(now.getTime() - COLD_GAP_MIN_MS), lt: new Date(now.getTime() + DAY_MS) },
      },
      select: { sentAt: true },
    });
    return rows.map((row) => row.sentAt);
  }
}

function laterOf(slot: Date, due: Date | null | undefined): Date {
  return due && due > slot ? due : slot;
}
