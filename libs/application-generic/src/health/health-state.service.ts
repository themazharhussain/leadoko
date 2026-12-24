import { DB, type Db, jsonMerged, jsonText, Prisma } from '@leadoko/dal/db';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { AdminLookups } from '../admin/admin-lookups.js';
import { EmailOutbox } from '../notify/email-outbox.js';
import { displayNameOrFallback } from '../text/display-name.js';
import type { Brakes } from '../warmup/plan/brakes.js';
import { healthAdvice, healthChangeWords, healthEventFor, healthKey } from './health-transition.js';
import { MailboxDaysService } from './mailbox-days.service.js';

// Stores the brakes' verdict on a mailbox and tells the customer about every change (docs/warmup-patterns.md,
// Health: alerts). The change is claimed with one conditional update on the stored key, so two runs of the same
// evaluation record one event and send one email.

export type HealthInbox = {
  id: string;
  workspaceId: string;
  address: string;
  displayName?: string | null;
  health?: { key?: string | null } | null;
};

// The start of each health email's subject; the inbox's address follows.
const HEALTH_SUBJECTS: Record<NonNullable<ReturnType<typeof healthEventFor>>, string> = {
  paused: 'Warm-up paused for',
  slowed: 'Warm-up slowed for',
  recovered: 'Warm-up back to normal for',
};

@Injectable()
export class HealthStateService {
  private readonly logger = new Logger(HealthStateService.name);

  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly days: MailboxDaysService,
    private readonly lookups: AdminLookups,
    private readonly outbox: EmailOutbox
  ) {}

  /**
   * Whether the mailbox was throttled, quarantined or blocked at any point since `since`, for the cold limits'
   * maturity (libs/application-generic/src/sending/cold-limits.ts). An older event with no band is counted as bad: a slow-down of unknown
   * depth is not evidence of three healthy months.
   */
  async badBandEventsSince(workspaceId: string, mailboxId: string, since: Date): Promise<number> {
    return this.db.healthEvent.count({
      where: {
        workspaceId,
        mailboxId,
        at: { gte: since },
        type: { in: ['slowed', 'paused'] },
        OR: [{ band: { in: ['throttled', 'quarantined', 'blocked'] } }, { band: null }],
      },
    });
  }

  /** Saves what the customer sees and what the next evaluation starts from; records and emails a change. */
  async apply(inbox: HealthInbox, brakes: Brakes, now: Date): Promise<void> {
    const standing = { band: brakes.band, state: brakes.state };
    const key = healthKey(standing);
    const rates = await this.days.inboxRates7d(inbox.workspaceId, inbox.id, now);
    const health: Record<string, unknown> = {
      band: brakes.band,
      key,
      coldFactor: brakes.coldFactor,
      checkedAt: now,
    };
    const warmup: Record<string, unknown> = {
      health: brakes.state,
      mode: brakes.recovery ? 'recovery' : 'normal',
    };
    const unsetHealth: string[] = [];
    const unsetWarmup: string[] = [];
    const optional: [Record<string, unknown>, string[], string, unknown][] = [
      [health, unsetHealth, 'spamRate7d', brakes.spamRate],
      [health, unsetHealth, 'bounceRate30d', brakes.bounceRate],
      [health, unsetHealth, 'reason', brakes.reason],
      [warmup, unsetWarmup, 'healthReason', brakes.reason],
      [health, unsetHealth, 'heldUntil', brakes.heldUntil],
      [health, unsetHealth, 'restUntil', brakes.restUntil],
    ];
    for (const [set, unset, field, value] of optional) {
      if (value === null || value === undefined) unset.push(field);
      else set[field] = value;
    }
    // One UPDATE for the whole verdict, so a reader never sees the new band with the old warm-up state.
    const write = (condition = Prisma.empty) =>
      this.db.$executeRaw`UPDATE "mailboxes"
        SET ${jsonMerged('health', health, unsetHealth)}, ${jsonMerged('warmup', warmup, unsetWarmup)},
          "inboxRate7d" = ${brakes.inboxRate ?? null}::double precision,
          "inboxRate7dByProvider" = ${JSON.stringify(rates)}::jsonb, "updatedAt" = now()
        WHERE "id" = ${inbox.id}::uuid AND "workspaceId" = ${inbox.workspaceId}::uuid${condition}`;

    const type = healthEventFor(inbox.health?.key ?? undefined, standing);
    if (!type) {
      await write();
      return;
    }
    // Only the run that moves the key from what it read records the change; a second run finds it moved.
    const claimed = await write(
      Prisma.sql` AND ${jsonText('health', 'key')} IS NOT DISTINCT FROM ${inbox.health?.key ?? null}::text`
    );
    if (!claimed) return;
    const event = await this.db.healthEvent.create({
      data: {
        workspaceId: inbox.workspaceId,
        mailboxId: inbox.id,
        type,
        reason: brakes.reason ?? null,
        band: brakes.band,
        at: now,
      },
    });
    this.logger.log(
      { mailboxId: inbox.id, type, band: brakes.band, state: brakes.state, reason: brakes.reason },
      'Mailbox health changed'
    );
    await this.tellOwners(inbox, type, brakes, event.id);
  }

  private async tellOwners(
    inbox: HealthInbox,
    type: NonNullable<ReturnType<typeof healthEventFor>>,
    brakes: Brakes,
    eventId: string
  ): Promise<void> {
    const owners = await this.db.member.findMany({
      where: { workspaceId: inbox.workspaceId, role: 'owner' },
      select: { userId: true },
    });
    const users = await this.lookups.usersById(owners.map((owner) => owner.userId));
    const change = healthChangeWords({ band: brakes.band, state: brakes.state }, brakes.reason);
    // A send-from name came from the customer or their provider; it is cleaned again before it goes into an email.
    const name = displayNameOrFallback(inbox.displayName, 'person', '');
    const values = {
      title: `${HEALTH_SUBJECTS[type]} ${inbox.address}`,
      inbox: name ? `${name} (${inbox.address})` : inbox.address,
      change,
      advice: healthAdvice(brakes.reason, brakes.reputationBlocked),
      reason: `You received this because you own the Leadoko workspace that ${inbox.address} is connected to.`,
    };
    // One email per health change and owner: the event id is part of the key, so a retry never repeats it.
    for (const [userId, user] of users) {
      await this.outbox.queueEmail('mailbox/health', user.email, values, [eventId, userId]);
    }
    await this.db.healthEvent.updateMany({
      where: { id: eventId, workspaceId: inbox.workspaceId },
      data: { notifiedAt: new Date() },
    });
  }
}
