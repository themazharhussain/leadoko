import { DB, type Db } from '@leadoko/dal/db';
import { Inject, Injectable } from '@nestjs/common';
import { HealthStateService } from '../health/health-state.service.js';
import { canSendCold, coldDailyLimit, dailySendLimit } from '../sending/cold-limits.js';
import { COLD_MATURE_DAYS } from '../sending/limits.js';
import { fullVolumeDay } from '../stats/full-volume.js';
import { todayIn } from '../stats/periods.js';
import { DEFAULT_TIMEZONE } from '../warmup/plan/warmup-facts.service.js';
import type { MailboxStatus } from './mailbox.schema.js';
import type { MailboxRow, MailboxUsage } from './mailbox-summary.js';

// What each client inbox may send today and has sent (docs/portal.md, Daily limit): today's warm-up target from the
// planner, plus the cold limit once it is ready (libs/application-generic/src/sending/cold-limits.ts), against the emails that reached `sent`
// today. Read for one page of inboxes at a time.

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
    const [sent, failingSince] = await Promise.all([
      this.sentToday(workspaceId, inboxes, today),
      this.dnsFailingSince(workspaceId, inboxes),
    ]);
    const usage = new Map<string, MailboxUsage>();
    for (const inbox of inboxes) {
      const id = inbox.id;
      const cold = await this.coldLimit(inbox, inbox.domainId ? failingSince.get(inbox.domainId) : undefined, now);
      usage.set(id, {
        sentToday: sent.get(id) ?? 0,
        dailyLimit: (inbox.warmup.target ?? 0) + cold,
        fullVolumeOn:
          fullVolumeDay({
            mailboxId: id,
            status: inbox.status as MailboxStatus,
            rampDays: inbox.warmup.day ?? 0,
            today,
          }) ?? undefined,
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

  private async dnsFailingSince(workspaceId: string, inboxes: UsageInbox[]) {
    const domainIds = inboxes.flatMap((inbox) => (inbox.domainId ? [inbox.domainId] : []));
    if (domainIds.length === 0) return new Map<string, Date | undefined>();
    const domains = await this.db.domain.findMany({
      where: { workspaceId, id: { in: domainIds } },
      select: { id: true, dns: true },
    });
    return new Map(domains.map((domain) => [domain.id, domain.dns.failingSince]));
  }

  // Cold emails the inbox may send today; 0 until it is ready (libs/application-generic/src/sending/cold-limits.service.ts, by the same rules).
  private async coldLimit(inbox: UsageInbox, dnsFailingSince: Date | undefined, now: Date): Promise<number> {
    const band = inbox.health?.band ?? 'healthy';
    const allowed = canSendCold({ status: inbox.status as MailboxStatus, band, dnsFailingSince }, now);
    if (!allowed.ok) return 0;
    const readyAt = inbox.warmup.readyAt;
    const since = new Date(Math.max(readyAt?.getTime() ?? 0, now.getTime() - COLD_MATURE_DAYS * DAY_MS));
    const badBandEvents = readyAt ? await this.health.badBandEventsSince(inbox.workspaceId, inbox.id, since) : 0;
    return dailySendLimit({
      coldLimit: coldDailyLimit({ readyAt, badBandEvents, now }),
      coldFactor: inbox.health?.coldFactor ?? 1,
      mailboxDailyLimit: inbox.dailyLimit,
    });
  }
}
