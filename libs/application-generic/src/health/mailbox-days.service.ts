import { DB, type Db, Prisma } from '@leadoko/dal/db';
import { newId } from '@leadoko/dal/ids';
import { Inject, Injectable } from '@nestjs/common';
import { acrossWorkspaces } from '../db/tenancy.js';
import type { MAILBOX_PROVIDERS } from '../mailboxes/mailbox.schema.js';
import { localDay } from '../warmup/shared/local-time.js';
import { BRAKE_WINDOW_DAYS } from '../warmup/shared/pattern-limits.js';
import { inboxRateByProvider, type PlacementsByProvider } from './inbox-rate.js';
import { type ReceivingProvider, receivingProvider } from './receiving-provider.js';

// The day-by-day record of where a client inbox's warm-up mail landed, split by the receiving provider
// (docs/warmup-patterns.md, Health). Written as each placement is learned; read for the rate the dashboard shows.
// Every write is one increment-or-insert statement on the (mailbox, day) row, so a repeat of the same event would double count: callers
// record an event only once, from the conditional update that first learned it.

export type Placement = 'inbox' | 'tab' | 'spam' | 'missing';

export type PlacementEvent = {
  workspaceId: string;
  mailboxId: string;
  seedMailboxId: string;
  // The sender's local day the email was planned for; older records have none and use the UTC day it was sent.
  dayKey?: string;
  sentAt: Date;
  placement: Placement;
  // The email was called missing first and has now turned up: that count is taken back.
  wasMissing?: boolean;
};

const DAY_MS = 86_400_000;
const EMPTY_COUNTS = { inbox: 0, tab: 0, spam: 0, missing: 0 };

@Injectable()
export class MailboxDaysService {
  constructor(@Inject(DB) private readonly db: Db) {}

  async recordPlacement(event: PlacementEvent): Promise<void> {
    const provider = await this.providerOf(event.seedMailboxId);
    const day = event.dayKey ?? localDay(event.sentAt, 'UTC').key;
    const counts: Record<string, number> = { [event.placement]: 1 };
    if (event.wasMissing) counts.missing = (counts.missing ?? 0) - 1;
    // The older whole-mailbox totals are kept for anything that still reads them.
    const warmupInbox = event.placement === 'inbox' || event.placement === 'tab' ? 1 : 0;
    const warmupSpam = event.placement === 'spam' ? 1 : 0;
    // A provider's counts always carry all four placements, as the old subdocument's defaults did.
    const created = { [provider]: { ...EMPTY_COUNTS, ...counts } };
    // The provider's counters are rebuilt from the stored ones plus this event, inside the one statement.
    const bumped = Prisma.join(
      Object.entries(counts).map(
        ([placement, delta]) =>
          Prisma.sql`${placement}::text, COALESCE(("mailbox_days"."byProvider"->${provider}::text->>${placement}::text)::int, 0) + ${delta}::int`
      )
    );
    await this.db.$executeRaw`INSERT INTO "mailbox_days"
        ("id", "workspaceId", "mailboxId", "day", "warmupInbox", "warmupSpam", "byProvider", "createdAt", "updatedAt")
      VALUES (${newId()}::uuid, ${event.workspaceId}::uuid, ${event.mailboxId}::uuid, ${day},
        ${warmupInbox}::int, ${warmupSpam}::int, ${JSON.stringify(created)}::jsonb, now(), now())
      ON CONFLICT ("mailboxId", "day") DO UPDATE SET
        "warmupInbox" = "mailbox_days"."warmupInbox" + ${warmupInbox}::int,
        "warmupSpam" = "mailbox_days"."warmupSpam" + ${warmupSpam}::int,
        "byProvider" = jsonb_set(
          "mailbox_days"."byProvider",
          ARRAY[${provider}::text],
          ${JSON.stringify(EMPTY_COUNTS)}::jsonb || COALESCE("mailbox_days"."byProvider"->${provider}::text, '{}'::jsonb)
            || jsonb_build_object(${bumped}),
          true
        ),
        "updatedAt" = now()`;
  }

  /** The inbox rate per receiving provider over the last 7 days, by the day rows. */
  async inboxRates7d(
    workspaceId: string,
    mailboxId: string,
    now: Date
  ): Promise<Partial<Record<ReceivingProvider, number>>> {
    const since = localDay(new Date(now.getTime() - BRAKE_WINDOW_DAYS * DAY_MS), 'UTC').key;
    const rows = await this.db.mailboxDay.findMany({
      where: { workspaceId, mailboxId, day: { gte: since } },
      select: { byProvider: true },
    });
    return inboxRateByProvider(rows.map((row): PlacementsByProvider => row.byProvider));
  }

  // Seeds live in their own workspace; only the provider and address are read, to name the receiving provider.
  private async providerOf(seedMailboxId: string): Promise<ReceivingProvider> {
    const seed = await acrossWorkspaces('the receiving seed names the provider a warm-up email landed at', () =>
      this.db.mailbox.findFirst({ where: { id: seedMailboxId }, select: { provider: true, address: true } })
    );
    return seed
      ? receivingProvider({ ...seed, provider: seed.provider as (typeof MAILBOX_PROVIDERS)[number] })
      : 'other';
  }
}
