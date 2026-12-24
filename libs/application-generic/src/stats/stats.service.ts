import { DB, type Db } from '@leadoko/dal/db';
import { Inject, Injectable } from '@nestjs/common';
import type { HealthEventType } from '../health/health-transition.js';
import { DomainsService } from '../mailboxes/domains/domains.service.js';
import type { MailboxStatus } from '../mailboxes/mailbox.schema.js';
import { type MailboxSummary, toMailboxSummary } from '../mailboxes/mailbox-summary.js';
import { MailboxUsageService, type UsageInbox } from '../mailboxes/mailbox-usage.service.js';
import { BRAKE_BOUNCE_WINDOW_DAYS } from '../warmup/shared/pattern-limits.js';
import { type Alert, buildAlerts } from './alerts.js';
import {
  assembleInboxCounts,
  type ColdSentByMailbox,
  emptyRows,
  type InboxCounts,
  type InboxRows,
  type ReceivedByMailbox,
  type StoppedLeadsByMailbox,
  totalCounts,
  type WarmupSentByMailbox,
} from './inbox-stats.js';
import { buildOverview, type OverviewStats } from './overview.js';
import { daysBefore, periodStarts, todayIn } from './periods.js';

// The customer portal's numbers (docs/portal.md), read for one workspace at a time. Every read is scoped by
// workspaceId and by the workspace's own client inboxes, so a seed inbox or another customer's data can never
// appear: seeds live in their own workspace and are never `kind: 'client'`. Sent counts come from the mailbox day
// rows, the one counter every confirmed send increments, so the portal and the admin never disagree.

export const INBOX_STATS_DAYS_DEFAULT = 30;
export const INBOX_STATS_DAYS_MAX = 90;
// The CSV holds every inbox; a workspace with more than this is not a portal customer any more.
const EXPORT_MAX_INBOXES = 1000;
const RECOVERY_NEWS_DAYS = 7;
const DAY_MS = 86_400_000;

export type InboxStatsRow = MailboxSummary & InboxCounts;

export type InboxStatsReply = {
  days: number;
  items: InboxStatsRow[];
  totals: InboxCounts;
};

type StoppedStatus = StoppedLeadsByMailbox['status'];
const STOPPED_STATUSES: readonly StoppedStatus[] = ['replied', 'bounced', 'opted_out'];

@Injectable()
export class StatsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly usage: MailboxUsageService,
    private readonly domains: DomainsService
  ) {}

  /** Emails sent today, this week and this month in the workspace's own timezone, warm-up and cold apart. */
  async overview(workspaceId: string, now = new Date()): Promise<OverviewStats> {
    const periods = periodStarts(todayIn(await this.usage.timeZoneOf(workspaceId), now));
    const inboxIds = (await this.clientInboxes(workspaceId)).map((inbox) => inbox.id);
    const rows = inboxIds.length
      ? await this.db.mailboxDay.findMany({
          where: {
            workspaceId,
            mailboxId: { in: inboxIds },
            day: { gte: earliestDay(periods.weekStart, periods.monthStart) },
          },
          select: { day: true, warmupSent: true, campaignSent: true },
        })
      : [];
    return buildOverview(rows, periods);
  }

  /** Every client inbox with its counts over the last `days` days, and the totals. */
  async inboxes(workspaceId: string, days: number, mailboxId?: string, now = new Date()): Promise<InboxStatsReply> {
    const inboxes = await this.clientInboxes(workspaceId, EXPORT_MAX_INBOXES, mailboxId);
    const since = daysBefore(todayIn(await this.usage.timeZoneOf(workspaceId), now), days);
    const [counts, usage] = await Promise.all([
      this.countsFor(workspaceId, inboxes, since, now),
      this.usage.usageFor(workspaceId, inboxes, now),
    ]);
    return {
      days,
      items: inboxes.map((inbox) => ({
        ...toMailboxSummary(inbox, usage.get(inbox.id)),
        ...(counts.get(inbox.id) as InboxCounts),
      })),
      totals: totalCounts(counts.values()),
    };
  }

  /** What needs a look right now, in plain words with a next step. */
  async alerts(workspaceId: string, now = new Date()): Promise<Alert[]> {
    const inboxes = await this.clientInboxes(workspaceId);
    const inboxIds = inboxes.map((inbox) => inbox.id);
    const [blocked, domains, events] = await Promise.all([
      this.reputationBlocked(workspaceId, inboxIds, now),
      this.domains.allWithHealth(workspaceId),
      inboxIds.length
        ? this.db.healthEvent.findMany({
            where: {
              workspaceId,
              mailboxId: { in: inboxIds },
              type: 'recovered',
              at: { gte: new Date(now.getTime() - RECOVERY_NEWS_DAYS * DAY_MS) },
            },
          })
        : [],
    ]);
    return buildAlerts({
      mailboxes: inboxes.map((inbox) => ({
        id: inbox.id,
        address: inbox.address,
        status: inbox.status as MailboxStatus,
        band: inbox.health?.band ?? 'healthy',
        state: inbox.warmup?.health,
        reason: inbox.health?.reason,
        reputationBlocked: blocked.has(inbox.id),
      })),
      domains: domains.map((domain) => ({
        id: domain.id,
        name: domain.name,
        health: domain.health,
        problems: domain.dns.problems,
      })),
      events: events.map((event) => ({
        mailboxId: event.mailboxId,
        type: event.type as HealthEventType,
        at: event.at,
      })),
    });
  }

  /** Only this workspace's own inboxes, never a seed. Newest first. */
  private async clientInboxes(
    workspaceId: string,
    limit = EXPORT_MAX_INBOXES,
    mailboxId?: string
  ): Promise<UsageInbox[]> {
    return this.db.mailbox.findMany({
      where: { workspaceId, kind: 'client', ...(mailboxId ? { id: mailboxId } : {}) },
      orderBy: { id: 'desc' },
      take: limit,
    });
  }

  private async countsFor(workspaceId: string, inboxes: UsageInbox[], sinceDay: string, now: Date) {
    const ids = inboxes.map((inbox) => inbox.id);
    if (inboxes.length === 0) return assembleInboxCounts(ids, emptyRows());
    const sinceAt = new Date(`${sinceDay}T00:00:00Z`);
    const [warmupSent, coldSent, stopped, received] = await Promise.all([
      this.warmupSentRows(workspaceId, ids, sinceDay),
      this.coldSentRows(workspaceId, ids, sinceDay),
      this.stoppedRows(workspaceId, ids, sinceAt, now),
      this.receivedRows(workspaceId, ids, sinceAt, now),
    ]);
    const rows: InboxRows = { warmupSent, coldSent, stopped, received };
    return assembleInboxCounts(ids, rows);
  }

  private async warmupSentRows(
    workspaceId: string,
    inboxIds: string[],
    sinceDay: string
  ): Promise<WarmupSentByMailbox[]> {
    const rows = await this.db.mailboxDay.groupBy({
      by: ['mailboxId'],
      where: { workspaceId, mailboxId: { in: inboxIds }, day: { gte: sinceDay } },
      _sum: { warmupSent: true },
    });
    return rows.map((row) => ({ mailboxId: row.mailboxId, sent: row._sum.warmupSent ?? 0 }));
  }

  // Campaign sends by step, from the same rows whose `sent` stamp counted the mailbox's day.
  private async coldSentRows(workspaceId: string, inboxIds: string[], sinceDay: string): Promise<ColdSentByMailbox[]> {
    // Grouped by step, then folded into first emails and follow-ups: a group by "step > 0" is not a column.
    const rows = await this.db.campaignSend.groupBy({
      by: ['mailboxId', 'step'],
      where: { workspaceId, mailboxId: { in: inboxIds }, day: { gte: sinceDay }, state: 'sent' },
      _count: { _all: true },
    });
    const sent = new Map<string, ColdSentByMailbox>();
    for (const row of rows) {
      const followUp = row.step > 0;
      const key = `${row.mailboxId}:${followUp}`;
      const total = sent.get(key) ?? { mailboxId: row.mailboxId, followUp, sent: 0 };
      total.sent += row._count._all;
      sent.set(key, total);
    }
    return [...sent.values()];
  }

  // One per person: a lead stops the moment its first reply, bounce or opt-out arrives (campaign-stops.service.ts).
  private async stoppedRows(
    workspaceId: string,
    inboxIds: string[],
    sinceAt: Date,
    now: Date
  ): Promise<StoppedLeadsByMailbox[]> {
    const rows = await this.db.lead.groupBy({
      by: ['mailboxId', 'status'],
      where: {
        workspaceId,
        mailboxId: { in: inboxIds },
        status: { in: [...STOPPED_STATUSES] },
        stoppedAt: { gte: sinceAt, lte: now },
      },
      _count: { _all: true },
    });
    return rows.flatMap((row) =>
      row.mailboxId ? [{ mailboxId: row.mailboxId, status: row.status as StoppedStatus, n: row._count._all }] : []
    );
  }

  // Warm-up mail received: what seeds sent us, and replies whose answered email was a warm-up email.
  private async receivedRows(
    workspaceId: string,
    inboxIds: string[],
    sinceAt: Date,
    now: Date
  ): Promise<ReceivedByMailbox[]> {
    // Joined to the email each message answered, to know whether that was a warm-up email.
    const rows = await this.db.$queryRaw<{ mailboxId: string; kind: string; purpose: string | null; n: bigint }[]>`
      SELECT i."mailboxId", i."kind", o."purpose", COUNT(*) AS n
      FROM "inbound_messages" i
      LEFT JOIN "outbound_emails" o ON o."id" = i."outboundId" AND o."workspaceId" = i."workspaceId"
      WHERE i."workspaceId" = ${workspaceId}::uuid
        AND i."mailboxId" = ANY(${inboxIds}::uuid[])
        AND i."kind" IN ('reply', 'warmup_received')
        AND i."receivedAt" >= ${sinceAt}
        AND i."receivedAt" <= ${now}
      GROUP BY i."mailboxId", i."kind", o."purpose"
    `;
    return rows.map((row) => ({
      mailboxId: row.mailboxId,
      kind: row.kind as ReceivedByMailbox['kind'],
      purpose: (row.purpose ?? undefined) as ReceivedByMailbox['purpose'],
      n: Number(row.n),
    }));
  }

  // Inboxes with a bounce over 30 days that named a blocklist or the sender's reputation.
  private async reputationBlocked(workspaceId: string, inboxIds: string[], now: Date) {
    if (inboxIds.length === 0) return new Set<string>();
    const rows = await this.db.inboundMessage.findMany({
      where: {
        workspaceId,
        mailboxId: { in: inboxIds },
        kind: 'bounce',
        bounceCause: 'reputation_block',
        receivedAt: { gte: new Date(now.getTime() - BRAKE_BOUNCE_WINDOW_DAYS * DAY_MS) },
      },
      distinct: ['mailboxId'],
      select: { mailboxId: true },
    });
    return new Set(rows.map((row) => row.mailboxId));
  }
}

// Day keys sort as text, so the earlier of two is the smaller string.
function earliestDay(a: string, b: string): string {
  return a < b ? a : b;
}
