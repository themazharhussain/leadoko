import { DB, type Db } from '@leadoko/dal/db';
import { Inject, Injectable } from '@nestjs/common';
import { HealthStateService } from '../health/health-state.service.js';
import type { MailboxStatus } from '../mailboxes/mailbox.schema.js';
import {
  type ColdRefusal,
  canSendCold,
  coldDailyLimit,
  dailySendLimit,
  isMature,
  newContactsPerDay,
} from './cold-limits.js';
import { COLD_MATURE_DAYS, COLD_NEW_FIRST_EMAILS_MAX, FOLLOW_UPS_PER_LEAD } from './limits.js';

// What one mailbox may do for campaigns today (docs/warmup-patterns.md, Readiness and cold sending), read from its
// record, its sending domain and its health events, and answered by the pure rules in cold-limits.ts. For the
// campaign sender once built; nothing calls it yet.

export type ColdLimits = {
  // Why the mailbox may not send cold email today, or undefined when it may.
  refusal?: ColdRefusal;
  // Ready and healthy for 3 months: the cold limit is 40 rather than 30.
  mature: boolean;
  // Cold emails today, after the health brakes and the mailbox's own limit; 0 when refused.
  dailyLimit: number;
  // New people to start on today: what leaves room for their follow-ups (newContactsPerDay), at most 5.
  newContacts: number;
};

const DAY_MS = 86_400_000;

@Injectable()
export class ColdLimitsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly health: HealthStateService
  ) {}

  /** Null when the mailbox is not in this workspace. */
  async limitsFor(
    workspaceId: string,
    mailboxId: string,
    followUps: number = FOLLOW_UPS_PER_LEAD,
    now = new Date()
  ): Promise<ColdLimits | null> {
    const mailbox = await this.db.mailbox.findFirst({
      where: { id: mailboxId, workspaceId },
      select: { status: true, health: true, warmup: true, dailyLimit: true, domainId: true },
    });
    if (!mailbox) return null;
    const domain = mailbox.domainId
      ? await this.db.domain.findFirst({ where: { id: mailbox.domainId, workspaceId }, select: { dns: true } })
      : null;
    const allowed = canSendCold(
      {
        status: mailbox.status as MailboxStatus,
        band: mailbox.health?.band ?? 'healthy',
        dnsFailingSince: domain?.dns.failingSince,
      },
      now
    );
    const readyAt = mailbox.warmup?.readyAt;
    const maturity = {
      readyAt,
      badBandEvents: readyAt
        ? await this.health.badBandEventsSince(workspaceId, mailboxId, latest(readyAt, daysAgo(now, COLD_MATURE_DAYS)))
        : 0,
      now,
    };
    const dailyLimit = allowed.ok
      ? dailySendLimit({
          coldLimit: coldDailyLimit(maturity),
          coldFactor: mailbox.health?.coldFactor ?? 1,
          mailboxDailyLimit: mailbox.dailyLimit ?? 0,
        })
      : 0;
    return {
      ...(allowed.ok ? {} : { refusal: allowed.reason }),
      mature: isMature(maturity),
      dailyLimit,
      newContacts: Math.min(newContactsPerDay(dailyLimit, followUps), COLD_NEW_FIRST_EMAILS_MAX),
    };
  }
}

function daysAgo(now: Date, days: number): Date {
  return new Date(now.getTime() - days * DAY_MS);
}

function latest(a: Date, b: Date): Date {
  return a > b ? a : b;
}
