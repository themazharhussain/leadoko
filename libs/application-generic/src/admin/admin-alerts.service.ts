import { DB, type Db, type HealthEvent, type Mailbox } from '@leadoko/dal/db';
import { Inject, Injectable } from '@nestjs/common';
import { acrossWorkspaces } from '../db/tenancy.js';
import {
  type AdminAlert,
  type AlertKind,
  blocklistedAlert,
  countAlerts,
  dnsFailingAlert,
  type HealthEventRow,
  mailboxHealthAlert,
  type ReputationBounces,
  reputationBlockAlert,
  sortAlerts,
} from './admin-alerts.js';
import { AdminLookups } from './admin-lookups.js';

// Bounces and blocklist verdicts older than this are history, not something to act on.
const LOOK_BACK_DAYS = 30;
// Enough for a person to read; the admin lists give the full picture.
const MAX_PER_SOURCE = 100;
const DAY_MS = 86_400_000;

export type AdminAlerts = {
  items: (AdminAlert & { workspaceName: string })[];
  counts: Record<AlertKind, number>;
};

/** What needs a person across every customer (docs/security.md, Alerts). Read only. */
@Injectable()
export class AdminAlertsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly lookups: AdminLookups
  ) {}

  async list(now = new Date()): Promise<AdminAlerts> {
    const since = new Date(now.getTime() - LOOK_BACK_DAYS * DAY_MS);
    const alerts = await acrossWorkspaces('admin alerts', async () => {
      const [held, blocklisted, bounces, failing] = await Promise.all([
        this.heldInboxes(),
        this.blocklistedEvents(since),
        this.reputationBounces(since),
        this.failingDomains(),
      ]);
      const addresses = await this.addressesOf([
        ...blocklisted.map((event) => event.mailboxId),
        ...bounces.map((row) => row.mailboxId),
      ]);
      return [
        ...held,
        ...blocklisted.map((event) => blocklistedAlert(event, addresses.get(event.mailboxId))),
        ...bounces.map((row) => reputationBlockAlert(row, addresses.get(row.mailboxId))),
        ...failing.map(dnsFailingAlert),
      ];
    });
    const sorted = sortAlerts(alerts);
    const names = await this.lookups.workspaceNames([...new Set(sorted.map((alert) => alert.workspaceId))]);
    return {
      items: sorted.map((alert) => ({ ...alert, workspaceName: names.get(alert.workspaceId) ?? '' })),
      counts: countAlerts(sorted),
    };
  }

  /** Newest failing first. The order is on a key inside a json column, which Prisma cannot sort by, so SQL picks the ids. */
  private async failingDomains() {
    const ids = await this.db.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "domains"
      WHERE "dns"->>'state' = 'failing'
      ORDER BY "dns"->>'failingSince' DESC NULLS LAST
      LIMIT ${MAX_PER_SOURCE}`;
    const rows = await this.db.domain.findMany({ where: { id: { in: ids.map((row) => row.id) } } });
    return inOrder(ids, rows);
  }

  /** Client inboxes the brakes hold slow or paused right now, each dated from the event that did it. */
  private async heldInboxes(): Promise<AdminAlert[]> {
    const ids = await this.db.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "mailboxes"
      WHERE "kind" = 'client' AND ("health"->>'band' IN ('throttled', 'quarantined', 'blocked')
        OR ("health"->>'coldFactor')::float = 0)
      ORDER BY "health"->>'checkedAt' DESC NULLS LAST
      LIMIT ${MAX_PER_SOURCE}`;
    if (ids.length === 0) return [];
    const inboxes = inOrder(ids, await this.db.mailbox.findMany({ where: { id: { in: ids.map((row) => row.id) } } }));
    const events = await this.db.healthEvent.findMany({
      where: { mailboxId: { in: inboxes.map((inbox) => inbox.id) }, type: { in: ['slowed', 'paused'] } },
      orderBy: { at: 'desc' },
    });
    const latest = new Map<string, HealthEventRow>();
    for (const event of events) {
      if (!latest.has(event.mailboxId)) latest.set(event.mailboxId, event);
    }
    return inboxes
      .map((inbox) => mailboxHealthAlert(inbox, latest.get(inbox.id)))
      .filter((alert): alert is AdminAlert => alert !== null);
  }

  private blocklistedEvents(since: Date): Promise<HealthEvent[]> {
    return this.db.healthEvent.findMany({
      where: { reason: 'blocklisted', at: { gte: since } },
      orderBy: { at: 'desc' },
      take: MAX_PER_SOURCE,
    });
  }

  /** Bounces whose report blamed the sender's reputation (libs/application-generic/src/reading/bounce-cause.ts), grouped by the inbox. */
  private async reputationBounces(since: Date): Promise<ReputationBounces[]> {
    const rows = await this.db.$queryRaw<{ mailboxId: string; workspaceId: string; count: bigint; lastAt: Date }[]>`
      SELECT "mailboxId"::text AS "mailboxId", (array_agg("workspaceId"::text))[1] AS "workspaceId",
        count(*) AS "count", max("receivedAt") AS "lastAt"
      FROM "inbound_messages"
      WHERE "kind" = 'bounce' AND "bounceCause" = 'reputation_block' AND "receivedAt" >= ${since}
      GROUP BY "mailboxId"
      ORDER BY "lastAt" DESC
      LIMIT ${MAX_PER_SOURCE}`;
    return rows.map((row) => ({ ...row, count: Number(row.count) }));
  }

  private async addressesOf(mailboxIds: string[]): Promise<Map<string, Pick<Mailbox, 'address'>>> {
    if (mailboxIds.length === 0) return new Map();
    const rows = await this.db.mailbox.findMany({
      where: { id: { in: mailboxIds } },
      select: { id: true, address: true },
    });
    return new Map(rows.map((row) => [row.id, { address: row.address }]));
  }
}

function inOrder<T extends { id: string }>(ids: { id: string }[], rows: T[]): T[] {
  const byId = new Map(rows.map((row) => [row.id, row]));
  return ids.flatMap((entry) => byId.get(entry.id) ?? []);
}
