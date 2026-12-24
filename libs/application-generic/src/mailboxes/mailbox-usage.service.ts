import { DB, type Db } from '@leadoko/dal/db';
import { Inject, Injectable } from '@nestjs/common';
import { BRAKE_WINDOW_DAYS } from '../health/brake-limits.js';
import { HealthStateService } from '../health/health-state.service.js';
import { canSendCold, coldDailyLimit, dailySendLimit } from '../sending/cold-limits.js';
import { COLD_MATURE_DAYS } from '../sending/limits.js';
import { addDays, DEFAULT_TIMEZONE } from '../shared/local-time.js';
import { todayIn } from '../stats/periods.js';
import type { MailboxStatus } from './mailbox.schema.js';
import type { MailboxRow, MailboxUsage } from './mailbox-summary.js';

// What each client inbox may send today and has sent (docs/sending.md, Daily limit): its campaign limit today
// (libs/application-generic/src/sending/cold-limits.ts) against the emails that reached `sent` today, and its sent,
// bounced and replied counts over 7 days. Read for one page of inboxes at a time.

export type UsageInbox = MailboxRow;

const DAY_MS = 86_400_000;

@Injectable()
export class MailboxUsageService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly health: HealthStateService
  ) {}

  async timeZoneOf(workspaceId: string): Promise<string> {
    const workspace = await this.db.workspace.findUnique({ where: { id: workspaceId }, select: { timezone: true } });
    return workspace?.timezone ?? DEFAULT_TIMEZONE;
  }

  /** Usage per inbox id, for inboxes of one workspace. */
  async usageFor(workspaceId: string, inboxes: UsageInbox[], now = new Date()): Promise<Map<string, MailboxUsage>> {
    const today = todayIn(await this.timeZoneOf(workspaceId), now);
    const [sent, failingSince, week] = await Promise.all([
      this.sentToday(workspaceId, inboxes, today),
      this.dnsFailingSince(workspaceId, inboxes),
      this.lastSevenDays(workspaceId, inboxes, today, now),
    ]);
    const usage = new Map<string, MailboxUsage>();
    for (const inbox of inboxes) {
      const id = inbox.id;
      const cold = await this.coldLimit(inbox, inbox.domainId ? failingSince.get(inbox.domainId) : undefined, now);
      const counts = week.get(id);
      usage.set(id, {
        sentToday: sent.get(id) ?? 0,
        dailyLimit: cold,
        sent7d: counts?.sent ?? 0,
        bounces7d: counts?.bounces ?? 0,
        replies7d: counts?.replies ?? 0,
      });
    }
    return usage;
  }

  private async sentToday(workspaceId: string, inboxes: UsageInbox[], today: string) {
    if (inboxes.length === 0) return new Map<string, number>();
    const rows = await this.db.outboundEmailRecord.groupBy({
      by: ['mailboxId'],
      where: {
        workspaceId,
        mailboxId: { in: inboxes.map((inbox) => inbox.id) },
        day: today,
        state: 'sent',
        purpose: { not: 'test' },
      },
      _count: { _all: true },
    });
    return new Map(rows.map((row) => [row.mailboxId, row._count._all]));
  }

  // The day rows hold what campaigns sent and what bounced; a reply is a stored inbound message of kind "reply".
  private async lastSevenDays(workspaceId: string, inboxes: UsageInbox[], today: string, now: Date) {
    const counts = new Map<string, { sent: number; bounces: number; replies: number }>();
    if (inboxes.length === 0) return counts;
    const mailboxIds = inboxes.map((inbox) => inbox.id);
    const [days, replies] = await Promise.all([
      this.db.mailboxDay.groupBy({
        by: ['mailboxId'],
        where: { workspaceId, mailboxId: { in: mailboxIds }, day: { gt: addDays(today, -BRAKE_WINDOW_DAYS) } },
        _sum: { campaignSent: true, bounces: true },
      }),
      this.db.inboundMessage.groupBy({
        by: ['mailboxId'],
        where: {
          workspaceId,
          mailboxId: { in: mailboxIds },
          kind: 'reply',
          receivedAt: { gt: new Date(now.getTime() - BRAKE_WINDOW_DAYS * DAY_MS) },
        },
        _count: { _all: true },
      }),
    ]);
    for (const id of mailboxIds) counts.set(id, { sent: 0, bounces: 0, replies: 0 });
    for (const row of days) {
      const entry = counts.get(row.mailboxId);
      if (entry) Object.assign(entry, { sent: row._sum.campaignSent ?? 0, bounces: row._sum.bounces ?? 0 });
    }
    for (const row of replies) {
      const entry = counts.get(row.mailboxId);
      if (entry) entry.replies = row._count._all;
    }
    return counts;
  }

  private async dnsFailingSince(workspaceId: string, inboxes: UsageInbox[]) {
    const domainIds = inboxes.flatMap((inbox) => (inbox.domainId ? [inbox.domainId] : []));
    if (domainIds.length === 0) return new Map<string, Date | undefined>();
    const domains = await this.db.domain.findMany({
      where: { workspaceId, id: { in: domainIds } },
      select: { id: true, dns: true },
    });
    return new Map(domains.map((domain) => [domain.id, domain.dns.failingSince]));
  }

  // Campaign emails the inbox may send today; 0 until it is ready (libs/application-generic/src/sending/cold-limits.service.ts, by the same rules).
  private async coldLimit(inbox: UsageInbox, dnsFailingSince: Date | undefined, now: Date): Promise<number> {
    const band = inbox.health?.band ?? 'healthy';
    const allowed = canSendCold({ status: inbox.status as MailboxStatus, band, dnsFailingSince }, now);
    if (!allowed.ok) return 0;
    const readyAt = inbox.readyAt ?? undefined;
    const since = new Date(Math.max(readyAt?.getTime() ?? 0, now.getTime() - COLD_MATURE_DAYS * DAY_MS));
    const badBandEvents = readyAt ? await this.health.badBandEventsSince(inbox.workspaceId, inbox.id, since) : 0;
    return dailySendLimit({
      coldLimit: coldDailyLimit({ readyAt, badBandEvents, now }),
      coldFactor: inbox.health?.coldFactor ?? 1,
      mailboxDailyLimit: inbox.dailyLimit,
    });
  }
}
