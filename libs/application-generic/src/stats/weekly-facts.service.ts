import { DB, type Db, type Prisma } from '@leadoko/dal/db';
import { isId } from '@leadoko/dal/ids';
import { Inject, Injectable } from '@nestjs/common';
import { AllowanceService } from '../allowance/allowance.service.js';
import { parseOutboundKey } from '../campaigns/outbound-key.js';
import { CAMPAIGN_REPLY_FILTER } from '../replies/reply-view.js';
import { displayNameOrFallback } from '../text/display-name.js';
import type { WeeklyFacts } from './weekly-report-values.js';

// The campaign numbers of one week for the Monday email (docs/portal.md, Weekly summary), all read with the
// workspace pinned. Counts that the portal's inbox stats already have (replies, bounces, opt-outs) come from there,
// so the email and the dashboard never disagree.

const WAITING_PEOPLE_SHOWN = 3;
const CAMPAIGNS_SHOWN = 5;
const SNIPPET_LENGTH = 140;

export type WeekRange = { start: Date; end: Date; previousStart: Date };
type ColdTotals = { replies: number; bounces: number; optOuts: number };

@Injectable()
export class WeeklyFactsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly allowance: AllowanceService
  ) {}

  async factsFor(workspaceId: string, week: WeekRange, cold: ColdTotals, repliesUrl: string): Promise<WeeklyFacts> {
    const inWeek = { gte: week.start, lt: week.end };
    const waitingFilter = {
      workspaceId,
      ...CAMPAIGN_REPLY_FILTER,
      handledAt: null,
    } satisfies Prisma.InboundMessageWhereInput;
    const [sent, sentLastWeek, opened, outOfOffice, waiting, waitingPeople, campaigns, balance] = await Promise.all([
      this.db.campaignSend.count({ where: { workspaceId, state: 'sent', sentAt: inWeek } }),
      this.db.campaignSend.count({
        where: { workspaceId, state: 'sent', sentAt: { gte: week.previousStart, lt: week.start } },
      }),
      this.db.campaignSend.count({ where: { workspaceId, openedAt: inWeek } }),
      this.db.inboundMessage.count({
        where: {
          workspaceId,
          kind: 'auto_reply',
          outboundKey: CAMPAIGN_REPLY_FILTER.outboundKey,
          receivedAt: inWeek,
        },
      }),
      this.db.inboundMessage.count({ where: waitingFilter }),
      this.waitingPeople(workspaceId, waitingFilter, repliesUrl),
      this.campaignRows(workspaceId, week),
      this.allowance.balance(workspaceId),
    ]);
    return {
      sent,
      sentLastWeek,
      bounced: cold.bounces,
      opened,
      replies: cold.replies,
      waiting,
      unsubscribed: cold.optOuts,
      outOfOffice,
      waitingPeople,
      campaigns,
      usage: { used: balance.used, allowance: balance.allowance, resetDate: dateWords(balance.resetsAt) },
    };
  }

  // The newest replies nobody has answered yet, named from the lead they answer.
  private async waitingPeople(
    workspaceId: string,
    filter: Prisma.InboundMessageWhereInput,
    repliesUrl: string
  ): Promise<WeeklyFacts['waitingPeople']> {
    const replies = await this.db.inboundMessage.findMany({
      where: filter,
      select: { fromAddress: true, excerpt: true, outboundKey: true },
      orderBy: { receivedAt: 'desc' },
      take: WAITING_PEOPLE_SHOWN,
    });
    const leadIds = replies.flatMap((reply) => parseOutboundKey(reply.outboundKey ?? '')?.leadId ?? []).filter(isId);
    const leads = await this.db.lead.findMany({
      where: { workspaceId, id: { in: leadIds } },
      select: { id: true, firstName: true, lastName: true, companyName: true, companyDomain: true },
    });
    const byId = new Map(leads.map((lead) => [lead.id, lead]));
    return replies.map((reply) => {
      const lead = byId.get(parseOutboundKey(reply.outboundKey ?? '')?.leadId ?? '');
      const fullName = [lead?.firstName, lead?.lastName].filter(Boolean).join(' ');
      return {
        // Names and excerpts come from other people's mail, so they are cleaned before they go into an email.
        name: displayNameOrFallback(fullName, 'person', reply.fromAddress ?? 'Someone'),
        company: displayNameOrFallback(lead?.companyName, 'workspace', lead?.companyDomain ?? ''),
        snippet: (reply.excerpt ?? '').replace(/\s+/g, ' ').trim().slice(0, SNIPPET_LENGTH),
        replyUrl: repliesUrl,
      };
    });
  }

  // The busiest campaigns of the week: emails sent, people who replied, and replies still to answer.
  private async campaignRows(workspaceId: string, week: WeekRange): Promise<WeeklyFacts['campaigns']> {
    const inWeek = { gte: week.start, lt: week.end };
    const sentRows = await this.db.campaignSend.groupBy({
      by: ['campaignId'],
      where: { workspaceId, state: 'sent', sentAt: inWeek },
      _count: { _all: true },
      orderBy: { _count: { campaignId: 'desc' } },
      take: CAMPAIGNS_SHOWN,
    });
    if (sentRows.length === 0) return [];
    const ids = sentRows.map((row) => row.campaignId);
    const [names, replied, waiting] = await Promise.all([
      this.db.campaign.findMany({ where: { workspaceId, id: { in: ids } }, select: { id: true, name: true } }),
      this.db.lead.groupBy({
        by: ['campaignId'],
        where: { workspaceId, campaignId: { in: ids }, status: 'replied', stoppedAt: inWeek },
        _count: { _all: true },
      }),
      this.waitingByCampaign(workspaceId),
    ]);
    const nameOf = new Map(names.map((campaign) => [campaign.id, campaign.name]));
    const repliedOf = new Map(replied.map((row) => [row.campaignId, row._count._all]));
    return sentRows.map((row) => ({
      name: nameOf.get(row.campaignId) ?? 'Campaign',
      sent: row._count._all,
      replies: repliedOf.get(row.campaignId) ?? 0,
      waiting: waiting.get(row.campaignId) ?? 0,
    }));
  }

  private async waitingByCampaign(workspaceId: string): Promise<Map<string, number>> {
    const replies = await this.db.inboundMessage.findMany({
      where: { workspaceId, ...CAMPAIGN_REPLY_FILTER, handledAt: null },
      select: { outboundKey: true },
    });
    const counts = new Map<string, number>();
    for (const reply of replies) {
      const campaignId = parseOutboundKey(reply.outboundKey ?? '')?.campaignId;
      if (campaignId) counts.set(campaignId, (counts.get(campaignId) ?? 0) + 1);
    }
    return counts;
  }
}

/** "December 1, 2026": when this period's emails start again (or the trial ends); empty when not known. */
function dateWords(at: Date | null | undefined): string {
  return at ? at.toLocaleDateString('en-US', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : '';
}
